import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import type { QuotaEnvelope } from "../core/types.js";
import {
  WORKBUDDY_BASE_URL,
  WORKBUDDY_FALLBACK_PACKAGE_CODES,
  WORKBUDDY_PLAYWRIGHT_SOURCE_NOTE,
  WORKBUDDY_PROFILE_URL,
} from "../providers/workbuddy/constants.js";
import { buildWorkBuddySnapshotFromIngest } from "../providers/workbuddy/ingest.js";
import {
  buildInPageCollectExpression,
  type InPageCollectResult,
} from "../providers/workbuddy/in-page.js";
import {
  captureAuthCookies,
  clearPlaywrightCookieJar,
  restoreAuthCookies,
  writePlaywrightCookieJar,
} from "./playwright-cookie-jar.js";
import type { QuotaService } from "./quota-service.js";

export type PlaywrightLoginState =
  | "idle"
  | "starting"
  | "waiting_login"
  | "authenticated"
  | "error"
  | "expired";

export interface PlaywrightStatus {
  loggedIn: boolean;
  loginState: PlaywrightLoginState;
  loginActive: boolean;
  syncing: boolean;
  message: string | null;
  error: string | null;
  hasScreenshot: boolean;
  screenshotVersion: number | null;
  lastSyncAt: string | null;
  lastError: string | null;
  pollSeconds: number;
  headless: boolean;
  updatedAt: string;
}

export interface PlaywrightController {
  getStatus(): PlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<PlaywrightStatus>;
  cancelLogin(): Promise<PlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope>;
  startAutoSync(): void;
  close(): Promise<void>;
  clearCredentials?(): Promise<void>;
}

export interface PlaywrightCollectorOptions {
  profileDir: string;
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollIntervalMs: number;
  loginTimeoutMs: number;
  quotaService: QuotaService;
  now?: () => Date;
}

const WECHAT_IFRAME_SELECTOR = 'iframe[src*="open.weixin.qq.com"]';
const LOGIN_WAIT_FOR_IFRAME_MS = 20_000;
const LOGIN_POLL_MS = 2_000;
const SCREENSHOT_INTERVAL_MS = 8_000;

/**
 * A minimal same-origin document served for background syncs instead of
 * loading the full WorkBuddy SPA. The page URL / Origin / cookies stay exactly
 * the same, but no React bundles, analytics or media are loaded.
 */
const SYNC_PAGE_HTML =
  '<!doctype html><html><head><meta charset="utf-8"><title>QuotaRadar</title></head><body></body></html>';

/** Flags that trim Chrome's background helpers and renderer footprint. */
export function chromiumMemoryArgs(): string[] {
  return [
    ...(process.platform === "linux"
      ? ["--no-sandbox", "--disable-dev-shm-usage"]
      : []),
    "--disable-gpu",
    "--disable-software-rasterizer",
    "--disable-extensions",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--disable-default-apps",
    "--no-first-run",
    "--no-default-browser-check",
    "--mute-audio",
    "--renderer-process-limit=1",
    "--disk-cache-size=1",
    "--media-cache-size=1",
  ];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Server-side Playwright collector.
 *
 * A persistent Chrome profile keeps the WorkBuddy login across fetches. Login
 * happens through the real WorkBuddy login page (QR code shown via screenshot),
 * and all quota requests are then executed inside the authenticated page.
 */
export class PlaywrightWorkBuddyCollector implements PlaywrightController {
  private readonly profileDir: string;
  private readonly markerPath: string;
  private readonly cookieJarPath: string;
  private readonly headless: boolean;
  private readonly channel: string;
  private readonly executablePath: string | undefined;
  private readonly pollIntervalMs: number;
  private readonly loginTimeoutMs: number;
  private readonly quotaService: QuotaService;
  private readonly now: () => Date;

  private loggedIn = false;
  private loginState: PlaywrightLoginState = "idle";
  private loginMessage: string | null = null;
  private loginError: string | null = null;
  private lastError: string | null = null;
  private lastSyncAt: string | null = null;
  private updatedAt: string;
  private syncing = false;

  private screenshot: Buffer | null = null;
  private screenshotVersion: number | null = null;
  private screenshotCounter = 0;

  private loginContext: BrowserContext | null = null;
  private loginRunId = 0;
  private syncContext: BrowserContext | null = null;
  private startInFlight: Promise<PlaywrightStatus> | null = null;
  private syncInFlight: Promise<QuotaEnvelope> | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(options: PlaywrightCollectorOptions) {
    this.profileDir = options.profileDir;
    this.markerPath = path.join(
      path.dirname(options.profileDir),
      "workbuddy-playwright-session.json",
    );
    this.cookieJarPath = path.join(
      path.dirname(options.profileDir),
      "workbuddy-playwright-cookies.json",
    );
    this.headless = options.headless;
    this.channel = options.channel;
    this.executablePath = options.executablePath;
    this.pollIntervalMs = options.pollIntervalMs;
    this.loginTimeoutMs = options.loginTimeoutMs;
    this.quotaService = options.quotaService;
    this.now = options.now ?? (() => new Date());
    this.updatedAt = this.now().toISOString();

    if (existsSync(this.markerPath) && existsSync(this.profileDir)) {
      this.loggedIn = true;
      try {
        const parsed = JSON.parse(readFileSync(this.markerPath, "utf8")) as {
          lastSuccessAt?: unknown;
        };
        if (typeof parsed.lastSuccessAt === "string") {
          this.lastSyncAt = parsed.lastSuccessAt;
        }
      } catch {
        // A corrupt marker only loses "last sync" display; login is re-verified on sync.
      }
    }
  }

  getStatus(): PlaywrightStatus {
    const loginActive =
      this.loginState === "starting" || this.loginState === "waiting_login";
    return {
      loggedIn: this.loggedIn,
      loginState: this.loginState,
      loginActive,
      syncing: this.syncing,
      message: this.loginMessage,
      error: this.loginError,
      hasScreenshot: this.screenshot !== null,
      screenshotVersion: this.screenshot ? this.screenshotVersion : null,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
      pollSeconds: Math.round(this.pollIntervalMs / 1_000),
      headless: this.headless,
      updatedAt: this.updatedAt,
    };
  }

  getScreenshot(): { buffer: Buffer; version: number } | null {
    if (!this.screenshot) {
      return null;
    }
    return { buffer: this.screenshot, version: this.screenshotVersion ?? 0 };
  }

  async startLogin(options: { reset?: boolean } = {}): Promise<PlaywrightStatus> {
    if (this.startInFlight) {
      return this.startInFlight;
    }
    const task = this.startLoginInternal(Boolean(options.reset));
    this.startInFlight = task;
    try {
      return await task;
    } finally {
      if (this.startInFlight === task) {
        this.startInFlight = null;
      }
    }
  }

  async cancelLogin(): Promise<PlaywrightStatus> {
    await this.closeLoginContext();
    if (this.loginState === "starting" || this.loginState === "waiting_login") {
      this.loginState = "idle";
      this.loginMessage = null;
      this.loginError = null;
      this.screenshot = null;
      this.screenshotVersion = null;
      this.touch();
    }
    return this.getStatus();
  }

  async syncNow(): Promise<QuotaEnvelope> {
    if (this.syncInFlight) {
      return this.syncInFlight;
    }
    if (this.startInFlight) {
      return this.errorEnvelope(
        "WORKBUDDY_PLAYWRIGHT_LOGIN_PENDING",
        "正在启动 Playwright 登录，请稍候。",
      );
    }
    if (this.loginState === "starting" || this.loginState === "waiting_login") {
      return this.errorEnvelope(
        "WORKBUDDY_PLAYWRIGHT_LOGIN_PENDING",
        "正在等待扫码登录，请先完成 Playwright 登录。",
      );
    }
    if (!this.loggedIn) {
      return this.errorEnvelope(
        "WORKBUDDY_PLAYWRIGHT_NOT_LOGGED_IN",
        "Playwright 浏览器尚未登录，请先启动扫码登录。",
      );
    }

    const task = this.runSync();
    this.syncInFlight = task;
    try {
      return await task;
    } finally {
      if (this.syncInFlight === task) {
        this.syncInFlight = null;
      }
    }
  }

  startAutoSync(): void {
    if (this.pollIntervalMs <= 0 || this.timer) {
      return;
    }
    if (this.loggedIn && this.hasUsableBrowserProfile()) {
      void this.syncNow();
    }
    this.timer = setInterval(() => {
      if (
        this.loggedIn &&
        !this.syncing &&
        !this.startInFlight &&
        this.loginState !== "starting" &&
        this.loginState !== "waiting_login"
      ) {
        void this.syncNow();
      }
    }, this.pollIntervalMs);
    this.timer.unref?.();
  }

  async close(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.loginRunId += 1;
    const contexts = [this.loginContext, this.syncContext].filter(
      (context): context is BrowserContext => context !== null,
    );
    this.loginContext = null;
    this.syncContext = null;
    await Promise.allSettled(
      contexts.map((context) => context.close().catch(() => undefined)),
    );
    if (this.syncInFlight) {
      await this.syncInFlight.catch(() => undefined);
    }
  }

  /** Clears the Playwright profile, marker, cached quota and login state. */
  async clearCredentials(): Promise<void> {
    this.loginRunId += 1;
    this.loggedIn = false;
    this.loginState = "idle";
    this.loginMessage = null;
    this.loginError = null;
    this.lastError = null;
    this.lastSyncAt = null;
    this.screenshot = null;
    this.screenshotVersion = null;
    this.quotaService.clearSnapshots();

    const loginContext = this.loginContext;
    this.loginContext = null;
    if (loginContext) {
      await loginContext.close().catch(() => undefined);
    }
    if (this.syncInFlight) {
      await this.syncInFlight.catch(() => undefined);
    }
    const syncContext = this.syncContext;
    this.syncContext = null;
    if (syncContext) {
      await syncContext.close().catch(() => undefined);
    }
    await rm(this.profileDir, { recursive: true, force: true }).catch(() => undefined);
    await this.clearMarker();
    await clearPlaywrightCookieJar(this.cookieJarPath);
    this.quotaService.clearSnapshots();
    this.loggedIn = false;
    this.loginState = "idle";
    this.loginMessage = null;
    this.loginError = null;
    this.lastError = null;
    this.lastSyncAt = null;
    this.touch();
  }

  private touch(): void {
    this.updatedAt = this.now().toISOString();
  }

  private hasUsableBrowserProfile(): boolean {
    return existsSync(this.profileDir);
  }

  private async writeMarker(lastSuccessAt: string): Promise<void> {
    await mkdir(path.dirname(this.markerPath), { recursive: true });
    await writeFile(
      this.markerPath,
      JSON.stringify({ lastSuccessAt }, null, 2),
      "utf8",
    );
  }

  private async clearMarker(): Promise<void> {
    await rm(this.markerPath, { force: true });
  }

  private async closeLoginContext(): Promise<void> {
    this.loginRunId += 1;
    const context = this.loginContext;
    this.loginContext = null;
    if (context) {
      await context.close().catch(() => undefined);
    }
  }

  private async launchPersistentContext(
    mode: "login" | "sync",
  ): Promise<BrowserContext> {
    await mkdir(this.profileDir, { recursive: true });
    const launchOptions: NonNullable<
      Parameters<typeof chromium.launchPersistentContext>[1]
    > = {
      headless: this.headless,
      viewport:
        mode === "login"
          ? { width: 900, height: 720 }
          : { width: 320, height: 240 },
      locale: "zh-CN",
      args: chromiumMemoryArgs(),
    };
    if (mode === "sync") {
      // Background sync only needs a tiny blank same-origin document.
      launchOptions.serviceWorkers = "block";
    }
    if (this.executablePath) {
      launchOptions.executablePath = this.executablePath;
    } else {
      launchOptions.channel = this.channel;
    }
    return chromium.launchPersistentContext(this.profileDir, launchOptions);
  }

  private async prepareSinglePage(context: BrowserContext): Promise<Page> {
    const pages = context.pages();
    const page = pages[0] ?? (await context.newPage());
    for (const extra of pages.slice(1)) {
      await extra.close().catch(() => undefined);
    }
    return page;
  }

  private async startLoginInternal(reset: boolean): Promise<PlaywrightStatus> {
    await this.closeLoginContext();
    if (this.syncInFlight) {
      await this.syncInFlight.catch(() => undefined);
    }

    this.loginState = "starting";
    this.loginMessage = "正在启动浏览器并加载 WorkBuddy 登录页…";
    this.loginError = null;
    this.lastError = null;
    this.screenshot = null;
    this.screenshotVersion = null;
    this.touch();

    if (reset) {
      await rm(this.profileDir, { recursive: true, force: true });
      await this.clearMarker();
      await clearPlaywrightCookieJar(this.cookieJarPath);
      this.loggedIn = false;
      this.lastSyncAt = null;
    }

    const runId = ++this.loginRunId;
    let context: BrowserContext | null = null;

    try {
      context = await this.launchPersistentContext("login");
      if (this.loginRunId !== runId) {
        await context.close().catch(() => undefined);
        return this.getStatus();
      }
      this.loginContext = context;
      await restoreAuthCookies(context, this.cookieJarPath, "workbuddy.cn");
      const page = await this.prepareSinglePage(context);
      page.setDefaultTimeout(15_000);

      await page.goto(WORKBUDDY_PROFILE_URL, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }

      await page.waitForTimeout(1_500);
      if (page.url().includes("/login")) {
        try {
          await page.waitForSelector(WECHAT_IFRAME_SELECTOR, {
            state: "visible",
            timeout: LOGIN_WAIT_FOR_IFRAME_MS,
          });
        } catch {
          // The login page might use a non-WeChat method or load slowly; still
          // show a screenshot and keep polling for a completed login.
        }
        await page.waitForTimeout(1_000);
      }
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }

      this.loginState = "waiting_login";
      this.loginMessage = "请使用微信扫描二维码登录 WorkBuddy；登录成功后会自动采集额度。";
      this.loginError = null;
      this.touch();

      await this.captureScreenshot(page, runId);
      void this.runLoginLoop(runId, page);
      return this.getStatus();
    } catch (error) {
      if (context) {
        await context.close().catch(() => undefined);
      }
      if (this.loginContext === context) {
        this.loginContext = null;
      }
      if (this.loginRunId === runId) {
        this.loginState = "error";
        this.loginMessage = null;
        this.loginError = this.describeError(error, true);
        this.touch();
      }
      return this.getStatus();
    }
  }

  private async captureScreenshot(page: Page, runId: number): Promise<void> {
    if (this.loginRunId !== runId) {
      return;
    }
    try {
      const wechatFrame = page.locator(WECHAT_IFRAME_SELECTOR).first();
      let buffer: Buffer;
      if (
        (await wechatFrame.count()) > 0 &&
        (await wechatFrame.isVisible().catch(() => false))
      ) {
        buffer = await wechatFrame.screenshot({ type: "png", timeout: 8_000 });
      } else {
        buffer = await page.screenshot({ type: "png", timeout: 8_000 });
      }
      if (this.loginRunId !== runId) {
        return;
      }
      if (!this.screenshot || !this.screenshot.equals(buffer)) {
        this.screenshot = buffer;
        this.screenshotCounter += 1;
        this.screenshotVersion = this.screenshotCounter;
      }
      this.touch();
    } catch {
      // A screenshot failure should never abort login polling.
    }
  }

  private async collectFromPage(page: Page): Promise<InPageCollectResult> {
    try {
      const result: unknown = await page.evaluate(
        buildInPageCollectExpression(WORKBUDDY_FALLBACK_PACKAGE_CODES),
      );
      if (result && typeof result === "object" && "ok" in result) {
        return result as InPageCollectResult;
      }
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: "WorkBuddy 页面没有返回额度数据。",
      };
    } catch (error) {
      const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: `在 WorkBuddy 页面内执行采集失败：${message ?? "未知错误"}`,
      };
    }
  }

  private async runLoginLoop(runId: number, page: Page): Promise<void> {
    const deadline = Date.now() + this.loginTimeoutMs;
    let nextScreenshotAt = Date.now() + SCREENSHOT_INTERVAL_MS;

    while (this.loginRunId === runId && Date.now() < deadline) {
      await sleep(LOGIN_POLL_MS);
      if (this.loginRunId !== runId) {
        return;
      }

      let url: string;
      try {
        url = page.url();
      } catch {
        return;
      }

      if (url.startsWith(WORKBUDDY_BASE_URL) && !url.includes("/login")) {
        const result = await this.collectFromPage(page);
        if (this.loginRunId !== runId) {
          return;
        }
        if (result.ok) {
          await this.finishLogin(runId, result.payload);
          return;
        }
        if (result.code === "AUTH_REQUIRED") {
          this.loginMessage = "已扫码，正在等待 WorkBuddy 完成登录…";
          this.touch();
        }
      }

      if (Date.now() >= nextScreenshotAt) {
        await this.captureScreenshot(page, runId);
        nextScreenshotAt = Date.now() + SCREENSHOT_INTERVAL_MS;
      }
    }

    if (this.loginRunId === runId) {
      await this.closeLoginContext();
      this.loginState = "expired";
      this.loginMessage = null;
      this.loginError = "登录等待超时，请重新生成二维码。";
      this.screenshot = null;
      this.screenshotVersion = null;
      this.touch();
    }
  }

  private async finishLogin(runId: number, payload: unknown): Promise<void> {
    if (this.loginRunId !== runId) {
      return;
    }

    this.loginRunId += 1;
    this.loginMessage = "登录成功，正在采集额度…";
    this.touch();

    const context = this.loginContext;
    this.loginContext = null;
    let cookies: Awaited<ReturnType<typeof captureAuthCookies>> = [];
    if (context) {
      cookies = await captureAuthCookies(context, "workbuddy.cn").catch(() => []);
      await Promise.race([context.close().catch(() => undefined), sleep(5_000)]);
    }

    const fetchedAt = this.now();
    try {
      const snapshot = buildWorkBuddySnapshotFromIngest(payload, fetchedAt, {
        source: "playwright",
        sourceNote: WORKBUDDY_PLAYWRIGHT_SOURCE_NOTE,
      });
      this.quotaService.acceptIngestedSnapshot(snapshot);
      this.loggedIn = true;
      this.lastSyncAt = fetchedAt.toISOString();
      this.lastError = null;
      this.loginState = "authenticated";
      this.loginMessage = null;
      this.loginError = null;
      this.screenshot = null;
      this.screenshotVersion = null;
      if (cookies.length > 0) {
        await writePlaywrightCookieJar(this.cookieJarPath, cookies, "workbuddy.cn");
      }
      await this.writeMarker(this.lastSyncAt);
      this.touch();
    } catch (error) {
      this.loginState = "error";
      this.loginMessage = null;
      this.loginError = `登录成功但额度解析失败：${
        error instanceof Error ? error.message : String(error)
      }`;
      this.touch();
    }
  }

  private async runSync(): Promise<QuotaEnvelope> {
    this.syncing = true;
    this.touch();
    let context: BrowserContext | null = null;

    try {
      context = await this.launchPersistentContext("sync");
      this.syncContext = context;
      await restoreAuthCookies(context, this.cookieJarPath, "workbuddy.cn");
      const page = await this.prepareSinglePage(context);
      page.setDefaultTimeout(15_000);

      // Serve a tiny same-origin document for the official plans-usage URL so
      // the request Origin/Referer/cookies remain identical without loading
      // the heavy WorkBuddy SPA on every poll.
      await page.route(WORKBUDDY_PROFILE_URL, (route) =>
        route.fulfill({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: SYNC_PAGE_HTML,
        }),
      );
      await page.goto(WORKBUDDY_PROFILE_URL, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });

      const result: InPageCollectResult = await this.collectFromPage(page);

      const fetchedAt = this.now();
      if (!result.ok) {
        const isAuth = result.code === "AUTH_REQUIRED";
        const message = isAuth
          ? "Playwright 浏览器登录态已失效或尚未登录，请重新扫码登录。"
          : result.message;
        if (isAuth) {
          this.loggedIn = false;
          this.loginState = "expired";
          this.loginMessage = null;
          this.loginError = message;
          await this.clearMarker();
          await clearPlaywrightCookieJar(this.cookieJarPath);
        }
        this.lastError = message;
        this.touch();
        return this.errorEnvelope(
          isAuth ? "WORKBUDDY_PLAYWRIGHT_AUTH_REQUIRED" : `WORKBUDDY_PLAYWRIGHT_${result.code}`,
          message,
        );
      }

      const snapshot = buildWorkBuddySnapshotFromIngest(result.payload, fetchedAt, {
        source: "playwright",
        sourceNote: WORKBUDDY_PLAYWRIGHT_SOURCE_NOTE,
      });
      const envelope = this.quotaService.acceptIngestedSnapshot(snapshot);
      this.loggedIn = true;
      this.lastSyncAt = fetchedAt.toISOString();
      this.lastError = null;
      if (this.loginState === "expired" || this.loginState === "error") {
        this.loginState = "idle";
        this.loginMessage = null;
        this.loginError = null;
      }
      const cookies = await captureAuthCookies(context, "workbuddy.cn").catch(() => []);
      if (cookies.length > 0) {
        await writePlaywrightCookieJar(this.cookieJarPath, cookies, "workbuddy.cn");
      }
      await this.writeMarker(this.lastSyncAt);
      this.touch();
      return envelope;
    } catch (error) {
      const message = this.describeError(error, false);
      this.lastError = message;
      this.touch();
      return this.errorEnvelope("WORKBUDDY_PLAYWRIGHT_ERROR", message);
    } finally {
      if (context) {
        await context.close().catch(() => undefined);
      }
      if (this.syncContext === context) {
        this.syncContext = null;
      }
      this.syncing = false;
      this.touch();
    }
  }

  private errorEnvelope(code: string, message: string): QuotaEnvelope {
    const snapshot = this.quotaService.peekSnapshot();
    return {
      status: "error",
      snapshot,
      stale: snapshot !== null,
      cached: false,
      checkedAt: this.now().toISOString(),
      error: { code, message },
    };
  }

  private describeError(error: unknown, starting: boolean): string {
    const raw = error instanceof Error ? error.message : String(error);
    const firstLine = raw.split("\n")[0] ?? "未知错误";
    if (
      /Executable doesn't exist|distribution '.*' is not found|Chromium distribution|Failed to launch/i.test(
        raw,
      )
    ) {
      return `无法启动浏览器（${
        this.executablePath ?? this.channel
      }）。请安装 Google Chrome / Edge，或设置 PLAYWRIGHT_CHANNEL=msedge / PLAYWRIGHT_EXECUTABLE_PATH。`;
    }
    if (/Target page, context or browser has been closed/i.test(firstLine)) {
      return "浏览器已关闭。";
    }
    return starting
      ? `无法启动 Playwright 登录流程：${firstLine}`
      : `Playwright 采集失败：${firstLine}`;
  }
}

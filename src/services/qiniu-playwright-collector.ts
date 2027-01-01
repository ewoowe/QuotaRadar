import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import { ProviderError } from "../core/errors.js";
import type { QiniuSnapshot, QuotaEnvelope } from "../core/types.js";
import {
  QINIU_BASE_URL,
  QINIU_RESPACK_URL,
} from "../providers/qiniu/constants.js";
import {
  hasQiniuCookie,
  type QiniuCookieSource,
} from "../providers/qiniu/cookie.js";
import type { QiniuQuotaFetcher } from "../providers/qiniu/client.js";
import { normalizeQiniuSnapshot } from "../providers/qiniu/normalize.js";
import { chromiumMemoryArgs, type PlaywrightStatus } from "./playwright-collector.js";
import {
  captureAuthCookies,
  clearPlaywrightCookieJar,
  restoreAuthCookies,
  writePlaywrightCookieJar,
} from "./playwright-cookie-jar.js";
import type { QiniuService } from "./qiniu-service.js";

export type QiniuPlaywrightStatus = PlaywrightStatus;

export interface QiniuPlaywrightController {
  getStatus(): QiniuPlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<QiniuPlaywrightStatus>;
  cancelLogin(): Promise<QiniuPlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope>;
  startAutoSync(): void;
  close(): Promise<void>;
  clearCredentials?(): Promise<void>;
}

export interface QiniuPlaywrightCollectorOptions {
  profileDir: string;
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollIntervalMs: number;
  loginTimeoutMs: number;
  qiniuService: QiniuService;
  fetcher: QiniuQuotaFetcher;
  cookieSource?: QiniuCookieSource | undefined;
  now?: () => Date;
}

interface QiniuPageResult {
  ok: boolean;
  code?: string;
  message?: string;
  snapshot?: QiniuSnapshot;
}

const LOGIN_POLL_MS = 2_000;
const SCREENSHOT_INTERVAL_MS = 8_000;
const QR_WAIT_MS = 20_000;
const QR_SELECTORS = ["img.qr_code_img"];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isQiniuPortalReady(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.hostname !== "portal.qiniu.com") {
      return false;
    }
    return (
      !url.pathname.startsWith("/signin") &&
      !url.pathname.startsWith("/api/gaea/sso/")
    );
  } catch {
    return false;
  }
}

export class QiniuPlaywrightCollector implements QiniuPlaywrightController {
  private readonly profileDir: string;
  private readonly markerPath: string;
  private readonly cookieJarPath: string;
  private readonly headless: boolean;
  private readonly channel: string;
  private readonly executablePath: string | undefined;
  private readonly pollIntervalMs: number;
  private readonly loginTimeoutMs: number;
  private readonly qiniuService: QiniuService;
  private readonly fetcher: QiniuQuotaFetcher;
  private readonly cookieSource: QiniuCookieSource | undefined;
  private readonly now: () => Date;

  private loggedIn = false;
  private loginState: PlaywrightStatus["loginState"] = "idle";
  private loginMessage: string | null = null;
  private loginError: string | null = null;
  private lastError: string | null = null;
  private lastSyncAt: string | null = null;
  private updatedAt: string;
  private syncing = false;
  private credentialEpoch = 0;

  private screenshot: Buffer | null = null;
  private screenshotVersion: number | null = null;
  private screenshotCounter = 0;

  private loginContext: BrowserContext | null = null;
  private loginRunId = 0;
  private syncContext: BrowserContext | null = null;
  private startInFlight: Promise<QiniuPlaywrightStatus> | null = null;
  private syncInFlight: Promise<QuotaEnvelope> | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(options: QiniuPlaywrightCollectorOptions) {
    this.profileDir = options.profileDir;
    this.markerPath = path.join(
      path.dirname(options.profileDir),
      "qiniu-playwright-session.json",
    );
    this.cookieJarPath = path.join(
      path.dirname(options.profileDir),
      "qiniu-playwright-cookies.json",
    );
    this.headless = options.headless;
    this.channel = options.channel;
    this.executablePath = options.executablePath;
    this.pollIntervalMs = options.pollIntervalMs;
    this.loginTimeoutMs = options.loginTimeoutMs;
    this.qiniuService = options.qiniuService;
    this.fetcher = options.fetcher;
    this.cookieSource = options.cookieSource;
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
        // Marker is informational; the next sync verifies the browser session.
      }
    }
  }

  getStatus(): QiniuPlaywrightStatus {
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

  async startLogin(options: { reset?: boolean } = {}): Promise<QiniuPlaywrightStatus> {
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

  async cancelLogin(): Promise<QiniuPlaywrightStatus> {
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
        "QINIU_LOGIN_PENDING",
        "正在启动七牛云登录，请稍候。",
      );
    }
    if (this.loginState === "starting" || this.loginState === "waiting_login") {
      return this.errorEnvelope(
        "QINIU_LOGIN_PENDING",
        "正在等待七牛云登录，请先完成微信扫码登录。",
      );
    }

    const direct = await this.syncWithDirectCookie();
    if (direct) {
      return direct;
    }
    if (!this.loggedIn && !existsSync(this.profileDir)) {
      return this.errorEnvelope(
        "QINIU_NOT_LOGGED_IN",
        "七牛云尚未登录，请先点击「启动七牛云微信扫码登录」或粘贴 Cookie。",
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
    void (async () => {
      const direct = await this.readDirectCookie();
      if (direct || (this.loggedIn && existsSync(this.profileDir))) {
        void this.syncNow();
      }
    })();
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

  /** Clears the Playwright profile, marker, cached quota and in-memory login state. */
  async clearCredentials(): Promise<void> {
    this.credentialEpoch += 1;
    this.loginRunId += 1;
    this.loggedIn = false;
    this.loginState = "idle";
    this.loginMessage = null;
    this.loginError = null;
    this.lastError = null;
    this.lastSyncAt = null;
    this.syncing = false;
    this.screenshot = null;
    this.screenshotVersion = null;
    this.qiniuService.clearSnapshot();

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
    this.qiniuService.clearSnapshot();
    this.loggedIn = false;
    this.loginState = "idle";
    this.loginMessage = null;
    this.loginError = null;
    this.lastError = null;
    this.lastSyncAt = null;
    this.touch();
  }

  /** Direct HTTP sync using the saved page Cookie, without launching Chrome. */
  async syncWithDirectCookie(): Promise<QuotaEnvelope | null> {
    const header = await this.readDirectCookie();
    if (!header) {
      return null;
    }
    const epoch = this.credentialEpoch;
    const fetchedAt = this.now();

    try {
      const raw = await this.fetcher.fetchQuota(header);
      if (epoch !== this.credentialEpoch) {
        return this.clearedEnvelope();
      }
      const snapshot = normalizeQiniuSnapshot(raw, fetchedAt);
      const envelope = this.qiniuService.acceptDirectSnapshot(snapshot);
      this.loggedIn = true;
      this.loginState = "authenticated";
      this.loginMessage = null;
      this.loginError = null;
      this.lastError = null;
      this.lastSyncAt = snapshot.fetchedAt;
      this.screenshot = null;
      this.screenshotVersion = null;
      await this.writeMarker(this.lastSyncAt);
      this.touch();
      return envelope;
    } catch (error) {
      if (epoch !== this.credentialEpoch) {
        return this.clearedEnvelope();
      }
      if (error instanceof ProviderError && error.code === "AUTH_REQUIRED") {
        this.qiniuService.clearSnapshot();
        this.loggedIn = false;
        this.loginState = "expired";
        this.loginMessage = null;
        this.loginError = error.message;
        this.lastError = error.message;
        this.lastSyncAt = null;
        this.screenshot = null;
        this.screenshotVersion = null;
        await this.clearMarker();
        this.touch();
        return {
          status: "auth_required",
          snapshot: null,
          stale: false,
          cached: false,
          checkedAt: this.now().toISOString(),
          error: { code: "QINIU_AUTH_REQUIRED", message: error.message },
        };
      }
      const message =
        error instanceof Error
          ? error.message
          : "七牛云 Cookie 直连采集失败。";
      this.lastError = message;
      this.touch();
      return this.errorEnvelope(
        `QINIU_${error instanceof ProviderError ? error.code : "ERROR"}`,
        message,
      );
    }
  }

  private async readDirectCookie(): Promise<string | null> {
    if (!this.cookieSource) {
      return null;
    }
    try {
      const header = await this.cookieSource.getCookie();
      return header && hasQiniuCookie(header) ? header : null;
    } catch {
      return null;
    }
  }

  private clearedEnvelope(): QuotaEnvelope {
    return {
      status: "not_configured",
      snapshot: null,
      stale: false,
      cached: false,
      checkedAt: this.now().toISOString(),
      error: {
        code: "QINIU_NOT_CONFIGURED",
        message: "凭据已清除，请重新登录或粘贴新的 Cookie。",
      },
    };
  }

  private touch(): void {
    this.updatedAt = this.now().toISOString();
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

  private async launchPersistentContext(mode: "login" | "sync"): Promise<BrowserContext> {
    await mkdir(this.profileDir, { recursive: true });
    const launchOptions: NonNullable<
      Parameters<typeof chromium.launchPersistentContext>[1]
    > = {
      headless: this.headless,
      viewport:
        mode === "login"
          ? { width: 1280, height: 900 }
          : { width: 480, height: 320 },
      locale: "zh-CN",
      args: chromiumMemoryArgs(),
    };
    if (mode === "login") {
      launchOptions.deviceScaleFactor = 2;
    } else {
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

  private async cookieHeaderFromContext(context: BrowserContext): Promise<string> {
    const cookies = await context.cookies(`${QINIU_BASE_URL}/`);
    return cookies
      .filter((cookie) => cookie.name !== "" && cookie.value !== "")
      .map((cookie) => `${cookie.name}=${cookie.value}`)
      .join("; ");
  }

  private async collectFromContext(context: BrowserContext): Promise<QiniuPageResult> {
    try {
      const header = await this.cookieHeaderFromContext(context);
      if (!header) {
        return {
          ok: false,
          code: "AUTH_REQUIRED",
          message: "七牛云尚未登录或登录态已失效，请重新扫码登录。",
        };
      }
      const raw = await this.fetcher.fetchQuota(header);
      const snapshot = normalizeQiniuSnapshot(raw, this.now(), "playwright");
      return { ok: true, snapshot };
    } catch (error) {
      if (error instanceof ProviderError) {
        return { ok: false, code: error.code, message: error.message };
      }
      return {
        ok: false,
        code: "ERROR",
        message: error instanceof Error ? error.message : "读取七牛云资源包与当月用量失败。",
      };
    }
  }

  private async captureScreenshot(page: Page, runId: number): Promise<void> {
    if (this.loginRunId !== runId) {
      return;
    }
    try {
      let buffer: Buffer | null = null;
      for (const selector of QR_SELECTORS) {
        const element = page.locator(selector).first();
        if ((await element.count()) > 0 && (await element.isVisible().catch(() => false))) {
          const box = await element.boundingBox().catch(() => null);
          if (box && box.width >= 60 && box.height >= 60) {
            buffer = await element.screenshot({ type: "png", timeout: 8_000 }).catch(() => null);
            if (buffer) {
              break;
            }
          }
        }
      }
      if (!buffer) {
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

  private async activateWechatLogin(page: Page): Promise<void> {
    try {
      // portal.qiniu.com/signin redirects to sso.qiniu.com asynchronously, so
      // wait for the SSO login card's WeChat tab before clicking it.
      const tab = page.getByText("微信登录", { exact: true }).first();
      await tab
        .waitFor({ state: "visible", timeout: Math.min(QR_WAIT_MS, 20_000) })
        .catch(() => undefined);
      if ((await tab.count()) > 0 && (await tab.isVisible().catch(() => false))) {
        const clicked = await tab
          .click({ timeout: 5_000 })
          .then(() => true)
          .catch(() => false);
        if (!clicked) {
          const box = await tab.boundingBox().catch(() => null);
          if (box) {
            await page.mouse
              .click(box.x + box.width / 2, box.y + box.height / 2)
              .catch(() => undefined);
          }
        }
      }
      await page
        .waitForSelector("img.qr_code_img", {
          state: "visible",
          timeout: Math.min(QR_WAIT_MS, 15_000),
        })
        .catch(() => undefined);
      await page.waitForTimeout(800);
    } catch {
      // Fall back to full-page screenshots when the tab is unavailable.
    }
  }

  private async startLoginInternal(reset: boolean): Promise<QiniuPlaywrightStatus> {
    await this.closeLoginContext();
    if (this.syncInFlight) {
      await this.syncInFlight.catch(() => undefined);
    }

    this.loginState = "starting";
    this.loginMessage = "正在启动浏览器并加载七牛云登录页…";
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
      this.qiniuService.clearSnapshot();
    } else {
      const direct = await this.syncWithDirectCookie();
      if (direct?.status === "ok") {
        return this.getStatus();
      }
      this.loginState = "starting";
      this.loginMessage = "正在启动浏览器并加载七牛云登录页…";
      this.loginError = null;
      this.touch();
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
      await restoreAuthCookies(context, this.cookieJarPath, "qiniu.com");
      const page = await this.prepareSinglePage(context);
      page.setDefaultTimeout(15_000);

      await page.goto(QINIU_RESPACK_URL, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }
      await page.waitForTimeout(1_500);

      let loggedInAlready = false;
      try {
        if (isQiniuPortalReady(page.url())) {
          const result = await this.collectFromContext(context);
          loggedInAlready = result.ok;
          if (result.ok && result.snapshot) {
            await this.finishLogin(runId, result.snapshot);
            return this.getStatus();
          }
        }
      } catch {
        // Fall through to the QR login page.
      }
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }

      if (!loggedInAlready) {
        if (this.headless) {
          // The default Qiniu SSO tab is password login; switch to WeChat QR
          // automatically when running without a visible browser window.
          await this.activateWechatLogin(page);
        } else {
          await page.waitForTimeout(1_200);
        }
        for (const selector of QR_SELECTORS) {
          try {
            await page.waitForSelector(selector, {
              state: "visible",
              timeout: Math.min(QR_WAIT_MS, 10_000),
            });
            break;
          } catch {
            // Slow login page or different layout: still show a screenshot and poll.
          }
        }
      }
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }

      this.loginState = "waiting_login";
      this.loginMessage =
        "请使用微信扫描二维码登录七牛云（也可在有头浏览器窗口切换账号密码 / 短信验证码登录）；登录成功后会自动采集资源包与当月用量。";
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

  private async runLoginLoop(runId: number, page: Page): Promise<void> {
    const deadline = Date.now() + this.loginTimeoutMs;
    let nextScreenshotAt = Date.now() + SCREENSHOT_INTERVAL_MS;

    while (this.loginRunId === runId && Date.now() < deadline) {
      await sleep(LOGIN_POLL_MS);
      if (this.loginRunId !== runId) {
        return;
      }
      const context = this.loginContext;
      if (!context) {
        return;
      }

      if (isQiniuPortalReady(page.url())) {
        const result = await this.collectFromContext(context);
        if (this.loginRunId !== runId) {
          return;
        }
        if (result.ok && result.snapshot) {
          await this.finishLogin(runId, result.snapshot);
          return;
        }
        if (result.code === "AUTH_REQUIRED") {
          this.loginMessage =
            "已打开登录页，正在等待微信扫码登录；扫码确认后会自动跳转并采集资源包与当月用量…";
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
      this.loginError = "登录等待超时，请点击「刷新登录页」重新加载二维码。";
      this.screenshot = null;
      this.screenshotVersion = null;
      this.touch();
    }
  }

  private async finishLogin(runId: number, snapshot: QiniuSnapshot): Promise<void> {
    if (this.loginRunId !== runId) {
      return;
    }

    this.loginRunId += 1;
    this.loginMessage = "登录成功，正在采集七牛云资源包与当月用量…";
    this.touch();

    const context = this.loginContext;
    this.loginContext = null;
    let cookies: Awaited<ReturnType<typeof captureAuthCookies>> = [];
    if (context) {
      cookies = await captureAuthCookies(context, "qiniu.com").catch(() => []);
      await Promise.race([context.close().catch(() => undefined), sleep(5_000)]);
    }

    try {
      this.qiniuService.acceptSnapshot(snapshot);
      this.loggedIn = true;
      this.lastSyncAt = snapshot.fetchedAt;
      this.lastError = null;
      this.loginState = "authenticated";
      this.loginMessage = null;
      this.loginError = null;
      this.screenshot = null;
      this.screenshotVersion = null;
      if (cookies.length > 0) {
        await writePlaywrightCookieJar(this.cookieJarPath, cookies, "qiniu.com");
      }
      await this.writeMarker(this.lastSyncAt);
      this.touch();
    } catch (error) {
      this.loginState = "error";
      this.loginMessage = null;
      this.loginError = `登录成功但资源包解析失败：${
        error instanceof Error ? error.message : String(error)
      }`;
      this.touch();
    }
  }

  private async runSync(): Promise<QuotaEnvelope> {
    const epoch = this.credentialEpoch;
    this.syncing = true;
    this.touch();
    let context: BrowserContext | null = null;

    try {
      context = await this.launchPersistentContext("sync");
      this.syncContext = context;
      await restoreAuthCookies(context, this.cookieJarPath, "qiniu.com");
      const page = await this.prepareSinglePage(context);
      page.setDefaultTimeout(15_000);

      await page.route("**/*", (route) => {
        const type = route.request().resourceType();
        if (type === "image" || type === "font" || type === "media") {
          return route.abort();
        }
        return route.continue();
      });

      await page.goto(QINIU_RESPACK_URL, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      await page.waitForTimeout(1_200);

      if (epoch !== this.credentialEpoch) {
        return this.clearedEnvelope();
      }

      const result = await this.collectFromContext(context);
      if (epoch !== this.credentialEpoch) {
        return this.clearedEnvelope();
      }

      if (!result.ok || !result.snapshot) {
        const isAuth = result.code === "AUTH_REQUIRED";
        const message = isAuth
          ? "七牛云登录态已失效或尚未登录，请重新扫码登录。"
          : result.message || "七牛云资源包采集失败。";
        if (isAuth) {
          this.qiniuService.clearSnapshot();
          this.loggedIn = false;
          this.loginState = "expired";
          this.loginMessage = null;
          this.loginError = message;
          this.lastSyncAt = null;
          await this.clearMarker();
          await clearPlaywrightCookieJar(this.cookieJarPath);
        }
        this.lastError = message;
        this.touch();
        return this.errorEnvelope(
          isAuth ? "QINIU_AUTH_REQUIRED" : `QINIU_${result.code ?? "ERROR"}`,
          message,
        );
      }

      const envelope = this.qiniuService.acceptSnapshot(result.snapshot);
      this.loggedIn = true;
      this.lastSyncAt = result.snapshot.fetchedAt;
      this.lastError = null;
      if (this.loginState === "expired" || this.loginState === "error") {
        this.loginState = "idle";
        this.loginMessage = null;
        this.loginError = null;
      }
      const cookies = await captureAuthCookies(context, "qiniu.com").catch(() => []);
      if (cookies.length > 0) {
        await writePlaywrightCookieJar(this.cookieJarPath, cookies, "qiniu.com");
      }
      await this.writeMarker(this.lastSyncAt);
      this.touch();
      return envelope;
    } catch (error) {
      const message = this.describeError(error, false);
      this.lastError = message;
      this.touch();
      return this.errorEnvelope("QINIU_ERROR", message);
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
    const snapshot = this.qiniuService.peekSnapshot();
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
      ? `无法启动七牛云Playwright 登录流程：${firstLine}`
      : `七牛云采集失败：${firstLine}`;
  }
}

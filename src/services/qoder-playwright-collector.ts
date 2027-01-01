import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import type { QuotaEnvelope } from "../core/types.js";
import { QODER_DASHBOARD_URL } from "../providers/qoder/constants.js";
import {
  hasQoderCookie,
  looksLikeSetCookieHeader,
  parseQoderCookies,
  type QoderCookieSource,
} from "../providers/qoder/cookie.js";
import type { QoderDirectClient } from "../providers/qoder/client.js";
import {
  buildQoderCollectExpression,
  type QoderCollectResult,
} from "../providers/qoder/in-page.js";
import { normalizeQoderSnapshot } from "../providers/qoder/normalize.js";
import { chromiumMemoryArgs, type PlaywrightStatus } from "./playwright-collector.js";
import type { QoderService } from "./qoder-service.js";

export type QoderPlaywrightStatus = PlaywrightStatus;

export interface QoderPlaywrightController {
  getStatus(): QoderPlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<QoderPlaywrightStatus>;
  cancelLogin(): Promise<QoderPlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope>;
  startAutoSync(): void;
  close(): Promise<void>;
  clearCredentials?(): Promise<void>;
}

export interface QoderPlaywrightCollectorOptions {
  profileDir: string;
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollIntervalMs: number;
  loginTimeoutMs: number;
  qoderService: QoderService;
  cookieSource?: QoderCookieSource | undefined;
  directClient?: QoderDirectClient | undefined;
  now?: () => Date;
}

const LOGIN_POLL_MS = 2_000;
const SCREENSHOT_INTERVAL_MS = 8_000;
const QR_WAIT_MS = 20_000;
const QR_SELECTORS = [
  'iframe[src*="qrcode"]',
  'iframe[src*="qr-code"]',
  '[class*="qrcode"]',
  '[id*="qrcode"]',
  ".login-qr",
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isQoderHost(hostname: string): boolean {
  return hostname === "qoder.com.cn" || hostname === "www.qoder.com.cn" || hostname === "qoder.cn";
}

export class QoderPlaywrightCollector implements QoderPlaywrightController {
  private readonly profileDir: string;
  private readonly markerPath: string;
  private readonly headless: boolean;
  private readonly channel: string;
  private readonly executablePath: string | undefined;
  private readonly pollIntervalMs: number;
  private readonly loginTimeoutMs: number;
  private readonly qoderService: QoderService;
  private readonly cookieSource: QoderCookieSource | undefined;
  private readonly directClient: QoderDirectClient | undefined;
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
  private startInFlight: Promise<QoderPlaywrightStatus> | null = null;
  private syncInFlight: Promise<QuotaEnvelope> | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(options: QoderPlaywrightCollectorOptions) {
    this.profileDir = options.profileDir;
    this.markerPath = path.join(
      path.dirname(options.profileDir),
      "qoder-playwright-session.json",
    );
    this.headless = options.headless;
    this.channel = options.channel;
    this.executablePath = options.executablePath;
    this.pollIntervalMs = options.pollIntervalMs;
    this.loginTimeoutMs = options.loginTimeoutMs;
    this.qoderService = options.qoderService;
    this.cookieSource = options.cookieSource;
    this.directClient = options.directClient;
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
        // Marker is only for display; login is verified on the next sync.
      }
    }
  }

  getStatus(): QoderPlaywrightStatus {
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

  async startLogin(options: { reset?: boolean } = {}): Promise<QoderPlaywrightStatus> {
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

  async cancelLogin(): Promise<QoderPlaywrightStatus> {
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
      return this.errorEnvelope("QODER_LOGIN_PENDING", "正在启动 Qoder CN 登录，请稍候。");
    }
    if (this.loginState === "starting" || this.loginState === "waiting_login") {
      return this.errorEnvelope(
        "QODER_LOGIN_PENDING",
        "正在等待 Qoder CN 账号登录，请先完成登录。",
      );
    }
    if (this.directClient && this.cookieSource && !this.startInFlight) {
      const header = await this.cookieSource.getCookie().catch(() => null);
      if (header && hasQoderCookie(header)) {
        const direct = await this.syncWithDirectCookie();
        if (direct) {
          return direct;
        }
      }
    }
    if (!this.loggedIn) {
      return this.errorEnvelope(
        "QODER_NOT_LOGGED_IN",
        "Qoder CN 尚未登录，请先启动账号登录或配置 Cookie。",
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
    if (this.directClient && this.cookieSource) {
      void this.syncWithDirectCookie();
    } else if (this.loggedIn && existsSync(this.profileDir)) {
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

  /** Clears the browser session, marker, cached quota and in-memory login state. */
  async clearCredentials(): Promise<void> {
    this.credentialEpoch += 1;
    this.loginRunId += 1;
    this.loggedIn = false;
    this.loginState = "idle";
    this.loginMessage = null;
    this.loginError = null;
    this.lastError = null;
    this.lastSyncAt = null;
    this.screenshot = null;
    this.screenshotVersion = null;
    this.qoderService.clearSnapshot();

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
    this.qoderService.clearSnapshot();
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

  /** Direct HTTP sync using the saved browser Cookie, without launching Chrome. */
  async syncWithDirectCookie(): Promise<QuotaEnvelope | null> {
    if (!this.directClient) {
      return null;
    }
    const epoch = this.credentialEpoch;
    const envelope = await this.directClient.fetchSnapshot();
    if (epoch !== this.credentialEpoch) {
      return {
        status: "not_configured",
        snapshot: null,
        stale: false,
        cached: false,
        checkedAt: this.now().toISOString(),
        error: {
          code: "QODER_NOT_CONFIGURED",
          message: "凭据已清除，请重新登录或粘贴新的凭据。",
        },
      };
    }
    if (envelope.status === "ok" && envelope.snapshot?.provider === "qoder") {
      const snapshot = envelope.snapshot;
      this.qoderService.acceptSnapshot(snapshot);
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
    } else if (envelope.status === "auth_required") {
      const message =
        envelope.error?.message || "Qoder CN 登录态已失效，请重新登录或粘贴新的 Cookie。";
      this.qoderService.clearSnapshot();
      this.loggedIn = false;
      this.loginState = "expired";
      this.loginMessage = null;
      this.loginError = message;
      this.lastError = message;
      this.lastSyncAt = null;
      this.screenshot = null;
      this.screenshotVersion = null;
      await this.clearMarker();
      this.touch();
    }
    return envelope;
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
          ? { width: 1000, height: 720 }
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

  private async collectFromPage(page: Page): Promise<QoderCollectResult> {
    try {
      const result: unknown = await page.evaluate(buildQoderCollectExpression());
      if (result && typeof result === "object" && "ok" in result) {
        return result as QoderCollectResult;
      }
      return { ok: false, code: "UPSTREAM_ERROR", message: "Qoder CN 页面没有返回额度数据。" };
    } catch (error) {
      const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: `在 Qoder CN 页面内执行采集失败：${message ?? "未知错误"}`,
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
          buffer = await element.screenshot({ type: "png", timeout: 8_000 }).catch(() => null);
          if (buffer) {
            break;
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

  private async startLoginInternal(reset: boolean): Promise<QoderPlaywrightStatus> {
    await this.closeLoginContext();
    if (this.syncInFlight) {
      await this.syncInFlight.catch(() => undefined);
    }

    this.loginState = "starting";
    this.loginMessage = "正在启动浏览器并加载 Qoder CN 登录页…";
    this.loginError = null;
    this.lastError = null;
    this.screenshot = null;
    this.screenshotVersion = null;
    this.touch();

    if (reset) {
      await rm(this.profileDir, { recursive: true, force: true });
      await this.clearMarker();
      this.loggedIn = false;
      this.lastSyncAt = null;
    } else if (this.directClient) {
      const direct = await this.syncWithDirectCookie();
      if (direct?.status === "ok") {
        return this.getStatus();
      }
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
      const page = await this.prepareSinglePage(context);
      page.setDefaultTimeout(15_000);

      let importedCookie = false;
      let cookieHeader: string | null = null;
      try {
        cookieHeader = (await this.cookieSource?.getCookie()) ?? null;
        if (cookieHeader && hasQoderCookie(cookieHeader)) {
          await context.addCookies(parseQoderCookies(cookieHeader));
          importedCookie = true;
        }
      } catch {
        // Cookie import failures fall through to the normal login flow.
      }

      await page.goto(QODER_DASHBOARD_URL, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }
      await page.waitForTimeout(1_500);

      let loggedInAlready = false;
      let hostname = "";
      try {
        hostname = new URL(page.url()).hostname;
      } catch {
        hostname = "";
      }
      if (isQoderHost(hostname)) {
        const result = await this.collectFromPage(page);
        loggedInAlready = result.ok;
      }
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }

      if (!loggedInAlready && importedCookie) {
        await context.clearCookies();
        await page.reload({ waitUntil: "domcontentloaded", timeout: 45_000 });
        this.loginMessage =
          "导入的 Cookie 无效或已过期，请在登录页完成阿里云账号登录，或重新复制用量页 Cookie。";
        this.touch();
      } else if (!loggedInAlready && cookieHeader) {
        this.loginMessage = looksLikeSetCookieHeader(cookieHeader)
          ? "复制的是 Set-Cookie 响应头，不是 Request Headers 里的完整 Cookie；请重新复制 Cookie 请求头。"
          : "Cookie 未被识别为登录态，请在登录页完成阿里云账号登录。";
        this.touch();
      }

      if (!loggedInAlready) {
        await page.waitForTimeout(1_000);
        for (const selector of QR_SELECTORS) {
          try {
            await page.waitForSelector(selector, {
              state: "visible",
              timeout: Math.min(QR_WAIT_MS, 8_000),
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
        "请在登录页使用阿里云账号完成登录（账号密码或手机验证码）；登录成功后会自动采集 Credits 用量。";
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

      let hostname = "";
      let url = "";
      try {
        url = page.url();
        hostname = new URL(url).hostname;
      } catch {
        return;
      }

      if (isQoderHost(hostname) && !url.includes("/sso/login/")) {
        const result = await this.collectFromPage(page);
        if (this.loginRunId !== runId) {
          return;
        }
        if (result.ok) {
          await this.finishLogin(runId, result.payload);
          return;
        }
        if (result.code === "AUTH_REQUIRED") {
          this.loginMessage = "已打开登录页，正在等待完成阿里云账号登录…";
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
      this.loginError = "登录等待超时，请点击「刷新登录页」重新加载。";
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
    this.loginMessage = "登录成功，正在采集 Qoder CN 用量…";
    this.touch();

    const context = this.loginContext;
    this.loginContext = null;
    if (context) {
      await Promise.race([context.close().catch(() => undefined), sleep(5_000)]);
    }

    const fetchedAt = this.now();
    try {
      const snapshot = normalizeQoderSnapshot(payload, fetchedAt);
      this.qoderService.acceptSnapshot(snapshot);
      this.loggedIn = true;
      this.lastSyncAt = fetchedAt.toISOString();
      this.lastError = null;
      this.loginState = "authenticated";
      this.loginMessage = null;
      this.loginError = null;
      this.screenshot = null;
      this.screenshotVersion = null;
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
      const page = await this.prepareSinglePage(context);
      page.setDefaultTimeout(15_000);

      await page.route("**/*", (route) => {
        const type = route.request().resourceType();
        if (type === "image" || type === "font" || type === "media") {
          return route.abort();
        }
        return route.continue();
      });

      await page.goto(QODER_DASHBOARD_URL, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      await page.waitForTimeout(1_200);

      let hostname = "";
      try {
        hostname = new URL(page.url()).hostname;
      } catch {
        hostname = "";
      }

      let result: QoderCollectResult;
      if (!isQoderHost(hostname) || page.url().includes("/sso/login/")) {
        result = {
          ok: false,
          code: "AUTH_REQUIRED",
          message: "Qoder CN 尚未登录或登录态已失效，请重新登录。",
        };
      } else {
        result = await this.collectFromPage(page);
      }

      const fetchedAt = this.now();
      if (!result.ok) {
        const isAuth = result.code === "AUTH_REQUIRED";
        const message = isAuth
          ? "Qoder CN 登录态已失效或尚未登录，请重新登录。"
          : result.message;
        if (isAuth) {
          this.loggedIn = false;
          this.loginState = "expired";
          this.loginMessage = null;
          this.loginError = message;
          await this.clearMarker();
        }
        this.lastError = message;
        this.touch();
        return this.errorEnvelope(
          isAuth ? "QODER_AUTH_REQUIRED" : `QODER_${result.code}`,
          message,
        );
      }

      const snapshot = normalizeQoderSnapshot(result.payload, fetchedAt);
      const envelope = this.qoderService.acceptSnapshot(snapshot);
      this.loggedIn = true;
      this.lastSyncAt = fetchedAt.toISOString();
      this.lastError = null;
      if (this.loginState === "expired" || this.loginState === "error") {
        this.loginState = "idle";
        this.loginMessage = null;
        this.loginError = null;
      }
      await this.writeMarker(this.lastSyncAt);
      this.touch();
      return envelope;
    } catch (error) {
      const message = this.describeError(error, false);
      this.lastError = message;
      this.touch();
      return this.errorEnvelope("QODER_ERROR", message);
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
    const snapshot = this.qoderService.peekSnapshot();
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
      ? `无法启动 Qoder CN Playwright 登录流程：${firstLine}`
      : `Qoder CN 采集失败：${firstLine}`;
  }
}

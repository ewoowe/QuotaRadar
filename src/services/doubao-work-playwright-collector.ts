import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { cp, mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import type { QuotaEnvelope } from "../core/types.js";
import { DOUBAO_WORK_QUOTA_PAGE_URL } from "../providers/doubao-work/constants.js";
import {
  hasDoubaoSessionCookie,
  looksLikeSetCookieHeader,
  parseDoubaoCookies,
  type DoubaoWorkCookieSource,
} from "../providers/doubao-work/cookie.js";
import type { DoubaoWorkDirectClient } from "../providers/doubao-work/client.js";
import {
  buildDoubaoWorkCollectExpression,
  type DoubaoWorkCollectResult,
} from "../providers/doubao-work/in-page.js";
import { normalizeDoubaoWorkSnapshot } from "../providers/doubao-work/normalize.js";
import { chromiumMemoryArgs, type PlaywrightStatus } from "./playwright-collector.js";
import type { DoubaoWorkService } from "./doubao-work-service.js";

export type DoubaoWorkPlaywrightStatus = PlaywrightStatus;

export interface DoubaoWorkPlaywrightController {
  getStatus(): DoubaoWorkPlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<DoubaoWorkPlaywrightStatus>;
  cancelLogin(): Promise<DoubaoWorkPlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope>;
  startAutoSync(): void;
  close(): Promise<void>;
  clearCredentials?(): Promise<void>;
}

export interface DoubaoWorkPlaywrightCollectorOptions {
  profileDir: string;
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollIntervalMs: number;
  loginTimeoutMs: number;
  doubaoWorkService: DoubaoWorkService;
  cookieSource?: DoubaoWorkCookieSource | undefined;
  directClient?: DoubaoWorkDirectClient | undefined;
  /**
   * Optional existing browser profile directory (for example the Trae profile)
   * whose Doubao SSO cookies can be reused once when the Doubao Work profile
   * has no login session yet.
   */
  fallbackProfileDir?: string | undefined;
  now?: () => Date;
}

const DOUBAO_WORK_QR_SELECTOR = '[data-testid="qrcode_image"], [class*="qrcode"]';
const DOUBAO_WORK_QR_PRIMARY_SELECTOR = '[data-testid="qrcode_image"]';
// Passport returns these transient codes right after the phone confirms login;
// treating them as a QR failure would discard a still-valid confirmation token.
const DOUBAO_WORK_TRANSIENT_QR_CODES = new Set([7, 2156, 2157, 2046]);
const DOUBAO_WORK_LOGIN_WAITING_MESSAGE =
  "请使用豆包 / 飞书 App 扫描二维码登录豆包工作；登录成功后会自动采集可用点数与套餐额度。";
const DOUBAO_WORK_LOGIN_SCANNED_MESSAGE =
  "已扫描二维码，请在手机上确认登录；若二维码超时失效会自动刷新。";
const DOUBAO_WORK_LOGIN_REFRESHING_MESSAGE = "二维码已失效，正在自动刷新二维码，请稍候…";
const DOUBAO_WORK_LOGIN_REFRESHED_MESSAGE =
  "二维码已自动刷新，请重新扫描最新二维码并尽快在手机上确认。";
const SYNC_PAGE_SETTLE_MS = 1_200;

type LoginQrState = "none" | "new" | "scanned" | "expired";

interface LoginPageSnapshot {
  state: LoginQrState;
  signature: string;
}

/**
 * Runs in the page as plain JavaScript to read the Passport QR login widget
 * state without relying on hashed CSS module class names. The widget shows
 * "扫码成功 / 请在手机上确认" after a scan and "二维码失效 / 点击刷新" (or
 * "二维码获取失败") when the token expired; once scanned, Passport stops
 * auto-refreshing on expiry, so the collector has to handle that state itself.
 */
const LOGIN_STATE_EXPRESSION = String.raw`(function () {
  var qr = document.querySelector('[data-testid="qrcode_image"]');
  var svg = qr ? qr.querySelector("svg") : null;
  var scope = qr;
  for (var i = 0; i < 2 && scope && scope.parentElement; i++) {
    scope = scope.parentElement;
  }
  var text = (scope && scope.innerText) || "";
  var bodyText = document.body ? document.body.innerText || "" : "";
  var combined = text + "\n" + bodyText;
  var visible = false;
  if (qr) {
    var rect = qr.getBoundingClientRect();
    visible = rect.width > 0 && rect.height > 0;
  }
  var state = "none";
  if (/二维码失效|二维码已失效|点击刷新|二维码获取失败/.test(combined)) {
    state = "expired";
  } else if (/扫码成功|请在手机上确认/.test(combined)) {
    state = "scanned";
  } else if (svg && visible) {
    state = "new";
  }
  var signature = "";
  if (svg && state === "new") {
    var html = svg.outerHTML;
    var hash = 2166136261;
    for (var j = 0; j < html.length; j++) {
      hash ^= html.charCodeAt(j);
      hash = Math.imul(hash, 16777619);
    }
    signature = (hash >>> 0).toString(16) + ":" + html.length;
  }
  return { state: state, signature: signature };
})()`;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class DoubaoWorkPlaywrightCollector implements DoubaoWorkPlaywrightController {
  private readonly profileDir: string;
  private readonly markerPath: string;
  private readonly debugLogPath: string;
  private readonly headless: boolean;
  private readonly channel: string;
  private readonly executablePath: string | undefined;
  private readonly pollIntervalMs: number;
  private readonly loginTimeoutMs: number;
  private readonly doubaoWorkService: DoubaoWorkService;
  private readonly cookieSource: DoubaoWorkCookieSource | undefined;
  private readonly directClient: DoubaoWorkDirectClient | undefined;
  private readonly fallbackProfileDir: string | undefined;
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
  private qrConnectConfirmed = false;
  private qrConnectError: string | null = null;

  private screenshot: Buffer | null = null;
  private screenshotVersion: number | null = null;
  private screenshotCounter = 0;

  private loginContext: BrowserContext | null = null;
  private loginRunId = 0;
  private syncContext: BrowserContext | null = null;
  private startInFlight: Promise<DoubaoWorkPlaywrightStatus> | null = null;
  private syncInFlight: Promise<QuotaEnvelope> | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(options: DoubaoWorkPlaywrightCollectorOptions) {
    this.profileDir = options.profileDir;
    this.markerPath = path.join(
      path.dirname(options.profileDir),
      "doubao-work-playwright-session.json",
    );
    this.debugLogPath = path.join(
      path.dirname(options.profileDir),
      "doubao-work-login-debug.log",
    );
    this.headless = options.headless;
    this.channel = options.channel;
    this.executablePath = options.executablePath;
    this.pollIntervalMs = options.pollIntervalMs;
    this.loginTimeoutMs = options.loginTimeoutMs;
    this.doubaoWorkService = options.doubaoWorkService;
    this.cookieSource = options.cookieSource;
    this.directClient = options.directClient;
    this.fallbackProfileDir = options.fallbackProfileDir;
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

  getStatus(): DoubaoWorkPlaywrightStatus {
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

  async startLogin(options: { reset?: boolean } = {}): Promise<DoubaoWorkPlaywrightStatus> {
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

  async cancelLogin(): Promise<DoubaoWorkPlaywrightStatus> {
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
        "DOUBAO_WORK_LOGIN_PENDING",
        "正在启动豆包工作登录，请稍候。",
      );
    }
    if (this.loginState === "starting" || this.loginState === "waiting_login") {
      return this.errorEnvelope(
        "DOUBAO_WORK_LOGIN_PENDING",
        "正在等待豆包工作扫码登录，请先完成登录。",
      );
    }
    if (this.directClient && this.cookieSource && !this.startInFlight) {
      const header = await this.cookieSource.getCookie().catch(() => null);
      if (header && hasDoubaoSessionCookie(header)) {
        const direct = await this.syncWithDirectCookie();
        if (direct) {
          return direct;
        }
      }
    }
    if (!this.loggedIn) {
      return this.errorEnvelope(
        "DOUBAO_WORK_NOT_LOGGED_IN",
        "豆包工作尚未登录，请先在豆包工作标签页扫码登录。",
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

  /** Clears this platform's browser session, marker, cached quota and login state. */
  async clearCredentials(): Promise<void> {
    this.credentialEpoch += 1;
    this.loginRunId += 1;
    this.loggedIn = false;
    this.loginState = "idle";
    this.loginMessage = null;
    this.loginError = null;
    this.lastError = null;
    this.lastSyncAt = null;
    this.qrConnectConfirmed = false;
    this.qrConnectError = null;
    this.screenshot = null;
    this.screenshotVersion = null;
    this.doubaoWorkService.clearSnapshot();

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
    this.doubaoWorkService.clearSnapshot();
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

  /** Redacted login diagnostics (never writes cookies, tokens or QR images). */
  private appendLoginDebug(
    event: string,
    details: Record<string, unknown> = {},
    reset = false,
  ): void {
    try {
      const line = `${JSON.stringify({ at: new Date().toISOString(), event, ...details })}\n`;
      if (reset) {
        writeFileSync(this.debugLogPath, line, "utf8");
      } else {
        appendFileSync(this.debugLogPath, line, "utf8");
      }
    } catch {
      // Diagnostics must never break login.
    }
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
          code: "DOUBAO_WORK_NOT_CONFIGURED",
          message: "凭据已清除，请重新登录或粘贴新的凭据。",
        },
      };
    }
    if (envelope.status === "ok" && envelope.snapshot?.provider === "doubao-work") {
      const snapshot = envelope.snapshot;
      this.doubaoWorkService.acceptSnapshot(snapshot);
      this.loggedIn = true;
      this.loginState = "authenticated";
      this.loginMessage = null;
      this.loginError = null;
      this.lastError = null;
      this.lastSyncAt = snapshot.fetchedAt;
      this.screenshot = null;
      this.screenshotVersion = null;
      await this.writeMarker(this.lastSyncAt);
      this.appendLoginDebug("direct_cookie_sync", {
        ok: true,
        remaining: snapshot.bucket.remaining,
      });
      this.touch();
    } else if (envelope.status === "auth_required") {
      const message =
        envelope.error?.message || "豆包工作登录态已失效，请重新登录或粘贴新的 Cookie。";
      this.doubaoWorkService.clearSnapshot();
      this.loggedIn = false;
      this.loginState = "expired";
      this.loginMessage = null;
      this.loginError = message;
      this.lastError = message;
      this.lastSyncAt = null;
      this.screenshot = null;
      this.screenshotVersion = null;
      await this.clearMarker();
      this.appendLoginDebug("direct_cookie_sync", {
        ok: false,
        status: envelope.status,
        error: envelope.error?.code,
        message: envelope.error?.message,
      });
      this.touch();
    } else {
      this.appendLoginDebug("direct_cookie_sync", {
        ok: false,
        status: envelope.status,
        error: envelope.error?.code,
        message: envelope.error?.message,
      });
    }
    return envelope;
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
          ? { width: 1000, height: 720 }
          : { width: 480, height: 320 },
      locale: "zh-CN",
      args: chromiumMemoryArgs(),
    };
    if (mode === "login") {
      // Higher pixel density keeps the 162px QR code crisp when displayed.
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

  private async collectFromPage(page: Page): Promise<DoubaoWorkCollectResult> {
    try {
      const result: unknown = await page.evaluate(buildDoubaoWorkCollectExpression());
      if (result && typeof result === "object" && "ok" in result) {
        return result as DoubaoWorkCollectResult;
      }
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: "豆包工作页面没有返回额度数据。",
      };
    } catch (error) {
      const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: `在豆包工作页面内执行采集失败：${message ?? "未知错误"}`,
      };
    }
  }

  private async startLoginInternal(reset: boolean): Promise<DoubaoWorkPlaywrightStatus> {
    await this.closeLoginContext();
    if (this.syncInFlight) {
      await this.syncInFlight.catch(() => undefined);
    }

    this.loginState = "starting";
    this.loginMessage = "正在启动浏览器并加载豆包工作登录页…";
    this.loginError = null;
    this.lastError = null;
    this.screenshot = null;
    this.screenshotVersion = null;
    this.appendLoginDebug(
      "login_start",
      { reset, headless: this.headless, fallbackSeed: !reset && Boolean(this.fallbackProfileDir) },
      true,
    );
    if (!reset && this.directClient) {
      const direct = await this.syncWithDirectCookie();
      if (direct?.status === "ok") {
        return this.getStatus();
      }
    }
    this.touch();

    if (reset) {
      await rm(this.profileDir, { recursive: true, force: true });
      await this.clearMarker();
      this.loggedIn = false;
      this.lastSyncAt = null;
    } else {
      await this.seedProfileFromFallback();
    }
    this.qrConnectConfirmed = false;
    this.qrConnectError = null;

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
      this.attachQrResponseListener(page, runId);
      await this.installQrConnectGuard(page, runId);

      let importedCookie = false;
      let cookieHeader: string | null = null;
      try {
        cookieHeader = (await this.cookieSource?.getCookie()) ?? null;
        if (cookieHeader && hasDoubaoSessionCookie(cookieHeader)) {
          const pairs = parseDoubaoCookies(cookieHeader);
          await context.addCookies(pairs);
          importedCookie = true;
          this.appendLoginDebug("cookie_imported", {
            count: pairs.length,
            source: this.cookieSource?.describe(),
          });
        } else if (cookieHeader) {
          this.appendLoginDebug("cookie_missing_session", {
            count: parseDoubaoCookies(cookieHeader).length,
            looksLikeSetCookie: looksLikeSetCookieHeader(cookieHeader),
            source: this.cookieSource?.describe(),
          });
        }
      } catch (error) {
        this.appendLoginDebug("cookie_import_error", {
          error: error instanceof Error ? error.message : String(error),
        });
      }

      await page.goto(DOUBAO_WORK_QUOTA_PAGE_URL, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }
      this.appendLoginDebug("page_loaded", {
        url: page.url(),
        title: await page.title().catch(() => null),
      });

      await page.waitForTimeout(1_500);
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }

      let existing: DoubaoWorkCollectResult = {
        ok: false,
        code: "AUTH_REQUIRED",
        message: "尚未登录。",
      };
      if (new URL(page.url()).hostname === "www.doubao.com") {
        existing = await this.collectFromPage(page);
      }
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }
      if (existing.ok) {
        await this.finishLogin(runId, existing.payload);
        return this.getStatus();
      }

      if (importedCookie) {
        await context.clearCookies();
        await page.reload({ waitUntil: "domcontentloaded", timeout: 45_000 });
        this.appendLoginDebug("cookie_import_rejected", {});
        this.loginMessage =
          "导入的 Cookie 无效或已过期，已回退到扫码登录；请重新复制豆包网页 Cookie 到 .secrets/doubao-work.cookie。";
        this.touch();
      } else if (cookieHeader) {
        this.loginMessage = looksLikeSetCookieHeader(cookieHeader)
          ? "复制的是 Set-Cookie 响应头（如 msToken），不是 Request Headers 里的完整 Cookie；请重新复制包含 sessionid / sid_tt 的 Cookie 请求头。"
          : "Cookie 中缺少登录态（sessionid / sid_tt），请从 www.doubao.com 返回 200 的请求重新复制完整 Cookie。";
        this.touch();
      } else if ((await this.sessionCookieSignature(context)) === "") {
        // Error 2156 advises clearing cache/cookies; stale csrf and device cookies
        // from a previous failed login can prevent the phone confirmation from
        // binding, so start the QR flow with a clean cookie jar when no session exists.
        await context.clearCookies();
        await page.reload({ waitUntil: "domcontentloaded", timeout: 45_000 });
        this.appendLoginDebug("cookies_reset_before_qr", {});
      }

      try {
        await page.waitForSelector(DOUBAO_WORK_QR_SELECTOR, {
          state: "visible",
          timeout: 22_000,
        });
      } catch {
        // Slow login page: still capture a screenshot and keep polling.
      }
      await page.waitForTimeout(800);
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }

      this.loginState = "waiting_login";
      if (!this.loginMessage || !/Cookie/i.test(this.loginMessage)) {
        this.loginMessage = DOUBAO_WORK_LOGIN_WAITING_MESSAGE;
      }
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

  private async seedProfileFromFallback(): Promise<void> {
    const fallback = this.fallbackProfileDir;
    if (!fallback || fallback === this.profileDir) {
      return;
    }
    if (existsSync(this.markerPath)) {
      return;
    }
    if (!existsSync(fallback)) {
      return;
    }
    // Never copy a profile Chromium is currently using.
    for (const name of ["SingletonLock", "SingletonCookie", "SingletonSocket"]) {
      if (existsSync(path.join(fallback, name))) {
        return;
      }
    }
    const tempDir = `${this.profileDir}.seed-${Date.now()}`;
    try {
      await rm(tempDir, { recursive: true, force: true });
      await cp(fallback, tempDir, {
        recursive: true,
        force: true,
        errorOnExist: false,
        filter: (source) => {
          const base = path.basename(source);
          return (
            !base.startsWith("Singleton") &&
            base !== "DevToolsActivePort" &&
            base !== "lockfile"
          );
        },
      });
      await rm(this.profileDir, { recursive: true, force: true });
      await mkdir(path.dirname(this.profileDir), { recursive: true });
      await rename(tempDir, this.profileDir);
    } catch {
      await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private async installQrConnectGuard(page: Page, runId: number): Promise<void> {
    // Passport treats 2156/2157 ("服务繁忙") and 2046 ("账号安全验证") as fatal
    // business errors and hides the QR code. They are actually transient states
    // right after phone confirmation; masking them as "scanned" keeps the same
    // token alive until the server returns "confirmed" or a real expiry.
    let rateLimitedUntil = 0;
    let cachedHeaders: Record<string, string> = {};
    let cachedBody: string | null = null;
    await page.route("**/passport/web/check_qrconnect/**", async (route) => {
      if (Date.now() < rateLimitedUntil && cachedBody) {
        await route.fulfill({
          status: 200,
          headers: cachedHeaders,
          body: cachedBody,
        });
        return;
      }
      const response = await route.fetch();
      const text = await response.text();
      let json: Record<string, unknown> | null = null;
      try {
        json = JSON.parse(text) as Record<string, unknown>;
      } catch {
        json = null;
      }
      const data =
        json && json.data && typeof json.data === "object"
          ? (json.data as Record<string, unknown>)
          : null;
      const code =
        typeof data?.error_code === "number"
          ? data.error_code
          : typeof json?.error_code === "number"
            ? json.error_code
            : null;
      if (code !== null && DOUBAO_WORK_TRANSIENT_QR_CODES.has(code)) {
        if (this.loginRunId === runId) {
          this.appendLoginDebug("qrconnect_transient", {
            code,
            description: data?.description,
            status: data?.status,
            message: json?.message,
          });
          this.qrConnectError = null;
          const rateLimited =
            code === 7 ||
            /访问太频繁|too frequent/i.test(
              String(data?.description ?? json?.message ?? ""),
            );
          this.loginMessage = rateLimited
            ? "豆包登录接口提示访问太频繁（7），已暂停轮询 5 秒并保留当前二维码，请稍候…"
            : code === 2046
              ? "豆包要求账号安全验证（2046），请在手机抖音 App 按提示完成验证，当前二维码继续等待…"
              : "手机已确认但豆包返回 2156/2157（服务繁忙），请保留当前二维码，改用已登录的抖音 App 扫码验证（豆包账号通用）…";
          this.touch();
        }
        const headers: Record<string, string> = {};
        for (const [name, value] of Object.entries(response.headers())) {
          if (name === "content-encoding" || name === "content-length") {
            continue;
          }
          headers[name] = value;
        }
        cachedHeaders = headers;
        cachedBody = JSON.stringify({
          ...(json ?? {}),
          message: "success",
          data: {
            ...(data ?? {}),
            status: "scanned",
            error_code: 0,
            description: "",
            captcha: "",
            desc_url: "",
            extra: "",
          },
        });
        if (this.loginRunId === runId && code === 7) {
          rateLimitedUntil = Date.now() + 5_000;
        }
        await route.fulfill({
          status: response.status(),
          headers,
          body: cachedBody,
        });
        return;
      }
      await route.fulfill({ response });
    });
  }

  private attachQrResponseListener(page: Page, runId: number): void {
    page.on("response", (response) => {
      const url = response.url();
      if (this.loginRunId !== runId) {
        return;
      }
      if (url.includes("/passport/web/get_qrcode")) {
        void response
          .json()
          .then((json: unknown) => {
            if (this.loginRunId !== runId) {
              return;
            }
            const root =
              json && typeof json === "object" ? (json as Record<string, unknown>) : null;
            const data =
              root && root.data && typeof root.data === "object"
                ? (root.data as Record<string, unknown>)
                : null;
            const details: Record<string, unknown> = {
              http_status: response.status(),
              code: root?.code,
              msg: root?.msg ?? root?.message,
            };
            if (data) {
              details.error_code = data.error_code;
              details.web_name = data.web_name;
              details.app_name = data.app_name;
              details.expire_time = data.expire_time;
              details.is_frontier = data.is_frontier;
              details.captcha = data.captcha;
              details.description = data.description;
              details.copywriting = data.copywriting;
              details.has_qrcode = typeof data.qrcode === "string";
              details.qrcode_len =
                typeof data.qrcode === "string" ? data.qrcode.length : 0;
              details.token_len =
                typeof data.token === "string" ? data.token.length : 0;
              if (typeof data.qrcode_index_url === "string") {
                try {
                  const parsed = new URL(data.qrcode_index_url);
                  const params: Record<string, unknown> = {};
                  for (const [key, value] of parsed.searchParams) {
                    params[key] = key === "token" ? `<len:${value.length}>` : value;
                  }
                  details.qrcode_url = `${parsed.origin}${parsed.pathname}`;
                  details.qrcode_params = params;
                } catch {
                  // Ignore malformed URL in diagnostics.
                }
              }
            }
            this.appendLoginDebug("qrcode_issued", details);

            // Passport's get_qrcode response carries the authoritative app hint
            // when Doubao requires identity verification (often 抖音 APP).
            if (
              typeof data?.copywriting === "string" &&
              data.copywriting.includes("抖音 APP") &&
              this.loginRunId === runId &&
              this.loginState === "waiting_login"
            ) {
              this.loginMessage =
                "如页面提示身份验证，请使用已登录的抖音 App 扫描二维码并确认（豆包账号通用）。";
              this.touch();
            }

            // React renders the freshly issued QR shortly after the response; refresh
            // the dashboard screenshot immediately instead of waiting for a slow poll.
            setTimeout(() => {
              if (this.loginRunId !== runId) {
                return;
              }
              void this.captureScreenshot(page, runId).catch(() => undefined);
            }, 700);
          })
          .catch(() => undefined);
        return;
      }
      if (url.includes("/passport/web/check_qrconnect")) {
        void response
          .json()
          .then((json: unknown) => {
            if (this.loginRunId !== runId) {
              return;
            }
            const root =
              json && typeof json === "object" ? (json as Record<string, unknown>) : null;
            const data =
              root && root.data && typeof root.data === "object"
                ? (root.data as Record<string, unknown>)
                : null;
            const userData =
              data?.user_data && typeof data.user_data === "object"
                ? (data.user_data as Record<string, unknown>)
                : null;
            const details: Record<string, unknown> = {
              http_status: response.status(),
              code: root?.code,
              msg: root?.msg,
              message: root?.message,
              status: data?.status,
              error_code: data?.error_code,
              description: data?.description,
              desc_url: data?.desc_url,
              extra: data?.extra,
              captcha: data?.captcha,
              scan_app_id: data?.scan_app_id,
              expire_time: data?.expire_time,
              has_user_data: Boolean(data?.user_data),
            };
            if (userData) {
              details.user_data_keys = Object.keys(userData);
            }
            this.appendLoginDebug("qrconnect_response", details);

            if (data?.status === "confirmed") {
              if (!this.qrConnectConfirmed) {
                this.qrConnectConfirmed = true;
                this.loginMessage = "手机已确认登录，正在完成登录并读取豆包工作点数…";
                this.touch();
              }
              return;
            }
            const code =
              typeof root?.code === "number" && root.code !== 0
                ? root.code
                : typeof data?.error_code === "number" && data.error_code !== 0
                  ? data.error_code
                  : null;
            if (code !== null) {
              const msg =
                typeof root?.msg === "string" && root.msg
                  ? root.msg
                  : typeof root?.message === "string" && root.message
                    ? root.message
                    : `错误码 ${code}`;
              this.qrConnectError = msg;
            }
          })
          .catch(() => undefined);
      }
    });
  }

  private async sessionCookieSignature(context: BrowserContext): Promise<string> {
    try {
      const cookies = await context.cookies("https://www.doubao.com");
      const session = cookies.filter(
        (cookie) =>
          cookie.name === "sessionid" ||
          cookie.name === "sessionid_ss" ||
          cookie.name === "sid_tt" ||
          cookie.name === "sid_guard",
      );
      if (session.length === 0) {
        return "";
      }
      return session.map((cookie) => `${cookie.name}=${cookie.value}`).join(";");
    } catch {
      return "";
    }
  }

  private async readLoginState(page: Page): Promise<LoginPageSnapshot> {
    try {
      const result: unknown = await page.evaluate(LOGIN_STATE_EXPRESSION);
      if (result && typeof result === "object") {
        const record = result as { state?: unknown; signature?: unknown };
        const state: LoginQrState =
          record.state === "new" ||
          record.state === "scanned" ||
          record.state === "expired" ||
          record.state === "none"
            ? record.state
            : "none";
        const signature =
          typeof record.signature === "string" ? record.signature : "";
        return { state, signature };
      }
      return { state: "none", signature: "" };
    } catch {
      return { state: "none", signature: "" };
    }
  }

  private updateScreenshot(buffer: Buffer, runId: number): void {
    if (this.loginRunId !== runId) {
      return;
    }
    if (!this.screenshot || !this.screenshot.equals(buffer)) {
      this.screenshot = buffer;
      this.screenshotCounter += 1;
      this.screenshotVersion = this.screenshotCounter;
    }
    this.touch();
  }

  private async captureScreenshot(
    page: Page,
    runId: number,
    knownState?: LoginQrState,
  ): Promise<void> {
    if (this.loginRunId !== runId) {
      return;
    }
    try {
      const state = knownState ?? (await this.readLoginState(page)).state;
      if (state === "expired" || state === "none") {
        return;
      }
      const primary = page.locator(DOUBAO_WORK_QR_PRIMARY_SELECTOR).first();
      const qr =
        (await primary.count()) > 0
          ? primary
          : page.locator(DOUBAO_WORK_QR_SELECTOR).first();
      if (
        (await qr.count()) === 0 ||
        !(await qr.isVisible().catch(() => false))
      ) {
        return;
      }
      const box = await qr.boundingBox().catch(() => null);
      if (!box || box.width < 60 || box.height < 60) {
        return;
      }
      const pad = Math.max(12, Math.round(Math.min(box.width, box.height) * 0.12));
      const x = Math.max(0, Math.round(box.x - pad));
      const y = Math.max(0, Math.round(box.y - pad));
      const buffer = await page.screenshot({
        type: "png",
        timeout: 8_000,
        clip: {
          x,
          y,
          width: Math.round(box.width + pad * 2),
          height: Math.round(box.height + pad * 2),
        },
      });
      this.updateScreenshot(buffer, runId);
    } catch {
      // A screenshot failure should never abort login polling.
    }
  }

  private async refreshLoginQr(page: Page): Promise<boolean> {
    // The Passport widget renders a clickable cover over the QR code when the
    // token expired; clicking it fetches a new QR and resets its refresh count.
    try {
      const primary = page.locator(DOUBAO_WORK_QR_PRIMARY_SELECTOR).first();
      const qr =
        (await primary.count()) > 0
          ? primary
          : page.locator(DOUBAO_WORK_QR_SELECTOR).first();
      const box = await qr.boundingBox().catch(() => null);
      if (box && box.width > 0 && box.height > 0) {
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForTimeout(700);
        const state = await this.readLoginState(page);
        this.appendLoginDebug("qr_refresh", { method: "cover_click", state: state.state });
        if (state.state === "new" || state.state === "scanned") {
          return true;
        }
      }
    } catch {
      // Fall through to a full reload below.
    }

    try {
      await page.goto(DOUBAO_WORK_QUOTA_PAGE_URL, {
        waitUntil: "domcontentloaded",
        timeout: 30_000,
      });
      await page.waitForTimeout(1_200);
      try {
        await page.waitForSelector(DOUBAO_WORK_QR_SELECTOR, {
          state: "visible",
          timeout: 12_000,
        });
      } catch {
        // The polling loop will retry if the QR is still missing.
      }
      const state = await this.readLoginState(page);
      this.appendLoginDebug("qr_refresh", { method: "reload", state: state.state });
      return state.state === "new" || state.state === "scanned";
    } catch (error) {
      this.appendLoginDebug("qr_refresh", {
        method: "reload",
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  private async runLoginLoop(runId: number, page: Page): Promise<void> {
    const deadline = Date.now() + this.loginTimeoutMs;
    const collectFailure: { current: DoubaoWorkCollectResult | null } = {
      current: null,
    };
    let lastState: LoginQrState = "none";
    let lastSignature = "";
    let lastRefreshAt = 0;
    let refreshing = false;
    let scannedSince = 0;
    let lastCollectAttemptAt = 0;
    let cookieChangeLogged = false;
    let initialCookieSignature = "";
    try {
      initialCookieSignature = await this.sessionCookieSignature(page.context());
    } catch {
      initialCookieSignature = "";
    }

    const tryCollect = async (): Promise<boolean> => {
      lastCollectAttemptAt = Date.now();
      try {
        const host = new URL(page.url()).hostname;
        if (host !== "www.doubao.com") {
          await page.goto(DOUBAO_WORK_QUOTA_PAGE_URL, {
            waitUntil: "domcontentloaded",
            timeout: 45_000,
          });
          await page.waitForTimeout(1_200);
          this.appendLoginDebug("navigate_to_quota", { url: page.url() });
        }
      } catch {
        // Let collectFromPage report the navigation failure if the page is busy.
      }
      const result = await this.collectFromPage(page);
      if (this.loginRunId !== runId) {
        return true;
      }
      if (result.ok) {
        this.appendLoginDebug("collect_result", { ok: true });
        await this.finishLogin(runId, result.payload);
        return true;
      }
      this.appendLoginDebug("collect_result", {
        ok: false,
        code: result.code,
        message: result.message,
      });
      if (result.code !== "AUTH_REQUIRED") {
        // Navigation after QR confirmation can transiently interrupt page
        // evaluation; keep waiting instead of surfacing a spurious error.
        collectFailure.current = result;
      } else {
        collectFailure.current = null;
      }
      return false;
    };

    while (this.loginRunId === runId && Date.now() < deadline) {
      await sleep(1_200);
      if (this.loginRunId !== runId) {
        return;
      }

      // Avoid sending unauthenticated API requests while the QR is waiting:
      // only query the quota endpoint once the browser has a new session cookie
      // or the QR endpoint reported that the phone confirmed the login.
      const currentCookieSignature = await this.sessionCookieSignature(page.context());
      const cookieChanged =
        currentCookieSignature !== "" &&
        currentCookieSignature !== initialCookieSignature;
      if (cookieChanged && !cookieChangeLogged) {
        cookieChangeLogged = true;
        this.appendLoginDebug("session_cookie_changed", {
          cookie_names: (await page.context().cookies("https://www.doubao.com"))
            .filter((cookie) =>
              ["sessionid", "sessionid_ss", "sid_tt", "sid_guard"].includes(cookie.name),
            )
            .map((cookie) => cookie.name),
        });
      }
      if (
        (cookieChanged || this.qrConnectConfirmed) &&
        Date.now() - lastCollectAttemptAt >= 2_000
      ) {
        if (await tryCollect()) {
          return;
        }
      }

      const snapshot = await this.readLoginState(page);
      if (this.loginRunId !== runId) {
        return;
      }
      if (snapshot.state !== lastState) {
        this.appendLoginDebug("qr_state", {
          state: snapshot.state,
          signature_changed: snapshot.signature !== lastSignature,
        });
      }

      // A confirmed login reloads the page and removes the QR widget; try
      // collecting once on that transition as a fallback.
      if (
        (lastState === "scanned" || this.qrConnectConfirmed) &&
        snapshot.state === "none" &&
        Date.now() - lastCollectAttemptAt >= 1_000
      ) {
        if (await tryCollect()) {
          return;
        }
      }

      if (snapshot.state === "expired") {
        if (!refreshing && Date.now() - lastRefreshAt >= 3_000) {
          refreshing = true;
          lastRefreshAt = Date.now();
          scannedSince = 0;
          this.qrConnectConfirmed = false;
          this.qrConnectError = null;
          this.loginMessage = DOUBAO_WORK_LOGIN_REFRESHING_MESSAGE;
          this.loginError = null;
          this.touch();

          await this.refreshLoginQr(page);
          if (this.loginRunId !== runId) {
            return;
          }
          refreshing = false;

          const refreshed = await this.readLoginState(page);
          if (this.loginRunId !== runId) {
            return;
          }
          if (refreshed.state === "new" || refreshed.state === "scanned") {
            lastSignature = refreshed.signature;
            await this.captureScreenshot(page, runId, refreshed.state);
            this.loginMessage = DOUBAO_WORK_LOGIN_REFRESHED_MESSAGE;
            this.touch();
          }
          lastState = refreshed.state;
          continue;
        }
      } else if (snapshot.state === "scanned") {
        if (lastState !== "scanned") {
          scannedSince = Date.now();
          lastSignature = "";
          if (
            !this.qrConnectConfirmed &&
            !(this.loginMessage && /2156|2157|2046|Cookie/i.test(this.loginMessage))
          ) {
            this.loginMessage = DOUBAO_WORK_LOGIN_SCANNED_MESSAGE;
          }
          this.loginError = null;
          this.touch();
          await this.captureScreenshot(page, runId, "scanned");
        } else if (
          !this.qrConnectConfirmed &&
          scannedSince > 0 &&
          Date.now() - scannedSince > 20_000
        ) {
          const stalledMessage =
            "已扫描二维码，请在手机上完成确认；若已确认但仍未登录，请点击「刷新二维码」重试。";
          if (this.loginMessage !== stalledMessage) {
            this.loginMessage = stalledMessage;
            this.touch();
          }
        }
      } else if (snapshot.state === "new") {
        scannedSince = 0;
        if (
          lastState !== "new" ||
          snapshot.signature !== lastSignature ||
          this.screenshot === null
        ) {
          lastSignature = snapshot.signature;
          await this.captureScreenshot(page, runId, "new");
          if (lastState !== "new" && this.loginMessage === null) {
            this.loginMessage = DOUBAO_WORK_LOGIN_WAITING_MESSAGE;
            this.touch();
          }
        }
      } else if (snapshot.state === "none") {
        scannedSince = 0;
      }
      lastState = snapshot.state;
    }

    if (this.loginRunId === runId) {
      await this.closeLoginContext();
      this.loginState = "expired";
      this.loginMessage = null;
      const connectDetail = this.qrConnectError
        ? `最近一次登录检查返回：${this.qrConnectError}。`
        : "";
      const failed = collectFailure.current;
      this.loginError =
        failed && failed.ok === false && failed.code !== "AUTH_REQUIRED"
          ? `豆包工作登录未完成：${failed.message}`
          : `登录等待超时，请重新生成二维码。${connectDetail}`;
      this.appendLoginDebug("login_timeout", {
        error: this.loginError,
        qrConnectError: this.qrConnectError,
      });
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
    this.loginMessage = "登录成功，正在整理豆包工作点数数据…";
    this.touch();

    const context = this.loginContext;
    this.loginContext = null;
    if (context) {
      await Promise.race([context.close().catch(() => undefined), sleep(5_000)]);
    }

    const fetchedAt = this.now();
    try {
      const snapshot = normalizeDoubaoWorkSnapshot(payload, fetchedAt);
      this.doubaoWorkService.acceptSnapshot(snapshot);
      this.loggedIn = true;
      this.lastSyncAt = fetchedAt.toISOString();
      this.lastError = null;
      this.loginState = "authenticated";
      this.loginMessage = null;
      this.loginError = null;
      this.screenshot = null;
      this.screenshotVersion = null;
      await this.writeMarker(this.lastSyncAt);
      this.appendLoginDebug("login_finished", { ok: true, lastSyncAt: this.lastSyncAt });
      this.touch();
    } catch (error) {
      this.loginState = "error";
      this.loginMessage = null;
      this.loginError = `豆包工作登录成功但数据解析失败：${
        error instanceof Error ? error.message : String(error)
      }`;
      this.appendLoginDebug("login_finished", { ok: false, error: this.loginError });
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

      // Trim images/fonts/media in background syncs; page scripts and APIs stay intact.
      await page.route("**/*", (route) => {
        const type = route.request().resourceType();
        if (type === "image" || type === "font" || type === "media") {
          return route.abort();
        }
        return route.continue();
      });

      await page.goto(DOUBAO_WORK_QUOTA_PAGE_URL, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      await page.waitForTimeout(SYNC_PAGE_SETTLE_MS);

      const result = await this.collectFromPage(page);
      const fetchedAt = this.now();
      if (!result.ok) {
        const isAuth = result.code === "AUTH_REQUIRED";
        const message = isAuth
          ? "豆包工作登录态已失效或尚未登录，请重新扫码登录。"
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
          isAuth ? "DOUBAO_WORK_AUTH_REQUIRED" : `DOUBAO_WORK_${result.code}`,
          message,
        );
      }

      const snapshot = normalizeDoubaoWorkSnapshot(result.payload, fetchedAt);
      const envelope = this.doubaoWorkService.acceptSnapshot(snapshot);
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
      return this.errorEnvelope("DOUBAO_WORK_ERROR", message);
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
    const snapshot = this.doubaoWorkService.peekSnapshot();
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
      ? `无法启动豆包工作 Playwright 登录流程：${firstLine}`
      : `豆包工作采集失败：${firstLine}`;
  }
}

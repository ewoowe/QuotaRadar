import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type BrowserContext, type Page, type Request } from "playwright-core";
import type { QuotaEnvelope } from "../core/types.js";
import { TRAE_API_BASE_URL, TRAE_DASHBOARD_URL } from "../providers/trae/constants.js";
import {
  buildTraeCheckLoginExpression,
  buildTraeCollectExpression,
  type TraeCheckLoginResult,
  type TraeCollectResult,
} from "../providers/trae/in-page.js";
import { normalizeTraeSnapshot } from "../providers/trae/normalize.js";
import { chromiumMemoryArgs, type PlaywrightStatus } from "./playwright-collector.js";
import {
  captureAuthCookies,
  clearPlaywrightCookieJar,
  restoreAuthCookies,
  writePlaywrightCookieJar,
} from "./playwright-cookie-jar.js";
import type { TraeService } from "./trae-service.js";

export type TraePlaywrightStatus = PlaywrightStatus;

export interface TraePlaywrightController {
  getStatus(): TraePlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<TraePlaywrightStatus>;
  cancelLogin(): Promise<TraePlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope>;
  startAutoSync(): void;
  close(): Promise<void>;
  clearCredentials?(): Promise<void>;
}

export interface TraePlaywrightCollectorOptions {
  profileDir: string;
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollIntervalMs: number;
  loginTimeoutMs: number;
  traeService: TraeService;
  now?: () => Date;
}

const TRAE_LOGIN_STATE_TIMEOUT_MS = 20_000;
const TRAE_SYNC_AUTH_TIMEOUT_MS = 10_000;
const TRAE_QR_SELECTOR = 'img[src^="data:image/svg+xml"]';
const TRAE_AUTH_PATTERN = /^Cloud-IDE-JWT\s+/i;
const TRAE_TRANSIENT_QR_CODES = new Set([7, 2156, 2157, 2046]);
const SHANGHAI_OFFSET_MS = 8 * 3_600_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatShanghaiDate(epochMs: number): string {
  return new Date(epochMs + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
}

function getTraeWindowRange(now = new Date()): { startDate: string; endDate: string } {
  const endMs = now.getTime();
  return {
    startDate: formatShanghaiDate(endMs - 29 * 86_400_000),
    endDate: formatShanghaiDate(endMs),
  };
}

export class TraePlaywrightCollector implements TraePlaywrightController {
  private readonly profileDir: string;
  private readonly markerPath: string;
  private readonly cookieJarPath: string;
  private readonly debugLogPath: string;
  private readonly headless: boolean;
  private readonly channel: string;
  private readonly executablePath: string | undefined;
  private readonly pollIntervalMs: number;
  private readonly loginTimeoutMs: number;
  private readonly traeService: TraeService;
  private readonly now: () => Date;

  private loggedIn = false;
  private loginState: PlaywrightStatus["loginState"] = "idle";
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
  private latestAuthHeader: string | null = null;
  private startInFlight: Promise<TraePlaywrightStatus> | null = null;
  private syncInFlight: Promise<QuotaEnvelope> | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(options: TraePlaywrightCollectorOptions) {
    this.profileDir = options.profileDir;
    this.markerPath = path.join(
      path.dirname(options.profileDir),
      "trae-playwright-session.json",
    );
    this.cookieJarPath = path.join(
      path.dirname(options.profileDir),
      "trae-playwright-cookies.json",
    );
    this.debugLogPath = path.join(
      path.dirname(options.profileDir),
      "trae-login-debug.log",
    );
    this.headless = options.headless;
    this.channel = options.channel;
    this.executablePath = options.executablePath;
    this.pollIntervalMs = options.pollIntervalMs;
    this.loginTimeoutMs = options.loginTimeoutMs;
    this.traeService = options.traeService;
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

  getStatus(): TraePlaywrightStatus {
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

  /** Clears the browser profile, marker, cached quota and login state. */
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
    this.latestAuthHeader = null;
    this.traeService.clearSnapshot();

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
    this.traeService.clearSnapshot();
    this.loggedIn = false;
    this.loginState = "idle";
    this.loginMessage = null;
    this.loginError = null;
    this.lastError = null;
    this.lastSyncAt = null;
    this.latestAuthHeader = null;
    this.touch();
  }

  async startLogin(options: { reset?: boolean } = {}): Promise<TraePlaywrightStatus> {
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

  async cancelLogin(): Promise<TraePlaywrightStatus> {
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
        "TRAE_LOGIN_PENDING",
        "正在启动 Trae 登录，请稍候。",
      );
    }
    if (this.loginState === "starting" || this.loginState === "waiting_login") {
      return this.errorEnvelope(
        "TRAE_LOGIN_PENDING",
        "正在等待 Trae 扫码登录，请先完成登录。",
      );
    }
    if (!this.loggedIn) {
      return this.errorEnvelope(
        "TRAE_NOT_LOGGED_IN",
        "Trae 尚未登录，请先在 Trae 标签页扫码登录。",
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
    if (this.loggedIn && existsSync(this.profileDir)) {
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

  private touch(): void {
    this.updatedAt = this.now().toISOString();
  }

  /** Redacted login diagnostics (never writes JWTs, cookies or QR images). */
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

  private attachAuthCapture(page: Page): void {
    page.on("request", (request: Request) => {
      const url = request.url();
      if (!url.startsWith(TRAE_API_BASE_URL)) {
        return;
      }
      const headers = request.headers();
      const auth = headers["authorization"] ?? headers["Authorization"];
      if (typeof auth === "string" && TRAE_AUTH_PATTERN.test(auth)) {
        this.latestAuthHeader = auth;
        this.appendLoginDebug("auth_header_captured", { host: new URL(url).hostname });
      }
    });
  }

  private async installQrConnectGuard(page: Page): Promise<void> {
    // Passport treats 2156/2157 ("服务繁忙"), 2046 ("账号安全验证") and 7
    // ("访问太频繁") as fatal business errors and hides the QR code. Keep the
    // same token alive, and back off polling when rate-limited (code 7).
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
      if (code !== null && TRAE_TRANSIENT_QR_CODES.has(code)) {
        this.appendLoginDebug("qrconnect_transient", {
          code,
          description: data?.description,
          status: data?.status,
          message: json?.message,
        });
        const rateLimited =
          code === 7 ||
          /访问太频繁|too frequent/i.test(
            String(data?.description ?? json?.msg ?? json?.message ?? ""),
          );
        this.loginMessage = rateLimited
          ? "豆包登录接口提示访问太频繁（7），已暂停轮询 5 秒并保留当前二维码，请稍候…"
          : code === 2046
            ? "豆包要求账号安全验证（2046），请在手机抖音 App 按提示完成验证，当前二维码继续等待…"
            : "手机已确认，豆包服务繁忙（2156/2157），正在保留当前二维码继续等待…";
        this.touch();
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
        if (rateLimited) {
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

  private attachQrResponseListener(page: Page): void {
    page.on("response", (response) => {
      const url = response.url();
      if (!url.includes("/passport/web/check_qrconnect")) {
        return;
      }
      void response
        .json()
        .then((json: unknown) => {
          const root =
            json && typeof json === "object" ? (json as Record<string, unknown>) : null;
          const data =
            root && root.data && typeof root.data === "object"
              ? (root.data as Record<string, unknown>)
              : null;
          this.appendLoginDebug("qrconnect_response", {
            http_status: response.status(),
            code: root?.code,
            msg: root?.msg,
            message: root?.message,
            status: data?.status,
            error_code: data?.error_code,
            description: data?.description,
            extra: data?.extra,
            captcha: data?.captcha,
            scan_app_id: data?.scan_app_id,
            has_user_data: Boolean(data?.user_data),
          });
        })
        .catch(() => undefined);
    });
  }

  private async checkLogin(page: Page): Promise<TraeCheckLoginResult> {
    try {
      const result: unknown = await page.evaluate(buildTraeCheckLoginExpression());
      if (result && typeof result === "object" && "ok" in result) {
        return result as TraeCheckLoginResult;
      }
      return { ok: false, code: "UPSTREAM_ERROR", message: "Trae 登录检查返回异常。" };
    } catch {
      return { ok: false, code: "UPSTREAM_ERROR", message: "无法检查 Trae 登录状态。" };
    }
  }

  private async collectFromPage(page: Page, authHeader: string): Promise<TraeCollectResult> {
    const { startDate, endDate } = getTraeWindowRange(this.now());
    try {
      const result: unknown = await page.evaluate(
        buildTraeCollectExpression(authHeader, startDate, endDate),
      );
      if (result && typeof result === "object" && "ok" in result) {
        return result as TraeCollectResult;
      }
      return { ok: false, code: "UPSTREAM_ERROR", message: "Trae 页面没有返回额度数据。" };
    } catch (error) {
      const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: `在 Trae 页面内执行采集失败：${message ?? "未知错误"}`,
      };
    }
  }

  private async startLoginInternal(reset: boolean): Promise<TraePlaywrightStatus> {
    await this.closeLoginContext();
    if (this.syncInFlight) {
      await this.syncInFlight.catch(() => undefined);
    }

    this.loginState = "starting";
    this.loginMessage = "正在启动浏览器并加载 Trae 登录页…";
    this.loginError = null;
    this.lastError = null;
    this.screenshot = null;
    this.screenshotVersion = null;
    this.appendLoginDebug(
      "login_start",
      { reset, headless: this.headless },
      true,
    );
    this.touch();

    if (reset) {
      await rm(this.profileDir, { recursive: true, force: true });
      await this.clearMarker();
      await clearPlaywrightCookieJar(this.cookieJarPath);
      this.traeService.clearSnapshot();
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
      await restoreAuthCookies(context, this.cookieJarPath, "trae.cn");
      const page = await this.prepareSinglePage(context);
      page.setDefaultTimeout(15_000);
      this.latestAuthHeader = null;
      this.attachAuthCapture(page);
      this.attachQrResponseListener(page);
      await this.installQrConnectGuard(page);

      await page.goto(TRAE_DASHBOARD_URL, {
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
      let hostname = "";
      try {
        hostname = new URL(page.url()).hostname;
      } catch {
        hostname = "";
      }

      let loggedInAlready = false;
      if (hostname === "www.trae.cn") {
        const check = await this.checkLogin(page);
        if (this.loginRunId !== runId) {
          return this.getStatus();
        }
        loggedInAlready = check.ok;
      }

      if (!loggedInAlready) {
        try {
          await page.waitForSelector(TRAE_QR_SELECTOR, {
            state: "visible",
            timeout: 22_000,
          });
        } catch {
          // Slow login page: still capture a screenshot and keep polling.
        }
        await page.waitForTimeout(800);
      }
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }

      this.loginState = "waiting_login";
      this.loginMessage =
        "请使用豆包 / 飞书 App 扫描二维码登录 Trae；登录成功后会自动采集积分与用量。";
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
      const qr = page.locator(TRAE_QR_SELECTOR).last();
      let buffer: Buffer | null = null;
      if (
        (await qr.count()) > 0 &&
        (await qr.isVisible().catch(() => false))
      ) {
        const box = await qr.boundingBox().catch(() => null);
        if (box && box.width >= 60 && box.height >= 60) {
          const pad = Math.max(12, Math.round(Math.min(box.width, box.height) * 0.12));
          const x = Math.max(0, Math.round(box.x - pad));
          const y = Math.max(0, Math.round(box.y - pad));
          buffer = await page.screenshot({
            type: "png",
            timeout: 8_000,
            clip: {
              x,
              y,
              width: Math.round(box.width + pad * 2),
              height: Math.round(box.height + pad * 2),
            },
          });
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

  private async runLoginLoop(runId: number, page: Page): Promise<void> {
    const deadline = Date.now() + this.loginTimeoutMs;
    let nextScreenshotAt = Date.now() + 8_000;
    let authWaitStartedAt = 0;
    let reloadedForAuth = false;
    let lastCollectFailure: TraeCollectResult | null = null;

    while (this.loginRunId === runId && Date.now() < deadline) {
      await sleep(2_000);
      if (this.loginRunId !== runId) {
        return;
      }

      let hostname = "";
      try {
        hostname = new URL(page.url()).hostname;
      } catch {
        hostname = "";
      }

      if (hostname === "www.trae.cn") {
        const check = await this.checkLogin(page);
        if (this.loginRunId !== runId) {
          return;
        }
        if (check.ok) {
          if (!this.latestAuthHeader) {
            if (authWaitStartedAt === 0) {
              authWaitStartedAt = Date.now();
            }
            this.loginMessage = "登录成功，正在读取 Trae 用量数据…";
            this.touch();
            if (Date.now() - authWaitStartedAt > 6_000 && !reloadedForAuth) {
              reloadedForAuth = true;
              await page
                .reload({ waitUntil: "domcontentloaded", timeout: 30_000 })
                .catch(() => undefined);
              await page.waitForTimeout(1_200);
              authWaitStartedAt = Date.now();
            } else if (Date.now() - authWaitStartedAt > TRAE_LOGIN_STATE_TIMEOUT_MS) {
              if (this.loginRunId === runId) {
                await this.closeLoginContext();
                this.loginState = "error";
                this.loginMessage = null;
                this.loginError = "登录成功但未获取到 Trae 页面授权信息，请重新扫码登录。";
                this.appendLoginDebug("auth_header_timeout", { error: this.loginError });
                this.screenshot = null;
                this.screenshotVersion = null;
                this.touch();
              }
              return;
            }
            continue;
          }

          const result = await this.collectFromPage(page, this.latestAuthHeader);
          if (this.loginRunId !== runId) {
            return;
          }
          if (result.ok) {
            await this.finishLogin(runId, result.payload);
            return;
          }
          lastCollectFailure = result;
          if (result.code === "AUTH_REQUIRED") {
            // The captured JWT may belong to an old session; wait for a fresh one.
            this.latestAuthHeader = null;
            authWaitStartedAt = Date.now();
          } else {
            this.loginMessage = result.message;
            this.touch();
          }
        }
      }

      if (Date.now() >= nextScreenshotAt) {
        await this.captureScreenshot(page, runId);
        nextScreenshotAt = Date.now() + 8_000;
      }
    }

    if (this.loginRunId === runId) {
      await this.closeLoginContext();
      this.traeService.clearSnapshot();
      this.loginState = "expired";
      this.loginMessage = null;
      this.loginError =
        lastCollectFailure && lastCollectFailure.code !== "AUTH_REQUIRED"
          ? `Trae 登录未完成：${lastCollectFailure.message}`
          : "登录等待超时，请重新生成二维码。";
      this.appendLoginDebug("login_timeout", { error: this.loginError });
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
    this.loginMessage = "登录成功，正在整理 Trae 积分数据…";
    this.touch();

    const context = this.loginContext;
    this.loginContext = null;
    let cookies: Awaited<ReturnType<typeof captureAuthCookies>> = [];
    if (context) {
      cookies = await captureAuthCookies(context, "trae.cn").catch(() => []);
      await Promise.race([context.close().catch(() => undefined), sleep(5_000)]);
    }

    const fetchedAt = this.now();
    try {
      const snapshot = normalizeTraeSnapshot(payload, fetchedAt);
      this.traeService.acceptSnapshot(snapshot);
      this.loggedIn = true;
      this.lastSyncAt = fetchedAt.toISOString();
      this.lastError = null;
      this.loginState = "authenticated";
      this.loginMessage = null;
      this.loginError = null;
      this.screenshot = null;
      this.screenshotVersion = null;
      if (cookies.length > 0) {
        await writePlaywrightCookieJar(this.cookieJarPath, cookies, "trae.cn");
      }
      await this.writeMarker(this.lastSyncAt);
      this.appendLoginDebug("login_finished", { ok: true, lastSyncAt: this.lastSyncAt });
      this.touch();
    } catch (error) {
      this.loginState = "error";
      this.loginMessage = null;
      this.loginError = `Trae 登录成功但数据解析失败：${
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
      await restoreAuthCookies(context, this.cookieJarPath, "trae.cn");
      const page = await this.prepareSinglePage(context);
      page.setDefaultTimeout(15_000);
      this.latestAuthHeader = null;
      this.attachAuthCapture(page);

      // Trim images/fonts/media in background syncs; page scripts and APIs stay intact.
      await page.route("**/*", (route) => {
        const type = route.request().resourceType();
        if (type === "image" || type === "font" || type === "media") {
          return route.abort();
        }
        return route.continue();
      });

      await page.goto(TRAE_DASHBOARD_URL, {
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

      let result: TraeCollectResult;
      if (hostname !== "www.trae.cn") {
        result = {
          ok: false,
          code: "AUTH_REQUIRED",
          message: "Trae 尚未登录或登录态已失效，请重新扫码登录。",
        };
      } else {
        const check = await this.checkLogin(page);
        if (!check.ok) {
          result = {
            ok: false,
            code: check.code ?? "AUTH_REQUIRED",
            message: check.message ?? "Trae 尚未登录，请重新扫码登录。",
          };
        } else {
          const authDeadline = Date.now() + TRAE_SYNC_AUTH_TIMEOUT_MS;
          while (!this.latestAuthHeader && Date.now() < authDeadline) {
            await sleep(300);
          }
          if (!this.latestAuthHeader) {
            await page
              .reload({ waitUntil: "domcontentloaded", timeout: 30_000 })
              .catch(() => undefined);
            await page.waitForTimeout(1_200);
            const retryDeadline = Date.now() + 8_000;
            while (!this.latestAuthHeader && Date.now() < retryDeadline) {
              await sleep(300);
            }
          }
          if (!this.latestAuthHeader) {
            result = {
              ok: false,
              code: "UPSTREAM_ERROR",
              message: "未能获取 Trae 页面授权信息，请稍后重试或重新扫码登录。",
            };
          } else {
            result = await this.collectFromPage(page, this.latestAuthHeader);
          }
        }
      }

      const fetchedAt = this.now();
      if (!result.ok) {
        const isAuth = result.code === "AUTH_REQUIRED";
        const message = isAuth
          ? "Trae 登录态已失效或尚未登录，请重新扫码登录。"
          : result.message;
        if (isAuth) {
          this.loggedIn = false;
          this.loginState = "expired";
          this.loginMessage = null;
          this.loginError = message;
          this.lastError = message;
          this.lastSyncAt = null;
          this.screenshot = null;
          this.screenshotVersion = null;
          await this.clearMarker();
          await clearPlaywrightCookieJar(this.cookieJarPath);
          this.traeService.clearSnapshot();
          this.touch();
          return {
            status: "auth_required",
            snapshot: null,
            stale: false,
            cached: false,
            checkedAt: fetchedAt.toISOString(),
            error: { code: "TRAE_AUTH_REQUIRED", message },
          };
        }
        this.lastError = message;
        this.touch();
        return this.errorEnvelope(`TRAE_${result.code}`, message);
      }

      const snapshot = normalizeTraeSnapshot(result.payload, fetchedAt);
      const envelope = this.traeService.acceptSnapshot(snapshot);
      this.loggedIn = true;
      this.lastSyncAt = fetchedAt.toISOString();
      this.lastError = null;
      if (this.loginState === "expired" || this.loginState === "error") {
        this.loginState = "idle";
        this.loginMessage = null;
        this.loginError = null;
      }
      const cookies = await captureAuthCookies(context, "trae.cn").catch(() => []);
      if (cookies.length > 0) {
        await writePlaywrightCookieJar(this.cookieJarPath, cookies, "trae.cn");
      }
      await this.writeMarker(this.lastSyncAt);
      this.touch();
      return envelope;
    } catch (error) {
      const message = this.describeError(error, false);
      this.lastError = message;
      this.touch();
      return this.errorEnvelope("TRAE_ERROR", message);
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
    const snapshot = this.traeService.peekSnapshot();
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
      ? `无法启动 Trae Playwright 登录流程：${firstLine}`
      : `Trae 采集失败：${firstLine}`;
  }
}

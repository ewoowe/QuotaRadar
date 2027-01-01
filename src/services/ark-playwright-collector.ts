import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type BrowserContext, type Locator, type Page } from "playwright-core";
import { ProviderError } from "../core/errors.js";
import type { ArkSnapshot, QuotaEnvelope } from "../core/types.js";
import {
  ARK_BASE_URL,
  ARK_USAGE_URL,
} from "../providers/ark/constants.js";
import {
  hasArkCookie,
  type ArkCookieSource,
} from "../providers/ark/cookie.js";
import type { ArkQuotaFetcher } from "../providers/ark/client.js";
import { normalizeArkSnapshot } from "../providers/ark/normalize.js";
import { chromiumMemoryArgs, type PlaywrightStatus } from "./playwright-collector.js";
import {
  captureAuthCookies,
  clearPlaywrightCookieJar,
  restoreAuthCookies,
  writePlaywrightCookieJar,
} from "./playwright-cookie-jar.js";
import type { ArkService } from "./ark-service.js";

export type ArkPlaywrightStatus = PlaywrightStatus;

export interface ArkPlaywrightController {
  getStatus(): ArkPlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<ArkPlaywrightStatus>;
  cancelLogin(): Promise<ArkPlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope>;
  startAutoSync(): void;
  close(): Promise<void>;
  clearCredentials?(): Promise<void>;
}

export interface ArkPlaywrightCollectorOptions {
  profileDir: string;
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollIntervalMs: number;
  loginTimeoutMs: number;
  arkService: ArkService;
  fetcher: ArkQuotaFetcher;
  cookieSource?: ArkCookieSource | undefined;
  now?: () => Date;
}

interface ArkPageResult {
  ok: boolean;
  code?: string;
  message?: string;
  snapshot?: ArkSnapshot;
}

const LOGIN_POLL_MS = 2_000;
const SCREENSHOT_INTERVAL_MS = 8_000;
const QR_WAIT_MS = 20_000;
const QR_SELECTORS = ["img.semi-image-img"];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isArkPortalReady(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.hostname !== "console.volcengine.com") {
      return false;
    }
    return !url.pathname.startsWith("/login");
  } catch {
    return false;
  }
}

export class ArkPlaywrightCollector implements ArkPlaywrightController {
  private readonly profileDir: string;
  private readonly markerPath: string;
  private readonly cookieJarPath: string;
  private readonly headless: boolean;
  private readonly channel: string;
  private readonly executablePath: string | undefined;
  private readonly pollIntervalMs: number;
  private readonly loginTimeoutMs: number;
  private readonly arkService: ArkService;
  private readonly fetcher: ArkQuotaFetcher;
  private readonly cookieSource: ArkCookieSource | undefined;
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
  private startInFlight: Promise<ArkPlaywrightStatus> | null = null;
  private syncInFlight: Promise<QuotaEnvelope> | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(options: ArkPlaywrightCollectorOptions) {
    this.profileDir = options.profileDir;
    this.markerPath = path.join(
      path.dirname(options.profileDir),
      "ark-playwright-session.json",
    );
    this.cookieJarPath = path.join(
      path.dirname(options.profileDir),
      "ark-playwright-cookies.json",
    );
    this.headless = options.headless;
    this.channel = options.channel;
    this.executablePath = options.executablePath;
    this.pollIntervalMs = options.pollIntervalMs;
    this.loginTimeoutMs = options.loginTimeoutMs;
    this.arkService = options.arkService;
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

  getStatus(): ArkPlaywrightStatus {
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

  async startLogin(options: { reset?: boolean } = {}): Promise<ArkPlaywrightStatus> {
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

  async cancelLogin(): Promise<ArkPlaywrightStatus> {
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
        "ARK_LOGIN_PENDING",
        "正在启动火山方舟登录，请稍候。",
      );
    }
    if (this.loginState === "starting" || this.loginState === "waiting_login") {
      return this.errorEnvelope(
        "ARK_LOGIN_PENDING",
        "正在等待火山方舟登录，请先完成抖音授权登录。",
      );
    }

    const direct = await this.syncWithDirectCookie();
    if (direct) {
      return direct;
    }
    if (!this.loggedIn && !existsSync(this.profileDir)) {
      return this.errorEnvelope(
        "ARK_NOT_LOGGED_IN",
        "火山方舟尚未登录，请先点击「启动火山方舟抖音授权登录」或粘贴 Cookie。",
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
    this.arkService.clearSnapshot();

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
    this.arkService.clearSnapshot();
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
      const snapshot = normalizeArkSnapshot(raw, fetchedAt);
      const envelope = this.arkService.acceptDirectSnapshot(snapshot);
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
        this.arkService.clearSnapshot();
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
          error: { code: "ARK_AUTH_REQUIRED", message: error.message },
        };
      }
      const message =
        error instanceof Error
          ? error.message
          : "火山方舟 Cookie 直连采集失败。";
      this.lastError = message;
      this.touch();
      return this.errorEnvelope(
        `ARK_${error instanceof ProviderError ? error.code : "ERROR"}`,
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
      return header && hasArkCookie(header) ? header : null;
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
        code: "ARK_NOT_CONFIGURED",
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
    const cookies = await context.cookies(`${ARK_BASE_URL}/`);
    return cookies
      .filter((cookie) => cookie.name !== "" && cookie.value !== "")
      .map((cookie) => `${cookie.name}=${cookie.value}`)
      .join("; ");
  }

  private async collectFromContext(context: BrowserContext): Promise<ArkPageResult> {
    try {
      const header = await this.cookieHeaderFromContext(context);
      if (!header) {
        return {
          ok: false,
          code: "AUTH_REQUIRED",
          message: "火山方舟尚未登录或登录态已失效，请重新扫码登录。",
        };
      }
      const raw = await this.fetcher.fetchQuota(header);
      const snapshot = normalizeArkSnapshot(raw, this.now(), "playwright");
      return { ok: true, snapshot };
    } catch (error) {
      if (error instanceof ProviderError) {
        return { ok: false, code: error.code, message: error.message };
      }
      return {
        ok: false,
        code: "ERROR",
        message: error instanceof Error ? error.message : "读取火山方舟模型免费额度与开通状态失败。",
      };
    }
  }

  private async captureScreenshot(page: Page, runId: number): Promise<void> {
    if (this.loginRunId !== runId) {
      return;
    }
    try {
      let buffer: Buffer | null = null;
      const selectors = ["img.semi-image-img", "canvas", "img"];
      for (const selector of selectors) {
        const locator = page.locator(selector);
        const count = Math.min(await locator.count().catch(() => 0), 24);
        let best: Locator | null = null;
        let bestArea = 0;
        for (let index = 0; index < count; index += 1) {
          const element = locator.nth(index);
          if (!(await element.isVisible().catch(() => false))) {
            continue;
          }
          const box = await element.boundingBox().catch(() => null);
          if (!box || box.width < 100 || box.height < 100) {
            continue;
          }
          const ratio =
            Math.abs(box.width - box.height) / Math.max(box.width, box.height);
          if (ratio > 0.3) {
            continue;
          }
          const area = box.width * box.height;
          if (area > bestArea) {
            bestArea = area;
            best = element;
          }
        }
        if (best) {
          buffer = await best.screenshot({ type: "png", timeout: 8_000 }).catch(() => null);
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

  private isDouyinAuthPage(rawUrl: string): boolean {
    try {
      const url = new URL(rawUrl);
      return (
        /(^|\.)douyin\.com$/i.test(url.hostname) && /\/oauth\//i.test(url.pathname)
      );
    } catch {
      return false;
    }
  }

  private async activateDouyinLogin(
    page: Page,
    context: BrowserContext,
  ): Promise<Page> {
    try {
      if (this.isDouyinAuthPage(page.url())) {
        return page;
      }
      const loginButton = page.getByRole("button", { name: "登录", exact: true }).first();
      const loginFound = await loginButton
        .waitFor({ state: "visible", timeout: 8_000 })
        .then(() => true)
        .catch(() => false);
      let clickedLogin = false;
      if (loginFound) {
        clickedLogin = await loginButton
          .click({ timeout: 5_000 })
          .then(() => true)
          .catch(() => false);
        if (!clickedLogin) {
          const box = await loginButton.boundingBox().catch(() => null);
          if (box) {
            clickedLogin = await page.mouse
              .click(box.x + box.width / 2, box.y + box.height / 2)
              .then(() => true)
              .catch(() => false);
          }
        }
      }
      if (!clickedLogin) {
        const fallbackButtons = page.locator(
          'button:has-text("登录"), [role="button"]:has-text("登录")',
        );
        const count = Math.min(await fallbackButtons.count().catch(() => 0), 6);
        for (let index = 0; index < count; index += 1) {
          const candidate = fallbackButtons.nth(index);
          if (await candidate.isVisible().catch(() => false)) {
            clickedLogin = await candidate
              .click({ timeout: 5_000 })
              .then(() => true)
              .catch(() => false);
            if (clickedLogin) {
              break;
            }
          }
        }
      }
      await page.waitForTimeout(900);

      const douyinIcon = page
        .locator(
          'a.logo_6519b.Douyin, .logo_6519b.Douyin, [class*="logo_"][class*="Douyin"]',
        )
        .first();
      const iconFound = await douyinIcon
        .waitFor({ state: "visible", timeout: Math.min(QR_WAIT_MS, 12_000) })
        .then(() => true)
        .catch(() => false);
      if (iconFound) {
        const clickedIcon = await douyinIcon
          .click({ timeout: 5_000 })
          .then(() => true)
          .catch(() => false);
        if (!clickedIcon) {
          const box = await douyinIcon.boundingBox().catch(() => null);
          if (box) {
            await page.mouse
              .click(box.x + box.width / 2, box.y + box.height / 2)
              .catch(() => undefined);
          }
        }
      }

      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline) {
        for (const candidate of context.pages()) {
          if (this.isDouyinAuthPage(candidate.url())) {
            return candidate;
          }
        }
        if (this.isDouyinAuthPage(page.url())) {
          return page;
        }
        await sleep(400);
      }
    } catch {
      // Fall back to page screenshots when automatic login switching fails.
    }
    return page;
  }

  private async startLoginInternal(reset: boolean): Promise<ArkPlaywrightStatus> {
    await this.closeLoginContext();
    if (this.syncInFlight) {
      await this.syncInFlight.catch(() => undefined);
    }

    this.loginState = "starting";
    this.loginMessage = "正在启动浏览器并加载火山方舟登录页…";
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
      this.arkService.clearSnapshot();
    } else {
      const direct = await this.syncWithDirectCookie();
      if (direct?.status === "ok") {
        return this.getStatus();
      }
      this.loginState = "starting";
      this.loginMessage = "正在启动浏览器并加载火山方舟登录页…";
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
      await restoreAuthCookies(context, this.cookieJarPath, "volcengine.com");
      let page = await this.prepareSinglePage(context);
      page.setDefaultTimeout(15_000);

      await page.goto(ARK_USAGE_URL, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }
      await page.waitForTimeout(1_500);

      let loggedInAlready = false;
      try {
        if (isArkPortalReady(page.url())) {
          const result = await this.collectFromContext(context);
          loggedInAlready = result.ok;
          if (result.ok && result.snapshot) {
            await this.finishLogin(runId, result.snapshot);
            return this.getStatus();
          }
        }
      } catch {
        // Fall through to the Douyin QR login flow.
      }
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }

      if (!loggedInAlready) {
        this.loginMessage = "正在打开火山方舟登录弹窗并切换到抖音授权登录…";
        this.touch();
        page = await this.activateDouyinLogin(page, context);
        if (this.loginRunId !== runId) {
          return this.getStatus();
        }
        if (!this.isDouyinAuthPage(page.url())) {
          this.loginMessage =
            "正在等待抖音授权登录页加载；如未自动跳转，请点击「刷新登录页」重试。";
          this.touch();
        }
        for (const selector of QR_SELECTORS) {
          try {
            await page.waitForSelector(selector, {
              state: "visible",
              timeout: QR_WAIT_MS,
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
        "请使用抖音 App 扫描二维码完成火山方舟授权登录（登录弹窗默认提供抖音授权登录）；登录成功后会自动跳回控制台并采集模型免费额度与开通状态。";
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

      const consolePage = context
        .pages()
        .find((candidate) => isArkPortalReady(candidate.url()));
      if (consolePage) {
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
            "已打开抖音授权登录页，正在等待扫码确认；确认后会自动跳回火山方舟控制台并采集模型额度…";
          this.touch();
        }
      }

      if (Date.now() >= nextScreenshotAt) {
        await this.captureScreenshot(consolePage ?? page, runId);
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

  private async finishLogin(runId: number, snapshot: ArkSnapshot): Promise<void> {
    if (this.loginRunId !== runId) {
      return;
    }

    this.loginRunId += 1;
    this.loginMessage = "登录成功，正在采集火山方舟模型免费额度与开通状态…";
    this.touch();

    const context = this.loginContext;
    this.loginContext = null;
    let cookies: Awaited<ReturnType<typeof captureAuthCookies>> = [];
    if (context) {
      cookies = await captureAuthCookies(context, "volcengine.com").catch(() => []);
      await Promise.race([context.close().catch(() => undefined), sleep(5_000)]);
    }

    try {
      this.arkService.acceptSnapshot(snapshot);
      this.loggedIn = true;
      this.lastSyncAt = snapshot.fetchedAt;
      this.lastError = null;
      this.loginState = "authenticated";
      this.loginMessage = null;
      this.loginError = null;
      this.screenshot = null;
      this.screenshotVersion = null;
      if (cookies.length > 0) {
        await writePlaywrightCookieJar(this.cookieJarPath, cookies, "volcengine.com");
      }
      await this.writeMarker(this.lastSyncAt);
      this.touch();
    } catch (error) {
      this.loginState = "error";
      this.loginMessage = null;
      this.loginError = `登录成功但模型额度解析失败：${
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
      await restoreAuthCookies(context, this.cookieJarPath, "volcengine.com");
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
          ? "火山方舟登录态已失效或尚未登录，请重新扫码登录。"
          : result.message || "火山方舟模型额度采集失败。";
        if (isAuth) {
          this.arkService.clearSnapshot();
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
          isAuth ? "ARK_AUTH_REQUIRED" : `ARK_${result.code ?? "ERROR"}`,
          message,
        );
      }

      const envelope = this.arkService.acceptSnapshot(result.snapshot);
      this.loggedIn = true;
      this.lastSyncAt = result.snapshot.fetchedAt;
      this.lastError = null;
      if (this.loginState === "expired" || this.loginState === "error") {
        this.loginState = "idle";
        this.loginMessage = null;
        this.loginError = null;
      }
      const cookies = await captureAuthCookies(context, "volcengine.com").catch(() => []);
      if (cookies.length > 0) {
        await writePlaywrightCookieJar(this.cookieJarPath, cookies, "volcengine.com");
      }
      await this.writeMarker(this.lastSyncAt);
      this.touch();
      return envelope;
    } catch (error) {
      const message = this.describeError(error, false);
      this.lastError = message;
      this.touch();
      return this.errorEnvelope("ARK_ERROR", message);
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
    const snapshot = this.arkService.peekSnapshot();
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
      ? `无法启动火山方舟 Playwright 登录流程：${firstLine}`
      : `火山方舟采集失败：${firstLine}`;
  }
}

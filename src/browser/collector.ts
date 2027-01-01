import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type BrowserContext, type Locator, type Page } from "playwright-core";
import {
  readSourceCredential,
  type CredentialSourceLike,
} from "../core/credential-source.js";
import { ProviderError } from "../core/errors.js";
import type { ProviderQuotaService } from "../core/quota-service.js";
import type {
  ProviderSnapshotBase,
  QuotaEnvelope,
} from "../core/types.js";
import {
  captureAuthCookies,
  clearPlaywrightCookieJar,
  restoreAuthCookies,
  writePlaywrightCookieJar,
} from "./cookie-jar.js";
import type {
  BrowserCollectResult,
  BrowserCollectorOptions,
  BrowserHookContext,
  BrowserProviderAdapter,
  LoginLoopContext,
  PlaywrightController,
  PlaywrightLoginState,
  PlaywrightStatus,
  ScreenshotCaptureConfig,
  SyncPageContext,
} from "./types.js";

const LOGIN_POLL_MS = 2_000;
const SCREENSHOT_INTERVAL_MS = 8_000;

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

export interface GenericCollectorOptions<
  TSnapshot extends ProviderSnapshotBase,
> extends BrowserCollectorOptions {
  quotaService: ProviderQuotaService<TSnapshot>;
  adapter: BrowserProviderAdapter<TSnapshot>;
}

/**
 * Generic Playwright lifecycle engine: browser/profile/session persistence,
 * login state machine, QR screenshot polling, background sync, direct-cookie
 * sync and credential cleanup. Platform adapters only contribute narrow hooks
 * (navigation interactions, collection, and optional multi-step login logic).
 */
export class ProviderPlaywrightCollector<
  TSnapshot extends ProviderSnapshotBase,
> implements PlaywrightController {
  private readonly profileDir: string;
  private readonly markerPath: string;
  private readonly cookieJarPath: string;
  private readonly headless: boolean;
  private readonly channel: string;
  private readonly executablePath: string | undefined;
  private readonly pollIntervalMs: number;
  private readonly loginTimeoutMs: number;
  private readonly quotaService: ProviderQuotaService<TSnapshot>;
  private readonly credentialSource: CredentialSourceLike | undefined;
  private readonly adapter: BrowserProviderAdapter<TSnapshot>;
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
  private syncInFlight: Promise<QuotaEnvelope<TSnapshot>> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private autoSyncEnabled = false;
  private autoSyncGeneration = 0;
  private credentialEpoch = 0;
  private attachment: unknown = undefined;

  constructor(options: GenericCollectorOptions<TSnapshot>) {
    this.profileDir = options.profileDir;
    this.markerPath = path.join(
      path.dirname(options.profileDir),
      `${options.adapter.storagePrefix}-playwright-session.json`,
    );
    this.cookieJarPath = path.join(
      path.dirname(options.profileDir),
      `${options.adapter.storagePrefix}-playwright-cookies.json`,
    );
    this.headless = options.headless;
    this.channel = options.channel;
    this.executablePath = options.executablePath;
    this.pollIntervalMs = options.pollIntervalMs;
    this.loginTimeoutMs = options.loginTimeoutMs;
    this.quotaService = options.quotaService;
    this.credentialSource = options.credentialSource;
    this.adapter = options.adapter;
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

  async syncNow(): Promise<QuotaEnvelope<TSnapshot>> {
    if (this.syncInFlight) {
      return this.syncInFlight;
    }
    if (this.startInFlight) {
      return this.errorEnvelope(
        `${this.adapter.errorPrefix}_LOGIN_PENDING`,
        this.adapter.messages.loginPendingStarting,
      );
    }
    if (this.loginState === "starting" || this.loginState === "waiting_login") {
      return this.errorEnvelope(
        `${this.adapter.errorPrefix}_LOGIN_PENDING`,
        this.adapter.messages.loginPendingWaiting,
      );
    }

    if (this.adapter.direct) {
      const direct = await this.syncWithDirectCookie();
      if (direct) {
        return direct;
      }
    }

    if (
      !this.loggedIn &&
      !(
        this.adapter.allowProfileSyncWithoutMarker &&
        existsSync(this.profileDir)
      )
    ) {
      return this.errorEnvelope(
        `${this.adapter.errorPrefix}_NOT_LOGGED_IN`,
        this.adapter.messages.notLoggedIn,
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
    this.autoSyncEnabled = true;
    const generation = ++this.autoSyncGeneration;
    void (async () => {
      const hasDirect = await this.hasDirectCredential();
      if (!this.autoSyncEnabled || generation !== this.autoSyncGeneration) {
        return;
      }
      if (
        hasDirect ||
        (this.loggedIn && this.hasUsableBrowserProfile())
      ) {
        void this.syncNow();
      }
    })();
    this.timer = setInterval(() => {
      if (
        this.autoSyncEnabled &&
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

  /** Pauses scheduled collection without touching credentials or login state. */
  stopAutoSync(): void {
    this.autoSyncEnabled = false;
    this.autoSyncGeneration += 1;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async close(): Promise<void> {
    this.stopAutoSync();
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
    this.quotaService.clearSnapshot();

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
    this.quotaService.clearSnapshot();
    this.loggedIn = false;
    this.loginState = "idle";
    this.loginMessage = null;
    this.loginError = null;
    this.lastError = null;
    this.lastSyncAt = null;
    this.touch();
  }

  /** Direct HTTP sync using the saved browser Cookie, without launching Chrome. */
  async syncWithDirectCookie(): Promise<QuotaEnvelope<TSnapshot> | null> {
    const direct = this.adapter.direct;
    if (!direct) {
      return null;
    }
    const credential = await this.readUsableCredential();
    if (!credential && direct.requiresCredential) {
      return null;
    }

    const epoch = this.credentialEpoch;
    const fetchedAt = this.now();

    if (direct.mode === "envelope") {
      if (!direct.fetchEnvelope) {
        return null;
      }
      const envelope = await direct.fetchEnvelope();
      if (epoch !== this.credentialEpoch) {
        return this.clearedEnvelope();
      }
      if (
        envelope.status === "ok" &&
        envelope.snapshot &&
        envelope.snapshot.provider === this.adapter.id
      ) {
        const snapshot = envelope.snapshot as TSnapshot;
        const accepted =
          direct.acceptMode === "direct"
            ? this.quotaService.acceptDirectSnapshot(snapshot)
            : this.quotaService.acceptSnapshot(snapshot);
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
        return accepted;
      }
      if (envelope.status === "auth_required") {
        const message =
          envelope.error?.message ||
          this.adapter.messages.directAuthFallback ||
          this.adapter.messages.syncAuthRequired;
        this.quotaService.clearSnapshot();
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
      } else if (envelope.error?.message) {
        this.lastError = envelope.error.message;
        this.touch();
      }
      return envelope as QuotaEnvelope<TSnapshot>;
    }

    if (!credential || !direct.fetchSnapshot) {
      return null;
    }

    try {
      const snapshot = await direct.fetchSnapshot(credential, fetchedAt);
      if (epoch !== this.credentialEpoch) {
        return this.clearedEnvelope();
      }
      const envelope = this.quotaService.acceptDirectSnapshot(snapshot);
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
        this.quotaService.clearSnapshot();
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
          error: {
            code: `${this.adapter.errorPrefix}_AUTH_REQUIRED`,
            message: error.message,
          },
        };
      }
      const message =
        error instanceof Error
          ? error.message
          : this.adapter.messages.syncFallback;
      this.lastError = message;
      this.touch();
      return this.errorEnvelope(
        `${this.adapter.errorPrefix}_${
          error instanceof ProviderError ? error.code : "ERROR"
        }`,
        message,
      );
    }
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

  private async readUsableCredential(): Promise<string | null> {
    if (!this.credentialSource) {
      return null;
    }
    try {
      const header = await readSourceCredential(this.credentialSource);
      if (!header) {
        return null;
      }
      const usable = this.adapter.direct?.isCredentialUsable;
      if (usable && !usable(header)) {
        return null;
      }
      return header;
    } catch {
      return null;
    }
  }

  private async hasDirectCredential(): Promise<boolean> {
    if (!this.adapter.direct) {
      return false;
    }
    const header = await this.readUsableCredential();
    if (this.adapter.direct.mode === "envelope") {
      return Boolean(header);
    }
    return Boolean(header);
  }

  private clearedEnvelope(): QuotaEnvelope<TSnapshot> {
    return {
      status: "not_configured",
      snapshot: null,
      stale: false,
      cached: false,
      checkedAt: this.now().toISOString(),
      error: {
        code: `${this.adapter.errorPrefix}_NOT_CONFIGURED`,
        message: "凭据已清除，请重新登录或粘贴新的凭据。",
      },
    };
  }

  private errorEnvelope(
    code: string,
    message: string,
    status: "error" | "auth_required" = "error",
  ): QuotaEnvelope<TSnapshot> {
    const snapshot =
      status === "auth_required" ? null : this.quotaService.peekSnapshot();
    return {
      status,
      snapshot,
      stale: snapshot !== null,
      cached: false,
      checkedAt: this.now().toISOString(),
      error: { code, message },
    };
  }

  private async launchPersistentContext(
    mode: "login" | "sync",
  ): Promise<BrowserContext> {
    await mkdir(this.profileDir, { recursive: true });
    const login = mode === "login";
    const launchOptions: NonNullable<
      Parameters<typeof chromium.launchPersistentContext>[1]
    > = {
      headless: this.headless,
      viewport: login ? this.adapter.loginViewport : this.adapter.syncViewport,
      locale: "zh-CN",
      args: chromiumMemoryArgs(),
    };
    if (login) {
      const deviceScaleFactor =
        this.adapter.loginDeviceScaleFactor ??
        (this.adapter.loginViewport.width >= 900 ? 2 : undefined);
      if (deviceScaleFactor) {
        launchOptions.deviceScaleFactor = deviceScaleFactor;
      }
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

  private makeHookContext(
    runId: number,
    page: Page,
    context: BrowserContext,
  ): BrowserHookContext<TSnapshot> {
    const self = this;
    return {
      runId,
      page,
      context,
      profileDir: this.profileDir,
      cookieDomain: this.adapter.cookieDomain,
      get attachment() {
        return self.attachment;
      },
      now: () => self.now(),
      isActive: () => self.loginRunId === runId,
      sleep,
      setMessage: (message) => {
        self.loginMessage = message;
        self.touch();
      },
      setLoginState: (state) => {
        self.loginState = state;
        self.touch();
      },
      setError: (error) => {
        self.loginError = error;
        self.touch();
      },
      touch: () => self.touch(),
      getStoredCredential: async () => {
        if (!self.credentialSource) {
          return null;
        }
        return readSourceCredential(self.credentialSource).catch(() => null);
      },
      collect: (phase, pageOverride) =>
        self.collectWithAdapter(
          pageOverride ?? page,
          context,
          phase,
        ),
      finishLogin: (snapshot) => self.finishLogin(runId, snapshot),
      captureScreenshot: (target, stateKey) =>
        self.captureScreenshot(target, runId, stateKey),
      updateScreenshot: (buffer) => self.updateScreenshot(buffer, runId),
      getScreenshot: () => self.screenshot,
      expireLogin: (error, state) => self.expireLogin(runId, error, state),
      clearServiceSnapshot: () => self.quotaService.clearSnapshot(),
      attach: (value) => {
        self.attachment = value;
      },
      attached: <T>() => self.attachment as T | undefined,
    };
  }

  private async startLoginInternal(reset: boolean): Promise<PlaywrightStatus> {
    await this.closeLoginContext();
    if (this.syncInFlight) {
      await this.syncInFlight.catch(() => undefined);
    }

    this.loginState = "starting";
    this.loginMessage = this.adapter.messages.starting;
    this.loginError = null;
    this.lastError = null;
    this.screenshot = null;
    this.screenshotVersion = null;
    this.attachment = undefined;
    this.touch();

    if (reset) {
      this.credentialEpoch += 1;
      await rm(this.profileDir, { recursive: true, force: true });
      await this.clearMarker();
      if (this.adapter.resetClearsJar) {
        await clearPlaywrightCookieJar(this.cookieJarPath);
      }
      this.loggedIn = false;
      this.lastSyncAt = null;
      if (this.adapter.resetClearsSnapshot) {
        this.quotaService.clearSnapshot();
      }
      await this.adapter.onReset?.({
        profileDir: this.profileDir,
        now: this.now,
      });
    } else if (this.adapter.direct) {
      const direct = await this.syncWithDirectCookie();
      if (direct?.status === "ok") {
        return this.getStatus();
      }
      this.loginState = "starting";
      this.loginMessage = this.adapter.messages.starting;
      this.loginError = null;
      this.touch();
    }

    const runId = ++this.loginRunId;
    let context: BrowserContext | null = null;

    try {
      let prePage: Page | null = null;
      if (this.adapter.beforeLoginContext) {
        // beforeLoginContext runs before the browser launches; page is not needed yet.
        prePage = null;
      }
      if (this.adapter.beforeLoginContext) {
        const placeholder = this.makeHookContext(
          runId,
          undefined as unknown as Page,
          undefined as unknown as BrowserContext,
        );
        await this.adapter.beforeLoginContext(placeholder, { reset });
      }

      context = await this.launchPersistentContext("login");
      if (this.loginRunId !== runId) {
        await context.close().catch(() => undefined);
        return this.getStatus();
      }
      this.loginContext = context;
      if (this.adapter.cookieDomain) {
        await restoreAuthCookies(context, this.cookieJarPath, this.adapter.cookieDomain);
      }
      const page = await this.prepareSinglePage(context);
      page.setDefaultTimeout(15_000);
      const hookCtx = this.makeHookContext(runId, page, context);

      await this.adapter.onLoginPage?.(hookCtx);
      await this.adapter.beforeLoginGoto?.(hookCtx);
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }

      await page.goto(this.adapter.entryUrl, {
        waitUntil: "domcontentloaded",
        timeout: 45_000,
      });
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }
      await page.waitForTimeout(this.adapter.loginSettleMs ?? 1_500);
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }

      const prepared = await this.adapter.prepareLogin?.(hookCtx);
      if (this.loginRunId !== runId) {
        return this.getStatus();
      }
      if (prepared?.snapshot) {
        await this.finishLogin(runId, prepared.snapshot);
        return this.getStatus();
      }

      this.loginState = "waiting_login";
      this.loginMessage =
        prepared?.waitingMessage ?? this.adapter.messages.waiting;
      this.loginError = null;
      this.touch();

      await this.captureScreenshot(page, runId);
      if (this.adapter.runLoginLoop) {
        const loopCtx: LoginLoopContext<TSnapshot> = {
          ...this.makeHookContext(runId, page, context),
          loginTimeoutMs: this.loginTimeoutMs,
        };
        void this.adapter.runLoginLoop(loopCtx).catch(async (error: unknown) => {
          if (this.loginRunId !== runId) {
            return;
          }
          const detail =
            error instanceof Error ? error.message : String(error ?? "未知错误");
          await this.expireLogin(runId, `登录流程异常：${detail}`, "error");
        });
      } else {
        void this.runLoginLoop(runId, page);
      }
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

  private async collectWithAdapter(
    page: Page,
    context: BrowserContext,
    phase: "login" | "sync",
  ): Promise<BrowserCollectResult<TSnapshot>> {
    const runId = phase === "sync" ? 0 : this.loginRunId;
    const hookCtx = this.makeHookContext(runId, page, context);
    try {
      return await this.adapter.collect(hookCtx, phase);
    } catch (error) {
      const message =
        error instanceof Error ? error.message.split("\n")[0] : String(error);
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: message || "未知错误",
      };
    }
  }

  private async captureScreenshot(
    page: Page,
    runId: number,
    stateKey?: unknown,
  ): Promise<void> {
    if (this.loginRunId !== runId) {
      return;
    }
    try {
      let buffer: Buffer | null = null;
      if (this.adapter.captureLoginScreenshot) {
        const hookCtx = this.makeHookContext(
          runId,
          page,
          this.loginContext ?? (undefined as unknown as BrowserContext),
        );
        buffer = await this.adapter
          .captureLoginScreenshot({ ...hookCtx, attachment: stateKey })
          .catch(() => null);
      } else {
        buffer = await captureWithConfig(page, this.adapter.capture);
      }
      if (this.loginRunId !== runId) {
        return;
      }
      this.updateScreenshot(buffer, runId);
    } catch {
      // A screenshot failure should never abort login polling.
    }
  }

  private updateScreenshot(buffer: Buffer | null, runId: number): void {
    if (this.loginRunId !== runId) {
      return;
    }
    if (buffer && (!this.screenshot || !this.screenshot.equals(buffer))) {
      this.screenshot = buffer;
      this.screenshotCounter += 1;
      this.screenshotVersion = this.screenshotCounter;
    }
    this.touch();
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

      const hookCtx = this.makeHookContext(runId, page, context);
      let target: Page | null = page;
      try {
        target = this.adapter.selectLoginTarget
          ? this.adapter.selectLoginTarget(hookCtx)
          : page;
      } catch {
        target = null;
      }
      if (target) {
        const result = await this.collectWithAdapter(target, context, "login");
        if (this.loginRunId !== runId) {
          return;
        }
        if (result.ok && result.snapshot) {
          await this.finishLogin(runId, result.snapshot);
          return;
        }
        if (result.code === "AUTH_REQUIRED" && this.adapter.messages.scanning) {
          this.loginMessage = this.adapter.messages.scanning;
          this.touch();
        }
      }

      if (Date.now() >= nextScreenshotAt) {
        const shotPage = target ?? page;
        await this.captureScreenshot(shotPage, runId);
        nextScreenshotAt = Date.now() + SCREENSHOT_INTERVAL_MS;
      }
    }

    if (this.loginRunId === runId) {
      await this.expireLogin(runId, this.adapter.messages.timeout);
    }
  }

  private async expireLogin(
    runId: number,
    error: string,
    state: "expired" | "error" = "expired",
  ): Promise<void> {
    if (this.loginRunId !== runId) {
      return;
    }
    await this.closeLoginContext();
    this.loginState = state;
    this.loginMessage = null;
    this.loginError = error;
    this.screenshot = null;
    this.screenshotVersion = null;
    this.touch();
  }

  private async finishLogin(
    runId: number,
    snapshot: TSnapshot,
  ): Promise<void> {
    if (this.loginRunId !== runId) {
      return;
    }

    this.loginRunId += 1;
    this.loginMessage = this.adapter.messages.finishingLogin;
    this.touch();

    const context = this.loginContext;
    this.loginContext = null;
    let cookies: Awaited<ReturnType<typeof captureAuthCookies>> = [];
    if (context) {
      if (this.adapter.cookieDomain) {
        cookies = await captureAuthCookies(context, this.adapter.cookieDomain).catch(
          () => [],
        );
      }
      await Promise.race([context.close().catch(() => undefined), sleep(5_000)]);
    }

    try {
      if (this.adapter.acceptMode === "ingested") {
        this.quotaService.acceptIngestedSnapshot(snapshot);
      } else {
        this.quotaService.acceptSnapshot(snapshot);
      }
      this.loggedIn = true;
      this.lastSyncAt = snapshot.fetchedAt;
      this.lastError = null;
      this.loginState = "authenticated";
      this.loginMessage = null;
      this.loginError = null;
      this.screenshot = null;
      this.screenshotVersion = null;
      if (
        cookies.length > 0 &&
        this.adapter.cookieDomain
      ) {
        await writePlaywrightCookieJar(
          this.cookieJarPath,
          cookies,
          this.adapter.cookieDomain,
        );
      }
      await this.writeMarker(this.lastSyncAt);
      this.touch();
    } catch (error) {
      this.loginState = "error";
      this.loginMessage = null;
      this.loginError = `${this.adapter.messages.parseErrorPrefix}${
        error instanceof Error ? error.message : String(error)
      }`;
      this.touch();
    }
  }

  private async runSync(): Promise<QuotaEnvelope<TSnapshot>> {
    const epoch = this.credentialEpoch;
    this.syncing = true;
    this.touch();
    let context: BrowserContext | null = null;

    try {
      context = await this.launchPersistentContext("sync");
      this.syncContext = context;
      if (this.adapter.cookieDomain) {
        await restoreAuthCookies(context, this.cookieJarPath, this.adapter.cookieDomain);
      }
      if (epoch !== this.credentialEpoch) {
        return this.clearedEnvelope();
      }

      const page = await this.prepareSinglePage(context);
      page.setDefaultTimeout(15_000);
      const hookCtx = this.makeHookContext(0, page, context);
      if (this.adapter.onSyncPage) {
        const syncCtx: SyncPageContext<TSnapshot> = {
          ...hookCtx,
          syncUrl: this.adapter.syncUrl ?? this.adapter.entryUrl,
        };
        await this.adapter.onSyncPage(syncCtx);
      }

      if (this.adapter.gotoOnSync !== false) {
        await page.goto(this.adapter.syncUrl ?? this.adapter.entryUrl, {
          waitUntil: "domcontentloaded",
          timeout: 45_000,
        });
        const settle = this.adapter.syncSettleMs ?? 1_200;
        if (settle > 0) {
          await page.waitForTimeout(settle);
        }
      }
      if (epoch !== this.credentialEpoch) {
        return this.clearedEnvelope();
      }

      const result = await this.collectWithAdapter(page, context, "sync");
      if (epoch !== this.credentialEpoch) {
        return this.clearedEnvelope();
      }

      if (!result.ok || !result.snapshot) {
        const isAuth = result.code === "AUTH_REQUIRED";
        const message = isAuth
          ? this.adapter.messages.syncAuthRequired
          : result.message || this.adapter.messages.syncFallback;
        if (isAuth) {
          this.quotaService.clearSnapshot();
          this.loggedIn = false;
          this.loginState = "expired";
          this.loginMessage = null;
          this.loginError = message;
          this.lastError = message;
          this.lastSyncAt = null;
          this.screenshot = null;
          this.screenshotVersion = null;
          await this.clearMarker();
          if (this.adapter.clearJarOnSyncAuth) {
            await clearPlaywrightCookieJar(this.cookieJarPath);
          }
          this.touch();
        } else {
          this.lastError = message;
          this.touch();
        }
        const code = isAuth
          ? `${this.adapter.errorPrefix}_AUTH_REQUIRED`
          : `${this.adapter.errorPrefix}_${result.code ?? "ERROR"}`;
        if (isAuth && this.adapter.syncAuthStatus === "auth_required") {
          return {
            status: "auth_required",
            snapshot: null,
            stale: false,
            cached: false,
            checkedAt: this.now().toISOString(),
            error: { code, message },
          };
        }
        return this.errorEnvelope(code, message);
      }

      const snapshot = result.snapshot;
      const envelope =
        this.adapter.acceptMode === "ingested"
          ? this.quotaService.acceptIngestedSnapshot(snapshot)
          : this.quotaService.acceptSnapshot(snapshot);
      this.loggedIn = true;
      this.lastSyncAt = snapshot.fetchedAt;
      this.lastError = null;
      if (this.loginState === "expired" || this.loginState === "error") {
        this.loginState = "idle";
        this.loginMessage = null;
        this.loginError = null;
      }
      if (this.adapter.cookieDomain) {
        const cookies = await captureAuthCookies(
          context,
          this.adapter.cookieDomain,
        ).catch(() => []);
        if (cookies.length > 0) {
          await writePlaywrightCookieJar(
            this.cookieJarPath,
            cookies,
            this.adapter.cookieDomain,
          );
        }
      }
      await this.writeMarker(this.lastSyncAt);
      this.touch();
      return envelope;
    } catch (error) {
      const message = this.describeError(error, false);
      this.lastError = message;
      this.touch();
      return this.errorEnvelope(`${this.adapter.errorPrefix}_ERROR`, message);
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
      ? `无法启动${this.adapter.messages.flowName} Playwright 登录流程：${firstLine}`
      : `${this.adapter.messages.flowName}采集失败：${firstLine}`;
  }
}

async function captureWithConfig(
  page: Page,
  config: ScreenshotCaptureConfig | undefined,
): Promise<Buffer | null> {
  if (config?.strategy === "page" || !config) {
    return page.screenshot({ type: "png", timeout: 8_000 });
  }

  if (config.iframeSelector) {
    const frame = page.locator(config.iframeSelector).first();
    if (
      (await frame.count()) > 0 &&
      (await frame.isVisible().catch(() => false))
    ) {
      return frame.screenshot({ type: "png", timeout: 8_000 }).catch(() => null) ??
        page.screenshot({ type: "png", timeout: 8_000 });
    }
    return page.screenshot({ type: "png", timeout: 8_000 });
  }

  const selectors = config.selectors ?? [];
  const minSize = config.minSize ?? 0;
  const maxCount = config.maxCount ?? 1;
  for (const selector of selectors) {
    const locator = page.locator(selector);
    const count = Math.min(await locator.count().catch(() => 0), maxCount);
    const candidates: Locator[] = [];
    let best: Locator | null = null;
    let bestArea = 0;
    const indices: number[] = [];
    for (let index = 0; index < count; index += 1) {
      indices.push(config.preferLast ? count - 1 - index : index);
    }
    for (const index of indices) {
      const element = locator.nth(index);
      if (!(await element.isVisible().catch(() => false))) {
        continue;
      }
      const box = await element.boundingBox().catch(() => null);
      if (!box || box.width < minSize || box.height < minSize) {
        continue;
      }
      if (config.maxSquareRatio !== undefined) {
        const ratio =
          Math.abs(box.width - box.height) / Math.max(box.width, box.height);
        if (ratio > config.maxSquareRatio) {
          continue;
        }
      }
      if (config.largestSquare) {
        const area = box.width * box.height;
        if (area > bestArea) {
          bestArea = area;
          best = element;
        }
      } else {
        candidates.push(element);
        break;
      }
    }
    const chosen = config.largestSquare
      ? best
      : (candidates[0] ?? null);
    if (!chosen) {
      continue;
    }
    if (config.clipPadRatio !== undefined) {
      const box = await chosen.boundingBox().catch(() => null);
      if (box) {
        const pad = Math.max(
          12,
          Math.round(Math.min(box.width, box.height) * config.clipPadRatio),
        );
        const buffer = await page
          .screenshot({
            type: "png",
            timeout: 8_000,
            clip: {
              x: Math.max(0, Math.round(box.x - pad)),
              y: Math.max(0, Math.round(box.y - pad)),
              width: Math.round(box.width + pad * 2),
              height: Math.round(box.height + pad * 2),
            },
          })
          .catch(() => null);
        if (buffer) {
          return buffer;
        }
      }
    }
    const buffer = await chosen
      .screenshot({ type: "png", timeout: 8_000 })
      .catch(() => null);
    if (buffer) {
      return buffer;
    }
  }
  return page.screenshot({ type: "png", timeout: 8_000 });
}

import type { BrowserContext, Page } from "playwright-core";
import type { CredentialSourceLike } from "../core/credential-source.js";
import type {
  ProviderSnapshotBase,
  QuotaEnvelope,
} from "../core/types.js";
import type { ProviderQuotaService } from "../core/quota-service.js";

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
  stopAutoSync?(): void;
  close(): Promise<void>;
  clearCredentials?(): Promise<void>;
}

export interface BrowserCollectorOptions {
  profileDir: string;
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollIntervalMs: number;
  loginTimeoutMs: number;
  credentialSource?: CredentialSourceLike | undefined;
  now?: (() => Date) | undefined;
}

export interface BrowserCollectResult<TSnapshot> {
  ok: boolean;
  code?: string;
  message?: string;
  snapshot?: TSnapshot;
}

export interface ScreenshotCaptureConfig {
  /** Element selectors checked in order before falling back to a page shot. */
  selectors?: string[];
  /** Optional iframe/embedded widget selector (e.g. WeChat QR iframe). */
  iframeSelector?: string;
  /** Minimum rendered box (CSS px) to qualify as a QR candidate. */
  minSize?: number;
  /** Maximum width/height ratio difference for square QR candidates. */
  maxSquareRatio?: number;
  /** Limit candidates scanned per selector. */
  maxCount?: number;
  /** Pick the largest square candidate instead of the first visible one. */
  largestSquare?: boolean;
  /** Use the last match instead of the first. */
  preferLast?: boolean;
  /** Capture a padded page clip around the candidate rather than the element itself. */
  clipPadRatio?: number;
  /** "page" always screenshots the full viewport. */
  strategy?: "auto" | "page" | "element" | "clip" | "iframe";
}

export interface BrowserProviderMessages {
  starting: string;
  waiting: string;
  scanning?: string;
  timeout: string;
  finishingLogin: string;
  loginPendingStarting: string;
  loginPendingWaiting: string;
  notLoggedIn: string;
  syncNotLoggedIn: string;
  syncAuthRequired: string;
  syncFallback: string;
  directAuthFallback?: string;
  parseErrorPrefix: string;
  flowName: string;
}

export interface DirectCookieAdapter<TSnapshot extends ProviderSnapshotBase> {
  mode: "snapshot" | "envelope";
  /** Require a syntactically present cookie before attempting direct sync. */
  requiresCredential: boolean;
  isCredentialUsable?: (cookie: string) => boolean;
  /** Mode "snapshot": fetch and normalize using the given cookie header. */
  fetchSnapshot?: (cookie: string, fetchedAt: Date) => Promise<TSnapshot>;
  /** Mode "envelope": platform client already returns a full QuotaEnvelope. */
  fetchEnvelope?: () => Promise<QuotaEnvelope>;
  /** Whether ok snapshots from mode "envelope" are accepted as browser snapshots or direct cache. */
  acceptMode?: "browser" | "direct";
}

export interface BrowserHookContext<
  TSnapshot extends ProviderSnapshotBase = ProviderSnapshotBase,
> {
  runId: number;
  page: Page;
  context: BrowserContext;
  profileDir: string;
  cookieDomain?: string | undefined;
  attachment?: unknown;
  now(): Date;
  isActive(): boolean;
  sleep(ms: number): Promise<void>;
  setMessage(message: string | null): void;
  setLoginState(state: PlaywrightLoginState): void;
  setError(message: string | null): void;
  touch(): void;
  getStoredCredential(): Promise<string | null>;
  collect(phase: "login" | "sync", pageOverride?: Page): Promise<BrowserCollectResult<TSnapshot>>;
  finishLogin(snapshot: TSnapshot): Promise<void>;
  captureScreenshot(page: Page, stateKey?: unknown): Promise<void>;
  updateScreenshot(buffer: Buffer | null): void;
  getScreenshot(): Buffer | null;
  expireLogin(error: string, state?: "expired" | "error"): Promise<void>;
  clearServiceSnapshot(): void;
  attach<T>(value: T): void;
  attached<T>(): T | undefined;
}

export interface LoginLoopContext<
  TSnapshot extends ProviderSnapshotBase = ProviderSnapshotBase,
> extends BrowserHookContext<TSnapshot> {
  loginTimeoutMs: number;
}

export interface SyncPageContext<
  TSnapshot extends ProviderSnapshotBase = ProviderSnapshotBase,
> extends BrowserHookContext<TSnapshot> {
  syncUrl: string;
}

export type LoginPrepareResult<TSnapshot> = {
  snapshot?: TSnapshot;
  waitingMessage?: string;
};

export interface BrowserProviderAdapter<
  TSnapshot extends ProviderSnapshotBase = ProviderSnapshotBase,
> {
  id: string;
  errorPrefix: string;
  storagePrefix: string;
  entryUrl: string;
  syncUrl?: string;
  cookieDomain?: string;
  loginViewport: { width: number; height: number };
  loginDeviceScaleFactor?: number;
  syncViewport: { width: number; height: number };
  loginSettleMs?: number;
  syncSettleMs?: number;
  gotoOnSync?: boolean;
  resetClearsJar?: boolean;
  resetClearsSnapshot?: boolean;
  allowProfileSyncWithoutMarker?: boolean;
  clearJarOnSyncAuth?: boolean;
  syncAuthStatus?: "error" | "auth_required";
  acceptMode?: "snapshot" | "ingested";
  capture?: ScreenshotCaptureConfig;
  messages: BrowserProviderMessages;
  direct?: DirectCookieAdapter<TSnapshot> | undefined;
  /** Called before launching a login browser (e.g. seed fallback profile). */
  beforeLoginContext?: (
    ctx: BrowserHookContext<TSnapshot>,
    options: { reset: boolean },
  ) => Promise<void> | void;
  /** Called after page creation and before navigation (listeners/guards). */
  onLoginPage?: (ctx: BrowserHookContext<TSnapshot>) => Promise<void>;
  /** Called after page creation, before navigation (cookie import etc.). */
  beforeLoginGoto?: (ctx: BrowserHookContext<TSnapshot>) => Promise<void>;
  /** Called after navigation + settle; performs platform interactions or detects existing login. */
  prepareLogin?: (
    ctx: BrowserHookContext<TSnapshot>,
  ) => Promise<LoginPrepareResult<TSnapshot> | void>;
  /** Custom login loop for platforms with multi-step login flows. */
  runLoginLoop?: (ctx: LoginLoopContext<TSnapshot>) => Promise<void>;
  /** Custom screenshot hook (e.g. Doubao QR proxy state). */
  captureLoginScreenshot?: (ctx: BrowserHookContext<TSnapshot>) => Promise<Buffer | null>;
  /** Called after sync page creation, before navigation (route interception/listeners). */
  onSyncPage?: (ctx: SyncPageContext<TSnapshot>) => Promise<void>;
  /** Called after navigation + settle (or immediately when gotoOnSync=false). */
  collect: (
    ctx: BrowserHookContext<TSnapshot>,
    phase: "login" | "sync",
  ) => Promise<BrowserCollectResult<TSnapshot>>;
  /** Default login target selection; return null when collection should be skipped this tick. */
  selectLoginTarget?: (
    ctx: BrowserHookContext<TSnapshot>,
  ) => Page | null;
  /** Optional hook for lifecycle cleanup/reset side effects. */
  onReset?: (ctx: { profileDir: string; now(): Date }) => Promise<void> | void;
}

export type BrowserAdapterFactory<TSnapshot extends ProviderSnapshotBase> =
  (deps: { now: () => Date }) => BrowserProviderAdapter<TSnapshot>;

export type { ProviderQuotaService, CredentialSourceLike };

import type { BrowserContext } from "playwright-core";
import {
  ProviderPlaywrightCollector,
  type GenericCollectorOptions,
} from "../../browser/collector.js";
import type {
  BrowserProviderAdapter,
  BrowserProviderMessages,
  BrowserHookContext,
  PlaywrightController,
  PlaywrightStatus,
} from "../../browser/types.js";
import { ProviderError } from "../../core/errors.js";
import type { QuotaEnvelope } from "../../core/types.js";
import { ANTDIGITAL_BASE_URL, ANTDIGITAL_USAGE_URL } from "./constants.js";
import type { AntDigitalQuotaFetcher } from "./client.js";
import { hasAntDigitalCookie, type AntDigitalCookieSource } from "./cookie.js";
import { normalizeAntDigitalSnapshot } from "./normalize.js";
import type { AntDigitalService } from "./service.js";
import type { AntDigitalSnapshot } from "./types.js";

export type AntDigitalPlaywrightStatus = PlaywrightStatus;

export interface AntDigitalPlaywrightController {
  getStatus(): AntDigitalPlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<AntDigitalPlaywrightStatus>;
  cancelLogin(): Promise<AntDigitalPlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope<AntDigitalSnapshot>>;
  startAutoSync(): void;
  close(): Promise<void>;
  clearCredentials?(): Promise<void>;
}

export interface AntDigitalPlaywrightCollectorOptions {
  profileDir: string;
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollIntervalMs: number;
  loginTimeoutMs: number;
  antdigitalService: AntDigitalService;
  fetcher: AntDigitalQuotaFetcher;
  cookieSource?: AntDigitalCookieSource | undefined;
  now?: () => Date;
}

const QR_WAIT_MS = 20_000;
const QR_SELECTORS = ["canvas"];

function isAntDigitalHost(hostname: string): boolean {
  return hostname === "maas.antdigital.com" || hostname === "antdigital.com";
}

const MESSAGES: BrowserProviderMessages = {
  starting: "正在启动浏览器并加载蚂蚁数科 MaaS 登录页…",
  waiting:
    "请使用支付宝扫描二维码登录蚂蚁数科 MaaS（也可在有头浏览器窗口切换账密 / 手机号登录）；登录成功后会自动采集 Credits 与套餐包。",
  scanning: "已打开登录页，正在等待支付宝扫码登录；扫码确认后会自动跳转并采集额度…",
  timeout: "登录等待超时，请点击「刷新登录页」重新加载二维码。",
  finishingLogin: "登录成功，正在采集蚂蚁数科 MaaS 额度…",
  loginPendingStarting: "正在启动蚂蚁数科 MaaS 登录，请稍候。",
  loginPendingWaiting: "正在等待蚂蚁数科 MaaS 登录，请先完成扫码登录。",
  notLoggedIn:
    "蚂蚁数科 MaaS 尚未登录，请先点击「启动蚂蚁数科扫码登录」或粘贴 Cookie。",
  syncNotLoggedIn: "蚂蚁数科 MaaS 尚未登录，请先完成扫码登录。",
  syncAuthRequired: "蚂蚁数科 MaaS 登录态已失效或尚未登录，请重新扫码登录。",
  syncFallback: "蚂蚁数科 MaaS 额度采集失败。",
  parseErrorPrefix: "登录成功但额度解析失败：",
  flowName: "蚂蚁数科 MaaS",
};

async function cookieHeaderFromContext(context: BrowserContext): Promise<string> {
  const cookies = await context.cookies(`${ANTDIGITAL_BASE_URL}/`);
  return cookies
    .filter((cookie) => cookie.name !== "" && cookie.value !== "")
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

export function createAntDigitalBrowserAdapter(
  now: () => Date,
  fetcher: AntDigitalQuotaFetcher,
): BrowserProviderAdapter<AntDigitalSnapshot> {
  const collectFromContext = async (
    ctx: BrowserHookContext<AntDigitalSnapshot>,
  ): Promise<{
    ok: boolean;
    code?: string;
    message?: string;
    snapshot?: AntDigitalSnapshot;
  }> => {
    try {
      const header = await cookieHeaderFromContext(ctx.context);
      if (!header) {
        return {
          ok: false,
          code: "AUTH_REQUIRED",
          message: "蚂蚁数科 MaaS 尚未登录或登录态已失效，请重新扫码登录。",
        };
      }
      const raw = await fetcher.fetchQuota(header);
      const snapshot = normalizeAntDigitalSnapshot(raw, now(), "playwright");
      return { ok: true, snapshot };
    } catch (error) {
      if (error instanceof ProviderError) {
        return { ok: false, code: error.code, message: error.message };
      }
      return {
        ok: false,
        code: "ERROR",
        message:
          error instanceof Error ? error.message : "读取蚂蚁数科 MaaS 额度失败。",
      };
    }
  };

  return {
    id: "antdigital",
    errorPrefix: "ANTDIGITAL",
    storagePrefix: "antdigital",
    entryUrl: ANTDIGITAL_USAGE_URL,
    cookieDomain: "antdigital.com",
    loginViewport: { width: 1280, height: 900 },
    syncViewport: { width: 480, height: 320 },
    gotoOnSync: false,
    resetClearsJar: true,
    resetClearsSnapshot: true,
    allowProfileSyncWithoutMarker: true,
    clearJarOnSyncAuth: true,
    capture: {
      selectors: QR_SELECTORS,
      minSize: 80,
      maxCount: 1,
    },
    messages: MESSAGES,
    direct: {
      mode: "snapshot",
      requiresCredential: true,
      isCredentialUsable: hasAntDigitalCookie,
      fetchSnapshot: async (cookie, fetchedAt) =>
        normalizeAntDigitalSnapshot(await fetcher.fetchQuota(cookie), fetchedAt),
    },
    prepareLogin: async (ctx) => {
      try {
        const hostname = new URL(ctx.page.url()).hostname;
        if (isAntDigitalHost(hostname)) {
          const result = await collectFromContext(ctx);
          if (result.ok && result.snapshot) {
            return { snapshot: result.snapshot };
          }
        }
      } catch {
        // Fall through to QR login page.
      }
      if (!ctx.isActive()) {
        return;
      }
      for (const selector of QR_SELECTORS) {
        try {
          await ctx.page.waitForSelector(selector, {
            state: "visible",
            timeout: Math.min(QR_WAIT_MS, 10_000),
          });
          break;
        } catch {
          // Slow page or different layout: still show screenshot and poll.
        }
      }
      return { waitingMessage: MESSAGES.waiting };
    },
    selectLoginTarget: (ctx) => {
      try {
        return isAntDigitalHost(new URL(ctx.page.url()).hostname) ? ctx.page : null;
      } catch {
        return null;
      }
    },
    collect: (ctx) => collectFromContext(ctx),
  };
}

export class AntDigitalPlaywrightCollector extends ProviderPlaywrightCollector<AntDigitalSnapshot> {
  constructor(options: AntDigitalPlaywrightCollectorOptions) {
    const collectorOptions: GenericCollectorOptions<AntDigitalSnapshot> = {
      profileDir: options.profileDir,
      headless: options.headless,
      channel: options.channel,
      executablePath: options.executablePath,
      pollIntervalMs: options.pollIntervalMs,
      loginTimeoutMs: options.loginTimeoutMs,
      quotaService: options.antdigitalService,
      credentialSource: options.cookieSource,
      adapter: createAntDigitalBrowserAdapter(
        options.now ?? (() => new Date()),
        options.fetcher,
      ),
      now: options.now,
    };
    super(collectorOptions);
  }
}

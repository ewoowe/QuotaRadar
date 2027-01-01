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
import type { QuotaEnvelope } from "../../core/types.js";
import { QODER_DASHBOARD_URL } from "./constants.js";
import type { QoderDirectClient } from "./client.js";
import {
  hasQoderCookie,
  looksLikeSetCookieHeader,
  parseQoderCookies,
  type QoderCookieSource,
} from "./cookie.js";
import {
  buildQoderCollectExpression,
  type QoderCollectResult,
} from "./in-page.js";
import { normalizeQoderSnapshot } from "./normalize.js";
import type { QoderService } from "./service.js";
import type { QoderSnapshot } from "./types.js";

export type QoderPlaywrightStatus = PlaywrightStatus;

export interface QoderPlaywrightController {
  getStatus(): QoderPlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<QoderPlaywrightStatus>;
  cancelLogin(): Promise<QoderPlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope<QoderSnapshot>>;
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

const QR_WAIT_MS = 20_000;
const QR_SELECTORS = [
  'iframe[src*="qrcode"]',
  'iframe[src*="qr-code"]',
  '[class*="qrcode"]',
  '[id*="qrcode"]',
  ".login-qr",
];

function isQoderHost(hostname: string): boolean {
  return (
    hostname === "qoder.com.cn" ||
    hostname === "www.qoder.com.cn" ||
    hostname === "qoder.cn"
  );
}

const MESSAGES: BrowserProviderMessages = {
  starting: "正在启动浏览器并加载 Qoder CN 登录页…",
  waiting:
    "请在登录页使用阿里云账号完成登录（账号密码或手机验证码）；登录成功后会自动采集 Credits 用量。",
  scanning: "已打开登录页，正在等待完成阿里云账号登录…",
  timeout: "登录等待超时，请点击「刷新登录页」重新加载。",
  finishingLogin: "登录成功，正在采集 Qoder CN 用量…",
  loginPendingStarting: "正在启动 Qoder CN 登录，请稍候。",
  loginPendingWaiting: "正在等待 Qoder CN 账号登录，请先完成登录。",
  notLoggedIn: "Qoder CN 尚未登录，请先启动账号登录或配置 Cookie。",
  syncNotLoggedIn: "Qoder CN 尚未登录，请先启动账号登录或配置 Cookie。",
  syncAuthRequired: "Qoder CN 登录态已失效或尚未登录，请重新登录。",
  syncFallback: "Qoder CN 用量采集失败。",
  directAuthFallback: "Qoder CN 登录态已失效，请重新登录或粘贴新的 Cookie。",
  parseErrorPrefix: "登录成功但额度解析失败：",
  flowName: "Qoder CN",
};

async function collectFromPage(
  ctx: BrowserHookContext<QoderSnapshot>,
  phase: "login" | "sync",
): Promise<{ ok: boolean; code?: string; message?: string; snapshot?: QoderSnapshot }> {
  if (phase === "sync") {
    let hostname = "";
    let url = "";
    try {
      url = ctx.page.url();
      hostname = new URL(url).hostname;
    } catch {
      hostname = "";
    }
    if (!isQoderHost(hostname) || url.includes("/sso/login/")) {
      return {
        ok: false,
        code: "AUTH_REQUIRED",
        message: "Qoder CN 尚未登录或登录态已失效，请重新登录。",
      };
    }
  }
  try {
    const result: unknown = await ctx.page.evaluate(buildQoderCollectExpression());
    if (!result || typeof result !== "object" || !("ok" in result)) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: "Qoder CN 页面没有返回额度数据。",
      };
    }
    const parsed = result as QoderCollectResult;
    if (!parsed.ok) {
      return { ok: false, code: parsed.code, message: parsed.message };
    }
    return {
      ok: true,
      snapshot: normalizeQoderSnapshot(parsed.payload, ctx.now()),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: `在 Qoder CN 页面内执行采集失败：${message ?? "未知错误"}`,
    };
  }
}

export function createQoderBrowserAdapter(
  now: () => Date,
  directClient?: QoderDirectClient,
): BrowserProviderAdapter<QoderSnapshot> {
  return {
    id: "qoder",
    errorPrefix: "QODER",
    storagePrefix: "qoder",
    entryUrl: QODER_DASHBOARD_URL,
    cookieDomain: "qoder.com.cn",
    loginViewport: { width: 1000, height: 720 },
    syncViewport: { width: 480, height: 320 },
    resetClearsJar: false,
    syncAuthStatus: "error",
    clearJarOnSyncAuth: false,
    capture: {
      selectors: QR_SELECTORS,
      maxCount: 1,
    },
    messages: MESSAGES,
    direct: directClient
      ? {
          mode: "envelope",
          requiresCredential: true,
          isCredentialUsable: hasQoderCookie,
          fetchEnvelope: () => directClient.fetchSnapshot(),
          acceptMode: "browser",
        }
      : undefined,
    beforeLoginGoto: async (ctx) => {
      let importedCookie = false;
      let cookieHeader: string | null = null;
      try {
        cookieHeader = (await ctx.getStoredCredential()) ?? null;
        if (cookieHeader && hasQoderCookie(cookieHeader)) {
          await ctx.context.addCookies(parseQoderCookies(cookieHeader));
          importedCookie = true;
        }
      } catch {
        // Cookie import failures fall through to the normal login flow.
      }
      ctx.attach({ importedCookie, cookieHeader });
    },
    prepareLogin: async (ctx) => {
      let hostname = "";
      try {
        hostname = new URL(ctx.page.url()).hostname;
      } catch {
        hostname = "";
      }
      let loggedInAlready = false;
      if (isQoderHost(hostname)) {
        const result = await collectFromPage(ctx, "login");
        if (result.ok && result.snapshot) {
          return { snapshot: result.snapshot };
        }
        loggedInAlready = result.ok;
      }
      if (!ctx.isActive()) {
        return;
      }
      const state = (ctx.attached() as {
        importedCookie?: boolean;
        cookieHeader?: string | null;
      } | null) ?? {};
      if (!loggedInAlready && state.importedCookie) {
        await ctx.context.clearCookies().catch(() => undefined);
        await ctx.page
          .reload({ waitUntil: "domcontentloaded", timeout: 45_000 })
          .catch(() => undefined);
        ctx.setMessage(
          "导入的 Cookie 无效或已过期，请在登录页完成阿里云账号登录，或重新复制用量页 Cookie。",
        );
      } else if (!loggedInAlready && state.cookieHeader) {
        ctx.setMessage(
          looksLikeSetCookieHeader(state.cookieHeader)
            ? "复制的是 Set-Cookie 响应头，不是 Request Headers 里的完整 Cookie；请重新复制 Cookie 请求头。"
            : "Cookie 未被识别为登录态，请在登录页完成阿里云账号登录。",
        );
      }
      if (!loggedInAlready) {
        await ctx.page.waitForTimeout(1_000);
        for (const selector of QR_SELECTORS) {
          try {
            await ctx.page.waitForSelector(selector, {
              state: "visible",
              timeout: Math.min(QR_WAIT_MS, 8_000),
            });
            break;
          } catch {
            // Slow page or different layout: still show screenshot and poll.
          }
        }
      }
      return { waitingMessage: MESSAGES.waiting };
    },
    selectLoginTarget: (ctx) => {
      try {
        const url = ctx.page.url();
        return isQoderHost(new URL(url).hostname) && !url.includes("/sso/login/")
          ? ctx.page
          : null;
      } catch {
        return null;
      }
    },
    collect: (ctx, phase) => collectFromPage(ctx, phase),
  };
}

export class QoderPlaywrightCollector extends ProviderPlaywrightCollector<QoderSnapshot> {
  constructor(options: QoderPlaywrightCollectorOptions) {
    const collectorOptions: GenericCollectorOptions<QoderSnapshot> = {
      profileDir: options.profileDir,
      headless: options.headless,
      channel: options.channel,
      executablePath: options.executablePath,
      pollIntervalMs: options.pollIntervalMs,
      loginTimeoutMs: options.loginTimeoutMs,
      quotaService: options.qoderService,
      credentialSource: options.cookieSource,
      adapter: createQoderBrowserAdapter(
        options.now ?? (() => new Date()),
        options.directClient,
      ),
      now: options.now,
    };
    super(collectorOptions);
  }
}

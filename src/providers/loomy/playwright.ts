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
import { LOOMY_USAGE_URL } from "./constants.js";
import type { LoomyDirectClient } from "./client.js";
import {
  hasLoomyCookie,
  looksLikeSetCookieHeader,
  parseLoomyCookies,
  type LoomyCookieSource,
} from "./cookie.js";
import {
  buildLoomyCollectExpression,
  type LoomyCollectResult,
} from "./in-page.js";
import { normalizeLoomySnapshot } from "./normalize.js";
import type { LoomyService } from "./service.js";
import type { LoomySnapshot } from "./types.js";

export type LoomyPlaywrightStatus = PlaywrightStatus;

export interface LoomyPlaywrightController {
  getStatus(): LoomyPlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<LoomyPlaywrightStatus>;
  cancelLogin(): Promise<LoomyPlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope<LoomySnapshot>>;
  startAutoSync(): void;
  close(): Promise<void>;
  clearCredentials?(): Promise<void>;
}

export interface LoomyPlaywrightCollectorOptions {
  profileDir: string;
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollIntervalMs: number;
  loginTimeoutMs: number;
  loomyService: LoomyService;
  cookieSource?: LoomyCookieSource | undefined;
  directClient?: LoomyDirectClient | undefined;
  now?: () => Date;
}

const LOGIN_FORM_WAIT_MS = 8_000;
const LOGIN_SELECTORS = [
  'input[type="tel"]',
  'input[inputmode="tel"]',
  'input[placeholder*="手机号"]',
  'input[placeholder*="手机"]',
];

function isLoomyHost(hostname: string): boolean {
  return hostname === "loomy.xunfei.cn";
}

const MESSAGES: BrowserProviderMessages = {
  starting: "正在启动浏览器并加载 Loomy 登录页…",
  waiting:
    "请在登录页使用手机号与短信验证码完成登录；登录成功后会自动采集 Loomy 积分用量。",
  scanning: "已打开登录页，正在等待完成手机号验证码登录…",
  timeout: "登录等待超时，请点击「刷新登录页」重新加载。",
  finishingLogin: "登录成功，正在采集 Loomy 用量…",
  loginPendingStarting: "正在启动 Loomy 登录，请稍候。",
  loginPendingWaiting: "正在等待 Loomy 账号登录，请先完成登录。",
  notLoggedIn: "Loomy 尚未登录，请先启动账号登录或配置 Cookie。",
  syncNotLoggedIn: "Loomy 尚未登录，请先启动账号登录或配置 Cookie。",
  syncAuthRequired: "Loomy 登录态已失效或尚未登录，请重新登录。",
  syncFallback: "Loomy 用量采集失败。",
  directAuthFallback: "Loomy 登录态已失效，请重新登录或粘贴新的 Cookie。",
  parseErrorPrefix: "登录成功但额度解析失败：",
  flowName: "Loomy",
};

async function collectFromPage(
  ctx: BrowserHookContext<LoomySnapshot>,
  phase: "login" | "sync",
): Promise<{ ok: boolean; code?: string; message?: string; snapshot?: LoomySnapshot }> {
  if (phase === "sync") {
    let hostname = "";
    let url = "";
    try {
      url = ctx.page.url();
      hostname = new URL(url).hostname;
    } catch {
      hostname = "";
    }
    if (!isLoomyHost(hostname) || url.includes("/auth/")) {
      return {
        ok: false,
        code: "AUTH_REQUIRED",
        message: "Loomy 尚未登录或登录态已失效，请重新登录。",
      };
    }
  }
  try {
    const result: unknown = await ctx.page.evaluate(buildLoomyCollectExpression());
    if (!result || typeof result !== "object" || !("ok" in result)) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: "Loomy 页面没有返回额度数据。",
      };
    }
    const parsed = result as LoomyCollectResult;
    if (!parsed.ok) {
      return { ok: false, code: parsed.code, message: parsed.message };
    }
    return {
      ok: true,
      snapshot: normalizeLoomySnapshot(parsed.payload, ctx.now()),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: `在 Loomy 页面内执行采集失败：${message ?? "未知错误"}`,
    };
  }
}

export function createLoomyBrowserAdapter(
  now: () => Date,
  directClient?: LoomyDirectClient,
): BrowserProviderAdapter<LoomySnapshot> {
  return {
    id: "loomy",
    errorPrefix: "LOOMY",
    storagePrefix: "loomy",
    entryUrl: LOOMY_USAGE_URL,
    cookieDomain: "loomy.xunfei.cn",
    loginViewport: { width: 1000, height: 720 },
    syncViewport: { width: 480, height: 320 },
    resetClearsJar: false,
    syncAuthStatus: "error",
    clearJarOnSyncAuth: false,
    capture: { strategy: "page" },
    messages: MESSAGES,
    direct: directClient
      ? {
          mode: "envelope",
          requiresCredential: true,
          isCredentialUsable: hasLoomyCookie,
          fetchEnvelope: () => directClient.fetchSnapshot(),
          acceptMode: "browser",
        }
      : undefined,
    beforeLoginGoto: async (ctx) => {
      let importedCookie = false;
      let cookieHeader: string | null = null;
      try {
        cookieHeader = (await ctx.getStoredCredential()) ?? null;
        if (cookieHeader && hasLoomyCookie(cookieHeader)) {
          await ctx.context.addCookies(parseLoomyCookies(cookieHeader));
          importedCookie = true;
        }
      } catch {
        // Cookie import failures fall through to the normal login flow.
      }
      ctx.attach({ importedCookie, cookieHeader });
    },
    prepareLogin: async (ctx) => {
      let hostname = "";
      let url = "";
      try {
        url = ctx.page.url();
        hostname = new URL(url).hostname;
      } catch {
        hostname = "";
      }
      let loggedInAlready = false;
      if (isLoomyHost(hostname) && !url.includes("/auth/")) {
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
          "导入的 Cookie 无效或已过期，请在登录页使用手机号验证码登录，或重新复制用量页 Cookie。",
        );
      } else if (!loggedInAlready && state.cookieHeader) {
        ctx.setMessage(
          looksLikeSetCookieHeader(state.cookieHeader)
            ? "复制的是 Set-Cookie 响应头，不是 Request Headers 里的完整 Cookie；请重新复制 Cookie 请求头。"
            : "Cookie 未被识别为登录态，请在登录页完成手机号验证码登录。",
        );
      }
      if (!loggedInAlready) {
        await ctx.page.waitForTimeout(1_000);
        for (const selector of LOGIN_SELECTORS) {
          try {
            await ctx.page.waitForSelector(selector, {
              state: "visible",
              timeout: Math.min(LOGIN_FORM_WAIT_MS, 8_000),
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
        return isLoomyHost(new URL(url).hostname) && !url.includes("/auth/")
          ? ctx.page
          : null;
      } catch {
        return null;
      }
    },
    collect: (ctx, phase) => collectFromPage(ctx, phase),
  };
}

export class LoomyPlaywrightCollector extends ProviderPlaywrightCollector<LoomySnapshot> {
  constructor(options: LoomyPlaywrightCollectorOptions) {
    const collectorOptions: GenericCollectorOptions<LoomySnapshot> = {
      profileDir: options.profileDir,
      headless: options.headless,
      channel: options.channel,
      executablePath: options.executablePath,
      pollIntervalMs: options.pollIntervalMs,
      loginTimeoutMs: options.loginTimeoutMs,
      quotaService: options.loomyService,
      credentialSource: options.cookieSource,
      adapter: createLoomyBrowserAdapter(
        options.now ?? (() => new Date()),
        options.directClient,
      ),
      now: options.now,
    };
    super(collectorOptions);
  }
}

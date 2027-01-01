import {
  ProviderPlaywrightCollector,
  type GenericCollectorOptions,
} from "../../browser/collector.js";
import type {
  BrowserProviderAdapter,
  BrowserProviderMessages,
  PlaywrightController,
  PlaywrightStatus,
} from "../../browser/types.js";
import {
  WORKBUDDY_BASE_URL,
  WORKBUDDY_FALLBACK_PACKAGE_CODES,
  WORKBUDDY_PLAYWRIGHT_SOURCE_NOTE,
  WORKBUDDY_PROFILE_URL,
} from "./constants.js";
import { buildWorkBuddySnapshotFromIngest } from "./ingest.js";
import {
  buildInPageCollectExpression,
  type InPageCollectResult,
} from "./in-page.js";
import type { QuotaService } from "./service.js";
import type { WorkBuddySnapshot } from "./types.js";

const WECHAT_IFRAME_SELECTOR = 'iframe[src*="open.weixin.qq.com"]';
const LOGIN_WAIT_FOR_IFRAME_MS = 20_000;

/** Minimal same-origin document used for lightweight background syncs. */
const SYNC_PAGE_HTML =
  '<!doctype html><html><head><meta charset="utf-8"><title>QuotaRadar</title></head><body></body></html>';

export type PlaywrightLoginState = import("../../browser/types.js").PlaywrightLoginState;
export type { PlaywrightStatus, PlaywrightController };

export interface PlaywrightCollectorOptions {
  profileDir: string;
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollIntervalMs: number;
  loginTimeoutMs: number;
  quotaService: QuotaService;
  now?: () => Date;
}

const MESSAGES: BrowserProviderMessages = {
  starting: "正在启动浏览器并加载 WorkBuddy 登录页…",
  waiting: "请使用微信扫描二维码登录 WorkBuddy；登录成功后会自动采集额度。",
  scanning: "已扫码，正在等待 WorkBuddy 完成登录…",
  timeout: "登录等待超时，请重新生成二维码。",
  finishingLogin: "登录成功，正在采集额度…",
  loginPendingStarting: "正在启动 Playwright 登录，请稍候。",
  loginPendingWaiting: "正在等待扫码登录，请先完成 Playwright 登录。",
  notLoggedIn: "Playwright 浏览器尚未登录，请先启动扫码登录。",
  syncNotLoggedIn: "Playwright 浏览器尚未登录，请先启动扫码登录。",
  syncAuthRequired: "Playwright 浏览器登录态已失效或尚未登录，请重新扫码登录。",
  syncFallback: "Playwright 采集失败。",
  parseErrorPrefix: "登录成功但额度解析失败：",
  flowName: "WorkBuddy",
};

async function collectFromPage(
  page: import("playwright-core").Page,
  now: () => Date,
): Promise<{ ok: true; snapshot: WorkBuddySnapshot } | { ok: false; code?: string; message?: string }> {
  try {
    const result: unknown = await page.evaluate(
      buildInPageCollectExpression(WORKBUDDY_FALLBACK_PACKAGE_CODES),
    );
    if (!result || typeof result !== "object" || !("ok" in result)) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        message: "WorkBuddy 页面没有返回额度数据。",
      };
    }
    const parsed = result as InPageCollectResult;
    if (!parsed.ok) {
      return { ok: false, code: parsed.code, message: parsed.message };
    }
    const fetchedAt = now();
    const snapshot = buildWorkBuddySnapshotFromIngest(parsed.payload, fetchedAt, {
      source: "playwright",
      sourceNote: WORKBUDDY_PLAYWRIGHT_SOURCE_NOTE,
    });
    return { ok: true, snapshot };
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: `在 WorkBuddy 页面内执行采集失败：${message ?? "未知错误"}`,
    };
  }
}

export function createWorkBuddyBrowserAdapter(
  now: () => Date = () => new Date(),
): BrowserProviderAdapter<WorkBuddySnapshot> {
  return {
    id: "workbuddy",
    errorPrefix: "WORKBUDDY_PLAYWRIGHT",
    storagePrefix: "workbuddy",
    entryUrl: WORKBUDDY_PROFILE_URL,
    syncUrl: WORKBUDDY_PROFILE_URL,
    cookieDomain: "workbuddy.cn",
    loginViewport: { width: 900, height: 720 },
    loginDeviceScaleFactor: 1,
    syncViewport: { width: 320, height: 240 },
    syncSettleMs: 0,
    resetClearsJar: true,
    acceptMode: "ingested",
    clearJarOnSyncAuth: true,
    capture: { iframeSelector: WECHAT_IFRAME_SELECTOR },
    messages: MESSAGES,
    prepareLogin: async (ctx) => {
      if (ctx.page.url().includes("/login")) {
        try {
          await ctx.page.waitForSelector(WECHAT_IFRAME_SELECTOR, {
            state: "visible",
            timeout: LOGIN_WAIT_FOR_IFRAME_MS,
          });
        } catch {
          // Non-WeChat or slow login page: still show a screenshot and poll.
        }
        await ctx.page.waitForTimeout(1_000);
      }
    },
    selectLoginTarget: (ctx) => {
      const url = ctx.page.url();
      return url.startsWith(WORKBUDDY_BASE_URL) && !url.includes("/login")
        ? ctx.page
        : null;
    },
    onSyncPage: async (ctx) => {
      await ctx.page.route(WORKBUDDY_PROFILE_URL, (route) =>
        route.fulfill({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: SYNC_PAGE_HTML,
        }),
      );
    },
    collect: async (ctx) => collectFromPage(ctx.page, now),
  };
}

export class PlaywrightWorkBuddyCollector extends ProviderPlaywrightCollector<WorkBuddySnapshot> {
  constructor(options: PlaywrightCollectorOptions) {
    const collectorOptions: GenericCollectorOptions<WorkBuddySnapshot> = {
      profileDir: options.profileDir,
      headless: options.headless,
      channel: options.channel,
      executablePath: options.executablePath,
      pollIntervalMs: options.pollIntervalMs,
      loginTimeoutMs: options.loginTimeoutMs,
      quotaService: options.quotaService,
      adapter: createWorkBuddyBrowserAdapter(options.now),
      now: options.now,
    };
    super(collectorOptions);
  }
}

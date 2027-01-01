import type { BrowserContext, Page } from "playwright-core";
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
import { QINIU_BASE_URL, QINIU_RESPACK_URL } from "./constants.js";
import type { QiniuQuotaFetcher } from "./client.js";
import { hasQiniuCookie, type QiniuCookieSource } from "./cookie.js";
import { normalizeQiniuSnapshot } from "./normalize.js";
import type { QiniuService } from "./service.js";
import type { QiniuSnapshot } from "./types.js";

export type QiniuPlaywrightStatus = PlaywrightStatus;

export interface QiniuPlaywrightController {
  getStatus(): QiniuPlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<QiniuPlaywrightStatus>;
  cancelLogin(): Promise<QiniuPlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope<QiniuSnapshot>>;
  startAutoSync(): void;
  close(): Promise<void>;
  clearCredentials?(): Promise<void>;
}

export interface QiniuPlaywrightCollectorOptions {
  profileDir: string;
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollIntervalMs: number;
  loginTimeoutMs: number;
  qiniuService: QiniuService;
  fetcher: QiniuQuotaFetcher;
  cookieSource?: QiniuCookieSource | undefined;
  now?: () => Date;
}

const QR_WAIT_MS = 20_000;
const QR_SELECTORS = ["img.qr_code_img"];

function isQiniuPortalReady(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.hostname !== "portal.qiniu.com") {
      return false;
    }
    return (
      !url.pathname.startsWith("/signin") &&
      !url.pathname.startsWith("/api/gaea/sso/")
    );
  } catch {
    return false;
  }
}

async function activateWechatLogin(page: Page): Promise<void> {
  try {
    const tab = page.getByText("微信登录", { exact: true }).first();
    await tab
      .waitFor({ state: "visible", timeout: Math.min(QR_WAIT_MS, 20_000) })
      .catch(() => undefined);
    if ((await tab.count()) > 0 && (await tab.isVisible().catch(() => false))) {
      const clicked = await tab
        .click({ timeout: 5_000 })
        .then(() => true)
        .catch(() => false);
      if (!clicked) {
        const box = await tab.boundingBox().catch(() => null);
        if (box) {
          await page.mouse
            .click(box.x + box.width / 2, box.y + box.height / 2)
            .catch(() => undefined);
        }
      }
    }
    await page
      .waitForSelector("img.qr_code_img", {
        state: "visible",
        timeout: Math.min(QR_WAIT_MS, 15_000),
      })
      .catch(() => undefined);
    await page.waitForTimeout(800);
  } catch {
    // Fall back to full-page screenshots when the tab is unavailable.
  }
}

const MESSAGES: BrowserProviderMessages = {
  starting: "正在启动浏览器并加载七牛云登录页…",
  waiting:
    "请使用微信扫描二维码登录七牛云（也可在有头浏览器窗口切换账号密码 / 短信验证码登录）；登录成功后会自动采集资源包与当月用量。",
  scanning:
    "已打开登录页，正在等待微信扫码登录；扫码确认后会自动跳转并采集资源包与当月用量…",
  timeout: "登录等待超时，请点击「刷新登录页」重新加载二维码。",
  finishingLogin: "登录成功，正在采集七牛云资源包与当月用量…",
  loginPendingStarting: "正在启动七牛云登录，请稍候。",
  loginPendingWaiting: "正在等待七牛云登录，请先完成微信扫码登录。",
  notLoggedIn: "七牛云尚未登录，请先点击「启动七牛云微信扫码登录」或粘贴 Cookie。",
  syncNotLoggedIn: "七牛云尚未登录，请先完成微信扫码登录。",
  syncAuthRequired: "七牛云登录态已失效或尚未登录，请重新扫码登录。",
  syncFallback: "七牛云资源包采集失败。",
  parseErrorPrefix: "登录成功但资源包解析失败：",
  flowName: "七牛云",
};

async function cookieHeaderFromContext(context: BrowserContext): Promise<string> {
  const cookies = await context.cookies(`${QINIU_BASE_URL}/`);
  return cookies
    .filter((cookie) => cookie.name !== "" && cookie.value !== "")
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

export function createQiniuBrowserAdapter(
  now: () => Date,
  fetcher: QiniuQuotaFetcher,
  headless: boolean,
): BrowserProviderAdapter<QiniuSnapshot> {
  const collectFromContext = async (
    ctx: BrowserHookContext<QiniuSnapshot>,
  ): Promise<{ ok: boolean; code?: string; message?: string; snapshot?: QiniuSnapshot }> => {
    try {
      const header = await cookieHeaderFromContext(ctx.context);
      if (!header) {
        return {
          ok: false,
          code: "AUTH_REQUIRED",
          message: "七牛云尚未登录或登录态已失效，请重新扫码登录。",
        };
      }
      const raw = await fetcher.fetchQuota(header);
      const snapshot = normalizeQiniuSnapshot(raw, now(), "playwright");
      return { ok: true, snapshot };
    } catch (error) {
      if (error instanceof ProviderError) {
        return { ok: false, code: error.code, message: error.message };
      }
      return {
        ok: false,
        code: "ERROR",
        message:
          error instanceof Error
            ? error.message
            : "读取七牛云资源包与当月用量失败。",
      };
    }
  };

  return {
    id: "qiniu",
    errorPrefix: "QINIU",
    storagePrefix: "qiniu",
    entryUrl: QINIU_RESPACK_URL,
    cookieDomain: "qiniu.com",
    loginViewport: { width: 1280, height: 900 },
    syncViewport: { width: 480, height: 320 },
    gotoOnSync: false,
    resetClearsJar: true,
    resetClearsSnapshot: true,
    allowProfileSyncWithoutMarker: true,
    clearJarOnSyncAuth: true,
    capture: {
      selectors: QR_SELECTORS,
      minSize: 60,
      maxCount: 1,
    },
    messages: MESSAGES,
    direct: {
      mode: "snapshot",
      requiresCredential: true,
      isCredentialUsable: hasQiniuCookie,
      fetchSnapshot: async (cookie, fetchedAt) =>
        normalizeQiniuSnapshot(await fetcher.fetchQuota(cookie), fetchedAt),
    },
    prepareLogin: async (ctx) => {
      try {
        if (isQiniuPortalReady(ctx.page.url())) {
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
      if (headless) {
        await activateWechatLogin(ctx.page);
      } else {
        await ctx.page.waitForTimeout(1_200);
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
    selectLoginTarget: (ctx) =>
      isQiniuPortalReady(ctx.page.url()) ? ctx.page : null,
    collect: (ctx) => collectFromContext(ctx),
  };
}

export class QiniuPlaywrightCollector extends ProviderPlaywrightCollector<QiniuSnapshot> {
  constructor(options: QiniuPlaywrightCollectorOptions) {
    const collectorOptions: GenericCollectorOptions<QiniuSnapshot> = {
      profileDir: options.profileDir,
      headless: options.headless,
      channel: options.channel,
      executablePath: options.executablePath,
      pollIntervalMs: options.pollIntervalMs,
      loginTimeoutMs: options.loginTimeoutMs,
      quotaService: options.qiniuService,
      credentialSource: options.cookieSource,
      adapter: createQiniuBrowserAdapter(
        options.now ?? (() => new Date()),
        options.fetcher,
        options.headless,
      ),
      now: options.now,
    };
    super(collectorOptions);
  }
}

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
import { ARK_BASE_URL, ARK_USAGE_URL } from "./constants.js";
import type { ArkQuotaFetcher } from "./client.js";
import { hasArkCookie, type ArkCookieSource } from "./cookie.js";
import { normalizeArkSnapshot } from "./normalize.js";
import type { ArkService } from "./service.js";
import type { ArkSnapshot } from "./types.js";

export type ArkPlaywrightStatus = PlaywrightStatus;

export interface ArkPlaywrightController {
  getStatus(): ArkPlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<ArkPlaywrightStatus>;
  cancelLogin(): Promise<ArkPlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope<ArkSnapshot>>;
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

const LOGIN_POLL_MS = 2_000;
const QR_WAIT_MS = 20_000;
const QR_SELECTORS = ["img.semi-image-img"];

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

function isDouyinAuthPage(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    return /(^|\.)douyin\.com$/i.test(url.hostname) && /\/oauth\//i.test(url.pathname);
  } catch {
    return false;
  }
}

async function activateDouyinLogin(
  page: Page,
  context: BrowserContext,
  sleep: (ms: number) => Promise<void>,
): Promise<Page> {
  try {
    if (isDouyinAuthPage(page.url())) {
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
        if (isDouyinAuthPage(candidate.url())) {
          return candidate;
        }
      }
      if (isDouyinAuthPage(page.url())) {
        return page;
      }
      await sleep(400);
    }
  } catch {
    // Fall back to page screenshots when automatic login switching fails.
  }
  return page;
}

const MESSAGES: BrowserProviderMessages = {
  starting: "正在启动浏览器并加载火山方舟登录页…",
  waiting:
    "请使用抖音 App 扫描二维码完成火山方舟授权登录（登录弹窗默认提供抖音授权登录）；登录成功后会自动跳回控制台并采集模型免费额度与开通状态。",
  scanning:
    "已打开抖音授权登录页，正在等待扫码确认；确认后会自动跳回火山方舟控制台并采集模型额度…",
  timeout: "登录等待超时，请点击「刷新登录页」重新加载二维码。",
  finishingLogin: "登录成功，正在采集火山方舟模型免费额度与开通状态…",
  loginPendingStarting: "正在启动火山方舟登录，请稍候。",
  loginPendingWaiting: "正在等待火山方舟登录，请先完成抖音授权登录。",
  notLoggedIn: "火山方舟尚未登录，请先点击「启动火山方舟抖音授权登录」或粘贴 Cookie。",
  syncNotLoggedIn: "火山方舟尚未登录，请先完成抖音授权登录。",
  syncAuthRequired: "火山方舟登录态已失效或尚未登录，请重新扫码登录。",
  syncFallback: "火山方舟模型额度采集失败。",
  parseErrorPrefix: "登录成功但模型额度解析失败：",
  flowName: "火山方舟",
};

async function cookieHeaderFromContext(context: BrowserContext): Promise<string> {
  const cookies = await context.cookies(`${ARK_BASE_URL}/`);
  return cookies
    .filter((cookie) => cookie.name !== "" && cookie.value !== "")
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

export function createArkBrowserAdapter(
  now: () => Date,
  fetcher: ArkQuotaFetcher,
): BrowserProviderAdapter<ArkSnapshot> {
  const collectFromContext = async (
    ctx: BrowserHookContext<ArkSnapshot>,
  ): Promise<{ ok: boolean; code?: string; message?: string; snapshot?: ArkSnapshot }> => {
    try {
      const header = await cookieHeaderFromContext(ctx.context);
      if (!header) {
        return {
          ok: false,
          code: "AUTH_REQUIRED",
          message: "火山方舟尚未登录或登录态已失效，请重新扫码登录。",
        };
      }
      const raw = await fetcher.fetchQuota(header);
      const snapshot = normalizeArkSnapshot(raw, now(), "playwright");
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
            : "读取火山方舟模型免费额度与开通状态失败。",
      };
    }
  };

  return {
    id: "ark",
    errorPrefix: "ARK",
    storagePrefix: "ark",
    entryUrl: ARK_USAGE_URL,
    cookieDomain: "volcengine.com",
    loginViewport: { width: 1280, height: 900 },
    syncViewport: { width: 480, height: 320 },
    gotoOnSync: false,
    resetClearsJar: true,
    resetClearsSnapshot: true,
    allowProfileSyncWithoutMarker: true,
    clearJarOnSyncAuth: true,
    capture: {
      selectors: ["img.semi-image-img", "canvas", "img"],
      minSize: 100,
      maxSquareRatio: 0.3,
      maxCount: 24,
      largestSquare: true,
    },
    messages: MESSAGES,
    direct: {
      mode: "snapshot",
      requiresCredential: true,
      isCredentialUsable: hasArkCookie,
      fetchSnapshot: async (cookie, fetchedAt) =>
        normalizeArkSnapshot(await fetcher.fetchQuota(cookie), fetchedAt),
    },
    prepareLogin: async (ctx) => {
      try {
        if (isArkPortalReady(ctx.page.url())) {
          const result = await collectFromContext(ctx);
          if (result.ok && result.snapshot) {
            return { snapshot: result.snapshot };
          }
        }
      } catch {
        // Fall through to Douyin QR login flow.
      }
      if (!ctx.isActive()) {
        return;
      }
      ctx.setMessage("正在打开火山方舟登录弹窗并切换到抖音授权登录…");
      const authPage = await activateDouyinLogin(ctx.page, ctx.context, ctx.sleep);
      if (!ctx.isActive()) {
        return;
      }
      if (!isDouyinAuthPage(authPage.url())) {
        ctx.setMessage(
          "正在等待抖音授权登录页加载；如未自动跳转，请点击「刷新登录页」重试。",
        );
      }
      for (const selector of QR_SELECTORS) {
        try {
          await authPage.waitForSelector(selector, {
            state: "visible",
            timeout: QR_WAIT_MS,
          });
          break;
        } catch {
          // Slow page or different layout: still show a screenshot and poll.
        }
      }
      return { waitingMessage: MESSAGES.waiting };
    },
    selectLoginTarget: (ctx) => {
      const pages = ctx.context.pages();
      return pages.find((candidate) => isArkPortalReady(candidate.url())) ?? null;
    },
    collect: (ctx) => collectFromContext(ctx),
  };
}

export class ArkPlaywrightCollector extends ProviderPlaywrightCollector<ArkSnapshot> {
  constructor(options: ArkPlaywrightCollectorOptions) {
    const collectorOptions: GenericCollectorOptions<ArkSnapshot> = {
      profileDir: options.profileDir,
      headless: options.headless,
      channel: options.channel,
      executablePath: options.executablePath,
      pollIntervalMs: options.pollIntervalMs,
      loginTimeoutMs: options.loginTimeoutMs,
      quotaService: options.arkService,
      credentialSource: options.cookieSource,
      adapter: createArkBrowserAdapter(options.now ?? (() => new Date()), options.fetcher),
      now: options.now,
    };
    super(collectorOptions);
  }
}

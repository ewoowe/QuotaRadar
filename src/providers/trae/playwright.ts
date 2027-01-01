import { appendFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page, Request } from "playwright-core";
import {
  ProviderPlaywrightCollector,
  type GenericCollectorOptions,
} from "../../browser/collector.js";
import type {
  BrowserProviderAdapter,
  BrowserProviderMessages,
  BrowserHookContext,
  LoginLoopContext,
  PlaywrightStatus,
} from "../../browser/types.js";
import type { QuotaEnvelope } from "../../core/types.js";
import { TRAE_API_BASE_URL, TRAE_DASHBOARD_URL } from "./constants.js";
import {
  buildTraeCheckLoginExpression,
  buildTraeCollectExpression,
  type TraeCheckLoginResult,
  type TraeCollectResult,
} from "./in-page.js";
import { normalizeTraeSnapshot } from "./normalize.js";
import type { TraeService } from "./service.js";
import type { TraeSnapshot } from "./types.js";

export type TraePlaywrightStatus = PlaywrightStatus;

export interface TraePlaywrightController {
  getStatus(): TraePlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<TraePlaywrightStatus>;
  cancelLogin(): Promise<TraePlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope<TraeSnapshot>>;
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

interface TraeAttachment {
  authHeader: string | null;
  debugLogPath: string;
}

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

function appendLoginDebug(
  logPath: string,
  event: string,
  details: Record<string, unknown> = {},
  reset = false,
): void {
  try {
    const line = `${JSON.stringify({ at: new Date().toISOString(), event, ...details })}\n`;
    if (reset) {
      writeFileSync(logPath, line, "utf8");
    } else {
      appendFileSync(logPath, line, "utf8");
    }
  } catch {
    // Diagnostics must never break login.
  }
}

function attachAuthCapture(page: Page, state: TraeAttachment): void {
  page.on("request", (request: Request) => {
    const url = request.url();
    if (!url.startsWith(TRAE_API_BASE_URL)) {
      return;
    }
    const headers = request.headers();
    const auth = headers["authorization"] ?? headers["Authorization"];
    if (typeof auth === "string" && TRAE_AUTH_PATTERN.test(auth)) {
      state.authHeader = auth;
      appendLoginDebug(state.debugLogPath, "auth_header_captured", {
        host: new URL(url).hostname,
      });
    }
  });
}

async function installQrConnectGuard(
  page: Page,
  state: TraeAttachment,
  setMessage: (message: string) => void,
  touch: () => void,
): Promise<void> {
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
      appendLoginDebug(state.debugLogPath, "qrconnect_transient", {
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
      setMessage(
        rateLimited
          ? "豆包登录接口提示访问太频繁（7），已暂停轮询 5 秒并保留当前二维码，请稍候…"
          : code === 2046
            ? "豆包要求账号安全验证（2046），请在手机抖音 App 按提示完成验证，当前二维码继续等待…"
            : "手机已确认，豆包服务繁忙（2156/2157），正在保留当前二维码继续等待…",
      );
      touch();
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

function attachQrResponseListener(page: Page, state: TraeAttachment): void {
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
        appendLoginDebug(state.debugLogPath, "qrconnect_response", {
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

async function checkLogin(page: Page): Promise<TraeCheckLoginResult> {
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

async function collectFromPage(
  page: Page,
  authHeader: string,
  now: () => Date,
): Promise<TraeCollectResult> {
  const { startDate, endDate } = getTraeWindowRange(now());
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

const MESSAGES: BrowserProviderMessages = {
  starting: "正在启动浏览器并加载 Trae 登录页…",
  waiting: "请使用豆包 / 飞书 App 扫描二维码登录 Trae；登录成功后会自动采集积分与用量。",
  scanning: "请使用豆包 / 飞书 App 扫描二维码登录 Trae；登录成功后会自动采集积分与用量。",
  timeout: "登录等待超时，请重新生成二维码。",
  finishingLogin: "登录成功，正在整理 Trae 积分数据…",
  loginPendingStarting: "正在启动 Trae 登录，请稍候。",
  loginPendingWaiting: "正在等待 Trae 扫码登录，请先完成登录。",
  notLoggedIn: "Trae 尚未登录，请先在 Trae 标签页扫码登录。",
  syncNotLoggedIn: "Trae 尚未登录，请先在 Trae 标签页扫码登录。",
  syncAuthRequired: "Trae 登录态已失效或尚未登录，请重新扫码登录。",
  syncFallback: "Trae 用量采集失败。",
  parseErrorPrefix: "Trae 登录成功但数据解析失败：",
  flowName: "Trae",
};

export function createTraeBrowserAdapter(
  now: () => Date,
): BrowserProviderAdapter<TraeSnapshot> {
  const makeState = (ctx: { profileDir: string }): TraeAttachment => ({
    authHeader: null,
    debugLogPath: path.join(path.dirname(ctx.profileDir), "trae-login-debug.log"),
  });

  return {
    id: "trae",
    errorPrefix: "TRAE",
    storagePrefix: "trae",
    entryUrl: TRAE_DASHBOARD_URL,
    cookieDomain: "trae.cn",
    loginSettleMs: 0,
    loginViewport: { width: 1000, height: 720 },
    syncViewport: { width: 480, height: 320 },
    resetClearsJar: true,
    resetClearsSnapshot: true,
    syncAuthStatus: "auth_required",
    clearJarOnSyncAuth: true,
    capture: {
      selectors: [TRAE_QR_SELECTOR],
      minSize: 60,
      maxCount: 1,
      preferLast: true,
      clipPadRatio: 0.12,
    },
    messages: MESSAGES,
    onLoginPage: async (ctx) => {
      const state = makeState(ctx);
      ctx.attach(state);
      ctx.page.setDefaultTimeout(15_000);
      attachAuthCapture(ctx.page, state);
      attachQrResponseListener(ctx.page, state);
      await installQrConnectGuard(
        ctx.page,
        state,
        (message) => ctx.setMessage(message),
        () => ctx.touch(),
      );
    },
    prepareLogin: async (ctx) => {
      const page = ctx.page;
      appendLoginDebug(stateOf(ctx).debugLogPath, "login_start", { headless: true });
      appendLoginDebug(stateOf(ctx).debugLogPath, "page_loaded", {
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
        const check = await checkLogin(page);
        if (!ctx.isActive()) {
          return;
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
      return { waitingMessage: MESSAGES.waiting };
    },
    runLoginLoop: async (ctx) => {
      const state = stateOf(ctx);
      const page = ctx.page;
      const deadline = Date.now() + ctx.loginTimeoutMs;
      let nextScreenshotAt = Date.now() + 8_000;
      let authWaitStartedAt = 0;
      let reloadedForAuth = false;
      let lastCollectFailure: TraeCollectResult | null = null;

      while (ctx.isActive() && Date.now() < deadline) {
        await sleep(2_000);
        if (!ctx.isActive()) {
          return;
        }
        let hostname = "";
        try {
          hostname = new URL(page.url()).hostname;
        } catch {
          hostname = "";
        }
        if (hostname === "www.trae.cn") {
          const check = await checkLogin(page);
          if (!ctx.isActive()) {
            return;
          }
          if (check.ok) {
            if (!state.authHeader) {
              if (authWaitStartedAt === 0) {
                authWaitStartedAt = Date.now();
              }
              ctx.setMessage("登录成功，正在读取 Trae 用量数据…");
              if (Date.now() - authWaitStartedAt > 6_000 && !reloadedForAuth) {
                reloadedForAuth = true;
                await page
                  .reload({ waitUntil: "domcontentloaded", timeout: 30_000 })
                  .catch(() => undefined);
                await page.waitForTimeout(1_200);
                authWaitStartedAt = Date.now();
              } else if (Date.now() - authWaitStartedAt > TRAE_LOGIN_STATE_TIMEOUT_MS) {
                if (ctx.isActive()) {
                  const error = "登录成功但未获取到 Trae 页面授权信息，请重新扫码登录。";
                  appendLoginDebug(state.debugLogPath, "auth_header_timeout", { error });
                  await ctx.expireLogin(error, "error");
                }
                return;
              }
              continue;
            }
            const result = await collectFromPage(page, state.authHeader, now);
            if (!ctx.isActive()) {
              return;
            }
            if (result.ok) {
              ctx.setMessage(MESSAGES.finishingLogin);
              try {
                const snapshot = normalizeTraeSnapshot(result.payload, ctx.now());
                await ctx.finishLogin(snapshot);
              } catch (error) {
                await ctx.expireLogin(
                  `Trae 登录成功但数据解析失败：${
                    error instanceof Error ? error.message : String(error)
                  }`,
                  "error",
                );
              }
              appendLoginDebug(state.debugLogPath, "login_finished", { ok: true });
              return;
            }
            lastCollectFailure = result;
            if (result.code === "AUTH_REQUIRED") {
              state.authHeader = null;
              authWaitStartedAt = Date.now();
            } else {
              ctx.setMessage(result.message);
            }
          }
        }
        if (Date.now() >= nextScreenshotAt) {
          await ctx.captureScreenshot(page);
          nextScreenshotAt = Date.now() + 8_000;
        }
      }

      if (ctx.isActive()) {
        ctx.clearServiceSnapshot();
        const error =
          lastCollectFailure && lastCollectFailure.code !== "AUTH_REQUIRED"
            ? `Trae 登录未完成：${lastCollectFailure.message}`
            : "登录等待超时，请重新生成二维码。";
        appendLoginDebug(state.debugLogPath, "login_timeout", { error });
        await ctx.expireLogin(error);
      }
    },
    onSyncPage: async (ctx) => {
      const state = makeState(ctx);
      ctx.attach(state);
      ctx.page.setDefaultTimeout(15_000);
      attachAuthCapture(ctx.page, state);
      await ctx.page.route("**/*", (route) => {
        const type = route.request().resourceType();
        if (type === "image" || type === "font" || type === "media") {
          return route.abort();
        }
        return route.continue();
      });
    },
    syncSettleMs: 1_200,
    collect: async (ctx, phase) => {
      const state = stateOf(ctx);
      if (phase === "login") {
        return { ok: false, code: "UPSTREAM_ERROR", message: "Trae 登录流程由专用扫码循环处理。" };
      }
      let hostname = "";
      try {
        hostname = new URL(ctx.page.url()).hostname;
      } catch {
        hostname = "";
      }
      if (hostname !== "www.trae.cn") {
        return {
          ok: false,
          code: "AUTH_REQUIRED",
          message: "Trae 尚未登录或登录态已失效，请重新扫码登录。",
        };
      }
      const check = await checkLogin(ctx.page);
      if (!check.ok) {
        return {
          ok: false,
          code: check.code ?? "AUTH_REQUIRED",
          message: check.message ?? "Trae 尚未登录，请重新扫码登录。",
        };
      }
      const authDeadline = Date.now() + TRAE_SYNC_AUTH_TIMEOUT_MS;
      while (!state.authHeader && Date.now() < authDeadline) {
        await sleep(300);
      }
      if (!state.authHeader) {
        await ctx.page
          .reload({ waitUntil: "domcontentloaded", timeout: 30_000 })
          .catch(() => undefined);
        await ctx.page.waitForTimeout(1_200);
        const retryDeadline = Date.now() + 8_000;
        while (!state.authHeader && Date.now() < retryDeadline) {
          await sleep(300);
        }
      }
      if (!state.authHeader) {
        return {
          ok: false,
          code: "UPSTREAM_ERROR",
          message: "未能获取 Trae 页面授权信息，请稍后重试或重新扫码登录。",
        };
      }
      const result = await collectFromPage(ctx.page, state.authHeader, now);
      if (!result.ok) {
        return { ok: false, code: result.code, message: result.message };
      }
      return { ok: true, snapshot: normalizeTraeSnapshot(result.payload, ctx.now()) };
    },
  };
}

function stateOf(ctx: BrowserHookContext<TraeSnapshot> | LoginLoopContext<TraeSnapshot>): TraeAttachment {
  const state = ctx.attached() as TraeAttachment | null;
  if (state) {
    return state;
  }
  return {
    authHeader: null,
    debugLogPath: path.join(path.dirname(ctx.profileDir), "trae-login-debug.log"),
  };
}

export class TraePlaywrightCollector extends ProviderPlaywrightCollector<TraeSnapshot> {
  constructor(options: TraePlaywrightCollectorOptions) {
    const collectorOptions: GenericCollectorOptions<TraeSnapshot> = {
      profileDir: options.profileDir,
      headless: options.headless,
      channel: options.channel,
      executablePath: options.executablePath,
      pollIntervalMs: options.pollIntervalMs,
      loginTimeoutMs: options.loginTimeoutMs,
      quotaService: options.traeService,
      adapter: createTraeBrowserAdapter(options.now ?? (() => new Date())),
      now: options.now,
    };
    super(collectorOptions);
  }
}

import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { cp, mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright-core";
import {
  ProviderPlaywrightCollector,
  type GenericCollectorOptions,
} from "../../browser/collector.js";
import type {
  BrowserProviderAdapter,
  BrowserProviderMessages,
  BrowserHookContext,
  PlaywrightStatus,
} from "../../browser/types.js";
import type { QuotaEnvelope } from "../../core/types.js";
import type { DoubaoWorkDirectClient } from "./client.js";
import { DOUBAO_WORK_QUOTA_PAGE_URL } from "./constants.js";
import {
  hasDoubaoSessionCookie,
  looksLikeSetCookieHeader,
  parseDoubaoCookies,
  type DoubaoWorkCookieSource,
} from "./cookie.js";
import {
  buildDoubaoWorkCollectExpression,
  type DoubaoWorkCollectResult,
} from "./in-page.js";
import { normalizeDoubaoWorkSnapshot } from "./normalize.js";
import type { DoubaoWorkService } from "./service.js";
import type { DoubaoWorkSnapshot } from "./types.js";

export type DoubaoWorkPlaywrightStatus = PlaywrightStatus;

export interface DoubaoWorkPlaywrightController {
  getStatus(): DoubaoWorkPlaywrightStatus;
  startLogin(options?: { reset?: boolean }): Promise<DoubaoWorkPlaywrightStatus>;
  cancelLogin(): Promise<DoubaoWorkPlaywrightStatus>;
  getScreenshot(): { buffer: Buffer; version: number } | null;
  syncNow(): Promise<QuotaEnvelope<DoubaoWorkSnapshot>>;
  startAutoSync(): void;
  close(): Promise<void>;
  clearCredentials?(): Promise<void>;
}

export interface DoubaoWorkPlaywrightCollectorOptions {
  profileDir: string;
  headless: boolean;
  channel: string;
  executablePath: string | undefined;
  pollIntervalMs: number;
  loginTimeoutMs: number;
  doubaoWorkService: DoubaoWorkService;
  cookieSource?: DoubaoWorkCookieSource | undefined;
  directClient?: DoubaoWorkDirectClient | undefined;
  fallbackProfileDir?: string | undefined;
  now?: () => Date;
}

const DOUBAO_WORK_QR_SELECTOR = '[data-testid="qrcode_image"], [class*="qrcode"]';
const DOUBAO_WORK_QR_PRIMARY_SELECTOR = '[data-testid="qrcode_image"]';
const DOUBAO_WORK_TRANSIENT_QR_CODES = new Set([7, 2156, 2157, 2046]);
const DOUBAO_WORK_LOGIN_WAITING_MESSAGE =
  "请使用豆包 / 飞书 App 扫描二维码登录豆包工作；登录成功后会自动采集可用点数与套餐额度。";
const DOUBAO_WORK_LOGIN_SCANNED_MESSAGE =
  "已扫描二维码，请在手机上确认登录；若二维码超时失效会自动刷新。";
const DOUBAO_WORK_LOGIN_REFRESHING_MESSAGE = "二维码已失效，正在自动刷新二维码，请稍候…";
const DOUBAO_WORK_LOGIN_REFRESHED_MESSAGE =
  "二维码已自动刷新，请重新扫描最新二维码并尽快在手机上确认。";

type LoginQrState = "none" | "new" | "scanned" | "expired";

interface LoginPageSnapshot {
  state: LoginQrState;
  signature: string;
}

interface DoubaoState {
  debugLogPath: string;
  qrConnectConfirmed: boolean;
  qrConnectError: string | null;
  importedCookie?: boolean;
  cookieHeader?: string | null;
}

const LOGIN_STATE_EXPRESSION = String.raw`(function () {
  var qr = document.querySelector('[data-testid="qrcode_image"]');
  var svg = qr ? qr.querySelector("svg") : null;
  var scope = qr;
  for (var i = 0; i < 2 && scope && scope.parentElement; i++) {
    scope = scope.parentElement;
  }
  var text = (scope && scope.innerText) || "";
  var bodyText = document.body ? document.body.innerText || "" : "";
  var combined = text + "\n" + bodyText;
  var visible = false;
  if (qr) {
    var rect = qr.getBoundingClientRect();
    visible = rect.width > 0 && rect.height > 0;
  }
  var state = "none";
  if (/二维码失效|二维码已失效|点击刷新|二维码获取失败/.test(combined)) {
    state = "expired";
  } else if (/扫码成功|请在手机上确认/.test(combined)) {
    state = "scanned";
  } else if (svg && visible) {
    state = "new";
  }
  var signature = "";
  if (svg && state === "new") {
    var html = svg.outerHTML;
    var hash = 2166136261;
    for (var j = 0; j < html.length; j++) {
      hash ^= html.charCodeAt(j);
      hash = Math.imul(hash, 16777619);
    }
    signature = (hash >>> 0).toString(16) + ":" + html.length;
  }
  return { state: state, signature: signature };
})()`;

const MESSAGES: BrowserProviderMessages = {
  starting: "正在启动浏览器并加载豆包工作登录页…",
  waiting: DOUBAO_WORK_LOGIN_WAITING_MESSAGE,
  scanning: DOUBAO_WORK_LOGIN_WAITING_MESSAGE,
  timeout: "登录等待超时，请重新生成二维码。",
  finishingLogin: "登录成功，正在整理豆包工作点数数据…",
  loginPendingStarting: "正在启动豆包工作登录，请稍候。",
  loginPendingWaiting: "正在等待豆包工作扫码登录，请先完成登录。",
  notLoggedIn: "豆包工作尚未登录，请先在豆包工作标签页扫码登录。",
  syncNotLoggedIn: "豆包工作尚未登录，请先在豆包工作标签页扫码登录。",
  syncAuthRequired: "豆包工作登录态已失效或尚未登录，请重新扫码登录。",
  syncFallback: "豆包工作采集失败。",
  directAuthFallback: "豆包工作登录态已失效，请重新登录或粘贴新的 Cookie。",
  parseErrorPrefix: "豆包工作登录成功但数据解析失败：",
  flowName: "豆包工作",
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeState(profileDir: string): DoubaoState {
  return {
    debugLogPath: path.join(
      path.dirname(profileDir),
      "doubao-work-login-debug.log",
    ),
    qrConnectConfirmed: false,
    qrConnectError: null,
  };
}

function stateOf(
  ctx: BrowserHookContext<DoubaoWorkSnapshot>,
): DoubaoState {
  return (ctx.attached() as DoubaoState | undefined) ?? makeState(ctx.profileDir);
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

async function collectFromPage(page: Page): Promise<DoubaoWorkCollectResult> {
  try {
    const result: unknown = await page.evaluate(buildDoubaoWorkCollectExpression());
    if (result && typeof result === "object" && "ok" in result) {
      return result as DoubaoWorkCollectResult;
    }
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: "豆包工作页面没有返回额度数据。",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: `在豆包工作页面内执行采集失败：${message ?? "未知错误"}`,
    };
  }
}

async function seedProfileFromFallback(
  profileDir: string,
  fallback: string | undefined,
): Promise<void> {
  if (!fallback || fallback === profileDir) {
    return;
  }
  const markerPath = path.join(
    path.dirname(profileDir),
    "doubao-work-playwright-session.json",
  );
  if (existsSync(markerPath) || !existsSync(fallback)) {
    return;
  }
  for (const name of ["SingletonLock", "SingletonCookie", "SingletonSocket"]) {
    if (existsSync(path.join(fallback, name))) {
      return;
    }
  }
  const tempDir = `${profileDir}.seed-${Date.now()}`;
  try {
    await rm(tempDir, { recursive: true, force: true });
    await cp(fallback, tempDir, {
      recursive: true,
      force: true,
      errorOnExist: false,
      filter: (source) => {
        const base = path.basename(source);
        return (
          !base.startsWith("Singleton") &&
          base !== "DevToolsActivePort" &&
          base !== "lockfile"
        );
      },
    });
    await rm(profileDir, { recursive: true, force: true });
    await mkdir(path.dirname(profileDir), { recursive: true });
    await rename(tempDir, profileDir);
  } catch {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function installQrConnectGuard(
  page: Page,
  state: DoubaoState,
  ctx: BrowserHookContext<DoubaoWorkSnapshot>,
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
    if (code !== null && DOUBAO_WORK_TRANSIENT_QR_CODES.has(code)) {
      if (ctx.isActive()) {
        appendLoginDebug(state.debugLogPath, "qrconnect_transient", {
          code,
          description: data?.description,
          status: data?.status,
          message: json?.message,
        });
        state.qrConnectError = null;
        const rateLimited =
          code === 7 ||
          /访问太频繁|too frequent/i.test(String(data?.description ?? json?.message ?? ""));
        ctx.setMessage(
          rateLimited
            ? "豆包登录接口提示访问太频繁（7），已暂停轮询 5 秒并保留当前二维码，请稍候…"
            : code === 2046
              ? "豆包要求账号安全验证（2046），请在手机抖音 App 按提示完成验证，当前二维码继续等待…"
              : "手机已确认但豆包返回 2156/2157（服务繁忙），请保留当前二维码，改用已登录的抖音 App 扫码验证（豆包账号通用）…",
        );
      }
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
      if (ctx.isActive() && code === 7) {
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

function attachQrResponseListener(
  page: Page,
  state: DoubaoState,
  ctx: BrowserHookContext<DoubaoWorkSnapshot>,
): void {
  page.on("response", (response) => {
    const url = response.url();
    if (!ctx.isActive()) {
      return;
    }
    if (url.includes("/passport/web/get_qrcode")) {
      void response
        .json()
        .then((json: unknown) => {
          if (!ctx.isActive()) {
            return;
          }
          const root =
            json && typeof json === "object" ? (json as Record<string, unknown>) : null;
          const data =
            root && root.data && typeof root.data === "object"
              ? (root.data as Record<string, unknown>)
              : null;
          const details: Record<string, unknown> = {
            http_status: response.status(),
            code: root?.code,
            msg: root?.msg ?? root?.message,
          };
          if (data) {
            details.error_code = data.error_code;
            details.web_name = data.web_name;
            details.app_name = data.app_name;
            details.expire_time = data.expire_time;
            details.is_frontier = data.is_frontier;
            details.captcha = data.captcha;
            details.description = data.description;
            details.copywriting = data.copywriting;
            details.has_qrcode = typeof data.qrcode === "string";
            details.qrcode_len =
              typeof data.qrcode === "string" ? data.qrcode.length : 0;
            details.token_len =
              typeof data.token === "string" ? data.token.length : 0;
            if (typeof data.qrcode_index_url === "string") {
              try {
                const parsed = new URL(data.qrcode_index_url);
                const params: Record<string, unknown> = {};
                for (const [key, value] of parsed.searchParams) {
                  params[key] = key === "token" ? `<len:${value.length}>` : value;
                }
                details.qrcode_url = `${parsed.origin}${parsed.pathname}`;
                details.qrcode_params = params;
              } catch {
                // Ignore malformed URL in diagnostics.
              }
            }
          }
          appendLoginDebug(state.debugLogPath, "qrcode_issued", details);
          if (
            typeof data?.copywriting === "string" &&
            data.copywriting.includes("抖音 APP") &&
            ctx.isActive()
          ) {
            ctx.setMessage(
              "如页面提示身份验证，请使用已登录的抖音 App 扫描二维码并确认（豆包账号通用）。",
            );
          }
          setTimeout(() => {
            if (!ctx.isActive()) {
              return;
            }
            void ctx.captureScreenshot(page).catch(() => undefined);
          }, 700);
        })
        .catch(() => undefined);
      return;
    }
    if (url.includes("/passport/web/check_qrconnect")) {
      void response
        .json()
        .then((json: unknown) => {
          if (!ctx.isActive()) {
            return;
          }
          const root =
            json && typeof json === "object" ? (json as Record<string, unknown>) : null;
          const data =
            root && root.data && typeof root.data === "object"
              ? (root.data as Record<string, unknown>)
              : null;
          const userData =
            data?.user_data && typeof data.user_data === "object"
              ? (data.user_data as Record<string, unknown>)
              : null;
          const details: Record<string, unknown> = {
            http_status: response.status(),
            code: root?.code,
            msg: root?.msg,
            message: root?.message,
            status: data?.status,
            error_code: data?.error_code,
            description: data?.description,
            desc_url: data?.desc_url,
            extra: data?.extra,
            captcha: data?.captcha,
            scan_app_id: data?.scan_app_id,
            expire_time: data?.expire_time,
            has_user_data: Boolean(data?.user_data),
          };
          if (userData) {
            details.user_data_keys = Object.keys(userData);
          }
          appendLoginDebug(state.debugLogPath, "qrconnect_response", details);
          if (data?.status === "confirmed") {
            if (!state.qrConnectConfirmed) {
              state.qrConnectConfirmed = true;
              ctx.setMessage("手机已确认登录，正在完成登录并读取豆包工作点数…");
            }
            return;
          }
          const code =
            typeof root?.code === "number" && root.code !== 0
              ? root.code
              : typeof data?.error_code === "number" && data.error_code !== 0
                ? data.error_code
                : null;
          if (code !== null) {
            const msg =
              typeof root?.msg === "string" && root.msg
                ? root.msg
                : typeof root?.message === "string" && root.message
                  ? root.message
                  : `错误码 ${code}`;
            state.qrConnectError = msg;
          }
        })
        .catch(() => undefined);
    }
  });
}

async function sessionCookieSignature(context: {
  cookies(url: string): Promise<Array<{ name: string; value: string }>>;
}): Promise<string> {
  try {
    const cookies = await context.cookies("https://www.doubao.com");
    const session = cookies.filter(
      (cookie) =>
        cookie.name === "sessionid" ||
        cookie.name === "sessionid_ss" ||
        cookie.name === "sid_tt" ||
        cookie.name === "sid_guard",
    );
    if (session.length === 0) {
      return "";
    }
    return session.map((cookie) => `${cookie.name}=${cookie.value}`).join(";");
  } catch {
    return "";
  }
}

async function readLoginState(page: Page): Promise<LoginPageSnapshot> {
  try {
    const result: unknown = await page.evaluate(LOGIN_STATE_EXPRESSION);
    if (result && typeof result === "object") {
      const record = result as { state?: unknown; signature?: unknown };
      const state: LoginQrState =
        record.state === "new" ||
        record.state === "scanned" ||
        record.state === "expired" ||
        record.state === "none"
          ? record.state
          : "none";
      const signature =
        typeof record.signature === "string" ? record.signature : "";
      return { state, signature };
    }
    return { state: "none", signature: "" };
  } catch {
    return { state: "none", signature: "" };
  }
}

async function captureQrScreenshot(
  page: Page,
  knownState?: LoginQrState,
): Promise<Buffer | null> {
  try {
    const state = knownState ?? (await readLoginState(page)).state;
    if (state === "expired" || state === "none") {
      return null;
    }
    const primary = page.locator(DOUBAO_WORK_QR_PRIMARY_SELECTOR).first();
    const qr =
      (await primary.count()) > 0
        ? primary
        : page.locator(DOUBAO_WORK_QR_SELECTOR).first();
    if ((await qr.count()) === 0 || !(await qr.isVisible().catch(() => false))) {
      return null;
    }
    const box = await qr.boundingBox().catch(() => null);
    if (!box || box.width < 60 || box.height < 60) {
      return null;
    }
    const pad = Math.max(12, Math.round(Math.min(box.width, box.height) * 0.12));
    const x = Math.max(0, Math.round(box.x - pad));
    const y = Math.max(0, Math.round(box.y - pad));
    return await page.screenshot({
      type: "png",
      timeout: 8_000,
      clip: {
        x,
        y,
        width: Math.round(box.width + pad * 2),
        height: Math.round(box.height + pad * 2),
      },
    });
  } catch {
    return null;
  }
}

async function refreshLoginQr(
  page: Page,
  state: DoubaoState,
): Promise<boolean> {
  try {
    const primary = page.locator(DOUBAO_WORK_QR_PRIMARY_SELECTOR).first();
    const qr =
      (await primary.count()) > 0
        ? primary
        : page.locator(DOUBAO_WORK_QR_SELECTOR).first();
    const box = await qr.boundingBox().catch(() => null);
    if (box && box.width > 0 && box.height > 0) {
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(700);
      const next = await readLoginState(page);
      appendLoginDebug(state.debugLogPath, "qr_refresh", {
        method: "cover_click",
        state: next.state,
      });
      if (next.state === "new" || next.state === "scanned") {
        return true;
      }
    }
  } catch {
    // Fall through to a full reload below.
  }
  try {
    await page.goto(DOUBAO_WORK_QUOTA_PAGE_URL, {
      waitUntil: "domcontentloaded",
      timeout: 30_000,
    });
    await page.waitForTimeout(1_200);
    try {
      await page.waitForSelector(DOUBAO_WORK_QR_SELECTOR, {
        state: "visible",
        timeout: 12_000,
      });
    } catch {
      // The polling loop will retry if the QR is still missing.
    }
    const next = await readLoginState(page);
    appendLoginDebug(state.debugLogPath, "qr_refresh", {
      method: "reload",
      state: next.state,
    });
    return next.state === "new" || next.state === "scanned";
  } catch (error) {
    appendLoginDebug(state.debugLogPath, "qr_refresh", {
      method: "reload",
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

export function createDoubaoWorkBrowserAdapter(
  now: () => Date,
  options: {
    fallbackProfileDir?: string | undefined;
    directClient?: DoubaoWorkDirectClient | undefined;
    debugHeadless?: boolean | undefined;
  } = {},
): BrowserProviderAdapter<DoubaoWorkSnapshot> {
  return {
    id: "doubao-work",
    errorPrefix: "DOUBAO_WORK",
    storagePrefix: "doubao-work",
    entryUrl: DOUBAO_WORK_QUOTA_PAGE_URL,
    loginViewport: { width: 1000, height: 720 },
    syncViewport: { width: 480, height: 320 },
    resetClearsJar: false,
    syncAuthStatus: "error",
    clearJarOnSyncAuth: false,
    messages: MESSAGES,
    direct: options.directClient
      ? {
          mode: "envelope",
          requiresCredential: true,
          isCredentialUsable: hasDoubaoSessionCookie,
          fetchEnvelope: () => options.directClient!.fetchSnapshot(),
          acceptMode: "browser",
        }
      : undefined,
    beforeLoginContext: async (ctx, { reset }) => {
      if (!reset) {
        await seedProfileFromFallback(ctx.profileDir, options.fallbackProfileDir);
      }
    },
    onLoginPage: async (ctx) => {
      const state = makeState(ctx.profileDir);
      ctx.attach(state);
      ctx.page.setDefaultTimeout(15_000);
      appendLoginDebug(state.debugLogPath, "login_start", {
        headless: options.debugHeadless ?? false,
      }, true);
      attachQrResponseListener(ctx.page, state, ctx);
      await installQrConnectGuard(ctx.page, state, ctx);
    },
    beforeLoginGoto: async (ctx) => {
      const state = stateOf(ctx);
      state.importedCookie = false;
      state.cookieHeader = null;
      try {
        const cookieHeader = (await ctx.getStoredCredential()) ?? null;
        state.cookieHeader = cookieHeader;
        if (cookieHeader && hasDoubaoSessionCookie(cookieHeader)) {
          const pairs = parseDoubaoCookies(cookieHeader);
          await ctx.context.addCookies(pairs);
          state.importedCookie = true;
          appendLoginDebug(state.debugLogPath, "cookie_imported", {
            count: pairs.length,
          });
        } else if (cookieHeader) {
          appendLoginDebug(state.debugLogPath, "cookie_missing_session", {
            count: parseDoubaoCookies(cookieHeader).length,
            looksLikeSetCookie: looksLikeSetCookieHeader(cookieHeader),
          });
        }
      } catch (error) {
        appendLoginDebug(state.debugLogPath, "cookie_import_error", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    },
    loginSettleMs: 1_500,
    prepareLogin: async (ctx) => {
      const page = ctx.page;
      let hostname = "";
      try {
        hostname = new URL(page.url()).hostname;
      } catch {
        hostname = "";
      }
      let existing: DoubaoWorkCollectResult = {
        ok: false,
        code: "AUTH_REQUIRED",
        message: "尚未登录。",
      };
      if (hostname === "www.doubao.com") {
        existing = await collectFromPage(page);
      }
      if (!ctx.isActive()) {
        return;
      }
      if (existing.ok) {
        return { snapshot: normalizeDoubaoWorkSnapshot(existing.payload, ctx.now()) };
      }
      const state = stateOf(ctx);
      let cookieMessage: string | null = null;
      if (state.importedCookie) {
        await ctx.context.clearCookies().catch(() => undefined);
        await page
          .reload({ waitUntil: "domcontentloaded", timeout: 45_000 })
          .catch(() => undefined);
        appendLoginDebug(state.debugLogPath, "cookie_import_rejected", {});
        cookieMessage =
          "导入的 Cookie 无效或已过期，已回退到扫码登录；请重新复制豆包网页 Cookie 到 .secrets/doubao-work.cookie。";
      } else if (state.cookieHeader) {
        cookieMessage = looksLikeSetCookieHeader(state.cookieHeader)
          ? "复制的是 Set-Cookie 响应头（如 msToken），不是 Request Headers 里的完整 Cookie；请重新复制包含 sessionid / sid_tt 的 Cookie 请求头。"
          : "Cookie 中缺少登录态（sessionid / sid_tt），请从 www.doubao.com 返回 200 的请求重新复制完整 Cookie。";
      } else if ((await sessionCookieSignature(ctx.context)) === "") {
        await ctx.context.clearCookies().catch(() => undefined);
        await page
          .reload({ waitUntil: "domcontentloaded", timeout: 45_000 })
          .catch(() => undefined);
        appendLoginDebug(state.debugLogPath, "cookies_reset_before_qr", {});
      }
      try {
        await page.waitForSelector(DOUBAO_WORK_QR_SELECTOR, {
          state: "visible",
          timeout: 22_000,
        });
      } catch {
        // Slow login page: still capture a screenshot and keep polling.
      }
      await page.waitForTimeout(800);
      if (cookieMessage) {
        ctx.setMessage(cookieMessage);
      }
      return {
        waitingMessage:
          cookieMessage && /Cookie/i.test(cookieMessage)
            ? cookieMessage
            : DOUBAO_WORK_LOGIN_WAITING_MESSAGE,
      };
    },
    captureLoginScreenshot: async (ctx) => {
      const known = ctx.attachment as LoginQrState | undefined;
      return captureQrScreenshot(ctx.page, known);
    },
    runLoginLoop: async (ctx) => {
      const page = ctx.page;
      const state = stateOf(ctx);
      const deadline = Date.now() + ctx.loginTimeoutMs;
      const collectFailure: { current: DoubaoWorkCollectResult | null } = {
        current: null,
      };
      let lastState: LoginQrState = "none";
      let lastSignature = "";
      let lastRefreshAt = 0;
      let refreshing = false;
      let scannedSince = 0;
      let lastCollectAttemptAt = 0;
      let cookieChangeLogged = false;
      let initialCookieSignature = "";
      try {
        initialCookieSignature = await sessionCookieSignature(ctx.context);
      } catch {
        initialCookieSignature = "";
      }

      const tryCollect = async (): Promise<boolean> => {
        lastCollectAttemptAt = Date.now();
        try {
          const host = new URL(page.url()).hostname;
          if (host !== "www.doubao.com") {
            await page.goto(DOUBAO_WORK_QUOTA_PAGE_URL, {
              waitUntil: "domcontentloaded",
              timeout: 45_000,
            });
            await page.waitForTimeout(1_200);
            appendLoginDebug(state.debugLogPath, "navigate_to_quota", { url: page.url() });
          }
        } catch {
          // Let collectFromPage report the navigation failure if the page is busy.
        }
        const result = await collectFromPage(page);
        if (!ctx.isActive()) {
          return true;
        }
        if (result.ok) {
          appendLoginDebug(state.debugLogPath, "collect_result", { ok: true });
          ctx.setMessage(MESSAGES.finishingLogin);
          await ctx.finishLogin(normalizeDoubaoWorkSnapshot(result.payload, ctx.now()));
          appendLoginDebug(state.debugLogPath, "login_finished", { ok: true });
          return true;
        }
        appendLoginDebug(state.debugLogPath, "collect_result", {
          ok: false,
          code: result.code,
          message: result.message,
        });
        if (result.code !== "AUTH_REQUIRED") {
          collectFailure.current = result;
        } else {
          collectFailure.current = null;
        }
        return false;
      };

      while (ctx.isActive() && Date.now() < deadline) {
        await sleep(1_200);
        if (!ctx.isActive()) {
          return;
        }
        const currentCookieSignature = await sessionCookieSignature(ctx.context);
        const cookieChanged =
          currentCookieSignature !== "" &&
          currentCookieSignature !== initialCookieSignature;
        if (cookieChanged && !cookieChangeLogged) {
          cookieChangeLogged = true;
          appendLoginDebug(state.debugLogPath, "session_cookie_changed", {});
        }
        if (
          (cookieChanged || state.qrConnectConfirmed) &&
          Date.now() - lastCollectAttemptAt >= 2_000
        ) {
          if (await tryCollect()) {
            return;
          }
        }
        const snapshot = await readLoginState(page);
        if (!ctx.isActive()) {
          return;
        }
        if (snapshot.state !== lastState) {
          appendLoginDebug(state.debugLogPath, "qr_state", {
            state: snapshot.state,
            signature_changed: snapshot.signature !== lastSignature,
          });
        }
        if (
          (lastState === "scanned" || state.qrConnectConfirmed) &&
          snapshot.state === "none" &&
          Date.now() - lastCollectAttemptAt >= 1_000
        ) {
          if (await tryCollect()) {
            return;
          }
        }
        if (snapshot.state === "expired") {
          if (!refreshing && Date.now() - lastRefreshAt >= 3_000) {
            refreshing = true;
            lastRefreshAt = Date.now();
            scannedSince = 0;
            state.qrConnectConfirmed = false;
            state.qrConnectError = null;
            ctx.setMessage(DOUBAO_WORK_LOGIN_REFRESHING_MESSAGE);
            ctx.setError(null);
            await refreshLoginQr(page, state);
            if (!ctx.isActive()) {
              return;
            }
            refreshing = false;
            const refreshed = await readLoginState(page);
            if (!ctx.isActive()) {
              return;
            }
            if (refreshed.state === "new" || refreshed.state === "scanned") {
              lastSignature = refreshed.signature;
              await ctx.captureScreenshot(page, refreshed.state);
              ctx.setMessage(DOUBAO_WORK_LOGIN_REFRESHED_MESSAGE);
            }
            lastState = refreshed.state;
            continue;
          }
        } else if (snapshot.state === "scanned") {
          if (lastState !== "scanned") {
            scannedSince = Date.now();
            lastSignature = "";
            ctx.setMessage(
              state.qrConnectConfirmed
                ? "手机已确认登录，正在完成登录并读取豆包工作点数…"
                : DOUBAO_WORK_LOGIN_SCANNED_MESSAGE,
            );
            ctx.setError(null);
            await ctx.captureScreenshot(page, "scanned");
          } else if (
            !state.qrConnectConfirmed &&
            scannedSince > 0 &&
            Date.now() - scannedSince > 20_000
          ) {
            ctx.setMessage(
              "已扫描二维码，请在手机上完成确认；若已确认但仍未登录，请点击「刷新二维码」重试。",
            );
          }
        } else if (snapshot.state === "new") {
          scannedSince = 0;
          if (
            lastState !== "new" ||
            snapshot.signature !== lastSignature ||
            ctx.getScreenshot() === null
          ) {
            lastSignature = snapshot.signature;
            await ctx.captureScreenshot(page, "new");
          }
        } else if (snapshot.state === "none") {
          scannedSince = 0;
        }
        lastState = snapshot.state;
      }

      if (ctx.isActive()) {
        const connectDetail = state.qrConnectError
          ? `最近一次登录检查返回：${state.qrConnectError}。`
          : "";
        const failed = collectFailure.current;
        const error =
          failed && failed.ok === false && failed.code !== "AUTH_REQUIRED"
            ? `豆包工作登录未完成：${failed.message}`
            : `登录等待超时，请重新生成二维码。${connectDetail}`;
        appendLoginDebug(state.debugLogPath, "login_timeout", {
          error,
          qrConnectError: state.qrConnectError,
        });
        await ctx.expireLogin(error);
      }
    },
    onSyncPage: async (ctx) => {
      ctx.page.setDefaultTimeout(15_000);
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
      void phase;
      const result = await collectFromPage(ctx.page);
      if (!result.ok) {
        return { ok: false, code: result.code, message: result.message };
      }
      return {
        ok: true,
        snapshot: normalizeDoubaoWorkSnapshot(result.payload, ctx.now()),
      };
    },
  };
}

export class DoubaoWorkPlaywrightCollector extends ProviderPlaywrightCollector<DoubaoWorkSnapshot> {
  constructor(options: DoubaoWorkPlaywrightCollectorOptions) {
    const now = options.now ?? (() => new Date());
    const collectorOptions: GenericCollectorOptions<DoubaoWorkSnapshot> = {
      profileDir: options.profileDir,
      headless: options.headless,
      channel: options.channel,
      executablePath: options.executablePath,
      pollIntervalMs: options.pollIntervalMs,
      loginTimeoutMs: options.loginTimeoutMs,
      quotaService: options.doubaoWorkService,
      credentialSource: options.cookieSource,
      adapter: createDoubaoWorkBrowserAdapter(now, {
        fallbackProfileDir: options.fallbackProfileDir,
        directClient: options.directClient,
        debugHeadless: options.headless,
      }),
      now,
    };
    super(collectorOptions);
  }
}

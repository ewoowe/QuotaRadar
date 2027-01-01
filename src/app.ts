import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import type { AppConfig } from "./config.js";
import type { QuotaEnvelope } from "./core/types.js";
import { buildWorkBuddySnapshotFromIngest } from "./providers/workbuddy/ingest.js";
import {
  hasWorkBuddySessionCookie,
  looksLikeSetCookieHeader as looksLikeWorkBuddySetCookieHeader,
  normalizeCookieHeader,
  type CookieSource,
} from "./providers/workbuddy/cookie.js";
import {
  normalizeDeepSeekApiKey,
  type DeepSeekApiKeySource,
} from "./providers/deepseek/api-key.js";
import {
  hasQoderCookie,
  looksLikeSetCookieHeader as looksLikeQoderSetCookieHeader,
  parseQoderCookies,
  type QoderCookieSource,
} from "./providers/qoder/cookie.js";
import {
  hasDoubaoSessionCookie,
  looksLikeSetCookieHeader as looksLikeDoubaoSetCookieHeader,
  type DoubaoWorkCookieSource,
} from "./providers/doubao-work/cookie.js";
import {
  hasLoomyCookie,
  looksLikeSetCookieHeader as looksLikeLoomySetCookieHeader,
  normalizeLoomyCookie,
  type LoomyCookieSource,
} from "./providers/loomy/cookie.js";
import {
  looksLikeSetCookieHeader as looksLikeAntDigitalSetCookieHeader,
  normalizeAntDigitalCookie,
  type AntDigitalCookieSource,
} from "./providers/antdigital/cookie.js";
import {
  looksLikeSetCookieHeader as looksLikeQiniuSetCookieHeader,
  normalizeQiniuCookie,
  type QiniuCookieSource,
} from "./providers/qiniu/cookie.js";
import {
  findArkCsrfToken,
  looksLikeSetCookieHeader as looksLikeArkSetCookieHeader,
  normalizeArkCookie,
  type ArkCookieSource,
} from "./providers/ark/cookie.js";
import {
  CookieFileError,
  clearCookieFile,
  saveCookieToFile,
  saveSecretFile,
} from "./services/cookie-file.js";
import type { PlaywrightController } from "./services/playwright-collector.js";
import type { DeepSeekService } from "./services/deepseek-service.js";
import type { AntDigitalService } from "./services/antdigital-service.js";
import type { AntDigitalPlaywrightController } from "./services/antdigital-playwright-collector.js";
import type { QiniuPlaywrightController } from "./services/qiniu-playwright-collector.js";
import type { QiniuService } from "./services/qiniu-service.js";
import type { ArkPlaywrightController } from "./services/ark-playwright-collector.js";
import type { ArkService } from "./services/ark-service.js";
import type { QoderPlaywrightController } from "./services/qoder-playwright-collector.js";
import type { QoderService } from "./services/qoder-service.js";
import type { DoubaoWorkPlaywrightController } from "./services/doubao-work-playwright-collector.js";
import type { DoubaoWorkService } from "./services/doubao-work-service.js";
import type { LoomyPlaywrightController } from "./services/loomy-playwright-collector.js";
import type { LoomyService } from "./services/loomy-service.js";
import type { TraePlaywrightController } from "./services/trae-playwright-collector.js";
import type { TraeService } from "./services/trae-service.js";
import type { QuotaService } from "./services/quota-service.js";

export interface BuildAppOptions {
  config: AppConfig;
  quotaService: QuotaService;
  deepseek?: DeepSeekService;
  antdigitalService?: AntDigitalService;
  antdigitalPlaywright?: AntDigitalPlaywrightController;
  qiniuService?: QiniuService;
  qiniuPlaywright?: QiniuPlaywrightController;
  arkService?: ArkService;
  arkPlaywright?: ArkPlaywrightController;
  traeService?: TraeService;
  traePlaywright?: TraePlaywrightController;
  qoderService?: QoderService;
  qoderPlaywright?: QoderPlaywrightController;
  doubaoWorkService?: DoubaoWorkService;
  doubaoWorkPlaywright?: DoubaoWorkPlaywrightController;
  loomyService?: LoomyService;
  loomyPlaywright?: LoomyPlaywrightController;
  playwright?: PlaywrightController;
  workbuddyCookieSource?: CookieSource;
  deepseekKeySource?: DeepSeekApiKeySource & { setApiKey?(value: string | null): void };
  antdigitalCookieSource?: AntDigitalCookieSource & {
    setCredential?(value: string | null): void;
  };
  qiniuCookieSource?: QiniuCookieSource & {
    setCredential?(value: string | null): void;
  };
  arkCookieSource?: ArkCookieSource & {
    setCredential?(value: string | null): void;
  };
  qoderCookieSource?: QoderCookieSource & { setCredential?(value: string | null): void };
  doubaoWorkCookieSource?: DoubaoWorkCookieSource & {
    setCredential?(value: string | null): void;
  };
  loomyCookieSource?: LoomyCookieSource & { setCredential?(value: string | null): void };
  webRoot?: string;
}

const DEFAULT_WEB_ROOT = fileURLToPath(new URL("../web", import.meta.url));

const HTML_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

interface WebAsset {
  file: string;
  contentType: string;
}

const WEB_ASSETS: Readonly<Record<string, WebAsset>> = {
  "/": { file: "index.html", contentType: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", contentType: "text/html; charset=utf-8" },
  "/app.js": { file: "app.js", contentType: "text/javascript; charset=utf-8" },
  "/theme-init.js": { file: "theme-init.js", contentType: "text/javascript; charset=utf-8" },
  "/styles.css": { file: "styles.css", contentType: "text/css; charset=utf-8" },
  "/favicon.svg": { file: "favicon.svg", contentType: "image/svg+xml" },
};

function sendEnvelope(reply: FastifyReply, envelope: QuotaEnvelope) {
  reply.header("cache-control", "no-store");
  return reply.send(envelope);
}

const INGEST_PATH = "/api/ingest/workbuddy";

function isAllowedIngestOrigin(origin: string | undefined): boolean {
  if (!origin) {
    // Non-browser local clients (extension background jobs, curl, tests).
    return true;
  }
  return (
    origin === "https://www.workbuddy.cn" ||
    origin.startsWith("chrome-extension://") ||
    origin.startsWith("moz-extension://") ||
    origin.startsWith("safari-web-extension://")
  );
}

function applyIngestCors(reply: FastifyReply, origin: string | undefined): void {
  if (origin) {
    reply.header("access-control-allow-origin", origin);
    reply.header("vary", "Origin");
  }
}

function readCookieFromBody(body: unknown): string | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const cookie = (body as { cookie?: unknown }).cookie;
  return typeof cookie === "string" && cookie.trim() !== "" ? cookie : null;
}

function readApiKeyFromBody(body: unknown): string | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const record = body as { apiKey?: unknown; key?: unknown };
  const raw =
    typeof record.apiKey === "string" ? record.apiKey : typeof record.key === "string" ? record.key : null;
  return raw !== null && raw.trim() !== "" ? raw : null;
}

function cookieErrorReply(
  reply: FastifyReply,
  code: string,
  message: string,
): FastifyReply {
  return reply.status(400).send({ ok: false, error: { code, message } });
}

export function buildApp(options: BuildAppOptions): FastifyInstance {
  const webRoot = options.webRoot ?? DEFAULT_WEB_ROOT;
  const silent = options.config.logLevel === "silent";

  const app = Fastify({
    logger: silent
      ? false
      : {
          level: options.config.logLevel,
          redact: [
            "req.headers.cookie",
            "req.headers.authorization",
            "res.headers['set-cookie']",
          ],
        },
    bodyLimit: 64 * 1024,
  });

  app.addHook(
    "onSend",
    async (request: FastifyRequest, reply: FastifyReply, payload) => {
      reply.header("x-content-type-options", "nosniff");
      reply.header("referrer-policy", "no-referrer");
      reply.header("x-frame-options", "DENY");
      if (request.url.startsWith("/api/")) {
        reply.header("cache-control", "no-store");
      }
      return payload;
    },
  );

  app.get("/healthz", async () => ({
    status: "ok",
    service: "quota-radar",
    time: new Date().toISOString(),
  }));

  app.get("/api/quota", async (_request, reply) =>
    sendEnvelope(reply, await options.quotaService.getQuota()),
  );

  app.post("/api/quota/refresh", async (_request, reply) =>
    sendEnvelope(reply, await options.quotaService.getQuota({ force: true })),
  );

  app.post("/api/workbuddy/cookie", { bodyLimit: 1_000_000 }, async (request, reply) => {
    const raw = readCookieFromBody(request.body);
    if (!raw) {
      return cookieErrorReply(
        reply,
        "WORKBUDDY_COOKIE_EMPTY",
        "请在输入框粘贴完整的 WorkBuddy Cookie 请求头。",
      );
    }
    if (looksLikeWorkBuddySetCookieHeader(raw)) {
      return cookieErrorReply(
        reply,
        "WORKBUDDY_COOKIE_INVALID",
        "复制的是 Set-Cookie 响应头（含 expires / domain 等），不是 Request Headers 里的完整 Cookie，请重新复制。",
      );
    }
    const header = normalizeCookieHeader(raw);
    if (!header || !hasWorkBuddySessionCookie(header)) {
      return cookieErrorReply(
        reply,
        "WORKBUDDY_COOKIE_INVALID",
        "Cookie 中没有登录态（session / session_2），请从返回 200 的 get-user-resource-summary 请求复制完整 Cookie。",
      );
    }
    try {
      const saved = await saveCookieToFile(
        options.config.workbuddyCookieFile,
        header,
        normalizeCookieHeader,
      );
      await options.playwright?.clearCredentials?.().catch(() => undefined);
      options.workbuddyCookieSource?.setCredential?.(header);
      options.quotaService.clearSnapshots();
      const quota = await options.quotaService.getQuota({ force: true });
      return reply.send({ ok: true, saved: true, pairs: saved.pairs, quota });
    } catch (error) {
      if (error instanceof CookieFileError) {
        return cookieErrorReply(reply, `WORKBUDDY_${error.code}`, error.message);
      }
      return cookieErrorReply(
        reply,
        "WORKBUDDY_COOKIE_WRITE_FAILED",
        error instanceof Error ? error.message : "写入 WorkBuddy Cookie 文件失败。",
      );
    }
  });

  app.delete("/api/workbuddy/cookie", async (_request, reply) => {
    options.workbuddyCookieSource?.setCredential?.(null);
    await clearCookieFile(options.config.workbuddyCookieFile);
    await options.playwright?.clearCredentials?.().catch(() => undefined);
    options.quotaService.clearSnapshots();
    return reply.send({ ok: true, cleared: true });
  });

  const deepseek = options.deepseek;
  if (deepseek) {
    app.get("/api/deepseek/quota", async (_request, reply) =>
      sendEnvelope(reply, await deepseek.getQuota()),
    );

    app.post("/api/deepseek/refresh", async (_request, reply) =>
      sendEnvelope(reply, await deepseek.getQuota({ force: true })),
    );

    app.post("/api/deepseek/key", { bodyLimit: 64 * 1024 }, async (request, reply) => {
      const raw = readApiKeyFromBody(request.body);
      if (!raw) {
        return cookieErrorReply(
          reply,
          "DEEPSEEK_KEY_EMPTY",
          "请在输入框粘贴 DeepSeek API Key。",
        );
      }
      const key = normalizeDeepSeekApiKey(raw);
      if (!key) {
        return cookieErrorReply(
          reply,
          "DEEPSEEK_KEY_INVALID",
          "API Key 格式不正确：请粘贴 sk-...（也支持 Authorization: Bearer sk-...）。",
        );
      }
      try {
        await saveSecretFile(options.config.deepseekApiKeyFile, key);
        options.deepseekKeySource?.setApiKey?.(key);
        deepseek.clearSnapshot();
        const quota = await deepseek.getQuota({ force: true });
        return reply.send({ ok: true, saved: true, quota });
      } catch (error) {
        return cookieErrorReply(
          reply,
          "DEEPSEEK_KEY_WRITE_FAILED",
          error instanceof Error ? error.message : "写入 DeepSeek API Key 文件失败。",
        );
      }
    });

    app.delete("/api/deepseek/key", async (_request, reply) => {
      options.deepseekKeySource?.setApiKey?.(null);
      await clearCookieFile(options.config.deepseekApiKeyFile);
      deepseek.clearSnapshot();
      return reply.send({ ok: true, cleared: true });
    });
  }


  const antdigital = options.antdigitalService;
  const antdigitalPlaywright = options.antdigitalPlaywright;
  if (antdigital) {
    app.get("/api/antdigital/quota", async (_request, reply) =>
      sendEnvelope(reply, await antdigital.getQuota()),
    );

    app.post("/api/antdigital/refresh", async (_request, reply) => {
      if (antdigitalPlaywright) {
        const cookie = await options.antdigitalCookieSource
          ?.getCookie()
          .catch(() => null);
        if (cookie) {
          return sendEnvelope(reply, await antdigital.getQuota({ force: true }));
        }
        return sendEnvelope(reply, await antdigitalPlaywright.syncNow());
      }
      return sendEnvelope(reply, await antdigital.getQuota({ force: true }));
    });

    app.post("/api/antdigital/cookie", { bodyLimit: 1_000_000 }, async (request, reply) => {
      const raw = readCookieFromBody(request.body);
      if (!raw) {
        return cookieErrorReply(
          reply,
          "ANTDIGITAL_COOKIE_EMPTY",
          "请在输入框粘贴蚂蚁数科 MaaS 的完整 Cookie 请求头。",
        );
      }
      if (looksLikeAntDigitalSetCookieHeader(raw)) {
        return cookieErrorReply(
          reply,
          "ANTDIGITAL_COOKIE_INVALID",
          "复制的是 Set-Cookie 响应头（含 expires / domain / path 等属性），不是 Request Headers 里的完整 Cookie，请重新复制。",
        );
      }
      const header = normalizeAntDigitalCookie(raw);
      if (!header) {
        return cookieErrorReply(
          reply,
          "ANTDIGITAL_COOKIE_INVALID",
          "Cookie 中没有有效的 key=value 登录态，请从 maas.antdigital.com 的接口请求头复制完整 Cookie。",
        );
      }
      try {
        const saved = await saveCookieToFile(
          options.config.antdigitalCookieFile,
          header,
          normalizeAntDigitalCookie,
        );
        await antdigitalPlaywright?.clearCredentials?.().catch(() => undefined);
        options.antdigitalCookieSource?.setCredential?.(header);
        antdigital.clearSnapshot();
        let quota = antdigitalPlaywright
          ? await antdigitalPlaywright.syncNow().catch(() => null)
          : await antdigital.getQuota({ force: true });
        if (!quota) {
          quota = await antdigital.getQuota();
        }
        if (antdigitalPlaywright && quota.status !== "ok") {
          antdigital.clearSnapshot();
        }
        return reply.send({ ok: true, saved: true, pairs: saved.pairs, quota });
      } catch (error) {
        if (error instanceof CookieFileError) {
          return cookieErrorReply(reply, `ANTDIGITAL_${error.code}`, error.message);
        }
        return cookieErrorReply(
          reply,
          "ANTDIGITAL_COOKIE_WRITE_FAILED",
          error instanceof Error ? error.message : "写入蚂蚁数科 MaaS Cookie 文件失败。",
        );
      }
    });

    app.delete("/api/antdigital/cookie", async (_request, reply) => {
      options.antdigitalCookieSource?.setCredential?.(null);
      await clearCookieFile(options.config.antdigitalCookieFile);
      await antdigitalPlaywright?.clearCredentials?.().catch(() => undefined);
      antdigital.clearSnapshot();
      return reply.send({ ok: true, cleared: true });
    });
  }

  if (antdigitalPlaywright) {
    app.get("/api/antdigital/playwright/status", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(antdigitalPlaywright.getStatus());
    });

    app.post("/api/antdigital/playwright/login/start", async (request, reply) => {
      const body =
        request.body && typeof request.body === "object"
          ? (request.body as { reset?: unknown })
          : {};
      reply.header("cache-control", "no-store");
      try {
        return reply.send(
          await antdigitalPlaywright.startLogin({ reset: body.reset === true }),
        );
      } catch (error) {
        return reply.status(500).send({
          error: {
            code: "ANTDIGITAL_PLAYWRIGHT_LOGIN_START_FAILED",
            message:
              error instanceof Error
                ? error.message
                : "启动蚂蚁数科 MaaS Playwright 登录失败。",
          },
        });
      }
    });

    app.post("/api/antdigital/playwright/login/cancel", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(await antdigitalPlaywright.cancelLogin());
    });

    app.get("/api/antdigital/playwright/login/screenshot", async (_request, reply) => {
      const screenshot = antdigitalPlaywright.getScreenshot();
      if (!screenshot) {
        return reply.status(404).send({ error: "screenshot_not_available" });
      }
      reply.header("content-type", "image/png");
      reply.header("cache-control", "no-store");
      return reply.send(screenshot.buffer);
    });

    app.post("/api/antdigital/playwright/sync", async (_request, reply) =>
      sendEnvelope(reply, await antdigitalPlaywright.syncNow()),
    );
  }

  const qiniu = options.qiniuService;
  const qiniuPlaywright = options.qiniuPlaywright;
  if (qiniu) {
    app.get("/api/qiniu/quota", async (_request, reply) =>
      sendEnvelope(reply, await qiniu.getQuota()),
    );

    app.post("/api/qiniu/refresh", async (_request, reply) => {
      if (qiniuPlaywright) {
        const cookie = await options.qiniuCookieSource
          ?.getCookie()
          .catch(() => null);
        if (cookie) {
          return sendEnvelope(reply, await qiniu.getQuota({ force: true }));
        }
        return sendEnvelope(reply, await qiniuPlaywright.syncNow());
      }
      return sendEnvelope(reply, await qiniu.getQuota({ force: true }));
    });

    app.post("/api/qiniu/cookie", { bodyLimit: 1_000_000 }, async (request, reply) => {
      const raw = readCookieFromBody(request.body);
      if (!raw) {
        return cookieErrorReply(
          reply,
          "QINIU_COOKIE_EMPTY",
          "请在输入框粘贴七牛云控制台的完整 Cookie 请求头。",
        );
      }
      if (looksLikeQiniuSetCookieHeader(raw)) {
        return cookieErrorReply(
          reply,
          "QINIU_COOKIE_INVALID",
          "复制的是 Set-Cookie 响应头（含 expires / domain / path 等属性），不是 Request Headers 里的完整 Cookie，请重新复制。",
        );
      }
      const header = normalizeQiniuCookie(raw);
      if (!header) {
        return cookieErrorReply(
          reply,
          "QINIU_COOKIE_INVALID",
          "Cookie 中没有有效的 key=value 登录态，请从 portal.qiniu.com 的接口请求头复制完整 Cookie。",
        );
      }
      try {
        const saved = await saveCookieToFile(
          options.config.qiniuCookieFile,
          header,
          normalizeQiniuCookie,
        );
        await qiniuPlaywright?.clearCredentials?.().catch(() => undefined);
        options.qiniuCookieSource?.setCredential?.(header);
        qiniu.clearSnapshot();
        let quota = qiniuPlaywright
          ? await qiniuPlaywright.syncNow().catch(() => null)
          : await qiniu.getQuota({ force: true });
        if (!quota) {
          quota = await qiniu.getQuota();
        }
        if (qiniuPlaywright && quota.status !== "ok") {
          qiniu.clearSnapshot();
        }
        return reply.send({ ok: true, saved: true, pairs: saved.pairs, quota });
      } catch (error) {
        if (error instanceof CookieFileError) {
          return cookieErrorReply(reply, `QINIU_${error.code}`, error.message);
        }
        return cookieErrorReply(
          reply,
          "QINIU_COOKIE_WRITE_FAILED",
          error instanceof Error ? error.message : "写入七牛云 Cookie 文件失败。",
        );
      }
    });

    app.delete("/api/qiniu/cookie", async (_request, reply) => {
      options.qiniuCookieSource?.setCredential?.(null);
      await clearCookieFile(options.config.qiniuCookieFile);
      await qiniuPlaywright?.clearCredentials?.().catch(() => undefined);
      qiniu.clearSnapshot();
      return reply.send({ ok: true, cleared: true });
    });
  }

  if (qiniuPlaywright) {
    app.get("/api/qiniu/playwright/status", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(qiniuPlaywright.getStatus());
    });

    app.post("/api/qiniu/playwright/login/start", async (request, reply) => {
      const body =
        request.body && typeof request.body === "object"
          ? (request.body as { reset?: unknown })
          : {};
      const reset = body.reset === true;
      reply.header("cache-control", "no-store");
      try {
        if (reset) {
          options.qiniuCookieSource?.setCredential?.(null);
          await clearCookieFile(options.config.qiniuCookieFile);
          qiniu?.clearSnapshot();
        }
        return reply.send(await qiniuPlaywright.startLogin({ reset }));
      } catch (error) {
        return reply.status(500).send({
          error: {
            code: "QINIU_PLAYWRIGHT_LOGIN_START_FAILED",
            message:
              error instanceof Error
                ? error.message
                : "启动七牛云 Playwright 登录失败。",
          },
        });
      }
    });

    app.post("/api/qiniu/playwright/login/cancel", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(await qiniuPlaywright.cancelLogin());
    });

    app.get("/api/qiniu/playwright/login/screenshot", async (_request, reply) => {
      const screenshot = qiniuPlaywright.getScreenshot();
      if (!screenshot) {
        return reply.status(404).send({ error: "screenshot_not_available" });
      }
      reply.header("content-type", "image/png");
      reply.header("cache-control", "no-store");
      return reply.send(screenshot.buffer);
    });

    app.post("/api/qiniu/playwright/sync", async (_request, reply) =>
      sendEnvelope(reply, await qiniuPlaywright.syncNow()),
    );
  }

  const ark = options.arkService;
  const arkPlaywright = options.arkPlaywright;
  if (ark) {
    app.get("/api/ark/quota", async (_request, reply) =>
      sendEnvelope(reply, await ark.getQuota()),
    );

    app.post("/api/ark/refresh", async (_request, reply) => {
      if (arkPlaywright) {
        const cookie = await options.arkCookieSource?.getCookie().catch(() => null);
        if (cookie) {
          return sendEnvelope(reply, await ark.getQuota({ force: true }));
        }
        return sendEnvelope(reply, await arkPlaywright.syncNow());
      }
      return sendEnvelope(reply, await ark.getQuota({ force: true }));
    });

    app.post("/api/ark/cookie", { bodyLimit: 1_000_000 }, async (request, reply) => {
      const raw = readCookieFromBody(request.body);
      if (!raw) {
        return cookieErrorReply(
          reply,
          "ARK_COOKIE_EMPTY",
          "请在输入框粘贴火山方舟控制台的完整 Cookie 请求头。",
        );
      }
      if (looksLikeArkSetCookieHeader(raw)) {
        return cookieErrorReply(
          reply,
          "ARK_COOKIE_INVALID",
          "复制的是 Set-Cookie 响应头（含 expires / domain / path 等属性），不是 Request Headers 里的完整 Cookie，请重新复制。",
        );
      }
      const header = normalizeArkCookie(raw);
      if (!header) {
        return cookieErrorReply(
          reply,
          "ARK_COOKIE_INVALID",
          "Cookie 中没有有效的 key=value 登录态，请从 console.volcengine.com 的接口请求头复制完整 Cookie（需包含 csrfToken）。",
        );
      }
      if (!findArkCsrfToken(header)) {
        return cookieErrorReply(
          reply,
          "ARK_COOKIE_INVALID",
          "Cookie 中缺少 csrfToken，请从已登录的 console.volcengine.com 接口请求头复制完整 Cookie（需包含 csrfToken）。",
        );
      }
      try {
        const saved = await saveCookieToFile(
          options.config.arkCookieFile,
          header,
          normalizeArkCookie,
        );
        await arkPlaywright?.clearCredentials?.().catch(() => undefined);
        options.arkCookieSource?.setCredential?.(header);
        ark.clearSnapshot();
        let quota = arkPlaywright
          ? await arkPlaywright.syncNow().catch(() => null)
          : await ark.getQuota({ force: true });
        if (!quota) {
          quota = await ark.getQuota();
        }
        if (arkPlaywright && quota.status !== "ok") {
          ark.clearSnapshot();
        }
        return reply.send({ ok: true, saved: true, pairs: saved.pairs, quota });
      } catch (error) {
        if (error instanceof CookieFileError) {
          return cookieErrorReply(reply, `ARK_${error.code}`, error.message);
        }
        return cookieErrorReply(
          reply,
          "ARK_COOKIE_WRITE_FAILED",
          error instanceof Error ? error.message : "写入火山方舟 Cookie 文件失败。",
        );
      }
    });

    app.delete("/api/ark/cookie", async (_request, reply) => {
      options.arkCookieSource?.setCredential?.(null);
      await clearCookieFile(options.config.arkCookieFile);
      await arkPlaywright?.clearCredentials?.().catch(() => undefined);
      ark.clearSnapshot();
      return reply.send({ ok: true, cleared: true });
    });
  }

  if (arkPlaywright) {
    app.get("/api/ark/playwright/status", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(arkPlaywright.getStatus());
    });

    app.post("/api/ark/playwright/login/start", async (request, reply) => {
      const body =
        request.body && typeof request.body === "object"
          ? (request.body as { reset?: unknown })
          : {};
      const reset = body.reset === true;
      reply.header("cache-control", "no-store");
      try {
        if (reset) {
          options.arkCookieSource?.setCredential?.(null);
          await clearCookieFile(options.config.arkCookieFile);
          ark?.clearSnapshot();
        }
        return reply.send(await arkPlaywright.startLogin({ reset }));
      } catch (error) {
        return reply.status(500).send({
          error: {
            code: "ARK_PLAYWRIGHT_LOGIN_START_FAILED",
            message:
              error instanceof Error
                ? error.message
                : "启动火山方舟 Playwright 登录失败。",
          },
        });
      }
    });

    app.post("/api/ark/playwright/login/cancel", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(await arkPlaywright.cancelLogin());
    });

    app.get("/api/ark/playwright/login/screenshot", async (_request, reply) => {
      const screenshot = arkPlaywright.getScreenshot();
      if (!screenshot) {
        return reply.status(404).send({ error: "screenshot_not_available" });
      }
      reply.header("content-type", "image/png");
      reply.header("cache-control", "no-store");
      return reply.send(screenshot.buffer);
    });

    app.post("/api/ark/playwright/sync", async (_request, reply) =>
      sendEnvelope(reply, await arkPlaywright.syncNow()),
    );
  }

  const traeService = options.traeService;
  const traePlaywright = options.traePlaywright;
  if (traeService) {
    app.get("/api/trae/quota", async (_request, reply) =>
      sendEnvelope(reply, traeService.getQuota()),
    );
  }

  const qoderService = options.qoderService;
  const qoderPlaywright = options.qoderPlaywright;
  if (qoderService) {
    app.get("/api/qoder/quota", async (_request, reply) =>
      sendEnvelope(reply, qoderService.getQuota()),
    );

    app.post("/api/qoder/cookie", { bodyLimit: 1_000_000 }, async (request, reply) => {
      const raw = readCookieFromBody(request.body);
      if (!raw) {
        return cookieErrorReply(
          reply,
          "QODER_COOKIE_EMPTY",
          "请在输入框粘贴完整的 Cookie 请求头。",
        );
      }
      if (looksLikeQoderSetCookieHeader(raw)) {
        return cookieErrorReply(
          reply,
          "QODER_COOKIE_INVALID",
          "复制的是 Set-Cookie 响应头（含 expires / domain 等），不是 Request Headers 里的完整 Cookie，请重新复制。",
        );
      }
      const header = normalizeCookieHeader(raw);
      if (!header || !hasQoderCookie(header)) {
        return cookieErrorReply(
          reply,
          "QODER_COOKIE_INVALID",
          "Cookie 中没有有效的键值对，请确认复制的是 qoder.com.cn 请求头里的完整 Cookie。",
        );
      }
      try {
        const saved = await saveCookieToFile(
          options.config.qoderCookieFile,
          header,
          normalizeCookieHeader,
        );
        await qoderPlaywright?.clearCredentials?.().catch(() => undefined);
        options.qoderCookieSource?.setCredential?.(header);
        qoderService.clearSnapshot();
        const quota = qoderPlaywright
          ? await qoderPlaywright.syncNow().catch(() => null)
          : null;
        if (quota?.status !== "ok") {
          qoderService.clearSnapshot();
        }
        return reply.send({ ok: true, saved: true, pairs: saved.pairs, quota });
      } catch (error) {
        if (error instanceof CookieFileError) {
          return cookieErrorReply(reply, `QODER_${error.code}`, error.message);
        }
        return cookieErrorReply(
          reply,
          "QODER_COOKIE_WRITE_FAILED",
          error instanceof Error ? error.message : "写入 Qoder Cookie 文件失败。",
        );
      }
    });

    app.delete("/api/qoder/cookie", async (_request, reply) => {
      options.qoderCookieSource?.setCredential?.(null);
      await clearCookieFile(options.config.qoderCookieFile);
      await qoderPlaywright?.clearCredentials?.().catch(() => undefined);
      qoderService.clearSnapshot();
      return reply.send({ ok: true, cleared: true });
    });
  }

  if (qoderPlaywright) {
    app.get("/api/qoder/playwright/status", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(qoderPlaywright.getStatus());
    });

    app.post("/api/qoder/playwright/login/start", async (request, reply) => {
      const body =
        request.body && typeof request.body === "object"
          ? (request.body as { reset?: unknown })
          : {};
      reply.header("cache-control", "no-store");
      try {
        return reply.send(await qoderPlaywright.startLogin({ reset: body.reset === true }));
      } catch (error) {
        return reply.status(500).send({
          error: {
            code: "QODER_PLAYWRIGHT_LOGIN_START_FAILED",
            message:
              error instanceof Error ? error.message : "启动 Qoder CN Playwright 登录失败。",
          },
        });
      }
    });

    app.post("/api/qoder/playwright/login/cancel", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(await qoderPlaywright.cancelLogin());
    });

    app.get("/api/qoder/playwright/login/screenshot", async (_request, reply) => {
      const screenshot = qoderPlaywright.getScreenshot();
      if (!screenshot) {
        return reply.status(404).send({ error: "screenshot_not_available" });
      }
      reply.header("content-type", "image/png");
      reply.header("cache-control", "no-store");
      return reply.send(screenshot.buffer);
    });

    app.post("/api/qoder/playwright/sync", async (_request, reply) =>
      sendEnvelope(reply, await qoderPlaywright.syncNow()),
    );
  }

  const doubaoWorkService = options.doubaoWorkService;
  const doubaoWorkPlaywright = options.doubaoWorkPlaywright;
  const loomyService = options.loomyService;
  const loomyPlaywright = options.loomyPlaywright;
  if (loomyService) {
    app.get("/api/loomy/quota", async (_request, reply) =>
      sendEnvelope(reply, loomyService.getQuota()),
    );

    app.post("/api/loomy/cookie", { bodyLimit: 1_000_000 }, async (request, reply) => {
      const raw = readCookieFromBody(request.body);
      if (!raw) {
        return cookieErrorReply(
          reply,
          "LOOMY_COOKIE_EMPTY",
          "请在输入框粘贴完整的 Cookie 请求头。",
        );
      }
      if (looksLikeLoomySetCookieHeader(raw)) {
        return cookieErrorReply(
          reply,
          "LOOMY_COOKIE_INVALID",
          "复制的是 Set-Cookie 响应头（含 expires / domain 等），不是 Request Headers 里的完整 Cookie，请重新复制。",
        );
      }
      const header = normalizeLoomyCookie(raw);
      if (!header || !hasLoomyCookie(header)) {
        return cookieErrorReply(
          reply,
          "LOOMY_COOKIE_INVALID",
          "Cookie 中缺少登录态 loomy_web_session，请从 loomy.xunfei.cn 已登录请求复制完整 Cookie。",
        );
      }
      try {
        const saved = await saveCookieToFile(
          options.config.loomyCookieFile,
          header,
          normalizeLoomyCookie,
        );
        await loomyPlaywright?.clearCredentials?.().catch(() => undefined);
        options.loomyCookieSource?.setCredential?.(header);
        loomyService.clearSnapshot();
        const quota = loomyPlaywright
          ? await loomyPlaywright.syncNow().catch(() => null)
          : null;
        if (quota?.status !== "ok") {
          loomyService.clearSnapshot();
        }
        return reply.send({ ok: true, saved: true, pairs: saved.pairs, quota });
      } catch (error) {
        if (error instanceof CookieFileError) {
          return cookieErrorReply(reply, `LOOMY_${error.code}`, error.message);
        }
        return cookieErrorReply(
          reply,
          "LOOMY_COOKIE_WRITE_FAILED",
          error instanceof Error ? error.message : "写入 Loomy Cookie 文件失败。",
        );
      }
    });

    app.delete("/api/loomy/cookie", async (_request, reply) => {
      options.loomyCookieSource?.setCredential?.(null);
      await clearCookieFile(options.config.loomyCookieFile);
      await loomyPlaywright?.clearCredentials?.().catch(() => undefined);
      loomyService.clearSnapshot();
      return reply.send({ ok: true, cleared: true });
    });
  }

  if (loomyPlaywright) {
    app.get("/api/loomy/playwright/status", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(loomyPlaywright.getStatus());
    });

    app.post("/api/loomy/playwright/login/start", async (request, reply) => {
      const body =
        request.body && typeof request.body === "object"
          ? (request.body as { reset?: unknown })
          : {};
      reply.header("cache-control", "no-store");
      try {
        return reply.send(await loomyPlaywright.startLogin({ reset: body.reset === true }));
      } catch (error) {
        return reply.status(500).send({
          error: {
            code: "LOOMY_PLAYWRIGHT_LOGIN_START_FAILED",
            message:
              error instanceof Error ? error.message : "启动 Loomy Playwright 登录失败。",
          },
        });
      }
    });

    app.post("/api/loomy/playwright/login/cancel", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(await loomyPlaywright.cancelLogin());
    });

    app.get("/api/loomy/playwright/login/screenshot", async (_request, reply) => {
      const screenshot = loomyPlaywright.getScreenshot();
      if (!screenshot) {
        return reply.status(404).send({ error: "screenshot_not_available" });
      }
      reply.header("content-type", "image/png");
      reply.header("cache-control", "no-store");
      return reply.send(screenshot.buffer);
    });

    app.post("/api/loomy/playwright/sync", async (_request, reply) =>
      sendEnvelope(reply, await loomyPlaywright.syncNow()),
    );
  }

  if (doubaoWorkService) {
    app.get("/api/doubao-work/quota", async (_request, reply) =>
      sendEnvelope(reply, doubaoWorkService.getQuota()),
    );

    app.post("/api/doubao-work/cookie", { bodyLimit: 1_000_000 }, async (request, reply) => {
      const raw = readCookieFromBody(request.body);
      if (!raw) {
        return cookieErrorReply(
          reply,
          "DOUBAO_WORK_COOKIE_EMPTY",
          "请在输入框粘贴完整的 Cookie 请求头。",
        );
      }
      if (looksLikeDoubaoSetCookieHeader(raw)) {
        return cookieErrorReply(
          reply,
          "DOUBAO_WORK_COOKIE_INVALID",
          "复制的是 Set-Cookie 响应头（如 msToken），不是 Request Headers 里的完整 Cookie，请重新复制。",
        );
      }
      const header = normalizeCookieHeader(raw);
      if (!header || !hasDoubaoSessionCookie(header)) {
        return cookieErrorReply(
          reply,
          "DOUBAO_WORK_COOKIE_INVALID",
          "Cookie 中缺少登录态（sessionid / sessionid_ss / sid_tt / sid_guard），请从 www.doubao.com 返回 200 的请求复制完整 Cookie。",
        );
      }
      try {
        const saved = await saveCookieToFile(
          options.config.doubaoWorkCookieFile,
          header,
          normalizeCookieHeader,
        );
        await doubaoWorkPlaywright?.clearCredentials?.().catch(() => undefined);
        options.doubaoWorkCookieSource?.setCredential?.(header);
        doubaoWorkService.clearSnapshot();
        const quota = doubaoWorkPlaywright
          ? await doubaoWorkPlaywright.syncNow().catch(() => null)
          : null;
        if (quota?.status !== "ok") {
          doubaoWorkService.clearSnapshot();
        }
        return reply.send({ ok: true, saved: true, pairs: saved.pairs, quota });
      } catch (error) {
        if (error instanceof CookieFileError) {
          return cookieErrorReply(reply, `DOUBAO_WORK_${error.code}`, error.message);
        }
        return cookieErrorReply(
          reply,
          "DOUBAO_WORK_COOKIE_WRITE_FAILED",
          error instanceof Error ? error.message : "写入豆包工作 Cookie 文件失败。",
        );
      }
    });

    app.delete("/api/doubao-work/cookie", async (_request, reply) => {
      options.doubaoWorkCookieSource?.setCredential?.(null);
      await clearCookieFile(options.config.doubaoWorkCookieFile);
      await doubaoWorkPlaywright?.clearCredentials?.().catch(() => undefined);
      doubaoWorkService.clearSnapshot();
      return reply.send({ ok: true, cleared: true });
    });
  }

  if (doubaoWorkPlaywright) {
    app.get("/api/doubao-work/playwright/status", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(doubaoWorkPlaywright.getStatus());
    });

    app.post("/api/doubao-work/playwright/login/start", async (request, reply) => {
      const body =
        request.body && typeof request.body === "object"
          ? (request.body as { reset?: unknown })
          : {};
      reply.header("cache-control", "no-store");
      try {
        return reply.send(
          await doubaoWorkPlaywright.startLogin({ reset: body.reset === true }),
        );
      } catch (error) {
        return reply.status(500).send({
          error: {
            code: "DOUBAO_WORK_PLAYWRIGHT_LOGIN_START_FAILED",
            message:
              error instanceof Error ? error.message : "启动豆包工作 Playwright 登录失败。",
          },
        });
      }
    });

    app.post("/api/doubao-work/playwright/login/cancel", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(await doubaoWorkPlaywright.cancelLogin());
    });

    app.get(
      "/api/doubao-work/playwright/login/screenshot",
      async (_request, reply) => {
        const screenshot = doubaoWorkPlaywright.getScreenshot();
        if (!screenshot) {
          return reply.status(404).send({ error: "screenshot_not_available" });
        }
        reply.header("content-type", "image/png");
        reply.header("cache-control", "no-store");
        return reply.send(screenshot.buffer);
      },
    );

    app.post("/api/doubao-work/playwright/sync", async (_request, reply) =>
      sendEnvelope(reply, await doubaoWorkPlaywright.syncNow()),
    );
  }

  if (traePlaywright) {
    app.get("/api/trae/playwright/status", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(traePlaywright.getStatus());
    });

    app.post("/api/trae/playwright/login/start", async (request, reply) => {
      const body =
        request.body && typeof request.body === "object"
          ? (request.body as { reset?: unknown })
          : {};
      reply.header("cache-control", "no-store");
      try {
        return reply.send(await traePlaywright.startLogin({ reset: body.reset === true }));
      } catch (error) {
        return reply.status(500).send({
          error: {
            code: "TRAE_PLAYWRIGHT_LOGIN_START_FAILED",
            message:
              error instanceof Error ? error.message : "启动 Trae Playwright 登录失败。",
          },
        });
      }
    });

    app.post("/api/trae/playwright/login/cancel", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(await traePlaywright.cancelLogin());
    });

    app.get("/api/trae/playwright/login/screenshot", async (_request, reply) => {
      const screenshot = traePlaywright.getScreenshot();
      if (!screenshot) {
        return reply.status(404).send({ error: "screenshot_not_available" });
      }
      reply.header("content-type", "image/png");
      reply.header("cache-control", "no-store");
      return reply.send(screenshot.buffer);
    });

    app.post("/api/trae/playwright/sync", async (_request, reply) =>
      sendEnvelope(reply, await traePlaywright.syncNow()),
    );
    app.delete("/api/trae/credentials", async (_request, reply) => {
      await traePlaywright.clearCredentials?.().catch(() => undefined);
      traeService?.clearSnapshot();
      return reply.send({ ok: true, cleared: true });
    });
  }

  app.options(INGEST_PATH, async (request, reply) => {
    const origin = request.headers.origin;
    if (!isAllowedIngestOrigin(origin)) {
      return reply.status(403).send({ error: "origin_not_allowed" });
    }
    applyIngestCors(reply, origin);
    reply.header("access-control-allow-methods", "POST, OPTIONS");
    reply.header("access-control-allow-headers", "content-type, accept");
    reply.header("access-control-max-age", "600");
    return reply.status(204).send();
  });

  app.post(INGEST_PATH, { bodyLimit: 1_000_000 }, async (request, reply) => {
    const origin = request.headers.origin;

    if (!isAllowedIngestOrigin(origin)) {
      return reply.status(403).send({
        status: "error",
        snapshot: null,
        stale: false,
        cached: false,
        checkedAt: new Date().toISOString(),
        error: { code: "FORBIDDEN_ORIGIN", message: "不接受的请求来源。" },
      } satisfies QuotaEnvelope);
    }

    applyIngestCors(reply, origin);

    try {
      const snapshot = buildWorkBuddySnapshotFromIngest(request.body, new Date());
      return sendEnvelope(reply, options.quotaService.acceptIngestedSnapshot(snapshot));
    } catch (error) {
      return reply.status(400).send({
        status: "error",
        snapshot: null,
        stale: false,
        cached: false,
        checkedAt: new Date().toISOString(),
        error: {
          code: "WORKBUDDY_INGEST_INVALID",
          message: error instanceof Error ? error.message : "扩展上报数据无法解析。",
        },
      } satisfies QuotaEnvelope);
    }
  });

  const playwright = options.playwright;
  if (playwright) {
    app.get("/api/workbuddy/playwright/status", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(playwright.getStatus());
    });

    app.post("/api/workbuddy/playwright/login/start", async (request, reply) => {
      const body =
        request.body && typeof request.body === "object"
          ? (request.body as { reset?: unknown })
          : {};
      reply.header("cache-control", "no-store");
      try {
        return reply.send(await playwright.startLogin({ reset: body.reset === true }));
      } catch (error) {
        return reply.status(500).send({
          error: {
            code: "PLAYWRIGHT_LOGIN_START_FAILED",
            message:
              error instanceof Error ? error.message : "启动 Playwright 登录失败。",
          },
        });
      }
    });

    app.post("/api/workbuddy/playwright/login/cancel", async (_request, reply) => {
      reply.header("cache-control", "no-store");
      return reply.send(await playwright.cancelLogin());
    });

    app.get("/api/workbuddy/playwright/login/screenshot", async (_request, reply) => {
      const screenshot = playwright.getScreenshot();
      if (!screenshot) {
        return reply.status(404).send({ error: "screenshot_not_available" });
      }
      reply.header("content-type", "image/png");
      reply.header("cache-control", "no-store");
      return reply.send(screenshot.buffer);
    });

    app.post("/api/workbuddy/playwright/sync", async (_request, reply) =>
      sendEnvelope(reply, await playwright.syncNow()),
    );
  }

  for (const [route, asset] of Object.entries(WEB_ASSETS)) {
    app.get(route, async (_request, reply) => {
      try {
        const content = await readFile(path.join(webRoot, asset.file));
        if (asset.contentType.startsWith("text/html")) {
          reply.header("content-security-policy", HTML_CSP);
        }
        reply.header("content-type", asset.contentType);
        reply.header("cache-control", "no-cache");
        return reply.send(content);
      } catch {
        return reply.status(404).send({ error: "asset_not_found" });
      }
    });
  }

  app.setErrorHandler((error, request, reply) => {
    const details =
      error instanceof Error
        ? { name: error.name, message: error.message }
        : { name: "UnknownError", message: "Unexpected non-Error failure" };
    request.log.error({ err: details }, "request failed");
    return reply.status(500).send({
      status: "error",
      snapshot: null,
      stale: false,
      cached: false,
      checkedAt: new Date().toISOString(),
      error: { code: "INTERNAL_ERROR", message: "服务器内部错误。" },
    } satisfies QuotaEnvelope);
  });

  return app;
}

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import { ProductionLogController } from "./core/logging.js";
import type { AppConfig } from "./config.js";
import { readSourceCredential, writeSourceCredential } from "./core/credential-source.js";
import { clearCredentialFile, countCredentialPairs, saveSecretFile } from "./core/credential-file.js";
import {
  credentialErrorReply,
  readApiKeyFromBody,
  readCookieFromBody,
  sendEnvelope,
} from "./core/http.js";
import type { PlaywrightController } from "./browser/types.js";
import { PlatformSettingsStore } from "./core/platform-settings.js";
import type { ProviderManifest, ProviderRuntime } from "./providers/contracts.js";
import { getProviderManifest, providerManifests } from "./providers/registry.js";

export interface BuildAppOptions {
  config: AppConfig;
  providers: Partial<Record<string, ProviderRuntime>>;
  webRoot?: string;
  platformSettings?: PlatformSettingsStore;
  /** Optional log destination override for tests or embedding. */
  logStream?: { write(message: string): void };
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
  "/icons/antdigital.svg": {
    file: "icons/antdigital.svg",
    contentType: "image/svg+xml",
  },
  "/icons/ark.svg": {
    file: "icons/ark.svg",
    contentType: "image/svg+xml",
  },
  "/icons/deepseek.svg": {
    file: "icons/deepseek.svg",
    contentType: "image/svg+xml",
  },
  "/icons/doubao.png": {
    file: "icons/doubao.png",
    contentType: "image/png",
  },
  "/icons/loomy.png": {
    file: "icons/loomy.png",
    contentType: "image/png",
  },
  "/icons/qiniu.svg": {
    file: "icons/qiniu.svg",
    contentType: "image/svg+xml",
  },
  "/icons/qoder.svg": {
    file: "icons/qoder.svg",
    contentType: "image/svg+xml",
  },
  "/icons/trae.png": {
    file: "icons/trae.png",
    contentType: "image/png",
  },
  "/icons/workbuddy.svg": {
    file: "icons/workbuddy.svg",
    contentType: "image/svg+xml",
  },
  "/js/core/app-shell.js": {
    file: "js/core/app-shell.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/core/browser-ui.js": {
    file: "js/core/browser-ui.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/core/platform-order.js": {
    file: "js/core/platform-order.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/core/overview.js": {
    file: "js/core/overview.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/core/runtime.js": {
    file: "js/core/runtime.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/core/ui.js": {
    file: "js/core/ui.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/core/utils.js": {
    file: "js/core/utils.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/core/view.js": {
    file: "js/core/view.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/platforms/antdigital.js": {
    file: "js/platforms/antdigital.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/platforms/ark.js": {
    file: "js/platforms/ark.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/platforms/deepseek.js": {
    file: "js/platforms/deepseek.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/platforms/doubao-work.js": {
    file: "js/platforms/doubao-work.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/platforms/loomy.js": {
    file: "js/platforms/loomy.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/platforms/qiniu.js": {
    file: "js/platforms/qiniu.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/platforms/qoder.js": {
    file: "js/platforms/qoder.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/platforms/trae.js": {
    file: "js/platforms/trae.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/js/platforms/workbuddy.js": {
    file: "js/platforms/workbuddy.js",
    contentType: "text/javascript; charset=utf-8",
  },
  "/theme-init.js": { file: "theme-init.js", contentType: "text/javascript; charset=utf-8" },
  "/styles.css": { file: "styles.css", contentType: "text/css; charset=utf-8" },
  "/favicon.svg": { file: "favicon.svg", contentType: "image/svg+xml" },
};

function registerQuotaRoutes(
  app: FastifyInstance,
  manifest: ProviderManifest,
  runtime: ProviderRuntime,
): void {
  const service = runtime.service;
  if (!service) {
    return;
  }
  for (const route of manifest.quotaPaths) {
    app.get(route, async (_request, reply) =>
      sendEnvelope(reply, await service.getQuota()),
    );
  }
  if (!manifest.refresh) {
    return;
  }
  const refresh = manifest.refresh;
  app.post(refresh.path, async (_request, reply) => {
    if (refresh.mode === "direct" || !runtime.browser) {
      return sendEnvelope(reply, await service.getQuota({ force: true }));
    }
    const cookie = runtime.credentialSource
      ? await readSourceCredential(runtime.credentialSource).catch(() => null)
      : null;
    if (cookie) {
      return sendEnvelope(reply, await service.getQuota({ force: true }));
    }
    return sendEnvelope(reply, await runtime.browser.syncNow());
  });
}

function registerCredentialRoutes(
  app: FastifyInstance,
  manifest: ProviderManifest,
  runtime: ProviderRuntime,
  config: AppConfig,
): void {
  const spec = manifest.credential;
  const service = runtime.service;
  if (!spec || !service) {
    return;
  }
  const providerConfig = config.providers[manifest.id as keyof AppConfig["providers"]];
  const credentialFile = providerConfig?.credentialFile;

  app.post(spec.path, { bodyLimit: spec.bodyLimit }, async (request, reply) => {
    const raw =
      spec.kind === "apiKey"
        ? readApiKeyFromBody(request.body)
        : readCookieFromBody(request.body);
    if (!raw) {
      return credentialErrorReply(reply, spec.emptyError.code, spec.emptyError.message);
    }
    const validation = spec.validate(raw);
    if (!validation.ok || !validation.value) {
      return credentialErrorReply(
        reply,
        validation.code ?? spec.emptyError.code,
        validation.message ?? spec.emptyError.message,
      );
    }
    const value = validation.value;
    try {
      if (!credentialFile) {
        throw new Error("凭据文件路径未配置。");
      }
      await saveSecretFile(credentialFile, value);
      const pairs = spec.kind === "cookie" ? countCredentialPairs(value) : undefined;
      let quota: import("./core/types.js").QuotaEnvelope | null = null;

      if (spec.saveMode === "reset-browser-direct") {
        await runtime.browser?.clearCredentials?.().catch(() => undefined);
        writeSourceCredential(runtime.credentialSource, value);
        service.clearSnapshots();
        quota = await service.getQuota({ force: true });
      } else if (spec.saveMode === "direct") {
        writeSourceCredential(runtime.credentialSource, value);
        service.clearSnapshot();
        quota = await service.getQuota({ force: true });
      } else if (spec.saveMode === "browser-sync") {
        await runtime.browser?.clearCredentials?.().catch(() => undefined);
        writeSourceCredential(runtime.credentialSource, value);
        service.clearSnapshot();
        if (runtime.browser) {
          quota = await runtime.browser.syncNow().catch(() => null);
        }
        if (!quota || quota.status !== "ok") {
          service.clearSnapshot();
        }
      } else {
        await runtime.browser?.clearCredentials?.().catch(() => undefined);
        writeSourceCredential(runtime.credentialSource, value);
        service.clearSnapshot();
        if (runtime.browser) {
          quota = await runtime.browser.syncNow().catch(() => null);
          if (!quota) {
            quota = await service.getQuota();
          }
          if (quota.status !== "ok") {
            service.clearSnapshot();
          }
        } else {
          quota = await service.getQuota({ force: true });
          if (quota.status !== "ok") {
            service.clearSnapshot();
          }
        }
      }

      return reply.send(
        spec.kind === "cookie"
          ? { ok: true, saved: true, pairs, quota }
          : { ok: true, saved: true, quota },
      );
    } catch (error) {
      return credentialErrorReply(
        reply,
        spec.writeFailed.code,
        error instanceof Error && error.message
          ? error.message
          : spec.writeFailed.message,
      );
    }
  });

  app.delete(spec.path, async (_request, reply) => {
    writeSourceCredential(runtime.credentialSource, null);
    if (credentialFile) {
      await clearCredentialFile(credentialFile);
    }
    await runtime.browser?.clearCredentials?.().catch(() => undefined);
    service.clearSnapshot();
    return reply.send({ ok: true, cleared: true });
  });
}

function registerBrowserRoutes(
  app: FastifyInstance,
  manifest: ProviderManifest,
  runtime: ProviderRuntime,
  config: AppConfig,
): void {
  const browser: PlaywrightController | undefined = runtime.browser;
  const spec = manifest.browser;
  if (!browser || !spec) {
    return;
  }
  const base = `/api/${manifest.id}/playwright`;

  app.get(`${base}/status`, async (_request, reply) => {
    reply.header("cache-control", "no-store");
    return reply.send(browser.getStatus());
  });

  app.post(`${base}/login/start`, async (request, reply) => {
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as { reset?: unknown })
        : {};
    const reset = body.reset === true;
    reply.header("cache-control", "no-store");
    try {
      if (reset && spec.resetClearsCredential) {
        writeSourceCredential(runtime.credentialSource, null);
        const providerConfig = config.providers[manifest.id as keyof AppConfig["providers"]];
        if (providerConfig?.credentialFile) {
          await clearCredentialFile(providerConfig.credentialFile);
        }
        runtime.service?.clearSnapshot();
      }
      return reply.send(await browser.startLogin({ reset }));
    } catch (error) {
      return reply.status(500).send({
        error: {
          code: spec.loginStartErrorCode,
          message:
            error instanceof Error ? error.message : spec.loginStartFallbackMessage,
        },
      });
    }
  });

  app.post(`${base}/login/cancel`, async (_request, reply) => {
    reply.header("cache-control", "no-store");
    return reply.send(await browser.cancelLogin());
  });

  app.get(`${base}/login/screenshot`, async (_request, reply) => {
    const screenshot = browser.getScreenshot();
    if (!screenshot) {
      return reply.status(404).send({ error: "screenshot_not_available" });
    }
    reply.header("content-type", "image/png");
    reply.header("cache-control", "no-store");
    return reply.send(screenshot.buffer);
  });

  app.post(`${base}/sync`, async (_request, reply) =>
    sendEnvelope(reply, await browser.syncNow()),
  );
}

/** Starts auto-sync only for platforms currently enabled in settings. */
export function startEnabledAutoSync(
  providers: Partial<Record<string, ProviderRuntime>>,
  platformSettings: PlatformSettingsStore,
): void {
  for (const manifest of providerManifests) {
    if (!platformSettings.isEnabled(manifest.id)) {
      continue;
    }
    providers[manifest.id]?.browser?.startAutoSync();
  }
}

function registerPlatformSettingsRoutes(
  app: FastifyInstance,
  options: BuildAppOptions,
  platformSettings: PlatformSettingsStore,
): void {
  app.get("/api/platforms", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    return reply.send({ platforms: platformSettings.all() });
  });

  app.put("/api/platforms/:id", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const params = request.params as { id?: unknown };
    const id = typeof params.id === "string" ? params.id : "";
    const manifest = getProviderManifest(id);
    if (!manifest) {
      return reply.status(404).send({
        error: { code: "UNKNOWN_PLATFORM", message: "未知平台。" },
      });
    }
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as { enabled?: unknown })
        : {};
    if (typeof body.enabled !== "boolean") {
      return reply.status(400).send({
        error: { code: "INVALID_ENABLED", message: "enabled 必须是布尔值。" },
      });
    }
    const enabled = body.enabled;
    await platformSettings.setEnabled(manifest.id, enabled);
    const runtime = options.providers[manifest.id];
    if (runtime?.browser) {
      if (enabled) {
        runtime.browser.startAutoSync();
      } else {
        runtime.browser.stopAutoSync?.();
      }
    }
    return reply.send({
      ok: true,
      id: manifest.id,
      enabled,
      platforms: platformSettings.all(),
    });
  });
}

function registerProvider(
  app: FastifyInstance,
  manifest: ProviderManifest,
  runtime: ProviderRuntime,
  config: AppConfig,
): void {
  registerQuotaRoutes(app, manifest, runtime);
  registerCredentialRoutes(app, manifest, runtime, config);
  registerBrowserRoutes(app, manifest, runtime, config);

  if (manifest.clearCredentials && runtime.browser) {
    app.delete(manifest.clearCredentials.path, async (_request, reply) => {
      await runtime.browser?.clearCredentials?.().catch(() => undefined);
      runtime.service?.clearSnapshot();
      return reply.send({ ok: true, cleared: true });
    });
  }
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
          ...(options.logStream ? { stream: options.logStream } : {}),
        },
    logController: new ProductionLogController(),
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

  const platformSettings =
    options.platformSettings ??
    new PlatformSettingsStore(options.config.platformSettingsFile);
  registerPlatformSettingsRoutes(app, options, platformSettings);

  for (const manifest of providerManifests) {
    const runtime = options.providers[manifest.id];
    if (runtime) {
      registerProvider(app, manifest, runtime, options.config);
    }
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
    request.log.error(
      {
        error: details,
        method: request.method,
        url: request.url,
      },
      "request failed",
    );
    return reply.status(500).send({
      status: "error",
      snapshot: null,
      stale: false,
      cached: false,
      checkedAt: new Date().toISOString(),
      error: { code: "INTERNAL_ERROR", message: "服务器内部错误。" },
    });
  });

  return app;
}

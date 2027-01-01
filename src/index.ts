import { buildApp } from "./app.js";
import { loadEnvFiles, parseConfig } from "./config.js";
import { DeepSeekApiKeySource } from "./providers/deepseek/api-key.js";
import { DoubaoWorkDirectClient } from "./providers/doubao-work/client.js";
import { DoubaoWorkCookieSource } from "./providers/doubao-work/cookie.js";
import { DeepSeekClient } from "./providers/deepseek/client.js";
import { AntDigitalClient } from "./providers/antdigital/client.js";
import { AntDigitalCookieSource } from "./providers/antdigital/cookie.js";
import { QiniuClient } from "./providers/qiniu/client.js";
import { QiniuCookieSource } from "./providers/qiniu/cookie.js";
import { ArkClient } from "./providers/ark/client.js";
import { ArkCookieSource } from "./providers/ark/cookie.js";
import { WorkBuddyClient } from "./providers/workbuddy/client.js";
import { WorkBuddyCookieSource } from "./providers/workbuddy/cookie.js";
import { DeepSeekService } from "./services/deepseek-service.js";
import { AntDigitalService } from "./services/antdigital-service.js";
import { AntDigitalPlaywrightCollector } from "./services/antdigital-playwright-collector.js";
import { QiniuPlaywrightCollector } from "./services/qiniu-playwright-collector.js";
import { QiniuService } from "./services/qiniu-service.js";
import { ArkPlaywrightCollector } from "./services/ark-playwright-collector.js";
import { ArkService } from "./services/ark-service.js";
import { DoubaoWorkPlaywrightCollector } from "./services/doubao-work-playwright-collector.js";
import { DoubaoWorkService } from "./services/doubao-work-service.js";
import { LoomyDirectClient } from "./providers/loomy/client.js";
import { LoomyCookieSource } from "./providers/loomy/cookie.js";
import { LoomyPlaywrightCollector } from "./services/loomy-playwright-collector.js";
import { LoomyService } from "./services/loomy-service.js";
import { PlaywrightWorkBuddyCollector } from "./services/playwright-collector.js";
import { QoderDirectClient } from "./providers/qoder/client.js";
import { QoderCookieSource } from "./providers/qoder/cookie.js";
import { QoderPlaywrightCollector } from "./services/qoder-playwright-collector.js";
import { QoderService } from "./services/qoder-service.js";
import { TraePlaywrightCollector } from "./services/trae-playwright-collector.js";
import { TraeService } from "./services/trae-service.js";
import { QuotaService } from "./services/quota-service.js";

const MIN_INGEST_STALE_MS = 10 * 60_000;

async function main(): Promise<void> {
  loadEnvFiles();
  const config = parseConfig(process.env);

  const cookieSource = new WorkBuddyCookieSource({
    file: config.workbuddyCookieFile,
    cookie: config.workbuddyCookieEnv,
  });
  const ingestStaleAfterMs = Math.max(
    MIN_INGEST_STALE_MS,
    config.playwrightPollMs * 2.5,
  );
  const quotaService = new QuotaService({
    cookieSource,
    fetcher: new WorkBuddyClient(),
    cacheTtlMs: config.cacheTtlMs,
    ingestStaleAfterMs,
  });
  const playwright = new PlaywrightWorkBuddyCollector({
    profileDir: config.workbuddyProfileDir,
    headless: config.playwrightHeadless,
    channel: config.playwrightChannel,
    executablePath: config.playwrightExecutablePath,
    pollIntervalMs: config.playwrightPollMs,
    loginTimeoutMs: config.playwrightLoginTimeoutMs,
    quotaService,
  });

  const deepseekKeySource = new DeepSeekApiKeySource({
    file: config.deepseekApiKeyFile,
    apiKey: config.deepseekApiKeyEnv,
  });
  const deepseek = new DeepSeekService({
    apiKeySource: deepseekKeySource,
    fetcher: new DeepSeekClient(),
    cacheTtlMs: config.cacheTtlMs,
  });

  const antdigitalCookieSource = new AntDigitalCookieSource({
    file: config.antdigitalCookieFile,
    cookie: config.antdigitalCookieEnv,
  });
  const antdigitalClient = new AntDigitalClient();
  const antdigital = new AntDigitalService({
    cookieSource: antdigitalCookieSource,
    fetcher: antdigitalClient,
    cacheTtlMs: config.cacheTtlMs,
    ingestStaleAfterMs,
  });
  const antdigitalPlaywright = new AntDigitalPlaywrightCollector({
    profileDir: config.antdigitalProfileDir,
    headless: config.playwrightHeadless,
    channel: config.playwrightChannel,
    executablePath: config.playwrightExecutablePath,
    pollIntervalMs: config.playwrightPollMs,
    loginTimeoutMs: config.playwrightLoginTimeoutMs,
    antdigitalService: antdigital,
    fetcher: antdigitalClient,
    cookieSource: antdigitalCookieSource,
  });

  const qiniuCookieSource = new QiniuCookieSource({
    file: config.qiniuCookieFile,
    cookie: config.qiniuCookieEnv,
  });
  const qiniuClient = new QiniuClient();
  const qiniu = new QiniuService({
    cookieSource: qiniuCookieSource,
    fetcher: qiniuClient,
    cacheTtlMs: config.cacheTtlMs,
    ingestStaleAfterMs,
  });
  const qiniuPlaywright = new QiniuPlaywrightCollector({
    profileDir: config.qiniuProfileDir,
    headless: config.playwrightHeadless,
    channel: config.playwrightChannel,
    executablePath: config.playwrightExecutablePath,
    pollIntervalMs: config.playwrightPollMs,
    loginTimeoutMs: config.playwrightLoginTimeoutMs,
    qiniuService: qiniu,
    fetcher: qiniuClient,
    cookieSource: qiniuCookieSource,
  });

  const arkCookieSource = new ArkCookieSource({
    file: config.arkCookieFile,
    cookie: config.arkCookieEnv,
  });
  const arkClient = new ArkClient();
  const ark = new ArkService({
    cookieSource: arkCookieSource,
    fetcher: arkClient,
    cacheTtlMs: config.cacheTtlMs,
    ingestStaleAfterMs,
  });
  const arkPlaywright = new ArkPlaywrightCollector({
    profileDir: config.arkProfileDir,
    headless: config.playwrightHeadless,
    channel: config.playwrightChannel,
    executablePath: config.playwrightExecutablePath,
    pollIntervalMs: config.playwrightPollMs,
    loginTimeoutMs: config.playwrightLoginTimeoutMs,
    arkService: ark,
    fetcher: arkClient,
    cookieSource: arkCookieSource,
  });

  const traeService = new TraeService({ ingestStaleAfterMs });
  const traePlaywright = new TraePlaywrightCollector({
    profileDir: config.traeProfileDir,
    headless: config.playwrightHeadless,
    channel: config.playwrightChannel,
    executablePath: config.playwrightExecutablePath,
    pollIntervalMs: config.playwrightPollMs,
    loginTimeoutMs: config.playwrightLoginTimeoutMs,
    traeService,
  });

  const qoderService = new QoderService({ ingestStaleAfterMs });
  const qoderCookieSource = new QoderCookieSource({
    file: config.qoderCookieFile,
    cookie: config.qoderCookieEnv,
  });
  const qoderPlaywright = new QoderPlaywrightCollector({
    profileDir: config.qoderProfileDir,
    headless: config.playwrightHeadless,
    channel: config.playwrightChannel,
    executablePath: config.playwrightExecutablePath,
    pollIntervalMs: config.playwrightPollMs,
    loginTimeoutMs: config.playwrightLoginTimeoutMs,
    qoderService,
    cookieSource: qoderCookieSource,
    directClient: new QoderDirectClient({
      getCookie: () => qoderCookieSource.getCookie(),
    }),
  });

  const doubaoWorkService = new DoubaoWorkService({ ingestStaleAfterMs });
  const doubaoWorkCookieSource = new DoubaoWorkCookieSource({
    file: config.doubaoWorkCookieFile,
    cookie: config.doubaoWorkCookieEnv,
  });
  const doubaoWorkDirectClient = new DoubaoWorkDirectClient({
    getCookie: () => doubaoWorkCookieSource.getCookie(),
  });
  const doubaoWorkPlaywright = new DoubaoWorkPlaywrightCollector({
    profileDir: config.doubaoWorkProfileDir,
    headless: config.doubaoWorkHeadless,
    channel: config.playwrightChannel,
    executablePath: config.playwrightExecutablePath,
    pollIntervalMs: config.playwrightPollMs,
    loginTimeoutMs: config.playwrightLoginTimeoutMs,
    doubaoWorkService,
    cookieSource: doubaoWorkCookieSource,
    directClient: doubaoWorkDirectClient,
    fallbackProfileDir: config.traeProfileDir,
  });

  const loomyService = new LoomyService({ ingestStaleAfterMs });
  const loomyCookieSource = new LoomyCookieSource({
    file: config.loomyCookieFile,
    cookie: config.loomyCookieEnv,
  });
  const loomyPlaywright = new LoomyPlaywrightCollector({
    profileDir: config.loomyProfileDir,
    headless: config.playwrightHeadless,
    channel: config.playwrightChannel,
    executablePath: config.playwrightExecutablePath,
    pollIntervalMs: config.playwrightPollMs,
    loginTimeoutMs: config.playwrightLoginTimeoutMs,
    loomyService,
    cookieSource: loomyCookieSource,
    directClient: new LoomyDirectClient({
      getCookie: () => loomyCookieSource.getCookie(),
    }),
  });

  const app = buildApp({
    config,
    quotaService,
    deepseek,
    antdigitalService: antdigital,
    antdigitalPlaywright,
    qiniuService: qiniu,
    qiniuPlaywright,
    arkService: ark,
    arkPlaywright,
    traeService,
    traePlaywright,
    qoderService,
    qoderPlaywright,
    doubaoWorkService,
    doubaoWorkPlaywright,
    loomyService,
    loomyPlaywright,
    playwright,
    workbuddyCookieSource: cookieSource,
    deepseekKeySource,
    antdigitalCookieSource,
    qiniuCookieSource,
    arkCookieSource,
    qoderCookieSource,
    doubaoWorkCookieSource,
    loomyCookieSource,
  });

  const shutdown = (signal: NodeJS.Signals): void => {
    app.log.info({ signal }, "shutting down QuotaRadar");
    void Promise.allSettled([
      app.close(),
      playwright.close(),
      traePlaywright.close(),
      qoderPlaywright.close(),
      antdigitalPlaywright.close(),
      qiniuPlaywright.close(),
      arkPlaywright.close(),
      doubaoWorkPlaywright.close(),
      loomyPlaywright.close(),
    ]).then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));

  await app.listen({ host: config.host, port: config.port });
  playwright.startAutoSync();
  traePlaywright.startAutoSync();
  qoderPlaywright.startAutoSync();
  antdigitalPlaywright.startAutoSync();
  qiniuPlaywright.startAutoSync();
  arkPlaywright.startAutoSync();
  doubaoWorkPlaywright.startAutoSync();
  loomyPlaywright.startAutoSync();
  app.log.info(
    {
      url: `http://${config.host}:${config.port}`,
      workbuddyAuthSource: cookieSource.describe(),
      deepseekAuthSource: deepseekKeySource.describe(),
      antdigitalProfileDir: config.antdigitalProfileDir,
      antdigitalCookieSource: antdigitalCookieSource.describe(),
      qiniuProfileDir: config.qiniuProfileDir,
      qiniuCookieSource: qiniuCookieSource.describe(),
      arkProfileDir: config.arkProfileDir,
      arkCookieSource: arkCookieSource.describe(),
      cacheTtlSeconds: config.cacheTtlMs / 1000,
      playwrightProfileDir: config.workbuddyProfileDir,
      traeProfileDir: config.traeProfileDir,
      qoderProfileDir: config.qoderProfileDir,
      qoderCookieSource: qoderCookieSource.describe(),
      doubaoWorkProfileDir: config.doubaoWorkProfileDir,
      doubaoWorkHeadless: config.doubaoWorkHeadless,
      doubaoWorkCookieSource: doubaoWorkCookieSource.describe(),
      loomyProfileDir: config.loomyProfileDir,
      loomyCookieSource: loomyCookieSource.describe(),
      playwrightPollSeconds: config.playwrightPollMs / 1000,
      playwrightHeadless: config.playwrightHeadless,
    },
    "QuotaRadar is ready",
  );
}

main().catch((error: unknown) => {
  const errorCode =
    typeof error === "object" && error !== null && "code" in error
      ? (error as { code?: unknown }).code
      : undefined;

  if (errorCode === "EADDRINUSE") {
    const port = process.env.PORT?.trim() || "3000";
    console.error(
      `QuotaRadar 启动失败：端口 ${port} 已被占用。请先停止占用该端口的进程，或设置 PORT 使用其他端口后重试。`,
    );
  } else {
    const message = error instanceof Error ? error.message : "Unknown startup error";
    console.error(`QuotaRadar 启动失败：${message}`);
  }

  process.exit(1);
});

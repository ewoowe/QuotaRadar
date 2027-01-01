import { buildApp, startEnabledAutoSync } from "./app.js";
import { loadEnvFiles, parseConfig } from "./config.js";
import { PlatformSettingsStore } from "./core/platform-settings.js";
import type { ProviderBuildContext, ProviderRuntime } from "./providers/contracts.js";
import { providerManifests } from "./providers/registry.js";

const MIN_INGEST_STALE_MS = 10 * 60_000;

async function main(): Promise<void> {
  loadEnvFiles();
  const config = parseConfig(process.env);

  const ingestStaleAfterMs = Math.max(
    MIN_INGEST_STALE_MS,
    config.playwrightPollMs * 2.5,
  );
  const settings = {
    headless: config.playwrightHeadless,
    channel: config.playwrightChannel,
    executablePath: config.playwrightExecutablePath,
    pollMs: config.playwrightPollMs,
    loginTimeoutMs: config.playwrightLoginTimeoutMs,
  };

  const providers: Partial<Record<string, ProviderRuntime>> = {};
  for (const manifest of providerManifests) {
    const context: ProviderBuildContext = {
      providerConfig: config.providers[manifest.id],
      settings,
      cacheTtlMs: config.cacheTtlMs,
      ingestStaleAfterMs,
      providerConfigs: config.providers,
    };
    providers[manifest.id] = manifest.createRuntime(context);
  }

  const platformSettings = new PlatformSettingsStore(config.platformSettingsFile);
  const app = buildApp({ config, providers, platformSettings });

  const browsers = providerManifests
    .map((manifest) => providers[manifest.id]?.browser)
    .filter((browser): browser is NonNullable<typeof browser> => Boolean(browser));

  const shutdown = (signal: NodeJS.Signals): void => {
    app.log.info({ signal }, "shutting down QuotaRadar");
    void Promise.allSettled([app.close(), ...browsers.map((browser) => browser.close())]).then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));

  await app.listen({ host: config.host, port: config.port });
  startEnabledAutoSync(providers, platformSettings);

  const providerSummary = Object.fromEntries(
    providerManifests.map((manifest) => {
      const runtime = providers[manifest.id];
      const providerConfig = config.providers[manifest.id];
      return [
        manifest.id,
        {
          profileDir: providerConfig.profileDir,
          credentialFile: providerConfig.credentialFile,
          authSource: runtime?.credentialSource?.describe(),
          credentialEnv: providerConfig.credentialEnv ? `environment:${manifest.config.credential?.env}` : undefined,
        },
      ];
    }),
  );

  app.log.info(
    {
      url: `http://${config.host}:${config.port}`,
      cacheTtlSeconds: config.cacheTtlMs / 1000,
      playwrightPollSeconds: config.playwrightPollMs / 1000,
      playwrightHeadless: config.playwrightHeadless,
      providers: providerSummary,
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

import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { AppConfig } from "../src/config.js";
import { ProductionLogController } from "../src/core/logging.js";

function createConfig(logLevel = "info"): AppConfig {
  return {
    host: "127.0.0.1",
    port: 0,
    logLevel,
    cacheTtlMs: 60_000,
    playwrightHeadless: true,
    playwrightChannel: "chrome",
    playwrightExecutablePath: undefined,
    playwrightPollMs: 300_000,
    playwrightLoginTimeoutMs: 480_000,
    platformSettingsFile: undefined,
    providers: {
      workbuddy: {},
      deepseek: {},
      trae: {},
      qoder: {},
      loomy: {},
      "doubao-work": {},
      antdigital: {},
      qiniu: {},
      ark: {},
    },
  };
}

describe("production logging", () => {
  it("disables Fastify per-request and listening logs", async () => {
    const chunks: string[] = [];
    const app = buildApp({
      config: createConfig(),
      providers: {},
      logStream: { write: (message) => chunks.push(message) },
    });
    await app.listen({ host: "127.0.0.1", port: 0 });
    await app.inject({ method: "GET", url: "/healthz" });
    await app.inject({ method: "GET", url: "/api/platforms" });
    await app.inject({ method: "GET", url: "/missing-route" });
    await app.close();
    expect(chunks).toEqual([]);
  });

  it("logs only concise details for unexpected request failures", async () => {
    const chunks: string[] = [];
    const app = buildApp({
      config: createConfig(),
      providers: {},
      logStream: { write: (message) => chunks.push(message) },
    });
    app.get("/__test_error", async () => {
      throw new Error("boom");
    });
    const response = await app.inject({ method: "GET", url: "/__test_error" });
    await app.close();
    expect(response.statusCode).toBe(500);
    expect(chunks).toHaveLength(1);
    const entry = JSON.parse(chunks[0] ?? "{}") as Record<string, unknown>;
    expect(entry.msg).toBe("request failed");
    expect(entry.method).toBe("GET");
    expect(entry.url).toBe("/__test_error");
    expect(entry.error).toEqual({ name: "Error", message: "boom" });
    expect(JSON.stringify(entry)).not.toContain("stack");
  });

  it("suppresses all logs in silent mode", async () => {
    const chunks: string[] = [];
    const app = buildApp({
      config: createConfig("silent"),
      providers: {},
      logStream: { write: (message) => chunks.push(message) },
    });
    app.get("/__test_error", async () => {
      throw new Error("boom");
    });
    await app.inject({ method: "GET", url: "/__test_error" });
    await app.close();
    expect(chunks).toEqual([]);
  });

  it("uses a log controller that disables request lifecycle logs", () => {
    const controller = new ProductionLogController();
    expect(controller.isLogDisabled({} as never)).toBe(true);
    expect(() =>
      controller.serverListening(
        { info: () => undefined } as never,
        {} as never,
        "http://127.0.0.1:3000",
        (address) => `listening at ${address}`,
      ),
    ).not.toThrow();
  });
});

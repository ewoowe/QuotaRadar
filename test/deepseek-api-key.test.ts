import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DeepSeekApiKeySource,
  normalizeDeepSeekApiKey,
} from "../src/providers/deepseek/api-key.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("normalizeDeepSeekApiKey", () => {
  it("accepts bare keys and common paste formats", () => {
    expect(normalizeDeepSeekApiKey("sk-abc123")).toBe("sk-abc123");
    expect(normalizeDeepSeekApiKey("  sk-abc123  \n")).toBe("sk-abc123");
    expect(normalizeDeepSeekApiKey("DEEPSEEK_API_KEY=sk-abc123")).toBe("sk-abc123");
    expect(normalizeDeepSeekApiKey("export DEEPSEEK_API_KEY=\"sk-abc123\"")).toBe(
      "sk-abc123",
    );
    expect(normalizeDeepSeekApiKey("Bearer sk-abc123")).toBe("sk-abc123");
    expect(normalizeDeepSeekApiKey("Authorization: Bearer 'sk-abc123'")).toBe(
      "sk-abc123",
    );
    expect(normalizeDeepSeekApiKey("# comment\n\nsk-abc123\n")).toBe("sk-abc123");
  });

  it("rejects empty values and values containing whitespace", () => {
    expect(normalizeDeepSeekApiKey("")).toBeNull();
    expect(normalizeDeepSeekApiKey("# only comments\n")).toBeNull();
    expect(normalizeDeepSeekApiKey("sk-abc 123")).toBeNull();
    expect(normalizeDeepSeekApiKey("DEEPSEEK_API_KEY=")).toBeNull();
  });
});

describe("DeepSeekApiKeySource", () => {
  it("re-reads the key file on every call and prefers an environment key", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "quota-radar-deepseek-"));
    tempDirs.push(dir);
    const file = path.join(dir, "deepseek.api_key");
    await writeFile(file, "sk-first\n", "utf8");
    const source = new DeepSeekApiKeySource({ file });

    expect(await source.getApiKey()).toBe("sk-first");
    await writeFile(file, "DEEPSEEK_API_KEY=sk-second\n", "utf8");
    expect(await source.getApiKey()).toBe("sk-second");

    const fromEnv = new DeepSeekApiKeySource({
      apiKey: "sk-env",
      file: "/unused/path",
    });
    expect(await fromEnv.getApiKey()).toBe("sk-env");
    expect(fromEnv.describe()).toBe("environment:DEEPSEEK_API_KEY");
  });

  it("returns null for a missing file", async () => {
    const source = new DeepSeekApiKeySource({
      file: path.join(os.tmpdir(), "quota-radar-missing-key", "deepseek.api_key"),
    });
    expect(await source.getApiKey()).toBeNull();
  });
});

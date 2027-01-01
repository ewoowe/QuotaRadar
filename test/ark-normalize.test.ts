import { describe, expect, it } from "vitest";
import { normalizeArkSnapshot } from "../src/providers/ark/normalize.js";

describe("normalizeArkSnapshot", () => {
  it("sums free inference, data permission packs and reclaimed quota per model", () => {
    const snapshot = normalizeArkSnapshot(
      {
        items: [
          {
            FoundationModelName: "doubao-seed-2.0",
            DisplayName: "豆包 Seed 2.0",
            VendorName: "字节跳动",
            State: "Available",
            InferenceFreeUsage: { Total: 500000, Consumed: 100000 },
            ResourcePackItems: [
              {
                Type: "FreeInference",
                Total: 200000,
                Consumed: 50000,
                Reclaimed: 10000,
              },
              {
                Type: "DataPermission",
                Total: 300000,
                Consumed: 10000,
                Reclaimed: 0,
              },
              { Type: "PaidToken", Total: 999999, Consumed: 1, Reclaimed: 0 },
            ],
          },
          {
            FoundationModelName: "doubao-embedding",
            DisplayName: "豆包 Embedding",
            VendorName: "字节跳动",
            State: "Unavailable",
            InitialInferenceFreeUsage: { Total: "100000", Consumed: "20000" },
            FreeResourcePackItems: [
              { Type: "FreeInference", Total: 50000, Consumed: 0, Reclaimed: 5000 },
            ],
          },
          {
            FoundationModelName: "skipped-invalid",
            State: "Unavailable",
          },
        ],
        totalCount: 3,
      },
      new Date("2027-01-01T08:00:00.000Z"),
    );

    expect(snapshot.provider).toBe("ark");
    expect(snapshot.providerLabel).toBe("火山方舟");
    expect(snapshot.activeModelCount).toBe(1);
    expect(snapshot.totalModelCount).toBe(3);
    expect(snapshot.totalFreeTokens).toBe(1150000);
    expect(snapshot.totalFreeUsed).toBe(180000);
    expect(snapshot.totalFreeReclaimed).toBe(15000);
    expect(snapshot.totalFreeRemaining).toBe(955000);
    expect(snapshot.bucket).toMatchObject({
      key: "ark:free-tokens",
      unit: "tokens",
      limit: 1150000,
      used: 180000,
      remaining: 955000,
      confidence: "exact",
      observedAt: "2027-01-01T08:00:00.000Z",
    });

    const first = snapshot.models[0]!;
    expect(first).toMatchObject({
      id: "doubao-seed-2.0",
      displayName: "豆包 Seed 2.0",
      vendorName: "字节跳动",
      state: "Available",
      active: true,
      hasFreeUsage: true,
      freeTotal: 1000000,
      freeUsed: 160000,
      freeReclaimed: 10000,
      freeRemaining: 830000,
    });
    const second = snapshot.models[1]!;
    expect(second).toMatchObject({
      active: false,
      freeTotal: 150000,
      freeUsed: 20000,
      freeReclaimed: 5000,
      freeRemaining: 125000,
    });
    const third = snapshot.models[2]!;
    expect(third).toMatchObject({
      active: false,
      hasFreeUsage: false,
      freeTotal: null,
      freeUsed: null,
      freeRemaining: null,
    });
    expect(snapshot.warnings).toEqual([]);
    expect(snapshot.account).toEqual({ isPaidUser: null, displayName: null });
  });

  it("marks playwright source and keeps zero quota accounts usable", () => {
    const snapshot = normalizeArkSnapshot(
      {
        items: [
          {
            FoundationModelName: "model-a",
            DisplayName: "Model A",
            State: "Unavailable",
          },
          "bad-item",
        ],
        totalCount: 1,
      },
      new Date("2027-01-01T09:00:00.000Z"),
      "playwright",
    );

    expect(snapshot.bucket.source).toBe("playwright");
    expect(snapshot.totalFreeTokens).toBe(0);
    expect(snapshot.totalFreeRemaining).toBe(0);
    expect(snapshot.models).toHaveLength(1);
    expect(snapshot.warnings).toEqual([
      "已忽略 1 条无法识别的模型开通记录。",
      "当前账号暂未查询到可用的免费推理额度。",
    ]);
  });

  it("warns on empty results and truncated pages", () => {
    const empty = normalizeArkSnapshot(
      { items: [], totalCount: null },
      new Date("2027-01-01T10:00:00.000Z"),
    );
    expect(empty.warnings).toContain("火山方舟未返回任何模型开通信息。");

    const truncated = normalizeArkSnapshot(
      {
        items: [
          {
            FoundationModelName: "model-a",
            State: "Available",
            InferenceFreeUsage: { Total: 100, Consumed: 0 },
          },
        ],
        totalCount: 5,
      },
      new Date("2027-01-01T10:00:00.000Z"),
    );
    expect(truncated.totalModelCount).toBe(5);
    expect(truncated.warnings).toContain(
      "接口共有 5 条模型记录，当前已获取 1 条。",
    );
  });
});

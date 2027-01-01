import { describe, expect, it } from "vitest";
import { normalizeDeepSeekBalance } from "../src/providers/deepseek/normalize.js";

const NOW = new Date("2026-12-31T04:00:00.000Z");

describe("normalizeDeepSeekBalance", () => {
  it("normalizes a CNY balance and prefers CNY as primary currency", () => {
    const snapshot = normalizeDeepSeekBalance(
      {
        is_available: true,
        balance_infos: [
          {
            currency: "USD",
            total_balance: "15.50",
            granted_balance: "0.50",
            topped_up_balance: "15.00",
          },
          {
            currency: "CNY",
            total_balance: "110.00",
            granted_balance: "10.00",
            topped_up_balance: "100.00",
          },
        ],
      },
      NOW,
    );

    expect(snapshot.provider).toBe("deepseek");
    expect(snapshot.providerLabel).toBe("DeepSeek 开放平台");
    expect(snapshot.fetchedAt).toBe("2026-12-31T04:00:00.000Z");
    expect(snapshot.isAvailable).toBe(true);
    expect(snapshot.primaryCurrency).toBe("CNY");
    expect(snapshot.balances).toEqual([
      { currency: "USD", total: 15.5, granted: 0.5, toppedUp: 15 },
      { currency: "CNY", total: 110, granted: 10, toppedUp: 100 },
    ]);
    expect(snapshot.bucket).toMatchObject({
      key: "deepseek:balance",
      label: "DeepSeek 余额",
      category: "cash_balance",
      unit: "CNY",
      limit: null,
      used: null,
      remaining: 110,
      source: "official_api",
      confidence: "exact",
      window: { type: "none" },
      observedAt: "2026-12-31T04:00:00.000Z",
    });
    expect(snapshot.warnings).toEqual([]);
    expect(snapshot.sourceNote).toContain("官方 API");
  });

  it("falls back to the first currency / USD and marks unavailable accounts", () => {
    const snapshot = normalizeDeepSeekBalance(
      {
        is_available: false,
        balance_infos: [
          {
            currency: "usd",
            total_balance: "0.00",
            granted_balance: "0",
            topped_up_balance: "0.00",
          },
        ],
      },
      NOW,
    );

    expect(snapshot.primaryCurrency).toBe("USD");
    expect(snapshot.bucket.unit).toBe("USD");
    expect(snapshot.bucket.remaining).toBe(0);
    expect(snapshot.isAvailable).toBe(false);
    expect(snapshot.warnings).toEqual([
      "DeepSeek 账户余额不足或当前不可用于 API 调用。",
    ]);
  });

  it("rejects malformed or empty balance responses", () => {
    expect(() => normalizeDeepSeekBalance(null, NOW)).toThrow(/格式异常/);
    expect(() => normalizeDeepSeekBalance({ balance_infos: [] }, NOW)).toThrow(
      /is_available/,
    );
    expect(() => normalizeDeepSeekBalance({ is_available: true }, NOW)).toThrow(
      /balance_infos/,
    );
    expect(() =>
      normalizeDeepSeekBalance({ is_available: true, balance_infos: [] }, NOW),
    ).toThrow(/没有返回有效的币种余额/);
    expect(() =>
      normalizeDeepSeekBalance(
        { is_available: true, balance_infos: [{ currency: "CNY", total_balance: "bad" }] },
        NOW,
      ),
    ).toThrow(/没有返回有效的币种余额/);
  });
});

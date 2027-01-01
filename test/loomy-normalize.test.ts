import { describe, expect, it } from "vitest";
import { normalizeLoomySnapshot, type LoomyRawPayload } from "../src/providers/loomy/normalize.js";

const NOW = new Date("2027-01-01T07:00:00.000Z");

function basePayload(): LoomyRawPayload {
  return {
    me: {
      userId: "261213025631561441",
      maskedPhone: "182****5089",
    },
    profile: { nickname: "测试用户" },
    profileError: null,
    summary: {
      permanent: 5000,
      daily: 2000,
      dailyCheckIn: {
        status: "claimed",
        amount: 2000,
        businessDate: "2027-01-01",
        resetsAt: "2027-01-01T16:00:00.000Z",
      },
    },
    usage: {
      timezone: "Asia/Shanghai",
      today: "2027-01-01",
      days: [
        { date: "2026-12-31", points: 800 },
        { date: "2027-01-01", points: 200 },
      ],
      total: 1000,
      current: 200,
      yesterday: 800,
      average: 500,
      changePercent: -75,
    },
    chat: {
      total: 2,
      list: [
        {
          chatId: "99e1c41e-113b-40fb-92ca-e33ddae49bb3",
          lastCreatedAt: 1798688135,
          points: 300,
          breakdown: [
            { purpose: "chat.message", points: 250 },
            { purpose: "chat.title", points: 10 },
            { purpose: "chat.message", points: 40 },
          ],
        },
        {
          chatId: "chat-second",
          chatTitle: "周报整理",
          lastCreatedAt: 1798600000,
          points: 120,
          breakdown: [{ purpose: "memory.extract", points: 120 }],
        },
      ],
    },
    chatError: null,
    other: {
      total: 3,
      list: [
        {
          ledgerId: "pl_1",
          recordKind: "consumption",
          createdAt: 1798594828,
          purpose: "feed.profile",
          points: 4,
          consumeSource: "daily",
        },
        {
          ledgerId: "pl_2",
          recordKind: "consumption",
          createdAt: 1798590000,
          purpose: "feed.profile:unlinked",
          points: 6,
          consumeSource: "permanent",
        },
        {
          ledgerId: "pl_3",
          recordKind: "adjustment",
          createdAt: 1798580000,
          purpose: "unknown.purpose",
          points: 5,
          consumeSource: "permanent",
        },
      ],
    },
    otherError: null,
    records: {
      balance: 5000,
      dailyBalance: 2000,
      total: 3,
      list: [
        {
          ledgerId: "pl_a",
          description: "新手任务-生成 PPT",
          createdAt: 1797480602,
          points: 1000,
          source: "onboarding_task",
        },
        {
          ledgerId: "pl_a",
          description: "新手任务-生成 PPT",
          createdAt: 1797480602,
          points: 1000,
          source: "onboarding_task",
        },
        {
          ledgerId: "pl_b",
          description: "",
          createdAt: 1797143710,
          points: 1500,
          source: "manual_adjust",
        },
      ],
    },
    recordsError: null,
  };
}

describe("normalizeLoomySnapshot", () => {
  it("normalizes balance, 7-day usage, consumption breakdown and credits", () => {
    const snapshot = normalizeLoomySnapshot(basePayload(), NOW);

    expect(snapshot.provider).toBe("loomy");
    expect(snapshot.providerLabel).toBe("Loomy");
    expect(snapshot.fetchedAt).toBe(NOW.toISOString());
    expect(snapshot.account).toEqual({
      isPaidUser: null,
      userId: "261213025631561441",
      nickname: "测试用户",
      maskedPhone: "182****5089",
    });
    expect(snapshot.bucket).toMatchObject({
      key: "loomy:points",
      category: "included_allowance",
      unit: "积分",
      limit: null,
      used: null,
      remaining: 7000,
      source: "playwright",
      confidence: "exact",
      observedAt: NOW.toISOString(),
    });
    expect(snapshot.bucket.window).toEqual({
      type: "fixed",
      start: null,
      end: null,
      resetAt: "2027-01-01T16:00:00.000Z",
    });
    expect(snapshot.permanentPoints).toBe(5000);
    expect(snapshot.dailyPoints).toBe(2000);
    expect(snapshot.dailyResetAt).toBe("2027-01-01T16:00:00.000Z");
    expect(snapshot.dailyCheckIn).toMatchObject({
      status: "claimed",
      amount: 2000,
      businessDate: "2027-01-01",
    });
    expect(snapshot.usage).toMatchObject({
      timezone: "Asia/Shanghai",
      today: "2027-01-01",
      todayPoints: 200,
      yesterdayPoints: 800,
      weekTotal: 1000,
      average: 500,
      changePercent: -75,
    });
    expect(snapshot.usage?.days).toHaveLength(2);
    expect(snapshot.consumption).toMatchObject({
      chatCount: 2,
      otherCount: 3,
      byPurpose: [
        { label: "AI 对话", points: 290 },
        { label: "记忆提取", points: 120 },
        { label: "生成会话标题", points: 10 },
        { label: "Loomy Daily · 选题规划", points: 6 },
        { label: "积分调整", points: 5 },
        { label: "精选偏好分析", points: 4 },
      ],
    });
    expect(snapshot.consumption?.recent.map((item) => item.label)).toEqual([
      "会话 99e1c41e…",
      "周报整理",
      "精选偏好分析",
      "Loomy Daily · 选题规划",
      "积分调整",
    ]);
    expect(snapshot.consumption?.recent[0]).toMatchObject({
      kind: "chat",
      points: 300,
      consumeSource: null,
    });
    expect(snapshot.consumption?.recent[2]).toMatchObject({
      kind: "other",
      consumeSource: "今日积分",
    });
    expect(snapshot.consumption?.recent[0]?.breakdown[0]).toEqual({
      purpose: "AI 对话",
      label: "AI 对话",
      points: 290,
    });

    expect(snapshot.credits?.balance).toBe(5000);
    expect(snapshot.credits?.dailyBalance).toBe(2000);
    expect(snapshot.credits?.total).toBe(3);
    expect(snapshot.credits?.recent).toHaveLength(2);
    expect(snapshot.credits?.recent[0]).toMatchObject({
      id: "pl_a",
      label: "新手任务-生成 PPT",
      points: 1000,
      source: "onboarding_task",
      sourceLabel: "新手任务",
    });
    expect(snapshot.credits?.recent[1]).toMatchObject({
      id: "pl_b",
      label: "人工调整",
      points: 1500,
    });
    expect(snapshot.warnings).toEqual([]);
  });

  it("derives usage statistics and keeps warnings when optional sections fail", () => {
    const snapshot = normalizeLoomySnapshot(
      {
        me: { userId: "u1" },
        profile: null,
        profileError: "Loomy 个人资料接口暂不可用（HTTP 500）。",
        summary: { permanent: 100 },
        usage: {
          today: "2027-01-01",
          days: [
            { date: "2026-12-31", points: 100 },
            { date: "2027-01-01", points: 50 },
          ],
        },
        chat: null,
        chatError: "Loomy 会话消耗接口暂不可用（网络错误）。",
        other: null,
        otherError: "Loomy 消耗记录接口暂不可用（HTTP 502）。",
        records: null,
        recordsError: "Loomy 积分明细接口暂不可用（HTTP 503）。",
      },
      NOW,
    );

    expect(snapshot.bucket.remaining).toBe(100);
    expect(snapshot.bucket.window).toEqual({ type: "none" });
    expect(snapshot.permanentPoints).toBe(100);
    expect(snapshot.dailyPoints).toBeNull();
    expect(snapshot.dailyResetAt).toBeNull();
    expect(snapshot.account.nickname).toBeNull();
    expect(snapshot.usage).toMatchObject({
      todayPoints: 50,
      yesterdayPoints: 100,
      weekTotal: 150,
      average: 75,
      changePercent: -50,
    });
    expect(snapshot.consumption).toBeNull();
    expect(snapshot.credits).toBeNull();
    expect(snapshot.warnings).toEqual([
      "Loomy 个人资料接口暂不可用（HTTP 500）。",
      "Loomy 会话消耗接口暂不可用（网络错误）。",
      "Loomy 消耗记录接口暂不可用（HTTP 502）。",
      "Loomy 积分明细接口暂不可用（HTTP 503）。",
    ]);
  });

  it("ignores malformed usage entries and warns", () => {
    const payload = basePayload();
    payload.usage = {
      today: "2027-01-01",
      days: [
        { date: "2026-12-31", points: 800 },
        { date: "", points: 10 },
        { date: "2027-01-01", points: -5 },
        null,
      ],
    };
    const snapshot = normalizeLoomySnapshot(payload, NOW);
    expect(snapshot.usage?.days).toEqual([{ date: "2026-12-31", points: 800 }]);
    expect(snapshot.usage?.weekTotal).toBe(800);
    expect(snapshot.warnings.some((warning) => warning.includes("3 条记录格式异常"))).toBe(true);
  });

  it("rejects malformed or empty responses", () => {
    expect(() =>
      normalizeLoomySnapshot({ me: {}, summary: {}, usage: {} }, NOW),
    ).toThrow(/账号接口/);

    expect(() =>
      normalizeLoomySnapshot(
        { me: { userId: "u1" }, summary: {}, usage: { days: [{ date: "2027-01-01", points: 0 }] } },
        NOW,
      ),
    ).toThrow(/积分汇总/);

    expect(() =>
      normalizeLoomySnapshot(
        {
          me: { userId: "u1" },
          summary: { permanent: 1 },
          usage: { days: [] },
        },
        NOW,
      ),
    ).toThrow(/用量接口/);

    expect(() =>
      normalizeLoomySnapshot(
        {
          me: { userId: "u1" },
          summary: { permanent: -1 },
          usage: { days: [{ date: "2027-01-01", points: 0 }] },
        },
        NOW,
      ),
    ).toThrow(/长期积分/);
  });
});

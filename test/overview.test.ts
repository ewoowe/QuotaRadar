import { describe, expect, it } from "vitest";
import {
  buildOverviewModel,
  classifyExpirySection,
  getCalendarWindows,
  parseExpiryTime,
  renderOverview,
  resolvePlatformStatus,
} from "../web/js/core/overview.js";

function makeConfig(id, name, extra = {}) {
  return {
    id,
    name,
    capabilities: { browser: false },
    meta: {
      tabLabel: name,
      tabSubtitle: `${name} 摘要`,
      tabIconSvg: `<svg data-icon="${id}"></svg>`,
    },
    ...extra,
  };
}

function okEnvelope(snapshot) {
  return {
    status: "ok",
    snapshot,
    stale: false,
    cached: false,
    checkedAt: snapshot.fetchedAt,
    error: null,
  };
}

function makeRuntime(options = {}) {
  const {
    enabled = true,
    envelope = null,
    loading = false,
    busy = false,
    action = null,
    requestError = null,
    status = null,
  } = options;
  return {
    state: {
      enabled,
      envelope,
      loading,
      busy,
      action,
      requestError,
      status,
    },
  };
}

function localIso(year, month, day, hour = 12, minute = 0) {
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();
}

function snapshotBase(provider, bucketRemaining, extra = {}) {
  return {
    provider,
    providerLabel: provider,
    fetchedAt: localIso(2027, 1, 2, 9, 30),
    account: { isPaidUser: null },
    bucket: {
      key: `${provider}:bucket`,
      label: provider,
      category: "included_allowance",
      unit: "unit",
      window: { type: "none" },
      limit: null,
      used: null,
      remaining: bucketRemaining,
      source: "web_session",
      confidence: "exact",
      observedAt: localIso(2027, 1, 2, 9, 30),
    },
    warnings: [],
    sourceNote: "",
    ...extra,
  };
}

function buildFixture() {
  const now = new Date(2027, 0, 2, 10, 0, 0, 0); // 2027-01-02 10:00 local
  const platforms = [
    makeConfig("workbuddy", "WorkBuddy", { capabilities: { browser: true } }),
    makeConfig("deepseek", "DeepSeek"),
    makeConfig("trae", "Trae"),
    makeConfig("qoder", "Qoder CN"),
    makeConfig("loomy", "Loomy"),
    makeConfig("doubao-work", "豆包工作"),
    makeConfig("antdigital", "蚂蚁数科 MaaS"),
    makeConfig("qiniu", "七牛云"),
    makeConfig("ark", "火山方舟"),
  ];

  const workbuddySnapshot = snapshotBase("workbuddy", 2100, {
    expiry: {
      nextExpiresAt: localIso(2027, 1, 2, 18),
      nextRemaining: 500,
      nextLabel: "每日赠送",
      activeBatchCount: 4,
      activeRemaining: 2100,
      batches: [
        {
          id: "batch-today",
          kind: "free",
          label: "每日赠送",
          total: 500,
          remaining: 500,
          expiresAt: localIso(2027, 1, 2, 18),
        },
        {
          id: "batch-week",
          kind: "paid",
          label: "加量包 A",
          total: 1500,
          remaining: 1200,
          expiresAt: localIso(2027, 1, 5, 12),
        },
        {
          id: "batch-month",
          kind: "free",
          label: "月度奖励",
          total: 300,
          remaining: 300,
          expiresAt: localIso(2027, 1, 22, 12),
        },
        {
          id: "batch-later",
          kind: "free",
          label: "长期奖励",
          total: 100,
          remaining: 100,
          expiresAt: localIso(2027, 2, 16, 12),
        },
        {
          id: "batch-expired",
          kind: "free",
          label: "已过期批次",
          total: 50,
          remaining: 50,
          expiresAt: localIso(2027, 1, 1, 12),
        },
        {
          id: "batch-empty",
          kind: "free",
          label: "已用完批次",
          total: 100,
          remaining: 0,
          expiresAt: localIso(2027, 1, 2, 18),
        },
      ],
    },
  });

  const traeSnapshot = snapshotBase("trae", 800, {
    packs: [
      {
        id: "trae-week",
        label: "签到积分",
        remaining: 800,
        expiresAt: localIso(2027, 1, 4, 9),
      },
      {
        id: "trae-expired",
        label: "过期积分",
        remaining: 100,
        expiresAt: localIso(2027, 1, 1, 9),
      },
    ],
  });

  const qoderSnapshot = snapshotBase("qoder", 1000, {
    nextRefreshAt: localIso(2027, 1, 7, 10),
    packs: [
      {
        id: "qoder-pack",
        label: "加量资源包",
        remaining: 250,
        expiresAt: localIso(2027, 1, 12, 12),
        status: "ACTIVE",
      },
    ],
  });

  const loomySnapshot = snapshotBase("loomy", 150, {
    dailyPoints: 50,
    dailyResetAt: localIso(2027, 1, 2, 20),
    dailyCheckIn: null,
  });

  const doubaoSnapshot = snapshotBase("doubao-work", 600, {
    planExpiresAt: localIso(2027, 1, 3, 12),
    packs: [
      {
        id: "doubao-pack",
        label: "套餐额度",
        kind: "plan",
        total: 600,
        used: 0,
        remaining: 600,
        expiresAt: localIso(2027, 1, 3, 12),
      },
    ],
  });

  const antSnapshot = snapshotBase("antdigital", 420, {
    totalRemainingCredit: 420,
    packages: [
      {
        id: "ant-today",
        label: "免费体验套餐",
        status: "ACTIVE",
        remaining: 420,
        expiresAt: "2027-01-02",
      },
      {
        id: "ant-expired",
        label: "已到期套餐",
        status: "EXPIRED",
        remaining: 999,
        expiresAt: "2027-01-02",
      },
    ],
  });

  const qiniuSnapshot = snapshotBase("qiniu", 100, {
    primaryUnit: "GB",
    packs: [
      {
        id: "qiniu-month-1",
        label: "标准存储资源包",
        status: "IN_USE",
        remaining: 80,
        unit: "GB",
        expiresAt: localIso(2027, 1, 17, 12),
      },
      {
        id: "qiniu-month-2",
        label: "CDN 流量包",
        status: "UNUSED",
        remaining: 20,
        unit: "GB",
        expiresAt: localIso(2027, 1, 27, 12),
      },
      {
        id: "qiniu-expired",
        label: "已过期资源包",
        status: "EXPIRED",
        remaining: 50,
        unit: "GB",
        expiresAt: localIso(2027, 1, 17, 12),
      },
    ],
  });

  const deepseekSnapshot = snapshotBase("deepseek", 110, {
    balances: [{ currency: "CNY", total: 110, granted: 10, toppedUp: 100 }],
    primaryCurrency: "CNY",
  });

  const arkSnapshot = snapshotBase("ark", 50000, {
    totalFreeRemaining: 50000,
    models: [],
  });

  const runtimeEntries = [
    ["workbuddy", makeRuntime({ envelope: okEnvelope(workbuddySnapshot) })],
    ["deepseek", makeRuntime({ envelope: okEnvelope(deepseekSnapshot) })],
    ["trae", makeRuntime({ envelope: okEnvelope(traeSnapshot) })],
    ["qoder", makeRuntime({ envelope: okEnvelope(qoderSnapshot) })],
    ["loomy", makeRuntime({ envelope: okEnvelope(loomySnapshot) })],
    ["doubao-work", makeRuntime({ envelope: okEnvelope(doubaoSnapshot) })],
    ["antdigital", makeRuntime({ envelope: okEnvelope(antSnapshot) })],
    ["qiniu", makeRuntime({ envelope: okEnvelope(qiniuSnapshot) })],
    ["ark", makeRuntime({ envelope: okEnvelope(arkSnapshot) })],
  ];

  return {
    nowMs: now.getTime(),
    platforms,
    runtimes: new Map(runtimeEntries),
  };
}

describe("overview calendar windows", () => {
  it("computes weekday labels and boundaries for a Saturday", () => {
    const windows = getCalendarWindows(new Date(2027, 0, 2, 10, 0, 0, 0).getTime());
    expect(windows.todayWeekday).toBe("周六");
    expect(windows.tomorrowWeekday).toBe("周日");
    expect(windows.thirdDayWeekday).toBe("周一");
    expect(windows.weekEndWeekday).toBe("周日");
    expect(windows.weekRemainingDays).toBe(1);
    expect(windows.todayDate).toBe("01/02");
    expect(windows.tomorrowDate).toBe("01/03");
    expect(windows.thirdDayDate).toBe("01/04");
    expect(windows.weekEndDate).toBe("01/03");
    expect(windows.sevenDayEndDate).toBe("01/08");
    expect(windows.monthEndDate).toBe("01/31");
    expect(windows.monthEndFull).toBe("1 月 31 日");
    expect(windows.monthEndWeekday).toBe("周日");
  });

  it("reports remaining days to Sunday starting from Monday", () => {
    const monday = getCalendarWindows(new Date(2027, 0, 4, 10, 0, 0, 0).getTime());
    expect(monday.todayWeekday).toBe("周一");
    expect(monday.weekRemainingDays).toBe(6);
    expect(monday.weekEndDate).toBe("01/10");

    const sunday = getCalendarWindows(new Date(2027, 0, 3, 10, 0, 0, 0).getTime());
    expect(sunday.todayWeekday).toBe("周日");
    expect(sunday.weekRemainingDays).toBe(0);
    expect(sunday.weekEndDate).toBe("01/03");
  });
});

describe("overview expiry parsing", () => {
  it("treats date-only expiries as the end of the local calendar day", () => {
    const parsed = parseExpiryTime("2027-01-02");
    expect(parsed).toBe(new Date(2027, 0, 2, 23, 59, 59, 999).getTime());
    expect(parseExpiryTime("")).toBeNull();
    expect(parseExpiryTime(null)).toBeNull();
    expect(parseExpiryTime("not-a-date")).toBeNull();
  });

  it("classifies expiries into seven non-overlapping sections and skips expired ones", () => {
    const now = new Date(2027, 0, 2, 10, 0, 0, 0).getTime();
    const at = (day, hour = 12, minute = 0) =>
      new Date(2027, 0, day, hour, minute, 0, 0).getTime();

    expect(classifyExpirySection(at(2, 18), now)).toBe("today");
    expect(classifyExpirySection(at(3, 9), now)).toBe("tomorrow");
    expect(classifyExpirySection(at(4, 9), now)).toBe("thirdDay");
    expect(classifyExpirySection(at(5, 12), now)).toBe("sevenDay");
    expect(classifyExpirySection(at(8, 23), now)).toBe("sevenDay");
    expect(classifyExpirySection(at(9, 0), now)).toBe("month");
    expect(classifyExpirySection(at(10, 12), now)).toBe("month");
    expect(classifyExpirySection(at(31, 23, 59), now)).toBe("month");
    expect(classifyExpirySection(new Date(2027, 1, 1, 0, 0, 0, 0).getTime(), now)).toBe(
      "later",
    );
    expect(classifyExpirySection(at(1, 12), now)).toBeNull();
    expect(classifyExpirySection(now, now)).toBeNull();
  });

  it("fills the week section for days after the three-day window within the same week", () => {
    const wednesday = new Date(2027, 0, 6, 10, 0, 0, 0).getTime();
    expect(classifyExpirySection(new Date(2027, 0, 8, 12, 0, 0, 0).getTime(), wednesday)).toBe(
      "thirdDay",
    );
    expect(classifyExpirySection(new Date(2027, 0, 9, 12, 0, 0, 0).getTime(), wednesday)).toBe(
      "week",
    );
    expect(classifyExpirySection(new Date(2027, 0, 10, 23, 0, 0, 0).getTime(), wednesday)).toBe(
      "week",
    );
    expect(classifyExpirySection(new Date(2027, 0, 11, 0, 0, 0, 0).getTime(), wednesday)).toBe(
      "sevenDay",
    );
  });
});

describe("overview aggregation", () => {
  it("collects upcoming expiries across platforms and groups them into buckets", () => {
    const { nowMs, platforms, runtimes } = buildFixture();
    const model = buildOverviewModel(platforms, runtimes, nowMs);

    expect(model.summary.enabledCount).toBe(9);
    expect(model.summary.todayCount).toBe(2);
    expect(model.summary.tomorrowCount).toBe(1);
    expect(model.summary.threeDayCount).toBe(4);
    expect(model.summary.weekCount).toBe(3);
    expect(model.summary.sevenDayCount).toBe(5);
    expect(model.summary.monthCount).toBe(9);
    expect(model.summary.laterCount).toBe(1);
    expect(model.summary.todayPlatforms).toBe(2);
    expect(model.summary.tomorrowPlatforms).toBe(1);
    expect(model.summary.threeDayPlatforms).toBe(4);
    expect(model.summary.weekPlatforms).toBe(3);
    expect(model.summary.sevenDayPlatforms).toBe(4);
    expect(model.summary.monthPlatforms).toBe(6);
    expect(model.summary.sidebarTone).toBe("is-ok");

    const todayLabels = model.expiry.today.map((item) => item.itemLabel).sort();
    expect(todayLabels).toEqual(["免费体验套餐", "每日赠送"].sort());

    const tomorrowLabels = model.expiry.tomorrow.map((item) => item.itemLabel);
    expect(tomorrowLabels).toEqual(["套餐额度"]);

    const thirdDayLabels = model.expiry.thirdDay.map((item) => item.itemLabel);
    expect(thirdDayLabels).toEqual(["签到积分"]);

    expect(model.expiry.week).toHaveLength(0);

    const sevenDayLabels = model.expiry.sevenDay.map((item) => item.itemLabel);
    expect(sevenDayLabels).toEqual(["加量包 A"]);

    const monthLabels = model.expiry.month.map((item) => item.itemLabel).sort();
    expect(monthLabels).toEqual(
      ["加量资源包", "CDN 流量包", "标准存储资源包", "月度奖励"].sort(),
    );

    const laterLabels = model.expiry.later.map((item) => item.itemLabel);
    expect(laterLabels).toEqual(["长期奖励"]);

    const totalItems =
      todayLabels.length +
      tomorrowLabels.length +
      thirdDayLabels.length +
      model.expiry.week.length +
      sevenDayLabels.length +
      monthLabels.length +
      laterLabels.length;
    expect(totalItems).toBe(10);

    const antItem = model.expiry.today.find((item) => item.provider === "antdigital");
    expect(antItem?.remaining).toBe(420);
    expect(antItem?.unit).toBe("Credits");

    const qiniuItems = model.expiry.month.filter((item) => item.provider === "qiniu");
    expect(qiniuItems).toHaveLength(2);
    expect(qiniuItems.every((item) => item.unit === "GB")).toBe(true);
  });

  it("preserves the caller-provided platform order for platform cards", () => {
    const { nowMs, platforms, runtimes } = buildFixture();
    const reversed = [...platforms].reverse();
    const model = buildOverviewModel(reversed, runtimes, nowMs);
    const expectedIds = reversed.map((config) => config.id);
    expect(model.platforms.map((platform) => platform.id)).toEqual(expectedIds);

    const html = renderOverview(model);
    const platformsHtml = html.split('aria-label="平台状态与余额"')[1] || "";
    const cardIds = [...platformsHtml.matchAll(/data-platform-tab="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(cardIds).toEqual(expectedIds);
  });

  it("summarizes platform balances, nearest expiry and reset reminders", () => {
    const { nowMs, platforms, runtimes } = buildFixture();
    const model = buildOverviewModel(platforms, runtimes, nowMs);
    const byId = new Map(model.platforms.map((platform) => [platform.id, platform]));

    expect(byId.get("workbuddy").balance).toEqual({ value: "2,100", unit: "积分" });
    expect(byId.get("workbuddy").nearestExpiry?.itemLabel).toBe("每日赠送");
    expect(byId.get("workbuddy").upcomingCount).toBe(4);
    expect(byId.get("deepseek").balance).toEqual({ value: "¥110.00", unit: "" });
    expect(byId.get("deepseek").nearestExpiry).toBeNull();
    expect(byId.get("qiniu").balance).toEqual({ value: "100", unit: "GB" });
    expect(byId.get("ark").balance).toEqual({ value: "50,000", unit: "tokens" });
    expect(byId.get("qoder").nextReset?.title).toBe("套餐 Credits 刷新");
    expect(byId.get("loomy").nextReset?.title).toBe("今日可用积分重置");

    expect(model.reminders.map((reminder) => reminder.provider)).toEqual([
      "loomy",
      "qoder",
    ]);
  });

  it("ignores disabled platforms and handles empty or unconfigured platforms", () => {
    const now = new Date(2027, 0, 2, 10, 0, 0, 0);
    const workbuddy = makeConfig("workbuddy", "WorkBuddy", {
      capabilities: { browser: true },
    });
    const deepseek = makeConfig("deepseek", "DeepSeek");
    const model = buildOverviewModel(
      [workbuddy, deepseek],
      new Map([
        [
          "workbuddy",
          makeRuntime({
            enabled: false,
            envelope: okEnvelope(
              snapshotBase("workbuddy", 999, {
                expiry: {
                  nextExpiresAt: localIso(2027, 1, 2, 18),
                  nextRemaining: 999,
                  nextLabel: "每日赠送",
                  activeBatchCount: 1,
                  activeRemaining: 999,
                  batches: [
                    {
                      id: "disabled-batch",
                      kind: "free",
                      label: "每日赠送",
                      remaining: 999,
                      expiresAt: localIso(2027, 1, 2, 18),
                    },
                  ],
                },
              }),
            ),
          }),
        ],
        [
          "deepseek",
          makeRuntime({
            envelope: {
              status: "not_configured",
              snapshot: null,
              stale: false,
              cached: false,
              checkedAt: now.toISOString(),
              error: { code: "NOT_CONFIGURED", message: "尚未配置 DeepSeek API Key。" },
            },
          }),
        ],
      ]),
      now.getTime(),
    );

    expect(model.summary.enabledCount).toBe(1);
    expect(model.summary.disabledCount).toBe(1);
    expect(model.summary.todayCount).toBe(0);
    expect(model.expiry.today).toHaveLength(0);

    const byId = new Map(model.platforms.map((platform) => [platform.id, platform]));
    expect(byId.get("workbuddy").status).toBe("disabled");
    expect(byId.get("workbuddy").balance).toBeNull();
    expect(byId.get("deepseek").status).toBe("not_configured");
    expect(byId.get("deepseek").statusLabel).toBe("未接入");

    const html = renderOverview(model);
    expect(html).toContain("平台已关闭");
    expect(html).toContain("尚未配置 DeepSeek API Key。");
    expect(html).not.toContain("每日赠送");
  });

  it("shows an empty-state banner when every platform is disabled", () => {
    const platform = makeConfig("deepseek", "DeepSeek");
    const model = buildOverviewModel(
      [platform],
      new Map([["deepseek", makeRuntime({ enabled: false })]]),
      Date.now(),
    );
    const html = renderOverview(model);
    expect(model.summary.enabledCount).toBe(0);
    expect(html).toContain("尚未启用任何平台");
    expect(html).toContain("今天没有到期的额度。");
  });

  it("renders overview sections, rows and escapes user-facing labels", () => {
    const { nowMs, platforms, runtimes } = buildFixture();
    const model = buildOverviewModel(platforms, runtimes, nowMs);
    model.platforms.find((platform) => platform.id === "trae").name = "Trae <b>";
    const html = renderOverview(model);

    expect(html).toContain("今日到期");
    expect(html).toContain("明日到期");
    expect(html).toContain("三日到期");
    expect(html).toContain("本周内到期");
    expect(html).toContain("未来一周到期");
    expect(html).toContain("本月内到期");
    expect(html).toContain("更晚到期");
    expect(html).toContain("周六");
    expect(html).toContain("周日");
    expect(html).toContain("周一");
    expect(html).toContain("剩余 1 天");
    expect(html).toContain("共 7 天");
    expect(html).toContain("1 月 31 日");
    expect(html).toContain("9/9 正常");
    expect(html).toContain("9 个已启用");
    expect(html).toContain("重置提醒");
    expect(html).toContain("平台状态与余额");
    expect(html).toContain("每日赠送");
    expect(html).toContain("2,100");
    expect(html).toContain("免费体验套餐");
    expect(html).toContain('data-platform-tab="workbuddy"');
    expect(html).toContain("Trae &lt;b&gt;");
    expect(html).not.toContain("已过期批次");
    expect(html).not.toContain("已到期套餐");
    expect(html).not.toContain("30 天内");
  });
});

describe("overview platform status", () => {
  it("maps runtime states to overview statuses", () => {
    const browserConfig = makeConfig("workbuddy", "WorkBuddy", {
      capabilities: { browser: true },
    });
    const plainConfig = makeConfig("deepseek", "DeepSeek");

    expect(resolvePlatformStatus(plainConfig, { enabled: false })).toBe("disabled");
    expect(resolvePlatformStatus(plainConfig, { loading: true })).toBe("loading");
    expect(resolvePlatformStatus(plainConfig, { requestError: "boom" })).toBe("error");
    expect(
      resolvePlatformStatus(plainConfig, {
        envelope: { status: "ok", stale: true, snapshot: {} },
      }),
    ).toBe("stale");
    expect(
      resolvePlatformStatus(browserConfig, {
        status: { loginState: "waiting_login", loginActive: true },
      }),
    ).toBe("loading");
    expect(
      resolvePlatformStatus(browserConfig, {
        envelope: { status: "ok", stale: false, snapshot: {} },
        status: { loggedIn: false, loginState: "expired" },
      }),
    ).toBe("auth_required");
    expect(
      resolvePlatformStatus(plainConfig, {
        envelope: { status: "not_configured", stale: false, snapshot: null },
      }),
    ).toBe("not_configured");
    expect(
      resolvePlatformStatus(plainConfig, {
        envelope: { status: "auth_required", stale: false, snapshot: null },
      }),
    ).toBe("auth_required");
    expect(
      resolvePlatformStatus(plainConfig, {
        envelope: { status: "error", stale: false, snapshot: null },
      }),
    ).toBe("error");
  });

  it("prioritizes error, warning, syncing and ok tones for the sidebar indicator", () => {
    const platforms = [
      makeConfig("deepseek", "DeepSeek"),
      makeConfig("trae", "Trae"),
      makeConfig("loomy", "Loomy"),
    ];
    const build = (states) =>
      buildOverviewModel(
        platforms,
        new Map(platforms.map((config, index) => [config.id, makeRuntime(states[index])])),
        Date.now(),
      ).summary.sidebarTone;

    expect(
      build([
        { envelope: { status: "ok", stale: false, snapshot: {} } },
        { envelope: { status: "error", stale: false, snapshot: null } },
        { envelope: { status: "not_configured", stale: false, snapshot: null } },
      ]),
    ).toBe("is-error");
    expect(
      build([
        { envelope: { status: "ok", stale: false, snapshot: {} } },
        { envelope: { status: "not_configured", stale: false, snapshot: null } },
        { envelope: { status: "ok", stale: false, snapshot: {} } },
      ]),
    ).toBe("is-warn");
    expect(
      build([
        { envelope: { status: "ok", stale: false, snapshot: {} } },
        { loading: true },
        { envelope: { status: "ok", stale: false, snapshot: {} } },
      ]),
    ).toBe("is-syncing");
    expect(
      build([
        { envelope: { status: "ok", stale: false, snapshot: {} } },
        { envelope: { status: "ok", stale: false, snapshot: {} } },
        { envelope: { status: "ok", stale: false, snapshot: {} } },
      ]),
    ).toBe("is-ok");
  });
});

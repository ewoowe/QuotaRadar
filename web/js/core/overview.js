import {
  ICONS,
  escapeHtml,
  numberOrNull,
  formatNumber,
  formatDateTime,
  setHtmlIfChanged,
} from "./utils.js";
import { isBrowserWaiting } from "./browser-ui.js";

const DAY_MS = 86_400_000;

const BUCKET_LIMITS = {
  today: 12,
  tomorrow: 12,
  thirdDay: 12,
  week: 10,
  sevenDay: 10,
  month: 10,
  later: 6,
};

const BUCKET_KEYS = [
  "today",
  "tomorrow",
  "thirdDay",
  "week",
  "sevenDay",
  "month",
  "later",
];

const WEEKDAY_LABELS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

const PLATFORM_STATUS_META = {
  ok: { label: "正常", tone: "ok" },
  stale: { label: "数据过期", tone: "warn" },
  loading: { label: "同步中", tone: "syncing" },
  not_configured: { label: "未接入", tone: "warn" },
  auth_required: { label: "登录失效", tone: "error" },
  error: { label: "异常", tone: "error" },
  disabled: { label: "已关闭", tone: "muted" },
};

const moneyFormatter = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function currencySymbol(currency) {
  const code = String(currency ?? "").toUpperCase();
  if (code === "CNY") {
    return "¥";
  }
  if (code === "USD") {
    return "$";
  }
  return code ? `${code} ` : "";
}

function formatMoney(value, currency) {
  const amount = numberOrNull(value);
  return amount === null
    ? "—"
    : `${currencySymbol(currency)}${moneyFormatter.format(amount)}`;
}

function startOfLocalDay(ms) {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function addLocalDays(ms, days) {
  const date = new Date(ms);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
  ).getTime();
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function formatMonthDay(ms) {
  const date = new Date(ms);
  return `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}`;
}

function formatMonthDayCn(ms) {
  const date = new Date(ms);
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

function weekdayLabel(ms) {
  return WEEKDAY_LABELS[new Date(ms).getDay()];
}

export function getCalendarWindows(nowMs = Date.now()) {
  const todayStart = startOfLocalDay(nowMs);
  const todayDate = new Date(todayStart);
  const dayOfWeek = todayDate.getDay();
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  const weekStart = addLocalDays(todayStart, -daysSinceMonday);
  const weekEnd = addLocalDays(weekStart, 7);
  const sundayStart = addLocalDays(weekStart, 6);
  const weekRemainingDays = (7 - dayOfWeek) % 7;
  const monthStart = new Date(
    todayDate.getFullYear(),
    todayDate.getMonth(),
    1,
  ).getTime();
  const nextMonthStart = new Date(
    todayDate.getFullYear(),
    todayDate.getMonth() + 1,
    1,
  ).getTime();
  const monthEndStart = addLocalDays(nextMonthStart, -1);
  const tomorrowStart = addLocalDays(todayStart, 1);
  const thirdDayStart = addLocalDays(todayStart, 2);

  return {
    todayStart,
    endToday: tomorrowStart,
    endTomorrow: addLocalDays(todayStart, 2),
    thirdDayStart,
    endThirdDay: addLocalDays(todayStart, 3),
    weekStart,
    weekEnd,
    sundayStart,
    weekRemainingDays,
    endSevenDays: addLocalDays(todayStart, 7),
    monthStart,
    nextMonthStart,
    monthEndStart,
    todayWeekday: weekdayLabel(todayStart),
    tomorrowWeekday: weekdayLabel(tomorrowStart),
    thirdDayWeekday: weekdayLabel(thirdDayStart),
    weekEndWeekday: weekdayLabel(sundayStart),
    todayDate: formatMonthDay(todayStart),
    tomorrowDate: formatMonthDay(tomorrowStart),
    thirdDayDate: formatMonthDay(thirdDayStart),
    weekEndDate: formatMonthDay(sundayStart),
    sevenDayEndDate: formatMonthDay(addLocalDays(todayStart, 6)),
    monthEndDate: formatMonthDay(monthEndStart),
    monthEndFull: formatMonthDayCn(monthEndStart),
    monthEndWeekday: weekdayLabel(monthEndStart),
  };
}

/**
 * Parses an expiry timestamp. Date-only values (for example `2027-01-02`)
 * are treated as the end of that local calendar day so "today" expiry stays
 * visible until the day actually ends.
 */
export function parseExpiryTime(value) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const time = new Date(
      Number(dateOnly[1]),
      Number(dateOnly[2]) - 1,
      Number(dateOnly[3]),
      23,
      59,
      59,
      999,
    ).getTime();
    return Number.isNaN(time) ? null : time;
  }
  const time = Date.parse(trimmed);
  return Number.isNaN(time) ? null : time;
}

/**
 * Assigns an upcoming expiry to exactly one timeline section so the detail
 * list never duplicates rows. The six horizon tiles (今日 / 明日 / 三日 /
 * 本周内 / 未来一周 / 本月内) are cumulative counters computed separately.
 */
export function classifyExpirySection(expiresAtMs, nowMs = Date.now()) {
  if (typeof expiresAtMs !== "number" || !Number.isFinite(expiresAtMs)) {
    return null;
  }
  if (expiresAtMs <= nowMs) {
    return null;
  }
  const windows = getCalendarWindows(nowMs);
  if (expiresAtMs < windows.endToday) {
    return "today";
  }
  if (expiresAtMs < windows.endTomorrow) {
    return "tomorrow";
  }
  if (expiresAtMs < windows.endThirdDay) {
    return "thirdDay";
  }
  if (expiresAtMs < windows.weekEnd) {
    return "week";
  }
  if (expiresAtMs < windows.endSevenDays) {
    return "sevenDay";
  }
  if (expiresAtMs < windows.nextMonthStart) {
    return "month";
  }
  return "later";
}

export function formatRelativeFromMs(targetMs, nowMs = Date.now()) {
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return "已到期";
  }
  const minutes = Math.ceil(diff / 60_000);
  if (minutes < 60) {
    return `${minutes} 分钟后`;
  }
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 24) {
    return `${Math.max(1, hours)} 小时后`;
  }
  const days = Math.floor(diff / DAY_MS);
  const remainingHours = Math.floor((diff % DAY_MS) / 3_600_000);
  if (days <= 7 && remainingHours > 0) {
    return `${days} 天 ${remainingHours} 小时后`;
  }
  return `${days} 天后`;
}

function urgencyFromMs(targetMs, nowMs) {
  const diff = targetMs - nowMs;
  if (diff <= DAY_MS) {
    return "is-urgent";
  }
  if (diff <= 3 * DAY_MS) {
    return "is-warning";
  }
  return "";
}

function formatExpiryDate(value) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed.replace(/-/g, "/");
  }
  return formatDateTime(value);
}

function formatAmount(remaining, unit) {
  const amount = numberOrNull(remaining);
  if (amount === null) {
    return unit ? `— ${unit}` : "—";
  }
  return unit ? `${formatNumber(amount)} ${unit}` : formatNumber(amount);
}

function pushExpiryItem(items, config, fields, nowMs) {
  const expiresAtMs = parseExpiryTime(fields.expiresAt);
  if (expiresAtMs === null) {
    return;
  }
  const bucket = classifyExpirySection(expiresAtMs, nowMs);
  if (!bucket) {
    return;
  }
  items.push({
    key: [
      config.id,
      fields.kind,
      fields.id ?? fields.label ?? "",
      fields.expiresAt,
    ].join(":"),
    provider: config.id,
    platformLabel: config.name,
    kind: fields.kind,
    kindLabel: fields.kindLabel,
    itemLabel: fields.label,
    remaining: numberOrNull(fields.remaining),
    unit: fields.unit || "",
    expiresAt: fields.expiresAt,
    expiresAtMs,
    bucket,
  });
}

function collectProviderExpiryItems(config, snapshot, nowMs) {
  const items = [];
  const push = (fields) => pushExpiryItem(items, config, fields, nowMs);

  if (config.id === "workbuddy") {
    const batches = Array.isArray(snapshot.expiry?.batches)
      ? snapshot.expiry.batches
      : [];
    for (const batch of batches) {
      const remaining = numberOrNull(batch.remaining);
      if (remaining === null || remaining <= 0) {
        continue;
      }
      push({
        id: batch.id,
        kind: "workbuddy-batch",
        kindLabel: batch.kind === "paid" ? "加量包" : "积分批次",
        label: batch.label || "积分批次",
        remaining,
        unit: "积分",
        expiresAt: batch.expiresAt,
      });
    }
    return items;
  }

  if (config.id === "trae") {
    const packs = Array.isArray(snapshot.packs) ? snapshot.packs : [];
    for (const pack of packs) {
      const remaining = numberOrNull(pack.remaining);
      if (remaining !== null && remaining <= 0) {
        continue;
      }
      push({
        id: pack.id,
        kind: "trae-pack",
        kindLabel: "积分包",
        label: pack.label || "Trae 积分包",
        remaining,
        unit: "积分",
        expiresAt: pack.expiresAt,
      });
    }
    return items;
  }

  if (config.id === "qoder") {
    const packs = Array.isArray(snapshot.packs) ? snapshot.packs : [];
    for (const pack of packs) {
      const remaining = numberOrNull(pack.remaining);
      if (remaining === null || remaining <= 0) {
        continue;
      }
      push({
        id: pack.id,
        kind: "qoder-pack",
        kindLabel: "资源包",
        label: pack.label || "Qoder 资源包",
        remaining,
        unit: "Credits",
        expiresAt: pack.expiresAt,
      });
    }
    return items;
  }

  if (config.id === "doubao-work") {
    const kindLabels = { plan: "套餐额度", gift: "赠送额度", other: "额度包" };
    const packs = Array.isArray(snapshot.packs) ? snapshot.packs : [];
    for (const pack of packs) {
      const remaining = numberOrNull(pack.remaining);
      if (remaining === null || remaining <= 0) {
        continue;
      }
      push({
        id: pack.id,
        kind: "doubao-pack",
        kindLabel: kindLabels[pack.kind] || "额度包",
        label: pack.label || "豆包工作额度",
        remaining,
        unit: "点",
        expiresAt: pack.expiresAt,
      });
    }
    return items;
  }

  if (config.id === "antdigital") {
    const packages = Array.isArray(snapshot.packages) ? snapshot.packages : [];
    for (const pkg of packages) {
      const status = typeof pkg.status === "string" ? pkg.status.toUpperCase() : "";
      if (status === "EXHAUSTED" || status === "EXPIRED" || status === "STOPPED") {
        continue;
      }
      const remaining = numberOrNull(pkg.remaining);
      if (remaining === null || remaining <= 0) {
        continue;
      }
      push({
        id: pkg.id,
        kind: "antdigital-package",
        kindLabel: "套餐包",
        label: pkg.label || "Token Plan 套餐",
        remaining,
        unit: "Credits",
        expiresAt: pkg.expiresAt,
      });
    }
    return items;
  }

  if (config.id === "qiniu") {
    const fallbackUnit = snapshot.primaryUnit || snapshot.bucket?.unit || "资源包";
    const packs = Array.isArray(snapshot.packs) ? snapshot.packs : [];
    for (const pack of packs) {
      const status = typeof pack.status === "string" ? pack.status.toUpperCase() : "";
      if (status && status !== "IN_USE" && status !== "UNUSED") {
        continue;
      }
      const remaining = numberOrNull(pack.remaining);
      if (remaining === null || remaining <= 0) {
        continue;
      }
      const unit =
        typeof pack.unit === "string" && pack.unit.trim() !== ""
          ? pack.unit.trim()
          : fallbackUnit;
      push({
        id: pack.id,
        kind: "qiniu-pack",
        kindLabel: "资源包",
        label: pack.label || "七牛云资源包",
        remaining,
        unit,
        expiresAt: pack.expiresAt,
      });
    }
    return items;
  }

  return items;
}

function collectResetReminders(config, snapshot, nowMs) {
  const reminders = [];
  if (config.id === "loomy") {
    const resetAtMs = parseExpiryTime(snapshot.dailyResetAt);
    if (resetAtMs !== null && resetAtMs > nowMs) {
      const daily = numberOrNull(snapshot.dailyPoints);
      reminders.push({
        provider: config.id,
        platformLabel: config.name,
        title: "今日可用积分重置",
        summary: daily !== null ? `当前 ${formatNumber(daily)} 积分` : "今日可用积分每日重置",
        actionLabel: "重置",
        resetAt: snapshot.dailyResetAt,
        resetAtMs,
      });
    }
  }
  if (config.id === "qoder") {
    const resetAtMs = parseExpiryTime(snapshot.nextRefreshAt);
    if (resetAtMs !== null && resetAtMs > nowMs) {
      const remaining = numberOrNull(snapshot.bucket?.remaining);
      reminders.push({
        provider: config.id,
        platformLabel: config.name,
        title: "套餐 Credits 刷新",
        summary:
          remaining !== null
            ? `当前剩余 ${formatNumber(remaining)} Credits`
            : "套餐 Credits 按订阅周期刷新",
        actionLabel: "刷新",
        resetAt: snapshot.nextRefreshAt,
        resetAtMs,
      });
    }
  }
  return reminders;
}

function describePlatformBalance(config, snapshot) {
  const bucket = snapshot.bucket ?? {};
  if (config.id === "workbuddy" || config.id === "trae" || config.id === "loomy") {
    return { value: formatNumber(bucket.remaining), unit: "积分" };
  }
  if (config.id === "qoder" || config.id === "antdigital") {
    const remaining =
      config.id === "antdigital"
        ? (numberOrNull(bucket.remaining) ?? numberOrNull(snapshot.totalRemainingCredit))
        : numberOrNull(bucket.remaining);
    return { value: formatNumber(remaining), unit: "Credits" };
  }
  if (config.id === "doubao-work") {
    return { value: formatNumber(bucket.remaining), unit: "点" };
  }
  if (config.id === "qiniu") {
    const unit = snapshot.primaryUnit || bucket.unit || "资源包";
    return { value: formatNumber(bucket.remaining), unit };
  }
  if (config.id === "ark") {
    const remaining =
      numberOrNull(snapshot.totalFreeRemaining) ?? numberOrNull(bucket.remaining);
    return { value: formatNumber(remaining), unit: "tokens" };
  }
  if (config.id === "deepseek") {
    const balances = Array.isArray(snapshot.balances) ? snapshot.balances : [];
    const primaryCurrency = snapshot.primaryCurrency || bucket.unit || "CNY";
    const primary =
      balances.find((item) => item.currency === primaryCurrency) ?? balances[0];
    const total = numberOrNull(primary?.total) ?? numberOrNull(bucket.remaining);
    return {
      value: formatMoney(total, primary?.currency || primaryCurrency),
      unit: "",
    };
  }
  return {
    value: formatNumber(bucket.remaining),
    unit: typeof bucket.unit === "string" ? bucket.unit : "",
  };
}

export function resolvePlatformStatus(config, state) {
  if (!state || state.enabled === false) {
    return "disabled";
  }
  const status = state.status;
  const browserWaiting =
    Boolean(config?.capabilities?.browser) && isBrowserWaiting(status);
  const busy = Boolean(
    state.loading ||
      state.busy ||
      state.action === "sync" ||
      state.action === "login" ||
      state.action === "save" ||
      state.action === "clear" ||
      browserWaiting,
  );
  if (busy) {
    return "loading";
  }
  if (state.requestError) {
    return "error";
  }
  const envelope = state.envelope;
  if (!envelope) {
    return "loading";
  }
  const statusExpired =
    Boolean(status) &&
    status.loggedIn !== true &&
    (status.loginState === "expired" ||
      Boolean(status.error) ||
      Boolean(status.lastError));
  if (envelope.status === "ok") {
    if (statusExpired) {
      return "auth_required";
    }
    return envelope.stale ? "stale" : "ok";
  }
  if (envelope.status === "not_configured") {
    return "not_configured";
  }
  if (envelope.status === "auth_required") {
    return "auth_required";
  }
  return "error";
}

function buildStatusNote(status, state, config) {
  if (status === "disabled") {
    return "平台已关闭，可在左侧打开开关恢复采集";
  }
  if (status === "loading") {
    return state?.envelope ? "正在后台同步最新额度…" : "正在同步最新额度…";
  }
  if (status === "not_configured") {
    if (config?.capabilities?.browser && state?.status?.loggedIn === true) {
      return "已登录，等待首次自动采集";
    }
    return (
      state?.envelope?.error?.message ||
      "尚未登录或配置凭据，点击查看接入方式"
    );
  }
  if (status === "auth_required") {
    return (
      state?.envelope?.error?.message ||
      state?.status?.error ||
      state?.status?.lastError ||
      "登录态已失效，请重新登录或更新凭据"
    );
  }
  if (status === "stale") {
    return "当前显示上次成功数据，点击后可刷新额度";
  }
  if (status === "error") {
    return (
      state?.requestError ||
      state?.envelope?.error?.message ||
      "同步失败，点击查看详情"
    );
  }
  return "";
}

function resolveSidebarTone(statusCounts) {
  if (statusCounts.error > 0 || statusCounts.auth_required > 0) {
    return "is-error";
  }
  if (statusCounts.stale > 0 || statusCounts.not_configured > 0) {
    return "is-warn";
  }
  if (statusCounts.loading > 0) {
    return "is-syncing";
  }
  if (statusCounts.ok > 0) {
    return "is-ok";
  }
  return "";
}

export function buildOverviewModel(platforms, runtimeMap, nowMs = Date.now()) {
  const getRuntime = (id) => {
    if (!runtimeMap) {
      return null;
    }
    if (typeof runtimeMap.get === "function") {
      return runtimeMap.get(id) ?? null;
    }
    return runtimeMap[id] ?? null;
  };

  const platformModels = [];
  const expiryItems = [];
  const reminders = [];

  for (const config of platforms) {
    const runtime = getRuntime(config.id);
    const state = runtime?.state ?? {};
    const enabled = state.enabled !== false;
    const status = resolvePlatformStatus(config, state);
    const statusMeta = PLATFORM_STATUS_META[status] ?? PLATFORM_STATUS_META.error;
    const snapshot =
      state.envelope?.snapshot &&
      state.envelope.snapshot.provider === config.id
        ? state.envelope.snapshot
        : null;
    const items =
      enabled && snapshot
        ? collectProviderExpiryItems(config, snapshot, nowMs)
        : [];
    const sorted = [...items].sort((left, right) => left.expiresAtMs - right.expiresAtMs);
    expiryItems.push(...sorted);
    if (enabled && snapshot) {
      reminders.push(...collectResetReminders(config, snapshot, nowMs));
    }
    platformModels.push({
      id: config.id,
      name: config.name,
      tabLabel: config.meta?.tabLabel || config.name,
      subtitle: config.meta?.tabSubtitle || "",
      iconHtml: config.meta?.tabIconSvg || "",
      enabled,
      status,
      statusLabel: statusMeta.label,
      statusTone: statusMeta.tone,
      note: buildStatusNote(status, state, config),
      balance: enabled && snapshot ? describePlatformBalance(config, snapshot) : null,
      upcomingCount: sorted.length,
      nearestExpiry: sorted[0] ?? null,
      nextReset: reminders.find((reminder) => reminder.provider === config.id) ?? null,
      fetchedAt: snapshot?.fetchedAt ?? null,
      stale: Boolean(state.envelope?.stale) || status === "stale",
    });
  }

  expiryItems.sort(
    (left, right) =>
      left.expiresAtMs - right.expiresAtMs ||
      left.platformLabel.localeCompare(right.platformLabel),
  );
  const windows = getCalendarWindows(nowMs);
  const buckets = {};
  for (const key of BUCKET_KEYS) {
    buckets[key] = [];
  }
  for (const item of expiryItems) {
    buckets[item.bucket]?.push(item);
  }
  reminders.sort((left, right) => left.resetAtMs - right.resetAtMs);

  const statusCounts = {
    ok: 0,
    stale: 0,
    loading: 0,
    not_configured: 0,
    auth_required: 0,
    error: 0,
    disabled: 0,
  };
  for (const platform of platformModels) {
    statusCounts[platform.status] += 1;
  }

  const enabledCount = platformModels.filter((platform) => platform.enabled).length;
  const itemsBefore = (boundaryMs) =>
    expiryItems.filter((item) => item.expiresAtMs < boundaryMs);
  const countBefore = (boundaryMs) => itemsBefore(boundaryMs).length;
  const platformsBefore = (boundaryMs) =>
    new Set(itemsBefore(boundaryMs).map((item) => item.provider)).size;

  return {
    generatedAt: nowMs,
    windows,
    platforms: platformModels,
    expiry: buckets,
    reminders,
    summary: {
      enabledCount,
      disabledCount: statusCounts.disabled,
      statusCounts,
      todayCount: buckets.today.length,
      tomorrowCount: buckets.tomorrow.length,
      threeDayCount: countBefore(windows.endThirdDay),
      weekCount: countBefore(windows.weekEnd),
      sevenDayCount: countBefore(windows.endSevenDays),
      monthCount: countBefore(windows.nextMonthStart),
      laterCount: buckets.later.length,
      todayPlatforms: new Set(buckets.today.map((item) => item.provider)).size,
      tomorrowPlatforms: new Set(buckets.tomorrow.map((item) => item.provider)).size,
      threeDayPlatforms: platformsBefore(windows.endThirdDay),
      weekPlatforms: platformsBefore(windows.weekEnd),
      sevenDayPlatforms: platformsBefore(windows.endSevenDays),
      monthPlatforms: platformsBefore(windows.nextMonthStart),
      sidebarTone: resolveSidebarTone(statusCounts),
    },
  };
}

function renderStatTile({ tone, icon, label, tag, value, unit, hint }) {
  return `<article class="overview-stat overview-stat--${tone}">
    <div class="overview-stat-top">
      <span class="overview-stat-icon" aria-hidden="true">${icon}</span>
      <div class="overview-stat-heading">
        <p class="overview-stat-label">${escapeHtml(label)}</p>
        ${tag ? `<span class="overview-stat-tag">${escapeHtml(tag)}</span>` : ""}
      </div>
    </div>
    <p class="overview-stat-value"><strong>${escapeHtml(value)}</strong>${unit ? `<span>${escapeHtml(unit)}</span>` : ""}</p>
    <p class="overview-stat-hint">${escapeHtml(hint)}</p>
  </article>`;
}

function renderOverviewStats(model) {
  const summary = model.summary;
  const windows = model.windows;
  const weekTag =
    windows.weekRemainingDays > 0
      ? `剩余 ${windows.weekRemainingDays} 天`
      : "今天截止";

  return `<section class="overview-stats" aria-label="到期时间窗口">
    ${renderStatTile({
      tone: "danger",
      icon: ICONS.clock,
      label: "今日到期",
      tag: windows.todayWeekday,
      value: String(summary.todayCount),
      unit: "项",
      hint:
        summary.todayCount > 0
          ? `今天内到期 · ${summary.todayPlatforms} 个平台`
          : "今天没有到期额度",
    })}
    ${renderStatTile({
      tone: "warn",
      icon: ICONS.clock,
      label: "明日到期",
      tag: windows.tomorrowWeekday,
      value: String(summary.tomorrowCount),
      unit: "项",
      hint:
        summary.tomorrowCount > 0
          ? `明天内到期 · ${summary.tomorrowPlatforms} 个平台`
          : "明天没有到期额度",
    })}
    ${renderStatTile({
      tone: "brand",
      icon: ICONS.clock,
      label: "三日到期",
      tag: windows.thirdDayWeekday,
      value: String(summary.threeDayCount),
      unit: "项",
      hint: `含今天共 3 天 · 至 ${windows.thirdDayDate}（${windows.thirdDayWeekday}）`,
    })}
    ${renderStatTile({
      tone: "brand",
      icon: ICONS.calendar,
      label: "本周内到期",
      tag: weekTag,
      value: String(summary.weekCount),
      unit: "项",
      hint: `至本周日 ${windows.weekEndDate}（${windows.weekEndWeekday}）`,
    })}
    ${renderStatTile({
      tone: "ok",
      icon: ICONS.calendar,
      label: "未来一周到期",
      tag: "共 7 天",
      value: String(summary.sevenDayCount),
      unit: "项",
      hint: `含今天 ${windows.todayDate}–${windows.sevenDayEndDate}`,
    })}
    ${renderStatTile({
      tone: "violet",
      icon: ICONS.calendar,
      label: "本月内到期",
      tag: windows.monthEndFull,
      value: String(summary.monthCount),
      unit: "项",
      hint: `至本月底 ${windows.monthEndDate}（${windows.monthEndWeekday}）`,
    })}
  </section>`;
}

function renderExpiryRow(item, platform, nowMs) {
  const iconHtml = platform?.iconHtml || "";
  const urgency = urgencyFromMs(item.expiresAtMs, nowMs);
  const amount = numberOrNull(item.remaining);
  return `<li>
    <button
      class="overview-expiry-row"
      type="button"
      data-platform-tab="${escapeHtml(item.provider)}"
      aria-label="查看 ${escapeHtml(item.platformLabel)} 详情"
    >
      <span class="overview-expiry-platform">
        <span class="overview-expiry-icon" aria-hidden="true">${iconHtml}</span>
        <span class="overview-expiry-platform-copy">
          <strong>${escapeHtml(item.platformLabel)}</strong>
          <span>${escapeHtml(item.kindLabel)}</span>
        </span>
      </span>
      <span class="overview-expiry-item">
        <strong title="${escapeHtml(item.itemLabel)}">${escapeHtml(item.itemLabel)}</strong>
        <span>${escapeHtml(formatExpiryDate(item.expiresAt))} 到期</span>
      </span>
      <span class="overview-expiry-amount">
        <strong>${amount === null ? "—" : escapeHtml(formatNumber(amount))}</strong>
        <span>${escapeHtml(item.unit)}</span>
      </span>
      <span class="overview-expiry-time">
        <span class="batch-countdown ${urgency}">${escapeHtml(formatRelativeFromMs(item.expiresAtMs, nowMs))}</span>
      </span>
    </button>
  </li>`;
}

function buildExpirySections(model) {
  const windows = model.windows;
  const weekTag =
    windows.weekRemainingDays > 0
      ? `剩余 ${windows.weekRemainingDays} 天`
      : "今天截止";
  return [
    {
      key: "today",
      title: "今日到期",
      tag: windows.todayWeekday,
      description: `今天内到期 · ${windows.todayDate}`,
      empty: "今天没有到期的额度。",
    },
    {
      key: "tomorrow",
      title: "明日到期",
      tag: windows.tomorrowWeekday,
      description: `明天内到期 · ${windows.tomorrowDate}`,
      empty: "明天没有到期的额度。",
    },
    {
      key: "thirdDay",
      title: "三日到期",
      tag: windows.thirdDayWeekday,
      description: `第 3 天 · ${windows.thirdDayDate} 到期`,
      empty: "第 3 天没有到期的额度。",
    },
    {
      key: "week",
      title: "本周内到期",
      tag: weekTag,
      description: `至本周日 ${windows.weekEndDate}（不含上方已列出的更近日期）`,
      empty: "本周内没有更多到期额度。",
    },
    {
      key: "sevenDay",
      title: "未来一周到期",
      tag: "共 7 天",
      description: `含今天 ${windows.todayDate}–${windows.sevenDayEndDate}（不含上方已列出的更近日期）`,
      empty: "未来一周内没有更多到期额度。",
    },
    {
      key: "month",
      title: "本月内到期",
      tag: windows.monthEndFull,
      description: `至 ${windows.monthEndFull}（不含上方已列出的更近日期）`,
      empty: "本月内没有更多到期额度。",
    },
    {
      key: "later",
      title: "更晚到期",
      tag: "",
      description: "下个月及以后到期",
      empty: "没有更晚到期的额度。",
    },
  ];
}

function renderExpiryBucket(definition, items, platformById, nowMs) {
  const limit = BUCKET_LIMITS[definition.key] ?? 8;
  const visible = items.slice(0, limit);
  const hiddenCount = Math.max(items.length - visible.length, 0);
  let bodyHtml;
  if (items.length === 0) {
    bodyHtml = `<div class="overview-empty">${ICONS.info}<span>${escapeHtml(definition.empty)}</span></div>`;
  } else {
    bodyHtml = `<ul class="overview-expiry-list">${visible
      .map((item) => renderExpiryRow(item, platformById.get(item.provider), nowMs))
      .join("")}</ul>${
      hiddenCount > 0
        ? `<p class="overview-more">另有 ${hiddenCount} 项未列出，点击对应平台可查看完整明细。</p>`
        : ""
    }`;
  }
  return `<div class="overview-bucket overview-bucket--${definition.key}" data-bucket="${definition.key}">
    <div class="overview-bucket-head">
      <h3 class="overview-bucket-title"><span class="overview-bucket-dot" aria-hidden="true"></span>${escapeHtml(definition.title)}${definition.tag ? `<span class="overview-bucket-tag">${escapeHtml(definition.tag)}</span>` : ""}</h3>
      <span class="overview-bucket-sub">${escapeHtml(definition.description)}</span>
      <span class="overview-bucket-count">${items.length} 项</span>
    </div>
    ${bodyHtml}
  </div>`;
}

function renderExpirySection(model, platformById, nowMs) {
  const totalCount = BUCKET_KEYS.reduce(
    (sum, key) => sum + (model.expiry[key]?.length ?? 0),
    0,
  );
  return `<section class="panel overview-card" aria-label="到期提醒">
    <div class="overview-card-head">
      <div>
        <h2 class="overview-card-title">到期提醒</h2>
        <p class="overview-card-desc">按今日、明日、三日、本周内、未来一周与本月内等时间窗口列出即将到期且仍有剩余的积分批次、积分包、资源包与套餐包；每个条目只列出一次，点击任意条目可跳转到对应平台详情。</p>
      </div>
      <span class="chip">共 ${totalCount} 项</span>
    </div>
    <div class="overview-buckets">
      ${buildExpirySections(model)
        .map((definition) =>
          renderExpiryBucket(definition, model.expiry[definition.key] || [], platformById, nowMs),
        )
        .join("")}
    </div>
  </section>`;
}

function renderRemindersSection(model, platformById, nowMs) {
  if (model.reminders.length === 0) {
    return "";
  }
  const rows = model.reminders
    .map((reminder) => {
      const platform = platformById.get(reminder.provider);
      return `<button
        class="overview-reminder"
        type="button"
        data-platform-tab="${escapeHtml(reminder.provider)}"
        aria-label="查看 ${escapeHtml(reminder.platformLabel)} 详情"
      >
        <span class="overview-reminder-icon" aria-hidden="true">${platform?.iconHtml || ""}</span>
        <span class="overview-reminder-copy">
          <strong>${escapeHtml(reminder.platformLabel)} · ${escapeHtml(reminder.title)}</strong>
          <span>${escapeHtml(reminder.summary)} · ${escapeHtml(formatExpiryDate(reminder.resetAt))} ${escapeHtml(reminder.actionLabel)}</span>
        </span>
        <span class="overview-reminder-time">
          <strong class="batch-countdown ${urgencyFromMs(reminder.resetAtMs, nowMs)}">${escapeHtml(formatRelativeFromMs(reminder.resetAtMs, nowMs))}</strong>
          <em>${escapeHtml(formatExpiryDate(reminder.resetAt))}</em>
        </span>
      </button>`;
    })
    .join("");
  return `<section class="panel overview-card" aria-label="重置提醒">
    <div class="overview-card-head">
      <div>
        <h2 class="overview-card-title">重置提醒</h2>
        <p class="overview-card-desc">按周期刷新或重置的额度：未使用会重置，但不会像到期额度一样永久失效。</p>
      </div>
      <span class="chip">${model.reminders.length} 项</span>
    </div>
    <div class="overview-reminder-list">${rows}</div>
  </section>`;
}

function renderPlatformCard(platform, nowMs) {
  const metaLines = [];
  if (platform.enabled && platform.nearestExpiry) {
    const item = platform.nearestExpiry;
    metaLines.push(
      `<span>最近到期：<strong>${escapeHtml(formatRelativeFromMs(item.expiresAtMs, nowMs))}</strong> · ${escapeHtml(formatExpiryDate(item.expiresAt))}</span>`,
    );
    metaLines.push(
      `<span>${escapeHtml(item.itemLabel)} · ${escapeHtml(formatAmount(item.remaining, item.unit))}</span>`,
    );
  } else if (platform.enabled && platform.nextReset) {
    const reset = platform.nextReset;
    metaLines.push(
      `<span>${escapeHtml(reset.title)}：<strong>${escapeHtml(formatRelativeFromMs(reset.resetAtMs, nowMs))}</strong> · ${escapeHtml(formatExpiryDate(reset.resetAt))}</span>`,
    );
    metaLines.push(`<span>${escapeHtml(reset.summary)}</span>`);
  } else if (platform.enabled && platform.balance) {
    metaLines.push(
      `<span>${platform.upcomingCount > 0 ? `共 ${platform.upcomingCount} 项即将到期` : "暂无即将到期的额度"}</span>`,
    );
  } else if (platform.enabled) {
    metaLines.push(`<span>${escapeHtml(platform.note || "等待同步平台数据")}</span>`);
  } else {
    metaLines.push("<span>平台已关闭，可在左侧重新打开开关</span>");
  }

  let footText;
  if (
    platform.enabled &&
    platform.note &&
    platform.balance &&
    (platform.status === "error" || platform.status === "auth_required")
  ) {
    footText = platform.note;
  } else if (platform.enabled && platform.fetchedAt) {
    footText = `${platform.stale ? "上次同步" : "最近同步"} ${formatDateTime(platform.fetchedAt)}`;
  } else if (platform.enabled && platform.status === "loading") {
    footText = "正在同步…";
  } else if (platform.enabled) {
    footText = "点击前往平台";
  } else {
    footText = "点击查看平台状态";
  }

  const balance = platform.balance;
  return `<button
    class="overview-platform-card${platform.enabled ? "" : " is-disabled"}"
    type="button"
    data-platform-tab="${escapeHtml(platform.id)}"
    aria-label="查看 ${escapeHtml(platform.name)} 详情"
  >
    <span class="overview-platform-head">
      <span class="overview-platform-icon" aria-hidden="true">${platform.iconHtml}</span>
      <span class="overview-platform-name">
        <strong>${escapeHtml(platform.name)}</strong>
        <span>${escapeHtml(platform.subtitle)}</span>
      </span>
      <span class="overview-status-pill overview-status-pill--${platform.statusTone}">${escapeHtml(platform.statusLabel)}</span>
    </span>
    <span class="overview-platform-balance">
      <strong>${escapeHtml(balance ? balance.value : "—")}</strong>
      ${balance && balance.unit ? `<span>${escapeHtml(balance.unit)}</span>` : ""}
    </span>
    <span class="overview-platform-meta">${metaLines.join("")}</span>
    <span class="overview-platform-foot">${escapeHtml(footText)}</span>
  </button>`;
}

function renderPlatformsSection(model, nowMs) {
  const summary = model.summary;
  const chips = [];
  if (summary.enabledCount > 0) {
    chips.push(`<span class="chip">${summary.statusCounts.ok}/${summary.enabledCount} 正常</span>`);
  }
  chips.push(`<span class="chip">${summary.enabledCount} 个已启用</span>`);
  return `<section class="overview-platforms" aria-label="平台状态与余额">
    <div class="section-head overview-platforms-head">
      <div>
        <h2 class="section-title">平台状态与余额</h2>
        <p class="section-desc">所有平台的接入状态、当前余额与最近到期信息，顺序与左侧平台列表一致；点击卡片可跳转到对应平台详情。</p>
      </div>
      <div class="overview-platform-chips">${chips.join("")}</div>
    </div>
    <div class="overview-platform-grid">
      ${model.platforms.map((platform) => renderPlatformCard(platform, nowMs)).join("")}
    </div>
  </section>`;
}

function renderOverviewBanner(model) {
  if (model.summary.enabledCount > 0) {
    return "";
  }
  return `<div class="banner banner--info overview-banner" role="status">
    <span class="banner-icon">${ICONS.info}</span>
    <div>
      <p class="banner-title">尚未启用任何平台</p>
      <p class="banner-text">在左侧打开平台开关后，首页概览会汇总今日、明日、三日、本周内、未来一周与本月内到期额度及各平台余额。</p>
    </div>
  </div>`;
}

export function renderOverview(model) {
  const nowMs = model.generatedAt;
  const platformById = new Map(model.platforms.map((platform) => [platform.id, platform]));
  return `<div class="overview">
    ${renderOverviewBanner(model)}
    ${renderOverviewStats(model)}
    ${renderExpirySection(model, platformById, nowMs)}
    ${renderRemindersSection(model, platformById, nowMs)}
    ${renderPlatformsSection(model, nowMs)}
  </div>`;
}

export function updateOverviewView(root, model) {
  setHtmlIfChanged(root, renderOverview(model));
}

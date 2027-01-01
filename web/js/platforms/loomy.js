import {
  ICONS,
  escapeHtml,
  numberOrNull,
  formatNumber,
  formatDateTime,
  parseTime,
} from "../core/utils.js";
import {
  renderQuotaCardShell,
  renderBadges,
  renderSection,
  renderSourceNote,
  renderFootnote,
} from "../core/ui.js";

const LOOMY_USAGE_URL = "https://loomy.xunfei.cn/profile/usage";

const LOGO_SVG = `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="7.5" stroke="currentColor" stroke-width="1.9"/><path d="M9.2 8.8v6.4h5.6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17.8" cy="6.4" r="1.6" fill="currentColor"/></svg>`;
const TAB_ICON = `<svg viewBox="0 0 24 24" fill="none">
  <circle cx="12" cy="12" r="7.5" stroke="currentColor" stroke-width="1.9" />
  <path d="M9.2 8.8v6.4h5.6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  <circle cx="17.8" cy="6.4" r="1.6" fill="currentColor" />
</svg>`;

function formatSignedPercent(value) {
  const number = numberOrNull(value);
  if (number === null) {
    return "—";
  }
  const rounded = Math.round(number * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

function loomyResetLabel(value) {
  const time = parseTime(value);
  return time === null ? "" : `，下次重置 ${formatDateTime(value)}`;
}

function loomyCheckInLabel(checkIn) {
  if (!checkIn) {
    return "";
  }
  const status = checkIn.status;
  if (status === "claimed") {
    return "今日签到奖励已领取";
  }
  if (status === "available") {
    return "今日签到奖励待领取";
  }
  return status ? `签到状态：${status}` : "";
}

function renderLoomyUsageBars(usage) {
  const days = Array.isArray(usage?.days) ? usage.days : [];
  if (days.length === 0) {
    return `<p class="trae-pack-meta">暂无近 7 天用量数据。</p>`;
  }
  const maxPoints = Math.max(...days.map((day) => numberOrNull(day.points) ?? 0), 1);
  const bars = days
    .map((day) => {
      const points = numberOrNull(day.points) ?? 0;
      const height = Math.max(0, Math.min(100, (points / maxPoints) * 100));
      const dateLabel = typeof day.date === "string" ? day.date.slice(5) : "—";
      const isToday = usage?.today && day.date === usage.today;
      return `<div class="loomy-bar-col${isToday ? " is-today" : ""}" title="${escapeHtml(String(day.date ?? ""))}：${escapeHtml(formatNumber(points))} 积分">
        <span class="loomy-bar-value">${escapeHtml(formatNumber(points))}</span>
        <div class="loomy-bar-track"><span class="loomy-bar-fill" style="height:${height.toFixed(1)}%"></span></div>
        <span class="loomy-bar-date">${escapeHtml(dateLabel)}${isToday ? " 今日" : ""}</span>
      </div>`;
    })
    .join("");
  return `<div class="loomy-bars" role="img" aria-label="近 7 天积分消耗柱状图">${bars}</div>`;
}

function renderLoomyPurposeList(byPurpose) {
  const items = Array.isArray(byPurpose) ? byPurpose.slice(0, 8) : [];
  if (items.length === 0) {
    return `<p class="trae-pack-meta">暂无消耗构成明细。</p>`;
  }
  const maxPoints = Math.max(...items.map((item) => numberOrNull(item.points) ?? 0), 1);
  return `<div class="loomy-purpose-list">${items
    .map((item) => {
      const points = numberOrNull(item.points) ?? 0;
      const width = Math.max(0, Math.min(100, (points / maxPoints) * 100));
      return `<div class="loomy-purpose-row">
        <div class="loomy-purpose-head">
          <span>${escapeHtml(item.label || item.purpose || "其他消耗")}</span>
          <strong>${escapeHtml(formatNumber(points))} 积分</strong>
        </div>
        <div class="loomy-purpose-track"><span style="width:${width.toFixed(1)}%"></span></div>
      </div>`;
    })
    .join("")}</div>`;
}

function loomyConsumptionMeta(item) {
  if (item.kind === "chat") {
    const parts = Array.isArray(item.breakdown) ? item.breakdown.slice(0, 3) : [];
    if (parts.length > 0) {
      return parts
        .map((part) => `${part.label || "消耗"} ${formatNumber(part.points)}`)
        .join(" · ");
    }
    return "按会话汇总";
  }
  const source = item.consumeSource ? `扣除${item.consumeSource}` : "非会话消耗";
  return source;
}

function renderLoomyConsumptionRows(recent) {
  const items = Array.isArray(recent) ? recent.slice(0, 10) : [];
  if (items.length === 0) {
    return `<p class="trae-pack-meta">暂无最近消耗记录。</p>`;
  }
  return `<div class="loomy-ledger-list">${items
    .map(
      (item) => `<div class="loomy-ledger-row">
        <div class="loomy-ledger-main">
          <span class="loomy-ledger-title">${escapeHtml(item.label || "未命名消耗")}</span>
          <span class="loomy-ledger-meta">${escapeHtml(loomyConsumptionMeta(item))}</span>
        </div>
        <div class="loomy-ledger-side">
          <strong class="is-spend">-${escapeHtml(formatNumber(item.points))}</strong>
          <span>${escapeHtml(formatDateTime(item.createdAt))}</span>
        </div>
      </div>`,
    )
    .join("")}</div>`;
}

function renderLoomyCreditRows(credits) {
  const items = credits && Array.isArray(credits.recent) ? credits.recent : [];
  if (items.length === 0) {
    return "";
  }
  return renderSection({
    ariaLabel: "Loomy 最近积分入账",
    title: "最近积分入账",
    description: "来自 Loomy 积分明细接口（direction=credit），仅展示最近入账记录。",
    chip: `${formatNumber(credits.total)} 条`,
    bodyHtml: `<div class="loomy-ledger-list">${items
      .map(
        (record) => `<div class="loomy-ledger-row">
          <div class="loomy-ledger-main">
            <span class="loomy-ledger-title">${escapeHtml(record.label || "积分入账")}</span>
            <span class="loomy-ledger-meta">${escapeHtml(record.sourceLabel || record.source ? `来源：${record.sourceLabel || record.source}` : "积分入账")}</span>
          </div>
          <div class="loomy-ledger-side">
            <strong class="is-credit">+${escapeHtml(formatNumber(record.points))}</strong>
            <span>${escapeHtml(formatDateTime(record.createdAt))}</span>
          </div>
        </div>`,
      )
      .join("")}</div>`,
  });
}

function renderLoomyCard(snapshot, stale) {
  const bucket = snapshot.bucket ?? {};
  const remaining = numberOrNull(bucket.remaining);
  const permanent = numberOrNull(snapshot.permanentPoints);
  const daily = numberOrNull(snapshot.dailyPoints);
  const usage = snapshot.usage ?? null;
  const todayPoints = numberOrNull(usage?.todayPoints);
  const yesterdayPoints = numberOrNull(usage?.yesterdayPoints);
  const weekTotal = numberOrNull(usage?.weekTotal);
  const average = numberOrNull(usage?.average);
  const changePercent = numberOrNull(usage?.changePercent);
  const consumption = snapshot.consumption ?? null;
  const credits = snapshot.credits ?? null;
  const accountLabel =
    snapshot.account?.nickname || snapshot.account?.maskedPhone || "Loomy 账号";
  const resetAt = snapshot.dailyResetAt || bucket.window?.resetAt || null;
  const checkInText = loomyCheckInLabel(snapshot.dailyCheckIn);
  const purposeCount = Array.isArray(consumption?.byPurpose)
    ? consumption.byPurpose.length
    : 0;

  const splitHtml = `<div class="loomy-balance-split">
      <div><span>长期积分</span><strong>${escapeHtml(formatNumber(permanent))}</strong></div>
      <div><span>今日可用积分</span><strong>${escapeHtml(formatNumber(daily))}</strong></div>
    </div>`;
  const footnote = `可用积分 = 长期积分 + 今日可用积分。今日积分每日重置${loomyResetLabel(resetAt)}${checkInText ? `；${checkInText}` : ""}。`;

  const insightHtml = `<div class="expiry-amount"><strong>${escapeHtml(formatNumber(todayPoints))}</strong> <span class="balance-unit">积分</span></div>
    <p class="expiry-reason">昨日 ${escapeHtml(formatNumber(yesterdayPoints))} 积分 · 较昨日 ${escapeHtml(formatSignedPercent(changePercent))}</p>
    <div class="countdown">${ICONS.calendar}<span>近 7 天共 ${escapeHtml(formatNumber(weekTotal))} 积分 · 日均 ${escapeHtml(formatNumber(average === null ? null : Math.round(average * 100) / 100))}</span></div>`;

  const usageSection = renderSection({
    ariaLabel: "Loomy 近 7 天积分消耗",
    title: "近 7 天积分消耗",
    description: `来自 Loomy 个人用量接口${usage?.timezone ? `（时区 ${escapeHtml(usage.timezone)}）` : ""}${usage?.today ? `，业务日 ${escapeHtml(usage.today)}` : ""}。`,
    chip: `7 天合计 ${formatNumber(weekTotal)} 积分`,
    bodyHtml: renderLoomyUsageBars(usage),
  });
  const purposeSection = renderSection({
    ariaLabel: "Loomy 消耗构成",
    title: "消耗构成",
    description: `按功能汇总最近消耗记录（${escapeHtml(
      consumption?.chatCount === null || consumption?.chatCount === undefined
        ? "—"
        : String(consumption.chatCount),
    )} 个会话 · ${escapeHtml(
      consumption?.otherCount === null || consumption?.otherCount === undefined
        ? "—"
        : String(consumption.otherCount),
    )} 条其他消耗），并非全量历史。`,
    chip: `${purposeCount} 类功能`,
    bodyHtml: renderLoomyPurposeList(consumption?.byPurpose),
  });
  const recentSection = renderSection({
    ariaLabel: "Loomy 最近消耗记录",
    title: "最近消耗记录",
    description: "按时间倒序合并会话消耗与非会话消耗（各取最近 10 条）。",
    chip: `最近 ${Array.isArray(consumption?.recent) ? consumption.recent.length : 0} 条`,
    bodyHtml: renderLoomyConsumptionRows(consumption?.recent),
  });

  return renderQuotaCardShell({
    id: "loomy",
    ariaLabel: "Loomy 积分用量",
    cardClass: "trae-card loomy-card",
    logoClass: "loomy-logo",
    logoHtml: LOGO_SVG,
    title: "Loomy",
    tagsHtml: `<span class="platform-tag">网页用量</span><span class="platform-tag tag-loomy">${escapeHtml(accountLabel)}</span>`,
    subtitle: "讯飞 Loomy · 个人积分与用量",
    fetchedAt: snapshot.fetchedAt,
    stale,
    badgesHtml: renderBadges(snapshot, stale),
    metric: {
      label: "可用积分",
      valueHtml: escapeHtml(formatNumber(remaining)),
      unit: "积分",
      extraHtml: splitHtml,
      footnoteHtml: renderFootnote(footnote),
    },
    insight: {
      ariaLabel: "Loomy 今日消耗",
      label: "今日消耗",
      html: insightHtml,
    },
    sectionsHtml:
      usageSection +
      purposeSection +
      recentSection +
      renderLoomyCreditRows(credits),
    footerHtml: renderSourceNote(
      snapshot,
      `<a class="ds-usage-link" href="${LOOMY_USAGE_URL}" target="_blank" rel="noopener noreferrer">在 Loomy 官方页面查看用量明细 ↗</a>`,
    ),
  });
}

export default {
  id: "loomy",
  name: "Loomy",
  capabilities: { browser: true },
  meta: {
    tabLabel: "Loomy",
    tabSubtitle: "积分 · 用量",
    tabIconClass: "platform-tab-icon--loomy",
    tabIconSvg: TAB_ICON,
    logoClass: "loomy-logo",
    logoHtml: LOGO_SVG,
    stateIconClass: "loomy-state-icon",
    cardClass: "trae-card loomy-card",
  },
  endpoints: {
    quota: "/api/loomy/quota",
    credential: "/api/loomy/cookie",
    browserBase: "/api/loomy/playwright",
    sync: "/api/loomy/playwright/sync",
  },
  labels: {
    platformLabel: "Loomy",
    errorTitle: "暂时无法获取 Loomy 积分用量",
    errorActionLabel: "重新检测",
    notConfiguredCode: "LOOMY_NOT_CONFIGURED",
    notConfiguredMessage: "尚未登录 Loomy。",
    clearConfirm:
      "确定清除本机保存的 Loomy 凭据吗？清除后会删除 Cookie 文件、浏览器 Profile 与缓存并返回登录/接入页，需要重新登录或粘贴 Cookie。",
    lastCheckedOk: "Loomy 网页会话",
  },
  credential: {
    kind: "cookie",
    inputId: "loomy-cookie-input",
    payloadKey: "cookie",
    placeholder:
      "粘贴 loomy.xunfei.cn 请求头里的完整 Cookie（可带 Cookie: 前缀，必须包含 loomy_web_session）",
    note: "保存后立即用 Cookie 直连采集一次；Cookie 过期或无效时会返回本页，重新粘贴即可。若设置了环境变量 LOOMY_COOKIE，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
    emptyMessage: "请先粘贴 Loomy 的完整 Cookie 请求头。",
  },
  setup: {
    ariaLabel: "配置 Loomy 登录态",
    authAriaLabel: "更新 Loomy 登录态",
    title: "接入 Loomy（个人积分与用量）",
    authTitle: "Loomy 登录需要更新",
    description: (message) =>
      `${escapeHtml(message || "尚未登录 Loomy。")} Loomy 个人用量页没有公开 API，QuotaRadar 通过 Playwright 打开官方用量页，登录一次后在本机持久化登录态，并定时采集积分余额、近 7 天用量、消耗构成与积分明细。`,
    authDescription: (message) =>
      `${escapeHtml(message || "Loomy 登录态无效或已过期。")} 请重新登录以继续采集积分与用量。`,
    steps: [
      "点击下方「启动 Loomy 登录」，后台会打开 <span class=\"code-inline\">loomy.xunfei.cn/profile/usage</span> 并跳转登录页。",
      "使用<strong>手机号与短信验证码</strong>完成登录（需为已注册 Loomy 的手机号）；有头模式下可直接在浏览器窗口输入，无头模式请改用下方 Cookie 直连。",
      "登录成功后自动采集长期积分、今日可用积分、近 7 天积分消耗、消耗构成、最近记录与积分入账；之后按间隔自动更新，也可以点击「立即采集」。",
      "推荐 Cookie 直连：在你自己的浏览器登录 <span class=\"code-inline\">loomy.xunfei.cn</span>，复制请求头里的 <strong>Cookie</strong>（需包含 <span class=\"code-inline\">loomy_web_session</span>），粘贴到下方输入框点击「保存并采集」，后端会写入 <span class=\"code-inline\">.secrets/loomy.cookie</span> 并立即采集。",
    ],
    noteHtml: `登录态只保存在本机 <span class="code-inline">.secrets/loomy-profile</span> 或 <span class="code-inline">.secrets/loomy.cookie</span>，不会上传 Cookie。Loomy 用量接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；详细用量以 <a class="ds-inline-link" href="${LOOMY_USAGE_URL}" target="_blank" rel="noopener noreferrer">Loomy 官方用量页</a> 为准。`,
    actions: (tone) => [
      {
        label: tone === "auth" ? "重新登录" : "启动 Loomy 登录",
        action: "login",
        variant: "primary",
        icon: "refresh",
      },
      {
        label: "重新检测",
        action: "refresh",
        variant: "secondary",
        icon: "refresh",
      },
    ],
  },
  browser: {
    panelTitle: "Loomy 浏览器采集",
    panelClass: "trae-pw-panel",
    loginTitle: "Loomy 账号登录",
    loginDesc:
      "Loomy 个人用量页需要手机号验证码登录。登录成功后会自动采集积分、消耗构成与明细；登录态保存在本机浏览器配置目录。",
    loadingTitle: "正在启动浏览器并加载 Loomy 登录页…",
    loadingDesc: "首次加载 Loomy 登录页可能需要十几秒，请稍候。",
    preparingTitle: "正在准备登录页…",
    waitingTitle: "使用手机号验证码登录 Loomy",
    defaultMessage: "请在登录页使用手机号与短信验证码完成登录。",
    qrAlt: "Loomy 登录页截图",
    qrWidth: 320,
    qrHeight: 230,
    captionHeadless: "Loomy 登录页截图",
    captionHeaded: "登录页截图 · 有头模式请直接在浏览器窗口登录",
    tips: [
      "无头模式的截图无法直接输入手机号；推荐直接粘贴 Cookie：在你已登录 Loomy 的浏览器或桌面端复制 <span class=\"code-inline\">loomy_web_session</span> 请求头，填入 Cookie 输入框保存并采集",
      "也可以设置 <span class=\"code-inline\">PLAYWRIGHT_HEADLESS=false</span> 打开可见浏览器窗口，在窗口内输入手机号并完成短信验证",
      "登录成功后会自动采集积分与用量并刷新上方看板",
    ],
    refreshLabel: "刷新登录页",
    cancelLabel: "取消登录",
    reloginLabel: "重新登录",
    reloginConfirm: "重新登录会清除当前 Loomy 浏览器会话，确定继续吗？",
    expiredDesc:
      "登录态已失效或需要更新，重新登录或粘贴新的 Cookie 后会自动采集最新积分用量。",
    expiredMessage: "Loomy 登录态已失效，请重新登录。",
    loggedInTitle: "已登录 Loomy",
    refreshQrReset: false,
  },
  renderCard: renderLoomyCard,
};

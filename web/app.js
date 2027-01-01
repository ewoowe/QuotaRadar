const REFRESH_INTERVAL_MS = 60_000;
const COLLAPSED_BATCH_COUNT = 6;
const TRAE_PACK_PAGE_SIZE = 6;
const QODER_PACK_PAGE_SIZE = 6;
const DOUBAO_WORK_PACK_PAGE_SIZE = 6;
const THEME_STORAGE_KEY = "quota-radar:theme";
const THEME_LABELS = {
  system: "跟随系统",
  light: "浅色",
  dark: "深色",
};
const darkModeQuery =
  typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

const numberFormatter = new Intl.NumberFormat("zh-CN", {
  maximumFractionDigits: 2,
});

const fullDateFormatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const shortDateFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const ICONS = {
  refresh:
    '<svg class="btn-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 11a8.1 8.1 0 0 0-15.5-2M4 4v5h5M4 13a8.1 8.1 0 0 0 15.5 2M20 20v-5h-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  alert:
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3.5 21.5 20h-19L12 3.5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 9.5v5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="17" r="1.1" fill="currentColor"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="7.6" r="1.1" fill="currentColor"/></svg>',
  calendar:
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 9.5h17M8 3.5v3M16 3.5v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  key: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="8" cy="15" r="4.2" stroke="currentColor" stroke-width="1.8"/><path d="m11.2 11.8 8.3-8.3M16.5 6.5l3 3M13.8 9.2l2.2 2.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  shield:
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3 19.5 6v5.6c0 4.3-3 7.6-7.5 9.4-4.5-1.8-7.5-5.1-7.5-9.4V6L12 3Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 8.2v4.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="15.7" r="1.1" fill="currentColor"/></svg>',
  monitor:
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4.5" width="18" height="13" rx="2.8" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 20.5h7M12 17.5v3M8 10.2l2.2 1.8L8 13.8M12.8 13.8H16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

const ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const SOURCE_LABELS = {
  browser_extension: "浏览器扩展",
  playwright: "Playwright 浏览器",
  web_session: "网页会话 · 手动 Cookie",
  official_api: "官方 API",
  oauth: "OAuth 授权",
  local_agent: "本地 Agent",
  manual: "手动录入",
  estimated: "估算",
};

const CONFIDENCE_LABELS = {
  exact: "接口原值",
  derived: "部分推算",
  estimated: "估算",
  stale: "已过期",
};

const PLATFORM_STORAGE_KEY = "quota-radar:active-platform";

const state = {
  envelope: null,
  loading: false,
  requestError: null,
  showAllBatches: false,
  playwright: null,
  playwrightAction: null,
  playwrightUnavailable: false,
  deepseekEnvelope: null,
  deepseekLoading: false,
  deepseekRequestError: null,
  deepseekAction: null,
  deepseekFormError: null,
  workbuddyAction: null,
  workbuddyFormError: null,
  traeEnvelope: null,
  traeLoading: false,
  traeRequestError: null,
  traeStatus: null,
  traeAction: null,
  traeUnavailable: false,
  traePacksVisible: TRAE_PACK_PAGE_SIZE,
  qoderEnvelope: null,
  qoderLoading: false,
  qoderRequestError: null,
  qoderStatus: null,
  qoderAction: null,
  qoderUnavailable: false,
  qoderPacksVisible: QODER_PACK_PAGE_SIZE,
  doubaoEnvelope: null,
  doubaoLoading: false,
  doubaoRequestError: null,
  doubaoStatus: null,
  doubaoAction: null,
  doubaoUnavailable: false,
  doubaoPacksVisible: DOUBAO_WORK_PACK_PAGE_SIZE,
  loomyEnvelope: null,
  loomyLoading: false,
  loomyRequestError: null,
  loomyStatus: null,
  loomyAction: null,
  loomyUnavailable: false,
  loomyBusy: false,
  antdigitalEnvelope: null,
  antdigitalLoading: false,
  antdigitalRequestError: null,
  antdigitalStatus: null,
  antdigitalAction: null,
  antdigitalFormError: null,
  antdigitalUnavailable: false,
  antdigitalStatusRefreshing: false,
  qiniuEnvelope: null,
  qiniuLoading: false,
  qiniuRequestError: null,
  qiniuStatus: null,
  qiniuAction: null,
  qiniuFormError: null,
  qiniuUnavailable: false,
  qiniuStatusRefreshing: false,
  arkEnvelope: null,
  arkLoading: false,
  arkRequestError: null,
  arkStatus: null,
  arkAction: null,
  arkFormError: null,
  arkUnavailable: false,
  arkStatusRefreshing: false,
  workbuddyBusy: false,
  deepseekBusy: false,
  antdigitalBusy: false,
  qiniuBusy: false,
  arkBusy: false,
  traeBusy: false,
  qoderBusy: false,
  doubaoBusy: false,
  themePreference: getInitialThemePreference(),
  activePlatform: getInitialPlatform(),
};

const elements = {
  status: document.getElementById("status-region"),
  dashboard: document.getElementById("dashboard"),
  deepseekPanel: document.getElementById("deepseek-panel"),
  traePanel: document.getElementById("trae-panel"),
  qoderPanel: document.getElementById("qoder-panel"),
  doubaoPanel: document.getElementById("doubao-work-panel"),
  loomyPanel: document.getElementById("loomy-panel"),
  antdigitalPanel: document.getElementById("antdigital-panel"),
  qiniuPanel: document.getElementById("qiniu-panel"),
  arkPanel: document.getElementById("ark-panel"),
  playwrightPanel: document.getElementById("playwright-panel"),
  themePicker: document.getElementById("theme-picker"),
  themeButton: document.getElementById("theme-picker-button"),
  themeLabel: document.getElementById("theme-picker-label"),
  themeMenu: document.getElementById("theme-menu"),
  themeColorMeta: document.querySelector('meta[name="theme-color"]'),
  refreshButton: document.getElementById("refresh-button"),
  refreshLabel: document.getElementById("refresh-label"),
  lastChecked: document.getElementById("last-checked"),
  tabStatusWorkbuddy: document.getElementById("platform-status-workbuddy"),
  tabStatusDeepseek: document.getElementById("platform-status-deepseek"),
  tabStatusTrae: document.getElementById("platform-status-trae"),
  tabStatusQoder: document.getElementById("platform-status-qoder"),
  tabStatusDoubao: document.getElementById("platform-status-doubao-work"),
  tabStatusLoomy: document.getElementById("platform-status-loomy"),
  tabStatusAntdigital: document.getElementById("platform-status-antdigital"),
  tabStatusQiniu: document.getElementById("platform-status-qiniu"),
  tabStatusArk: document.getElementById("platform-status-ark"),
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ESCAPE_MAP[character]);
}

function numberOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function formatNumber(value) {
  const number = numberOrNull(value);
  return number === null ? "—" : numberFormatter.format(number);
}

function parseTime(value) {
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

function formatDateTime(value) {
  const time = parseTime(value);
  return time === null ? "—" : fullDateFormatter.format(new Date(time));
}

function formatBatchDate(value) {
  const time = parseTime(value);
  if (time === null) {
    return "—";
  }
  const date = new Date(time);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return (sameYear ? shortDateFormatter : fullDateFormatter).format(date);
}

function formatRelative(value) {
  const time = parseTime(value);
  if (time === null) {
    return "到期时间未知";
  }

  const diff = time - Date.now();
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

  const days = Math.floor(diff / 86_400_000);
  const remainingHours = Math.floor((diff % 86_400_000) / 3_600_000);
  if (days <= 7 && remainingHours > 0) {
    return `${days} 天 ${remainingHours} 小时后`;
  }
  return `${days} 天后`;
}

function urgencyClass(value) {
  const time = parseTime(value);
  if (time === null) {
    return "";
  }
  const diff = time - Date.now();
  if (diff <= 86_400_000) {
    return "is-urgent";
  }
  if (diff <= 3 * 86_400_000) {
    return "is-warning";
  }
  return "";
}

function computePercent(used, total) {
  if (used === null || total === null || total <= 0) {
    return null;
  }
  return Math.min(100, Math.max(0, (used / total) * 100));
}

function percentText(percent) {
  const rounded = Math.round(percent * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function renderBanner(tone, title, text) {
  const icon = tone === "info" ? ICONS.info : ICONS.alert;
  const role = tone === "danger" ? "alert" : "status";
  return `<div class="banner banner--${tone}" role="${role}"><span class="banner-icon">${icon}</span><div><p class="banner-title">${escapeHtml(title)}</p><p class="banner-text">${escapeHtml(text)}</p></div></div>`;
}

function renderLoading() {
  return `<section class="panel loading-panel" aria-label="正在加载额度">
    <div class="skeleton skeleton-title"></div>
    <div class="skeleton-grid">
      <div class="skeleton skeleton-block"></div>
      <div class="skeleton skeleton-block skeleton-block-dark"></div>
    </div>
    <div class="skeleton skeleton-row"></div>
    <div class="skeleton skeleton-row"></div>
  </section>`;
}

function renderGroupCard(kind, name, group) {
  const total = numberOrNull(group.total);
  const remaining = numberOrNull(group.remaining);
  const used =
    total !== null && remaining !== null ? Math.max(total - remaining, 0) : null;
  const percent = computePercent(used, total);
  const totalHtml =
    total !== null
      ? `<span>/ ${escapeHtml(formatNumber(total))} 积分</span>`
      : "<span>可用积分</span>";
  const meterHtml =
    percent !== null
      ? `<div class="group-meter" aria-hidden="true"><span class="group-fill${kind === "paid" ? " group-fill--paid" : ""}" style="width:${percent.toFixed(2)}%"></span></div>`
      : "";

  return `<div class="group-card">
    <div class="group-head">
      <span class="group-name"><span class="group-dot${kind === "paid" ? " group-dot--paid" : ""}" aria-hidden="true"></span>${escapeHtml(name)}</span>
      <span class="group-count">共 ${escapeHtml(String(group.batchCount ?? 0))} 笔</span>
    </div>
    <div class="group-value"><strong>${escapeHtml(formatNumber(remaining))}</strong>${totalHtml}</div>
    ${meterHtml}
  </div>`;
}

function renderBatchRow(batch) {
  const isPaid = batch.kind === "paid";
  const total = numberOrNull(batch.total);
  const remaining = numberOrNull(batch.remaining);
  const expiresAt = batch.expiresAt ?? null;
  const urgency = expiresAt ? urgencyClass(expiresAt) : "";
  const totalHtml =
    total !== null
      ? ` <span class="batch-amount-total">/ ${escapeHtml(formatNumber(total))}</span>`
      : "";
  const label = typeof batch.label === "string" && batch.label.trim() !== "" ? batch.label : "积分批次";

  return `<li class="batch-row">
    <span class="batch-dot${isPaid ? " batch-dot--paid" : ""}" aria-hidden="true"></span>
    <div class="batch-main">
      <span class="batch-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
      <span class="batch-meta">${isPaid ? "加量包" : "套餐 / 奖励积分"}</span>
    </div>
    <div class="batch-amount">
      <strong>${escapeHtml(formatNumber(remaining))}</strong>${totalHtml}
    </div>
    <div class="batch-expiry">
      <span class="batch-date">${escapeHtml(expiresAt ? formatBatchDate(expiresAt) : "未提供到期时间")}</span>
      <span class="batch-countdown ${urgency}">${escapeHtml(expiresAt ? formatRelative(expiresAt) : "—")}</span>
    </div>
  </li>`;
}

function renderBatches(snapshot) {
  const batches = Array.isArray(snapshot.expiry?.batches) ? snapshot.expiry.batches : [];
  const activeCount = numberOrNull(snapshot.expiry?.activeBatchCount) ?? batches.length;
  const header = `<div class="section-head">
    <div>
      <h3 class="section-title">积分批次</h3>
      <p class="section-desc">按到期时间排序，系统会优先扣减最早到期的积分。</p>
    </div>
    <span class="chip">${escapeHtml(String(activeCount))} 个可用批次</span>
  </div>`;

  if (batches.length === 0) {
    return `<section class="batches" aria-label="积分批次">
      ${header}
      <div class="empty-batches">${ICONS.info}<span>暂无可用积分批次。若刚获得积分，可稍后刷新重试；若尚未使用过 WorkBuddy，也可能没有发放记录。</span></div>
    </section>`;
  }

  const visible = state.showAllBatches ? batches : batches.slice(0, COLLAPSED_BATCH_COUNT);
  const toggleHtml =
    batches.length > COLLAPSED_BATCH_COUNT
      ? `<div class="batch-actions"><button type="button" class="link-button" data-action="toggle-batches">${state.showAllBatches ? "收起部分批次" : `展开全部 ${batches.length} 个批次`}</button></div>`
      : "";

  return `<section class="batches" aria-label="积分批次">
    ${header}
    <ul class="batch-list">${visible.map((batch) => renderBatchRow(batch)).join("")}</ul>
    ${toggleHtml}
  </section>`;
}

function renderQuotaCard(snapshot, stale) {
  const bucket = snapshot.bucket ?? {};
  const total = numberOrNull(bucket.limit);
  const remaining = numberOrNull(bucket.remaining);
  const used = numberOrNull(bucket.used);
  const percent = computePercent(used, total);
  const isLow = percent !== null && percent >= 85;
  const isPaidUser = snapshot.account?.isPaidUser;

  const accountTag =
    isPaidUser === true
      ? '<span class="platform-tag tag-paid">付费套餐</span>'
      : isPaidUser === false
        ? '<span class="platform-tag tag-free">免费版</span>'
        : "";

  const sourceLabel = SOURCE_LABELS[bucket.source] ?? "其他来源";
  const confidenceLabel = CONFIDENCE_LABELS[bucket.confidence] ?? bucket.confidence ?? "";
  const badges = [
    `<span class="badge badge--blue">${escapeHtml(sourceLabel)}</span>`,
    `<span class="badge ${bucket.confidence === "exact" ? "badge--violet" : "badge--neutral"}">${escapeHtml(confidenceLabel)}</span>`,
  ];
  if (stale) {
    badges.push('<span class="badge badge--stale">上次成功数据</span>');
  }

  let meterHtml = "";
  let balanceFootnote = "";

  if (percent !== null && used !== null && total !== null) {
    meterHtml = `<div class="meter" role="progressbar" aria-label="积分使用进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${escapeHtml(percentText(percent))}"><span class="meter-fill${isLow ? " is-low" : ""}" style="width:${percent.toFixed(2)}%"></span></div>
      <div class="meter-legend"><span>已用 ${escapeHtml(formatNumber(used))} 积分</span><span>共 ${escapeHtml(formatNumber(total))} 积分 · 已用 ${escapeHtml(percentText(percent))}%</span></div>`;
  } else if (remaining === null && total === null) {
    balanceFootnote = "WorkBuddy 暂未返回可用积分，请稍后刷新重试。";
  } else if (total === null) {
    balanceFootnote = "当前接口只返回了可用积分，暂时没有总额度与已用数据。";
  } else if (remaining === null) {
    balanceFootnote = "接口返回了总额度，但未返回可用积分。";
  } else if (total === 0) {
    balanceFootnote = "当前账户没有可用的积分额度。";
  }

  const expiry = snapshot.expiry ?? {};
  let insightHtml;

  if (expiry.nextExpiresAt) {
    const urgency = urgencyClass(expiry.nextExpiresAt);
    insightHtml = `<p class="insight-label">最近到期</p>
      <div class="expiry-amount"><strong>${escapeHtml(formatNumber(expiry.nextRemaining))}</strong><span>积分</span></div>
      <p class="expiry-reason">${escapeHtml(expiry.nextLabel || "积分批次")}</p>
      <div class="countdown ${urgency}">${ICONS.calendar}<span>${escapeHtml(formatDateTime(expiry.nextExpiresAt))} 到期 · ${escapeHtml(formatRelative(expiry.nextExpiresAt))}</span></div>`;
  } else if ((numberOrNull(expiry.activeBatchCount) ?? 0) > 0) {
    insightHtml = `<p class="insight-label">到期提醒</p>
      <div class="insight-empty"><strong>暂无到期时间</strong><span>当前有 ${escapeHtml(formatNumber(expiry.activeBatchCount))} 个可用批次，但接口未返回到期时间。</span></div>`;
  } else {
    insightHtml = `<p class="insight-label">到期提醒</p>
      <div class="insight-empty"><strong>暂无待到期积分</strong><span>接口没有返回可用的积分批次。积分发放后，这里会显示最近一笔到期信息。</span></div>`;
  }

  const free = snapshot.breakdown?.free ?? null;
  const paid = snapshot.breakdown?.paid ?? null;
  const groupCards = [];
  if (free) {
    groupCards.push(renderGroupCard("free", "套餐 / 奖励积分", free));
  }
  if (paid) {
    groupCards.push(renderGroupCard("paid", "加量包", paid));
  }
  const breakdownHtml =
    groupCards.length > 0
      ? `<section class="breakdown" aria-label="积分构成"><div class="breakdown-grid">${groupCards.join("")}</div></section>`
      : "";

  const warnings = Array.isArray(snapshot.warnings) ? snapshot.warnings : [];
  const warningsHtml =
    warnings.length > 0
      ? `<div class="inline-warnings">${warnings.map((warning) => `<p>${escapeHtml(warning)}</p>`).join("")}</div>`
      : "";

  const platformName =
    typeof snapshot.providerLabel === "string" && snapshot.providerLabel.trim() !== ""
      ? snapshot.providerLabel
      : "腾讯 WorkBuddy";

  return `<section class="panel quota-card${stale ? " is-stale" : ""}" aria-label="WorkBuddy 额度">
    <div class="platform-head">
      <div class="platform-id">
        <span class="platform-logo" aria-hidden="true">
          <svg viewBox="0 0 32 32" fill="none">
            <circle cx="16" cy="16" r="11.5" stroke="currentColor" stroke-width="2" opacity="0.45" />
            <circle cx="16" cy="16" r="6.5" stroke="currentColor" stroke-width="2" opacity="0.75" />
            <path d="M16 16 24.5 7.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
            <circle cx="16" cy="16" r="2.4" fill="currentColor" />
            <circle cx="24.5" cy="7.5" r="2.2" fill="currentColor" />
          </svg>
        </span>
        <div>
          <div class="platform-title-row">
            <h2 class="platform-title">${escapeHtml(platformName)}</h2>
            ${accountTag}
          </div>
          <p class="platform-sub">个人账户 · 积分（Credits）</p>
        </div>
      </div>
      <div class="platform-status">
        <span class="status-dot${stale ? " is-stale" : ""}" aria-hidden="true"></span>
        <span>${stale ? "上次同步" : "已同步"}</span>
        <span aria-hidden="true">·</span>
        <span title="${escapeHtml(formatDateTime(snapshot.fetchedAt))}">${escapeHtml(formatDateTime(snapshot.fetchedAt))}</span>
      </div>
    </div>

    ${warningsHtml}

    <div class="metric-grid">
      <div class="balance-card">
        <div class="metric-label-row">
          <p class="metric-label">剩余积分</p>
          <div class="badge-row">${badges.join("")}</div>
        </div>
        <div class="balance-line">
          <span class="balance-value${isLow ? " is-low" : ""}">${escapeHtml(formatNumber(remaining))}</span>
          <span class="balance-unit">积分</span>
        </div>
        ${balanceFootnote ? `<p class="balance-footnote">${escapeHtml(balanceFootnote)}</p>` : ""}
        ${meterHtml}
      </div>

      <aside class="insight-card" aria-label="最近到期信息">
        ${insightHtml}
      </aside>
    </div>

    ${breakdownHtml}
    ${renderBatches(snapshot)}

    <p class="source-note">${escapeHtml(snapshot.sourceNote || "")}。上次同步：${escapeHtml(formatDateTime(snapshot.fetchedAt))}。积分仅作个人参考，实际额度以官方页面为准。</p>
  </section>`;
}

function renderSetupPanel() {
  return `<section class="panel state-panel" aria-label="接入 WorkBuddy">
    <div class="state-head">
      <span class="state-icon" aria-hidden="true">${ICONS.key}</span>
      <div>
        <h2 class="state-title">用浏览器扩展接入 WorkBuddy</h2>
        <p class="state-desc">扩展会在你已登录的 WorkBuddy 页面内读取额度，只把额度结果发送到本机 QuotaRadar。无需复制 Cookie，也不会上传 Cookie。</p>
      </div>
    </div>
    <ol class="steps">
      <li class="step">
        <span class="step-index">1</span>
        <div class="step-body"><p>保持 QuotaRadar 正在运行（<span class="code-inline">npm run dev</span>），并在浏览器打开本页。</p></div>
      </li>
      <li class="step">
        <span class="step-index">2</span>
        <div class="step-body">
          <p><strong>Chrome / Edge：</strong>地址栏打开 <span class="code-inline">chrome://extensions</span>（Edge 为 <span class="code-inline">edge://extensions</span>），开启「开发者模式」→「加载已解压的扩展程序」→ 选择项目中的 <span class="code-inline">extension/</span> 目录。</p>
          <p><strong>Firefox：</strong>地址栏打开 <span class="code-inline">about:debugging#/runtime/this-firefox</span> →「临时载入附加组件」→ 选择 <span class="code-inline">extension/manifest.json</span>（重启 Firefox 后需重新载入）。</p>
        </div>
      </li>
      <li class="step">
        <span class="step-index">3</span>
        <div class="step-body"><p>在浏览器登录并打开 <span class="code-inline">https://www.workbuddy.cn/profile/plans-usage</span>，确认页面能看到「套餐与用量」。</p></div>
      </li>
      <li class="step">
        <span class="step-index">4</span>
        <div class="step-body"><p>保持 WorkBuddy 标签页为当前标签页，点击浏览器工具栏的 <strong>QuotaRadar 扩展图标</strong> → 点击「同步到 QuotaRadar」。成功后回到本页点击下方按钮，或等待最多一分钟自动更新。</p></div>
      </li>
    </ol>
    <p class="state-note">${ICONS.info}<span>扩展只申请 <span class="code-inline">workbuddy.cn</span> 与本机地址权限；Cookie 全部由浏览器在页面内使用，QuotaRadar 服务端只接收额度数据。也可以直接使用页面下方的 <strong>Playwright 浏览器采集</strong>：扫码登录一次后由后端自动采集，无需安装扩展。手动 Cookie 方式也支持：从返回 200 的 <span class="code-inline">get-user-resource-summary</span> 请求的 Request Headers 复制完整 Cookie，直接粘贴到下方输入框保存即可。</span></p>
    ${buildCookieForm(
      "workbuddy",
      "粘贴 www.workbuddy.cn 请求头里的完整 Cookie（可带 Cookie: 前缀，必须包含 session 或 session_2）",
      "保存后会写入 .secrets/workbuddy.cookie 并立即用 Cookie 查询额度；Cookie 无效时会返回本页，重新粘贴即可。",
      state.workbuddyFormError,
    )}
    <div class="state-actions">
      <button class="btn btn-primary" type="button" data-action="refresh"${state.workbuddyAction ? " disabled" : ""}>${ICONS.refresh}<span>已同步，刷新看板</span></button>
    </div>
  </section>`;
}

function renderAuthPanel(message) {
  return `<section class="panel state-panel" aria-label="更新 WorkBuddy 连接">
    <div class="state-head">
      <span class="state-icon state-icon--warm" aria-hidden="true">${ICONS.shield}</span>
      <div>
        <h2 class="state-title">WorkBuddy 连接需要更新</h2>
        <p class="state-desc">${escapeHtml(message || "WorkBuddy 登录态已失效或无法访问。")} 可以直接使用页面下方的 <strong>Playwright 浏览器采集</strong> 扫码登录并自动取数，或使用浏览器扩展在已登录页面内取数，无需复制 Cookie。</p>
      </div>
    </div>
    <ol class="steps">
      <li class="step">
        <span class="step-index">1</span>
        <div class="step-body"><p>在浏览器登录并打开 <span class="code-inline">https://www.workbuddy.cn/profile/plans-usage</span>，确认页面能看到「套餐与用量」；如果看不到，请先退出后重新登录。</p></div>
      </li>
      <li class="step">
        <span class="step-index">2</span>
        <div class="step-body">
          <p><strong>Chrome / Edge：</strong><span class="code-inline">chrome://extensions</span>（Edge 为 <span class="code-inline">edge://extensions</span>）→ 开启「开发者模式」→「加载已解压的扩展程序」→ 选择项目中的 <span class="code-inline">extension/</span> 目录。</p>
          <p><strong>Firefox：</strong><span class="code-inline">about:debugging#/runtime/this-firefox</span> →「临时载入附加组件」→ 选择 <span class="code-inline">extension/manifest.json</span>。</p>
        </div>
      </li>
      <li class="step">
        <span class="step-index">3</span>
        <div class="step-body"><p>保持 WorkBuddy 标签页为当前标签页，点击浏览器工具栏的 <strong>QuotaRadar 扩展图标</strong> → 「同步到 QuotaRadar」。成功后回到本页点击下方按钮，或等待最多一分钟自动更新。</p></div>
      </li>
    </ol>
    <p class="state-note">${ICONS.info}<span>如果扩展也提示 WorkBuddy 返回 401，请先在 WorkBuddy 页面退出并重新登录。也可以从返回 200 的 <span class="code-inline">get-user-resource-summary</span> 请求的 Request Headers 复制完整 Cookie，直接粘贴到下方输入框保存并采集。</span></p>
    ${buildCookieForm(
      "workbuddy",
      "粘贴 www.workbuddy.cn 请求头里的完整 Cookie（可带 Cookie: 前缀，必须包含 session 或 session_2）",
      "Cookie 无效时会停留在本页，清除旧凭据后粘贴新的 Cookie 即可。",
      state.workbuddyFormError,
    )}
    <div class="state-actions">
      <button class="btn btn-primary" type="button" data-action="refresh"${state.workbuddyAction ? " disabled" : ""}>${ICONS.refresh}<span>已同步，刷新看板</span></button>
    </div>
  </section>`;
}

function renderErrorPanel(message) {
  return `<section class="panel state-panel" aria-label="WorkBuddy 额度查询失败">
    <div class="state-head">
      <span class="state-icon state-icon--danger" aria-hidden="true">${ICONS.alert}</span>
      <div>
        <h2 class="state-title">暂时无法获取 WorkBuddy 额度</h2>
        <p class="state-desc">${escapeHtml(message || "请稍后重试。")}</p>
      </div>
    </div>
    <p class="state-note">${ICONS.info}<span>网络超时或接口临时异常通常稍后重试即可恢复。如果持续返回格式异常，可能是 WorkBuddy 页面接口发生了变更，需要调整连接器映射。</span></p>
    <div class="state-actions">
      <button class="btn btn-primary" type="button" data-action="refresh">${ICONS.refresh}<span>重新获取</span></button>
    </div>
  </section>`;
}

function updateWorkBuddyLastChecked() {
  if (state.workbuddyBusy) {
    elements.lastChecked.textContent = "正在同步 WorkBuddy 额度…";
    return;
  }

  const envelope = state.envelope;
  if (!envelope) {
    elements.lastChecked.textContent = state.requestError ? "无法连接服务" : "等待首次同步";
    return;
  }

  if (state.requestError) {
    elements.lastChecked.textContent = `刷新失败 · 上次成功 ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
    return;
  }

  switch (envelope.status) {
    case "ok": {
      const source = envelope.snapshot?.bucket?.source;
      const prefix =
        source === "browser_extension"
          ? "浏览器扩展"
          : source === "playwright"
            ? "Playwright"
            : envelope.cached
              ? "缓存"
              : "已同步";
      elements.lastChecked.textContent = `${prefix} · ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
      break;
    }
    case "not_configured":
      elements.lastChecked.textContent = "等待同步";
      break;
    case "auth_required":
      elements.lastChecked.textContent = `登录态失效 · ${formatDateTime(envelope.checkedAt)}`;
      break;
    default:
      elements.lastChecked.textContent = `检查失败 · ${formatDateTime(envelope.checkedAt)}`;
      break;
  }
}

function updateDeepSeekLastChecked() {
  if (state.deepseekBusy) {
    elements.lastChecked.textContent = "正在同步 DeepSeek 余额…";
    return;
  }

  const envelope = state.deepseekEnvelope;
  if (!envelope) {
    elements.lastChecked.textContent = state.deepseekRequestError ? "无法连接服务" : "等待首次同步";
    return;
  }

  if (state.deepseekRequestError) {
    elements.lastChecked.textContent = `刷新失败 · 上次成功 ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
    return;
  }

  switch (envelope.status) {
    case "ok":
      elements.lastChecked.textContent = `DeepSeek 官方 API · ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
      break;
    case "not_configured":
      elements.lastChecked.textContent = "等待配置 API Key";
      break;
    case "auth_required":
      elements.lastChecked.textContent = `API Key 失效 · ${formatDateTime(envelope.checkedAt)}`;
      break;
    default:
      elements.lastChecked.textContent = `检查失败 · ${formatDateTime(envelope.checkedAt)}`;
      break;
  }
}

function updateAntDigitalLastChecked() {
  if (state.antdigitalBusy || state.antdigitalAction === "login") {
    elements.lastChecked.textContent = "正在同步蚂蚁数科 Credits…";
    return;
  }
  if (
    state.antdigitalStatus?.loginActive === true ||
    state.antdigitalStatus?.loginState === "waiting_login" ||
    state.antdigitalStatus?.loginState === "starting"
  ) {
    elements.lastChecked.textContent = "等待支付宝扫码登录蚂蚁数科 MaaS";
    return;
  }

  const envelope = state.antdigitalEnvelope;
  if (!envelope) {
    elements.lastChecked.textContent = state.antdigitalRequestError ? "无法连接服务" : "等待首次同步";
    return;
  }

  if (state.antdigitalRequestError) {
    elements.lastChecked.textContent = `刷新失败 · 上次成功 ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
    return;
  }

  switch (envelope.status) {
    case "ok":
      elements.lastChecked.textContent = `蚂蚁数科网页会话 · ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
      break;
    case "not_configured":
      elements.lastChecked.textContent = "等待登录蚂蚁数科 MaaS";
      break;
    case "auth_required":
      elements.lastChecked.textContent = `蚂蚁数科登录失效 · ${formatDateTime(envelope.checkedAt)}`;
      break;
    default:
      elements.lastChecked.textContent = `检查失败 · ${formatDateTime(envelope.checkedAt)}`;
      break;
  }
}

function updateQiniuLastChecked() {
  if (state.qiniuBusy || state.qiniuAction === "login") {
    elements.lastChecked.textContent = "正在同步七牛云资源包…";
    return;
  }
  if (
    state.qiniuStatus?.loginActive === true ||
    state.qiniuStatus?.loginState === "waiting_login" ||
    state.qiniuStatus?.loginState === "starting"
  ) {
    elements.lastChecked.textContent = "等待微信扫码登录七牛云";
    return;
  }

  const envelope = state.qiniuEnvelope;
  if (!envelope) {
    elements.lastChecked.textContent = state.qiniuRequestError ? "无法连接服务" : "等待首次同步";
    return;
  }

  if (state.qiniuRequestError) {
    elements.lastChecked.textContent = `刷新失败 · 上次成功 ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
    return;
  }

  switch (envelope.status) {
    case "ok":
      elements.lastChecked.textContent = `七牛云网页会话 · ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
      break;
    case "not_configured":
      elements.lastChecked.textContent = "等待登录七牛云";
      break;
    case "auth_required":
      elements.lastChecked.textContent = `七牛云登录失效 · ${formatDateTime(envelope.checkedAt)}`;
      break;
    default:
      elements.lastChecked.textContent = `检查失败 · ${formatDateTime(envelope.checkedAt)}`;
      break;
  }
}

function updateArkLastChecked() {
  if (state.arkBusy || state.arkAction === "login") {
    elements.lastChecked.textContent = "正在同步火山方舟模型额度…";
    return;
  }
  if (
    state.arkStatus?.loginActive === true ||
    state.arkStatus?.loginState === "waiting_login" ||
    state.arkStatus?.loginState === "starting"
  ) {
    elements.lastChecked.textContent = "等待抖音扫码登录火山方舟";
    return;
  }

  const envelope = state.arkEnvelope;
  if (!envelope) {
    elements.lastChecked.textContent = state.arkRequestError ? "无法连接服务" : "等待首次同步";
    return;
  }

  if (state.arkRequestError) {
    elements.lastChecked.textContent = `刷新失败 · 上次成功 ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
    return;
  }

  switch (envelope.status) {
    case "ok":
      elements.lastChecked.textContent = `火山方舟网页会话 · ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
      break;
    case "not_configured":
      elements.lastChecked.textContent = "等待登录火山方舟";
      break;
    case "auth_required":
      elements.lastChecked.textContent = `火山方舟登录失效 · ${formatDateTime(envelope.checkedAt)}`;
      break;
    default:
      elements.lastChecked.textContent = `检查失败 · ${formatDateTime(envelope.checkedAt)}`;
      break;
  }
}

function updateTraeLastChecked() {
  if (state.traeBusy || state.traeAction === "sync") {
    elements.lastChecked.textContent = "正在同步 Trae 积分…";
    return;
  }
  if (
    state.traeStatus?.loginActive === true ||
    state.traeStatus?.loginState === "starting" ||
    state.traeStatus?.loginState === "waiting_login"
  ) {
    elements.lastChecked.textContent = "Trae 等待扫码登录";
    return;
  }

  const envelope = state.traeEnvelope;
  if (!envelope) {
    elements.lastChecked.textContent = state.traeRequestError ? "无法连接服务" : "等待首次同步";
    return;
  }

  if (state.traeRequestError) {
    elements.lastChecked.textContent = `刷新失败 · 上次成功 ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
    return;
  }

  switch (envelope.status) {
    case "ok":
      elements.lastChecked.textContent = `Trae 网页会话 · ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
      break;
    case "not_configured":
      elements.lastChecked.textContent = "等待扫码登录 Trae";
      break;
    case "auth_required":
      elements.lastChecked.textContent = `Trae 登录失效 · ${formatDateTime(envelope.checkedAt)}`;
      break;
    default:
      elements.lastChecked.textContent = `检查失败 · ${formatDateTime(envelope.checkedAt)}`;
      break;
  }
}

function updateQoderLastChecked() {
  if (state.qoderBusy || state.qoderAction === "sync") {
    elements.lastChecked.textContent = "正在同步 Qoder CN 用量…";
    return;
  }
  if (
    state.qoderStatus?.loginActive === true ||
    state.qoderStatus?.loginState === "starting" ||
    state.qoderStatus?.loginState === "waiting_login"
  ) {
    elements.lastChecked.textContent = "Qoder CN 等待阿里云账号登录";
    return;
  }

  const envelope = state.qoderEnvelope;
  if (!envelope) {
    elements.lastChecked.textContent = state.qoderRequestError ? "无法连接服务" : "等待首次同步";
    return;
  }
  if (state.qoderRequestError) {
    elements.lastChecked.textContent = `刷新失败 · 上次成功 ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
    return;
  }

  switch (envelope.status) {
    case "ok":
      elements.lastChecked.textContent = `Qoder CN 网页会话 · ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
      break;
    case "not_configured":
      elements.lastChecked.textContent = "等待登录 Qoder CN";
      break;
    case "auth_required":
      elements.lastChecked.textContent = `Qoder CN 登录失效 · ${formatDateTime(envelope.checkedAt)}`;
      break;
    default:
      elements.lastChecked.textContent = `检查失败 · ${formatDateTime(envelope.checkedAt)}`;
      break;
  }
}

function updateLoomyLastChecked() {
  if (state.loomyBusy || state.loomyAction === "sync") {
    elements.lastChecked.textContent = "正在同步 Loomy 积分…";
    return;
  }
  if (
    state.loomyStatus?.loginActive === true ||
    state.loomyStatus?.loginState === "starting" ||
    state.loomyStatus?.loginState === "waiting_login"
  ) {
    elements.lastChecked.textContent = "Loomy 等待手机号验证码登录";
    return;
  }

  const envelope = state.loomyEnvelope;
  if (!envelope) {
    elements.lastChecked.textContent = state.loomyRequestError ? "无法连接服务" : "等待首次同步";
    return;
  }
  if (state.loomyRequestError) {
    elements.lastChecked.textContent = `刷新失败 · 上次成功 ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
    return;
  }

  switch (envelope.status) {
    case "ok":
      elements.lastChecked.textContent = `Loomy 网页会话 · ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
      break;
    case "not_configured":
      elements.lastChecked.textContent = "等待登录 Loomy";
      break;
    case "auth_required":
      elements.lastChecked.textContent = `Loomy 登录失效 · ${formatDateTime(envelope.checkedAt)}`;
      break;
    default:
      elements.lastChecked.textContent = `检查失败 · ${formatDateTime(envelope.checkedAt)}`;
      break;
  }
}

function updateDoubaoLastChecked() {
  if (state.doubaoBusy || state.doubaoAction === "sync") {
    elements.lastChecked.textContent = "正在同步豆包工作点数…";
    return;
  }
  if (
    state.doubaoStatus?.loginActive === true ||
    state.doubaoStatus?.loginState === "starting" ||
    state.doubaoStatus?.loginState === "waiting_login"
  ) {
    const message = state.doubaoStatus?.message;
    elements.lastChecked.textContent =
      typeof message === "string" && message.includes("已确认")
        ? "豆包工作正在完成登录"
        : typeof message === "string" && message.includes("已扫描")
          ? "豆包工作等待手机确认"
          : "豆包工作等待扫码登录";
    return;
  }

  const envelope = state.doubaoEnvelope;
  if (!envelope) {
    elements.lastChecked.textContent = state.doubaoRequestError ? "无法连接服务" : "等待首次同步";
    return;
  }

  if (state.doubaoRequestError) {
    elements.lastChecked.textContent = `刷新失败 · 上次成功 ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
    return;
  }

  switch (envelope.status) {
    case "ok":
      elements.lastChecked.textContent = `豆包工作网页会话 · ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
      break;
    case "not_configured":
      elements.lastChecked.textContent = "等待扫码登录豆包工作";
      break;
    case "auth_required":
      elements.lastChecked.textContent = `豆包工作登录失效 · ${formatDateTime(envelope.checkedAt)}`;
      break;
    default:
      elements.lastChecked.textContent = `检查失败 · ${formatDateTime(envelope.checkedAt)}`;
      break;
  }
}

function updateLastChecked() {
  updatePlatformTabStatus();
  if (state.activePlatform === "deepseek") {
    updateDeepSeekLastChecked();
  } else if (state.activePlatform === "trae") {
    updateTraeLastChecked();
  } else if (state.activePlatform === "qoder") {
    updateQoderLastChecked();
  } else if (state.activePlatform === "doubao-work") {
    updateDoubaoLastChecked();
  } else if (state.activePlatform === "loomy") {
    updateLoomyLastChecked();
  } else if (state.activePlatform === "antdigital") {
    updateAntDigitalLastChecked();
  } else if (state.activePlatform === "qiniu") {
    updateQiniuLastChecked();
  } else if (state.activePlatform === "ark") {
    updateArkLastChecked();
  } else {
    updateWorkBuddyLastChecked();
  }
}

function render() {
  const envelope = state.envelope;
  const banners = [];
  let dashboardHtml = "";

  if (!envelope) {
    if (state.requestError) {
      banners.push(renderBanner("danger", "无法连接 QuotaRadar 服务", state.requestError));
      dashboardHtml = renderErrorPanel(state.requestError);
    } else {
      dashboardHtml = renderLoading();
    }
  } else {
    const errorMessage = envelope.error?.message ?? "";
    const snapshot = envelope.snapshot;

    if (state.requestError) {
      banners.push(
        renderBanner(
          "danger",
          "本次刷新失败",
          snapshot
            ? `${state.requestError} 下面展示的是上次成功同步的数据。`
            : state.requestError,
        ),
      );
    }

    if (envelope.status === "ok" && snapshot) {
      const stale = Boolean(envelope.stale);
      if (stale) {
        const isPlaywright = snapshot.bucket?.source === "playwright";
        banners.push(
          renderBanner(
            "warning",
            isPlaywright ? "Playwright 采集数据已过期" : "浏览器扩展数据已过期",
            isPlaywright
              ? `请点击右上角「刷新额度」重新采集，或查看下方 Playwright 状态。下面展示的是 ${formatDateTime(snapshot.fetchedAt)} 的数据。`
              : `请打开 WorkBuddy 页面并点击 QuotaRadar 扩展图标重新同步；下面展示的是 ${formatDateTime(snapshot.fetchedAt)} 的数据。`,
          ),
        );
      }
      dashboardHtml =
        renderQuotaCard(snapshot, stale) +
        renderCredentialActions(
          "workbuddy-clear-cookie",
          "已保存本机 WorkBuddy Cookie / Playwright 登录态。清除后会清理 Cookie、浏览器会话和缓存并返回接入页，可粘贴新的凭据。",
          Boolean(state.workbuddyAction),
        );
    } else if (envelope.status === "not_configured") {
      dashboardHtml = renderSetupPanel();
    } else if (envelope.status === "auth_required") {
      dashboardHtml = renderAuthPanel(errorMessage);
    } else if (envelope.status === "error" && snapshot) {
      banners.push(
        renderBanner(
          "warning",
          "额度刷新失败，正在显示上次成功数据",
          `${errorMessage || "请稍后重试。"} 数据时间为 ${formatDateTime(snapshot.fetchedAt)}。`,
        ),
      );
      dashboardHtml =
        renderQuotaCard(snapshot, true) +
        renderCredentialActions(
          "workbuddy-clear-cookie",
          "已保存本机 WorkBuddy Cookie / Playwright 登录态。清除后会清理 Cookie、浏览器会话和缓存并返回接入页，可粘贴新的凭据。",
          Boolean(state.workbuddyAction),
        );
    } else {
      if (!state.requestError) {
        banners.push(
          renderBanner(
            "danger",
            "额度查询失败",
            errorMessage || "请稍后重试。",
          ),
        );
      }
      dashboardHtml = renderErrorPanel(errorMessage || state.requestError || "请稍后重试。");
    }
  }

  setHtmlIfChanged(
    elements.status,
    banners.length ? `<div class="banners">${banners.join("")}</div>` : "",
  );
  setHtmlIfChanged(elements.dashboard, dashboardHtml);
  updateLastChecked();
}

const htmlCache = new WeakMap();

function setHtmlIfChanged(element, html) {
  if (!element) {
    return;
  }
  if (htmlCache.get(element) === html) {
    return;
  }
  htmlCache.set(element, html);
  element.innerHTML = html;
}

function notConfiguredEnvelope(code, message) {
  return {
    status: "not_configured",
    snapshot: null,
    stale: false,
    cached: false,
    checkedAt: new Date().toISOString(),
    error: { code, message },
  };
}

function renderCredentialActions(action, description, disabled = false) {
  return `<div class="credential-bar">
    <p class="credential-bar-text">${escapeHtml(description)}</p>
    <button class="btn btn-secondary btn-sm" type="button" data-action="${action}"${disabled ? " disabled" : ""}>清除凭据</button>
  </div>`;
}

function normalizePlatform(value) {
  if (
    value === "deepseek" ||
    value === "trae" ||
    value === "qoder" ||
    value === "doubao-work" ||
    value === "loomy" ||
    value === "antdigital" ||
    value === "qiniu" ||
    value === "ark"
  ) {
    return value;
  }
  return "workbuddy";
}

function normalizeThemePreference(value) {
  return value === "light" || value === "dark" || value === "system"
    ? value
    : "system";
}

function getInitialThemePreference() {
  const fromScript = document.documentElement.dataset.themePreference;
  if (fromScript) {
    return normalizeThemePreference(fromScript);
  }
  try {
    return normalizeThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

function resolveThemePreference(preference) {
  if (preference === "light" || preference === "dark") {
    return preference;
  }
  return darkModeQuery && darkModeQuery.matches ? "dark" : "light";
}

function applyThemePreference(value, options = {}) {
  const preference = normalizeThemePreference(value);
  const resolved = resolveThemePreference(preference);
  state.themePreference = preference;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePreference = preference;
  if (elements.themeColorMeta) {
    elements.themeColorMeta.setAttribute(
      "content",
      resolved === "dark" ? "#070c17" : "#f4f6fb",
    );
  }
  if (elements.themeLabel) {
    elements.themeLabel.textContent = THEME_LABELS[preference];
  }
  if (elements.themeButton) {
    elements.themeButton.setAttribute("aria-label", `主题模式：${THEME_LABELS[preference]}`);
  }
  if (elements.themeMenu) {
    for (const option of elements.themeMenu.querySelectorAll("[data-theme-option]")) {
      const selected = option.getAttribute("data-theme-option") === preference;
      option.setAttribute("aria-selected", selected ? "true" : "false");
      option.classList.toggle("is-selected", selected);
    }
  }
  if (options.persist) {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      // Private mode / disabled storage: theme still applies in memory.
    }
  }
}

function getInitialPlatform() {
  try {
    return normalizePlatform(window.localStorage.getItem(PLATFORM_STORAGE_KEY));
  } catch {
    return "workbuddy";
  }
}

function setSingleStatusClass(element, target) {
  if (!element) {
    return;
  }
  const allowed = ["is-ok", "is-warn", "is-error", "is-syncing"];
  if (target && element.classList.contains(target)) {
    return;
  }
  element.classList.remove(...allowed);
  if (target) {
    element.classList.add(target);
  }
}

function setPlatformStatusDot(element, envelope, loading, requestError) {
  let target = "";
  if (loading) {
    target = "is-syncing";
  } else if (requestError) {
    target = "is-error";
  } else if (envelope) {
    if (envelope.status === "ok") {
      target = "is-ok";
    } else if (envelope.status === "not_configured") {
      target = "is-warn";
    } else {
      target = "is-error";
    }
  }
  setSingleStatusClass(element, target);
}

function updatePlatformTabStatus() {
  const workbuddyBusy =
    state.workbuddyBusy ||
    state.playwright?.loginActive === true ||
    state.playwright?.loginState === "starting" ||
    state.playwright?.loginState === "waiting_login";
  setPlatformStatusDot(
    elements.tabStatusWorkbuddy,
    state.envelope,
    workbuddyBusy,
    state.requestError,
  );
  setPlatformStatusDot(
    elements.tabStatusDeepseek,
    state.deepseekEnvelope,
    state.deepseekBusy,
    state.deepseekRequestError,
  );

  const traeStatus = state.traeStatus;
  const traeLoginActive =
    traeStatus?.loginActive === true ||
    traeStatus?.loginState === "starting" ||
    traeStatus?.loginState === "waiting_login";
  let traeTarget = "";
  if (
    state.traeBusy ||
    state.traeAction === "sync" ||
    state.traeAction === "login" ||
    traeLoginActive
  ) {
    traeTarget = "is-syncing";
  } else if (state.traeRequestError) {
    traeTarget = "is-error";
  } else if (state.traeEnvelope) {
    if (state.traeEnvelope.status === "ok" && !state.traeEnvelope.stale) {
      traeTarget = "is-ok";
    } else if (
      state.traeEnvelope.status === "ok" ||
      state.traeEnvelope.status === "not_configured"
    ) {
      traeTarget = "is-warn";
    } else {
      traeTarget = "is-error";
    }
  }
  setSingleStatusClass(elements.tabStatusTrae, traeTarget);

  const qoderStatus = state.qoderStatus;
  const qoderLoginActive =
    qoderStatus?.loginActive === true ||
    qoderStatus?.loginState === "starting" ||
    qoderStatus?.loginState === "waiting_login";
  let qoderTarget = "";
  if (
    state.qoderBusy ||
    state.qoderAction === "sync" ||
    state.qoderAction === "login" ||
    qoderLoginActive
  ) {
    qoderTarget = "is-syncing";
  } else if (state.qoderRequestError) {
    qoderTarget = "is-error";
  } else if (state.qoderEnvelope) {
    if (state.qoderEnvelope.status === "ok" && !state.qoderEnvelope.stale) {
      qoderTarget = "is-ok";
    } else if (
      state.qoderEnvelope.status === "ok" ||
      state.qoderEnvelope.status === "not_configured"
    ) {
      qoderTarget = "is-warn";
    } else {
      qoderTarget = "is-error";
    }
  }
  setSingleStatusClass(elements.tabStatusQoder, qoderTarget);

  const doubaoStatus = state.doubaoStatus;
  const doubaoLoginActive =
    doubaoStatus?.loginActive === true ||
    doubaoStatus?.loginState === "starting" ||
    doubaoStatus?.loginState === "waiting_login";
  let doubaoTarget = "";
  if (
    state.doubaoBusy ||
    state.doubaoAction === "sync" ||
    state.doubaoAction === "login" ||
    doubaoLoginActive
  ) {
    doubaoTarget = "is-syncing";
  } else if (state.doubaoRequestError) {
    doubaoTarget = "is-error";
  } else if (state.doubaoEnvelope) {
    if (state.doubaoEnvelope.status === "ok" && !state.doubaoEnvelope.stale) {
      doubaoTarget = "is-ok";
    } else if (
      state.doubaoEnvelope.status === "ok" ||
      state.doubaoEnvelope.status === "not_configured"
    ) {
      doubaoTarget = "is-warn";
    } else {
      doubaoTarget = "is-error";
    }
  }
  setSingleStatusClass(elements.tabStatusDoubao, doubaoTarget);

  const loomyStatus = state.loomyStatus;
  const loomyLoginActive =
    loomyStatus?.loginActive === true ||
    loomyStatus?.loginState === "starting" ||
    loomyStatus?.loginState === "waiting_login";
  let loomyTarget = "";
  if (
    state.loomyBusy ||
    state.loomyAction === "sync" ||
    state.loomyAction === "login" ||
    loomyLoginActive
  ) {
    loomyTarget = "is-syncing";
  } else if (state.loomyRequestError) {
    loomyTarget = "is-error";
  } else if (state.loomyEnvelope) {
    if (state.loomyEnvelope.status === "ok" && !state.loomyEnvelope.stale) {
      loomyTarget = "is-ok";
    } else if (
      state.loomyEnvelope.status === "ok" ||
      state.loomyEnvelope.status === "not_configured"
    ) {
      loomyTarget = "is-warn";
    } else {
      loomyTarget = "is-error";
    }
  }
  setSingleStatusClass(elements.tabStatusLoomy, loomyTarget);

  const antdigitalStatus = state.antdigitalStatus;
  const antdigitalLoginActive =
    antdigitalStatus?.loginActive === true ||
    antdigitalStatus?.loginState === "starting" ||
    antdigitalStatus?.loginState === "waiting_login";
  let antdigitalTarget = "";
  if (
    state.antdigitalBusy ||
    state.antdigitalAction === "sync" ||
    state.antdigitalAction === "login" ||
    antdigitalLoginActive
  ) {
    antdigitalTarget = "is-syncing";
  } else if (state.antdigitalRequestError) {
    antdigitalTarget = "is-error";
  } else if (state.antdigitalEnvelope) {
    if (state.antdigitalEnvelope.status === "ok" && !state.antdigitalEnvelope.stale) {
      const statusExpired =
        antdigitalStatus &&
        antdigitalStatus.loggedIn !== true &&
        (antdigitalStatus.loginState === "expired" ||
          Boolean(antdigitalStatus.error) ||
          Boolean(antdigitalStatus.lastError));
      antdigitalTarget = statusExpired ? "is-warn" : "is-ok";
    } else if (
      state.antdigitalEnvelope.status === "ok" ||
      state.antdigitalEnvelope.status === "not_configured"
    ) {
      antdigitalTarget = "is-warn";
    } else {
      antdigitalTarget = "is-error";
    }
  }
  setSingleStatusClass(elements.tabStatusAntdigital, antdigitalTarget);

  const qiniuStatus = state.qiniuStatus;
  const qiniuLoginActive =
    qiniuStatus?.loginActive === true ||
    qiniuStatus?.loginState === "starting" ||
    qiniuStatus?.loginState === "waiting_login";
  let qiniuTarget = "";
  if (
    state.qiniuBusy ||
    state.qiniuAction === "sync" ||
    state.qiniuAction === "login" ||
    qiniuLoginActive
  ) {
    qiniuTarget = "is-syncing";
  } else if (state.qiniuRequestError) {
    qiniuTarget = "is-error";
  } else if (state.qiniuEnvelope) {
    if (state.qiniuEnvelope.status === "ok" && !state.qiniuEnvelope.stale) {
      const statusExpired =
        qiniuStatus &&
        qiniuStatus.loggedIn !== true &&
        (qiniuStatus.loginState === "expired" ||
          Boolean(qiniuStatus.error) ||
          Boolean(qiniuStatus.lastError));
      qiniuTarget = statusExpired ? "is-warn" : "is-ok";
    } else if (
      state.qiniuEnvelope.status === "ok" ||
      state.qiniuEnvelope.status === "not_configured"
    ) {
      qiniuTarget = "is-warn";
    } else {
      qiniuTarget = "is-error";
    }
  }
  setSingleStatusClass(elements.tabStatusQiniu, qiniuTarget);

  const arkStatus = state.arkStatus;
  const arkLoginActive =
    arkStatus?.loginActive === true ||
    arkStatus?.loginState === "starting" ||
    arkStatus?.loginState === "waiting_login";
  let arkTarget = "";
  if (
    state.arkBusy ||
    state.arkAction === "sync" ||
    state.arkAction === "login" ||
    arkLoginActive
  ) {
    arkTarget = "is-syncing";
  } else if (state.arkRequestError) {
    arkTarget = "is-error";
  } else if (state.arkEnvelope) {
    if (state.arkEnvelope.status === "ok" && !state.arkEnvelope.stale) {
      const statusExpired =
        arkStatus &&
        arkStatus.loggedIn !== true &&
        (arkStatus.loginState === "expired" ||
          Boolean(arkStatus.error) ||
          Boolean(arkStatus.lastError));
      arkTarget = statusExpired ? "is-warn" : "is-ok";
    } else if (
      state.arkEnvelope.status === "ok" ||
      state.arkEnvelope.status === "not_configured"
    ) {
      arkTarget = "is-warn";
    } else {
      arkTarget = "is-error";
    }
  }
  setSingleStatusClass(elements.tabStatusArk, arkTarget);
}

function applyPlatformUi() {
  for (const tab of document.querySelectorAll("[data-platform-tab]")) {
    const isActive = tab.getAttribute("data-platform-tab") === state.activePlatform;
    tab.classList.toggle("is-active", isActive);
    tab.setAttribute("aria-selected", isActive ? "true" : "false");
    tab.tabIndex = isActive ? 0 : -1;
  }
  for (const panel of document.querySelectorAll("[data-platform-panel]")) {
    const isActive = panel.getAttribute("data-platform-panel") === state.activePlatform;
    panel.hidden = !isActive;
    panel.classList.toggle("is-active", isActive);
  }
  updateHeaderLoadingUi();
  updateLastChecked();
}

function switchPlatform(platform) {
  const next = normalizePlatform(platform);
  if (next === state.activePlatform) {
    return;
  }
  state.activePlatform = next;
  try {
    window.localStorage.setItem(PLATFORM_STORAGE_KEY, next);
  } catch {
    // Private mode / disabled storage: tab switching still works in memory.
  }
  applyPlatformUi();
}

function updateHeaderLoadingUi() {
  const busy =
    state.activePlatform === "deepseek"
      ? state.deepseekBusy || Boolean(state.deepseekAction)
      : state.activePlatform === "trae"
        ? state.traeBusy || state.traeAction === "sync"
        : state.activePlatform === "qoder"
          ? state.qoderBusy || state.qoderAction === "sync"
          : state.activePlatform === "doubao-work"
          ? state.doubaoBusy || state.doubaoAction === "sync"
          : state.activePlatform === "loomy"
            ? state.loomyBusy || state.loomyAction === "sync"
            : state.activePlatform === "antdigital"
              ? state.antdigitalBusy || Boolean(state.antdigitalAction)
              : state.activePlatform === "qiniu"
                ? state.qiniuBusy || Boolean(state.qiniuAction)
                : state.activePlatform === "ark"
                  ? state.arkBusy || Boolean(state.arkAction)
                  : state.workbuddyBusy || Boolean(state.workbuddyAction);
  elements.refreshButton.disabled = busy;
  elements.refreshButton.classList.toggle("is-loading", busy);
  elements.refreshLabel.textContent = busy ? "同步中…" : "刷新额度";
}

function setLoadingUi(loading) {
  updateHeaderLoadingUi();
  if (loading && state.activePlatform === "workbuddy") {
    elements.lastChecked.textContent = "正在同步 WorkBuddy 额度…";
  }
}

let lastLoadFinishedAt = 0;

async function load(force = false, mode = "auto") {
  if (state.loading) {
    return;
  }

  const currentSource = state.envelope?.snapshot?.bucket?.source;
  const usePlaywright =
    mode === "playwright" ||
    (force &&
      state.playwright?.loggedIn === true &&
      (!currentSource || currentSource === "playwright"));
  const requestUrl = usePlaywright
    ? "/api/workbuddy/playwright/sync"
    : force
      ? "/api/quota/refresh"
      : "/api/quota";
  const requestMethod = usePlaywright || force ? "POST" : "GET";
  const showBusy = force || mode === "playwright" || !state.envelope;

  state.loading = true;
  state.workbuddyBusy = showBusy;
  setLoadingUi(showBusy);
  updatePlatformTabStatus();

  if (!state.envelope) {
    setHtmlIfChanged(elements.dashboard, renderLoading());
  }

  try {
    const response = await fetch(requestUrl, {
      method: requestMethod,
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || !payload || typeof payload.status !== "string") {
      const message =
        payload?.error && typeof payload.error.message === "string"
          ? payload.error.message
          : `额度接口响应异常（HTTP ${response.status}）。请确认通过 http://127.0.0.1:3000 打开页面，而不是静态文件预览。`;
      throw new Error(message);
    }

    state.envelope = payload;
    state.requestError = null;
    if (force || mode === "playwright") {
      state.showAllBatches = false;
    }
  } catch (error) {
    const isNetworkError =
      error instanceof TypeError ||
      (error instanceof Error &&
        /Failed to fetch|NetworkError|Load failed|fetch resource/i.test(error.message));
    state.requestError = isNetworkError
      ? "无法连接 QuotaRadar 本地服务，请确认服务已启动，并通过 http://127.0.0.1:3000 打开本页面。"
      : error instanceof Error
        ? error.message
        : "无法连接 QuotaRadar 服务";
  } finally {
    state.loading = false;
    state.workbuddyBusy = false;
    lastLoadFinishedAt = Date.now();
    setLoadingUi(false);
    render();
    if (usePlaywright) {
      void refreshPlaywrightStatus();
    }
  }
}

const DEEPSEEK_USAGE_URL = "https://platform.deepseek.com/usage";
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
  return amount === null ? "—" : `${currencySymbol(currency)}${moneyFormatter.format(amount)}`;
}

function renderDeepSeekSetupPanel(message, tone = "key") {
  const isAuth = tone === "auth";
  const icon = isAuth ? ICONS.shield : ICONS.key;
  const iconClass = isAuth ? "state-icon state-icon--warm" : "state-icon ds-state-icon";
  const title = isAuth ? "DeepSeek API Key 无效或已失效" : "接入 DeepSeek 官方余额 API";
  const description = isAuth
    ? `${escapeHtml(message || "DeepSeek API Key 无效或无权限。")} 请更新 API Key 后重新检测。`
    : `${escapeHtml(message || "尚未配置 DeepSeek API Key。")} 在 DeepSeek 开放平台创建 API Key 后写入本机，即可通过官方接口查询总余额、充值余额与赠金余额。详细用量和消费明细目前只在官方网页 platform.deepseek.com/usage 提供，官方 API 未开放该数据。`;

  return `<section class="panel state-panel ds-setup-panel" aria-label="配置 DeepSeek API Key">
    <div class="state-head">
      <span class="${iconClass}" aria-hidden="true">${icon}</span>
      <div>
        <h2 class="state-title">${title}</h2>
        <p class="state-desc">${description}</p>
      </div>
    </div>
    <ol class="steps">
      <li class="step">
        <span class="step-index">1</span>
        <div class="step-body"><p>登录 <a class="code-inline ds-inline-link" href="${DEEPSEEK_USAGE_URL}" target="_blank" rel="noopener noreferrer">platform.deepseek.com</a> → <strong>API Keys</strong> → 创建 API Key（通常以 <span class="code-inline">sk-</span> 开头）。</p></div>
      </li>
      <li class="step">
        <span class="step-index">2</span>
        <div class="step-body"><p>直接粘贴到下方输入框并点击「保存并检测」，后端会写入 <span class="code-inline">.secrets/deepseek.api_key</span>（权限 600）；也可以手动写入该文件或设置环境变量 <span class="code-inline">DEEPSEEK_API_KEY</span>。</p></div>
      </li>
      <li class="step">
        <span class="step-index">3</span>
        <div class="step-body"><p>保存后立即调用官方 <span class="code-inline">GET https://api.deepseek.com/user/balance</span> 检测；API Key 无效时会返回本页，重新粘贴即可。</p></div>
      </li>
    </ol>
    ${buildDeepSeekKeyForm()}
    <p class="state-note">${ICONS.info}<span>API Key 只保存在服务端本机，不会写入页面或日志。这里只展示账户余额；累计消费、Token 用量与分模型明细请前往 <a class="ds-inline-link" href="${DEEPSEEK_USAGE_URL}" target="_blank" rel="noopener noreferrer">DeepSeek 官方用量页面</a> 查看。</span></p>
    <div class="state-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="deepseek-refresh"${state.deepseekAction ? " disabled" : ""}>${ICONS.refresh}<span>重新检测</span></button>
    </div>
  </section>`;
}

function buildDeepSeekKeyForm() {
  const busy = state.deepseekAction !== null;
  return `<div class="cookie-form" aria-label="粘贴 DeepSeek API Key">
    <label class="cookie-form-label" for="deepseek-key-input">直接粘贴 API Key（后端会写入本机 .secrets/deepseek.api_key，不需要手动编辑）</label>
    <input id="deepseek-key-input" class="cookie-form-input" type="password" placeholder="sk-...（也支持 Authorization: Bearer sk-...）" spellcheck="false" autocomplete="off">
    <div class="pw-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="deepseek-save-key"${busy ? " disabled" : ""}>保存并检测</button>
      <button class="btn btn-secondary btn-sm" type="button" data-action="deepseek-clear-credential"${busy ? " disabled" : ""}>清除凭据</button>
    </div>
    ${state.deepseekFormError ? `<p class="cookie-form-error">${escapeHtml(state.deepseekFormError)}</p>` : ""}
    <p class="cookie-form-note">保存后立即调用官方余额接口检测。若设置了环境变量 DEEPSEEK_API_KEY，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。</p>
  </div>`;
}

function renderDeepSeekErrorPanel(message) {
  return `<section class="panel state-panel ds-setup-panel" aria-label="DeepSeek 余额查询失败">
    <div class="state-head">
      <span class="state-icon state-icon--danger" aria-hidden="true">${ICONS.alert}</span>
      <div>
        <h2 class="state-title">暂时无法获取 DeepSeek 余额</h2>
        <p class="state-desc">${escapeHtml(message || "请稍后重试。")}</p>
      </div>
    </div>
    <div class="state-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="deepseek-refresh">${ICONS.refresh}<span>重新获取</span></button>
    </div>
  </section>`;
}

function renderDeepSeekCard(snapshot, stale) {
  const balances = Array.isArray(snapshot.balances) ? snapshot.balances : [];
  const primaryCurrency = snapshot.primaryCurrency || snapshot.bucket?.unit || "CNY";
  const primary =
    balances.find((item) => item.currency === primaryCurrency) ??
    balances[0] ?? {
      currency: primaryCurrency,
      total: snapshot.bucket?.remaining ?? null,
      granted: 0,
      toppedUp: 0,
    };
  const otherBalances = balances.filter((item) => item.currency !== primaryCurrency);
  const isAvailable = snapshot.isAvailable !== false;
  const badges = [
    '<span class="badge badge--blue">官方 API</span>',
    '<span class="badge badge--violet">接口原值</span>',
  ];
  if (stale) {
    badges.push('<span class="badge badge--stale">上次成功数据</span>');
  }
  const platformName =
    typeof snapshot.providerLabel === "string" && snapshot.providerLabel.trim() !== ""
      ? snapshot.providerLabel
      : "DeepSeek 开放平台";
  const otherBalanceHtml =
    otherBalances.length > 0
      ? `<p class="ds-other">其他币种余额：${otherBalances
          .map(
            (item) =>
              `${escapeHtml(item.currency)} ${escapeHtml(formatMoney(item.total, item.currency))}`,
          )
          .join(" · ")}</p>`
      : "";

  return `<section class="panel quota-card ds-card${stale ? " is-stale" : ""}" aria-label="DeepSeek 余额">
    <div class="platform-head">
      <div class="platform-id">
        <span class="platform-logo ds-logo" aria-hidden="true">
          <svg viewBox="0 0 32 32" fill="none">
            <path d="M5 20.5c3.2-1.2 5.1-4 6.2-7.1 1.4 3.3 3.7 5.6 7.2 6.9 2.8 1 5.5.8 8.6-.4-1.2 4.2-4.6 7.1-9.4 7.6-5.4.6-10.2-1.9-12.6-7Z" fill="currentColor" opacity="0.92"/>
            <circle cx="21.6" cy="10.8" r="2" fill="currentColor"/>
            <path d="M9.2 10.4c2.3-.2 4.6.6 6.3 2.3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity="0.75"/>
          </svg>
        </span>
        <div>
          <div class="platform-title-row">
            <h2 class="platform-title">${escapeHtml(platformName)}</h2>
            <span class="platform-tag tag-ds">官方 API</span>
          </div>
          <p class="platform-sub">API 账户 · 余额（${escapeHtml(primaryCurrency)}）</p>
        </div>
      </div>
      <div class="platform-status">
        <span class="status-dot${stale ? " is-stale" : ""}" aria-hidden="true"></span>
        <span>${stale ? "上次同步" : "已同步"}</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtml(formatDateTime(snapshot.fetchedAt))}</span>
      </div>
    </div>

    <div class="metric-grid ds-metric-grid">
      <div class="balance-card">
        <div class="metric-label-row">
          <p class="metric-label">可用余额</p>
          <div class="badge-row">${badges.join("")}</div>
        </div>
        <div class="balance-line">
          <span class="balance-value${isAvailable ? "" : " is-low"}">${escapeHtml(formatMoney(primary.total, primaryCurrency))}</span>
        </div>
        <p class="balance-footnote">${isAvailable ? "账户余额可正常调用 DeepSeek API。" : "账户当前余额不足或不可用于 API 调用，请先充值。"} DeepSeek 按 Token 用量扣费，官方余额接口不返回累计消费。</p>
      </div>
      <aside class="insight-card" aria-label="DeepSeek 账户状态">
        <p class="insight-label">账户状态</p>
        <div class="insight-empty ds-insight-body">
          <strong>${isAvailable ? "可正常调用" : "余额不足"}</strong>
          <span>${escapeHtml(primaryCurrency)} 账户 · 数据来自官方 <span class="ds-endpoint">GET /user/balance</span></span>
        </div>
        <p class="expiry-reason">查询时间 ${escapeHtml(formatDateTime(snapshot.fetchedAt))}</p>
      </aside>
    </div>

    <section class="breakdown" aria-label="DeepSeek 余额构成">
      <div class="breakdown-grid">
        <div class="group-card">
          <div class="group-head">
            <span class="group-name"><span class="group-dot" aria-hidden="true"></span>充值余额</span>
            <span class="group-count">topped_up_balance</span>
          </div>
          <div class="group-value"><strong>${escapeHtml(formatMoney(primary.toppedUp, primaryCurrency))}</strong></div>
        </div>
        <div class="group-card">
          <div class="group-head">
            <span class="group-name"><span class="group-dot group-dot--paid" aria-hidden="true"></span>赠金余额</span>
            <span class="group-count">granted_balance</span>
          </div>
          <div class="group-value"><strong>${escapeHtml(formatMoney(primary.granted, primaryCurrency))}</strong></div>
        </div>
      </div>
    </section>

    ${otherBalanceHtml}

    <p class="source-note">${escapeHtml(snapshot.sourceNote || "")}。<a class="ds-usage-link" href="${DEEPSEEK_USAGE_URL}" target="_blank" rel="noopener noreferrer">在 DeepSeek 官方页面查看详细用量 ↗</a></p>
  </section>`;
}

function renderDeepSeek() {
  const root = elements.deepseekPanel;
  updatePlatformTabStatus();
  if (!root) {
    return;
  }

  const envelope = state.deepseekEnvelope;
  const banners = [];

  if (!envelope) {
    if (state.deepseekRequestError) {
      banners.push(
        renderBanner("danger", "无法连接 QuotaRadar 服务", state.deepseekRequestError),
      );
      setHtmlIfChanged(
        root,
        `<div class="banners">${banners.join("")}</div>${renderDeepSeekErrorPanel(state.deepseekRequestError)}`,
      );
    } else {
      setHtmlIfChanged(
        root,
        `<section class="panel loading-panel" aria-label="正在加载 DeepSeek 余额">
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-row" style="height: 120px"></div>
      </section>`,
      );
    }
    return;
  }

  const errorMessage = envelope.error?.message ?? "";
  const snapshot =
    envelope.snapshot && envelope.snapshot.provider === "deepseek"
      ? envelope.snapshot
      : null;

  if (state.deepseekRequestError) {
    banners.push(
      renderBanner(
        "danger",
        "DeepSeek 刷新失败",
        snapshot
          ? `${state.deepseekRequestError} 下面展示的是上次成功同步的数据。`
          : state.deepseekRequestError,
      ),
    );
  }

  let bodyHtml = "";
  if (envelope.status === "ok" && snapshot) {
    const stale = Boolean(envelope.stale);
    if (stale) {
      banners.push(
        renderBanner(
          "warning",
          "DeepSeek 余额数据已过期",
          `请点击右上角「刷新额度」重新查询官方余额接口；下面展示的是 ${formatDateTime(snapshot.fetchedAt)} 的数据。`,
        ),
      );
    }
    bodyHtml =
      renderDeepSeekCard(snapshot, stale) +
      renderCredentialActions(
        "deepseek-clear-credential",
        "已保存本机 DeepSeek API Key。清除后会删除 Key 文件并返回接入页，可粘贴新的 API Key。",
        Boolean(state.deepseekAction),
      );
  } else if (envelope.status === "not_configured") {
    bodyHtml = renderDeepSeekSetupPanel(errorMessage, "key");
  } else if (envelope.status === "auth_required") {
    bodyHtml = renderDeepSeekSetupPanel(errorMessage, "auth");
  } else if (envelope.status === "error" && snapshot) {
    banners.push(
      renderBanner(
        "warning",
        "DeepSeek 余额刷新失败，正在显示上次成功数据",
        `${errorMessage || "请稍后重试。"} 数据时间为 ${formatDateTime(snapshot.fetchedAt)}。`,
      ),
    );
    bodyHtml =
      renderDeepSeekCard(snapshot, true) +
      renderCredentialActions(
        "deepseek-clear-credential",
        "已保存本机 DeepSeek API Key。清除后会删除 Key 文件并返回接入页，可粘贴新的 API Key。",
        Boolean(state.deepseekAction),
      );
  } else {
    bodyHtml = renderDeepSeekErrorPanel(
      errorMessage || state.deepseekRequestError || "请稍后重试。",
    );
  }

  setHtmlIfChanged(
    root,
    `${
      banners.length > 0 ? `<div class="banners">${banners.join("")}</div>` : ""
    }${bodyHtml}`,
  );
}

async function loadDeepSeek(force = false) {
  if (state.deepseekLoading) {
    return;
  }

  const showBusy = force || !state.deepseekEnvelope;
  state.deepseekLoading = true;
  state.deepseekBusy = showBusy;
  updateHeaderLoadingUi();
  updatePlatformTabStatus();
  if (showBusy && state.activePlatform === "deepseek") {
    elements.lastChecked.textContent = "正在同步 DeepSeek 余额…";
  }

  try {
    const response = await fetch(force ? "/api/deepseek/refresh" : "/api/deepseek/quota", {
      method: force ? "POST" : "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || !payload || typeof payload.status !== "string") {
      const message =
        payload?.error && typeof payload.error.message === "string"
          ? payload.error.message
          : `DeepSeek 接口响应异常（HTTP ${response.status}）。`;
      throw new Error(message);
    }

    state.deepseekEnvelope = payload;
    state.deepseekRequestError = null;
  } catch (error) {
    const isNetworkError =
      error instanceof TypeError ||
      (error instanceof Error &&
        /Failed to fetch|NetworkError|Load failed|fetch resource/i.test(error.message));
    state.deepseekRequestError = isNetworkError
      ? "无法连接 QuotaRadar 本地服务，请确认服务已启动。"
      : error instanceof Error
        ? error.message
        : "DeepSeek 余额查询失败";
  } finally {
    state.deepseekLoading = false;
    state.deepseekBusy = false;
    updateHeaderLoadingUi();
    renderDeepSeek();
    updateLastChecked();
  }
}

async function saveDeepSeekKey() {
  if (state.deepseekAction || state.deepseekLoading) {
    return;
  }
  const input = document.getElementById("deepseek-key-input");
  const raw = input instanceof HTMLInputElement ? input.value : "";
  if (!raw.trim()) {
    state.deepseekFormError = "请先粘贴 DeepSeek API Key。";
    renderDeepSeek();
    return;
  }
  state.deepseekAction = "save-key";
  state.deepseekFormError = null;
  updateHeaderLoadingUi();
  renderDeepSeek();
  try {
    const response = await fetch("/api/deepseek/key", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: raw }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || payload.ok !== true) {
      const message =
        payload?.error?.message || `保存 DeepSeek API Key 失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.deepseekRequestError = null;
    state.deepseekFormError = null;
    if (payload.quota && typeof payload.quota.status === "string") {
      state.deepseekEnvelope = payload.quota;
    }
  } catch (error) {
    state.deepseekFormError =
      error instanceof Error ? error.message : "保存 DeepSeek API Key 失败。";
  } finally {
    state.deepseekAction = null;
    updateHeaderLoadingUi();
    renderDeepSeek();
    updateLastChecked();
  }
}

async function clearDeepSeekCredential() {
  if (state.deepseekAction || state.deepseekLoading) {
    return;
  }
  if (
    !window.confirm(
      "确定清除本机保存的 DeepSeek API Key 吗？清除后会删除 Key 文件并返回接入页，需要重新粘贴 API Key。",
    )
  ) {
    return;
  }
  state.deepseekAction = "clear";
  state.deepseekFormError = null;
  updateHeaderLoadingUi();
  renderDeepSeek();
  try {
    const response = await fetch("/api/deepseek/key", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || (payload && payload.ok === false)) {
      throw new Error(
        payload?.error?.message || `清除 DeepSeek 凭据失败（HTTP ${response.status}）。`,
      );
    }
    state.deepseekRequestError = null;
    state.deepseekFormError = null;
    state.deepseekEnvelope = notConfiguredEnvelope(
      "DEEPSEEK_NOT_CONFIGURED",
      "尚未配置 DeepSeek API Key。",
    );
  } catch (error) {
    state.deepseekRequestError =
      error instanceof Error ? error.message : "清除 DeepSeek 凭据失败。";
  } finally {
    state.deepseekAction = null;
    updateHeaderLoadingUi();
    renderDeepSeek();
    updateLastChecked();
  }
}

const ANTDIGITAL_USAGE_URL = "https://maas.antdigital.com/console/token-plan-agent";
const ANTDIGITAL_STATUS_LABELS = {
  ACTIVE: "生效中",
  PENDING: "待生效",
  EXHAUSTED: "已耗尽",
  EXPIRED: "已到期",
  STOPPED: "已停用",
};
const ANTDIGITAL_SOURCE_LABELS = {
  FREE_TRIAL: "免费试用",
  PURCHASE: "购买套餐",
  GIFT: "赠送",
};

function renderAntDigitalSetupPanel(message, tone = "setup") {
  const isAuth = tone === "auth";
  const icon = isAuth ? ICONS.shield : ICONS.key;
  const iconClass = isAuth
    ? "state-icon state-icon--warm"
    : "state-icon antdigital-state-icon";
  const title = isAuth ? "蚂蚁数科 MaaS 登录需要更新" : "接入蚂蚁数科 MaaS（Token Plan）";
  const description = isAuth
    ? `${escapeHtml(message || "蚂蚁数科 MaaS 登录态无效或已过期。")} 请重新扫码登录，或复制新的 Cookie 请求头粘贴到下方。`
    : `${escapeHtml(message || "尚未登录蚂蚁数科 MaaS。")} 蚂蚁数科 MaaS 的 Token Plan for Agent 页面没有公开的额度 API，QuotaRadar 支持支付宝扫码登录（后端 Playwright 持久化会话）或粘贴网页 Cookie 直连读取 Credits 余额、月度消耗与套餐包明细。`;

  return `<section class="panel state-panel antdigital-setup-panel" aria-label="配置蚂蚁数科 MaaS 登录">
    <div class="state-head">
      <span class="${iconClass}" aria-hidden="true">${icon}</span>
      <div>
        <h2 class="state-title">${title}</h2>
        <p class="state-desc">${description}</p>
      </div>
    </div>
    <ol class="steps">
      <li class="step">
        <span class="step-index">1</span>
        <div class="step-body"><p>点击下方「启动蚂蚁数科扫码登录」，后台会打开 <a class="code-inline ds-inline-link" href="${ANTDIGITAL_USAGE_URL}" target="_blank" rel="noopener noreferrer">maas.antdigital.com/console/token-plan-agent</a> 并跳转到数字科技统一登录页。</p></div>
      </li>
      <li class="step">
        <span class="step-index">2</span>
        <div class="step-body"><p>登录页默认提供<strong>支付宝快捷扫码登录</strong>：用支付宝 App 扫描看板中显示的二维码并在手机上确认；无头模式只显示扫码二维码，如需切换账密 / 手机号登录，请设置 <span class="code-inline">PLAYWRIGHT_HEADLESS=false</span> 打开可见浏览器窗口操作。</p></div>
      </li>
      <li class="step">
        <span class="step-index">3</span>
        <div class="step-body"><p>登录成功后自动采集 Credits 余额、月度消耗与套餐包明细，并按间隔自动更新；登录态保存在本机 <span class="code-inline">.secrets/antdigital-profile</span>，之后也可以点击「立即采集」。</p></div>
      </li>
      <li class="step">
        <span class="step-index">4</span>
        <div class="step-body"><p>备用 Cookie 直连：在自己的浏览器登录后，打开开发者工具 <strong>Network</strong>，从任一发往 <span class="code-inline">maas.antdigital.com</span> 的接口请求（如 <span class="code-inline">/onexapi/common/spi/userInfo</span> 或 <span class="code-inline">/api/v1/tenants/.../credit/plan/overview</span>）的 Request Headers 复制完整 <strong>Cookie</strong>，粘贴到下方输入框点击「保存并采集」。Cookie 无效或过期时会返回本页，点击「清除凭据」可删除本机 Cookie 与浏览器会话后重新登录或粘贴。</p></div>
      </li>
    </ol>
    ${buildCookieForm(
      "antdigital",
      "粘贴 maas.antdigital.com 请求头里的完整 Cookie（可带 Cookie: 前缀，或每行一对 key=value）",
      "保存后后端会先清理旧 Playwright 会话，再写入 .secrets/antdigital.cookie（权限 600）并立即调用 userInfo、credit/plan/overview 与 credit/plan/packages 接口采集一次；Cookie 无效时会回到本页。若设置了环境变量 ANTDIGITAL_COOKIE，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
      state.antdigitalFormError,
    )}
    <p class="state-note">${ICONS.info}<span>登录态只保存在本机 <span class="code-inline">.secrets/antdigital-profile</span> 或 <span class="code-inline">.secrets/antdigital.cookie</span>，不会上传 Cookie。蚂蚁数科 MaaS 额度接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；套餐与用量以 <a class="ds-inline-link" href="${ANTDIGITAL_USAGE_URL}" target="_blank" rel="noopener noreferrer">蚂蚁数科 MaaS 官方 Token Plan 页面</a> 为准。</span></p>
    <div class="state-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="antdigital-login"${state.antdigitalAction ? " disabled" : ""}>${ICONS.refresh}<span>${isAuth ? "重新扫码登录" : "启动蚂蚁数科扫码登录"}</span></button>
      <button class="btn btn-secondary btn-sm" type="button" data-action="antdigital-refresh"${state.antdigitalAction ? " disabled" : ""}>${ICONS.refresh}<span>重新检测</span></button>
    </div>
  </section>`;
}

function buildAntDigitalWaitingBody(status) {
  const starting =
    state.antdigitalAction === "login" || status.loginState === "starting";
  const hasShot =
    status.hasScreenshot === true &&
    status.screenshotVersion !== null &&
    status.screenshotVersion !== undefined;

  if (starting && !hasShot) {
    return `<div class="pw-loading-block">
      <span class="pw-spinner pw-spinner--lg" aria-hidden="true"></span>
      <div>
        <strong>正在启动浏览器并加载蚂蚁数科 MaaS 登录页…</strong>
        <p>首次加载登录页并生成支付宝二维码可能需要十几秒，请稍候。</p>
      </div>
    </div>`;
  }

  const disabledAttr = state.antdigitalAction ? " disabled" : "";
  const message =
    status.message || "请在登录页使用支付宝扫描二维码完成登录。";
  const shotBlock = hasShot
    ? `<div class="pw-qr-card">
        <img class="pw-qr-image antdigital-qr-image" src="/api/antdigital/playwright/login/screenshot?v=${encodeURIComponent(String(status.screenshotVersion))}" alt="蚂蚁数科 MaaS 支付宝登录二维码" width="270" height="270" />
        <span class="pw-qr-caption">${status.headless ? "支付宝扫码登录二维码" : "登录页截图 · 有头模式请直接在浏览器窗口登录"}</span>
      </div>`
    : "";

  return `<div class="pw-qr-layout${hasShot ? "" : " pw-qr-layout--empty"}">
    ${shotBlock}
    <div class="pw-qr-info">
      <h3 class="pw-subtitle">${starting ? "正在准备登录二维码…" : "使用支付宝扫码登录蚂蚁数科 MaaS"}</h3>
      <p class="pw-text">${escapeHtml(message)}</p>
      <ul class="pw-tips">
        <li>打开支付宝 App 扫描二维码，并在手机上确认登录；登录成功后会自动跳回蚂蚁数科 MaaS 控制台</li>
        <li>无头模式只展示扫码二维码；如二维码无法扫描、需要切换账密 / 手机号登录，请设置 <span class="code-inline">PLAYWRIGHT_HEADLESS=false</span> 打开可见浏览器窗口，或点击「刷新登录页」重新加载</li>
        <li>登录成功后会自动采集 Credits 余额、月度消耗与套餐包明细并刷新看板；登录态保存在本机浏览器配置目录</li>
      </ul>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="antdigital-refresh-qr"${disabledAttr}>刷新登录页</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="antdigital-cancel-login"${disabledAttr}>取消登录</button>
      </div>
    </div>
  </div>`;
}

function buildAntDigitalActionPanel(status) {
  if (!status) {
    return "";
  }
  const loggedIn = status.loggedIn === true;

  if (!loggedIn) {
    const hasError =
      status.error ||
      status.lastError ||
      status.loginState === "error" ||
      status.loginState === "expired";
    if (!hasError) {
      return "";
    }
    const errorText =
      status.error || status.lastError || "蚂蚁数科 MaaS 登录态已失效，请重新登录。";
    return `<section class="panel pw-panel trae-pw-panel trae-action-panel" aria-label="蚂蚁数科 MaaS 登录状态">
      <div class="pw-head">
        <div class="pw-id">
          <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <div class="pw-title-row"><h2 class="pw-title">蚂蚁数科浏览器采集</h2>${pwBadge("warn", "需要登录")}</div>
            <p class="pw-desc">登录态已失效或需要更新，重新扫码登录或粘贴新的 Cookie 后会自动采集最新 Credits 用量。</p>
          </div>
        </div>
      </div>
      <div class="pw-state-layout">
        <div class="pw-state-info">
          <p class="pw-state-title">等待重新登录</p>
          <p class="pw-error">${escapeHtml(errorText)}</p>
        </div>
        <div class="pw-actions">
          <button class="btn btn-primary btn-sm" type="button" data-action="antdigital-login"${state.antdigitalAction ? " disabled" : ""}>重新扫码登录</button>
        </div>
      </div>
    </section>`;
  }

  const pollSeconds = Number.isFinite(status.pollSeconds) ? status.pollSeconds : 0;
  const pollLabel = pollSeconds > 0 ? `每 ${pollSeconds} 秒自动采集` : "自动采集已关闭";
  const busy =
    state.antdigitalAction !== null || status.syncing === true || state.antdigitalLoading;
  const errorText = status.lastError || status.error || "";
  const lastSyncText = status.lastSyncAt
    ? `上次采集：${formatDateTime(status.lastSyncAt)}`
    : "尚未记录采集时间";

  return `<section class="panel pw-panel trae-pw-panel trae-action-panel" aria-label="蚂蚁数科浏览器采集状态">
    <div class="pw-head">
      <div class="pw-id">
        <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
        <div>
          <div class="pw-title-row">
            <h2 class="pw-title">蚂蚁数科浏览器采集</h2>
            ${pwBadge(status.lastError ? "warn" : "ok", status.lastError ? "已登录 · 采集异常" : busy ? "正在采集" : "已登录")}
          </div>
          <p class="pw-desc">登录态保存在本机 <span class="code-inline">.secrets/antdigital-profile</span>（${status.headless ? "无头模式" : "有头模式"}）或 <span class="code-inline">.secrets/antdigital.cookie</span>，不会上传 Cookie。</p>
        </div>
      </div>
      <span class="pw-poll">${escapeHtml(pollLabel)} · ${status.headless ? "无头模式" : "有头模式"}</span>
    </div>
    <div class="pw-state-layout">
      <div class="pw-state-info">
        <p class="pw-state-title">已登录蚂蚁数科 MaaS</p>
        <p class="pw-text">${escapeHtml(lastSyncText)} · ${
          pollSeconds > 0
            ? `后台每 ${pollSeconds} 秒自动采集一次`
            : "自动采集已关闭，可点击「立即采集」手动获取"
        }。</p>
        ${errorText ? `<p class="pw-error">${escapeHtml(errorText)}</p>` : ""}
      </div>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="antdigital-sync"${busy ? " disabled" : ""}>${ICONS.refresh}<span>${busy ? "采集中…" : "立即采集"}</span></button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="antdigital-relogin"${state.antdigitalAction ? " disabled" : ""}>重新登录</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="antdigital-clear-cookie"${state.antdigitalAction ? " disabled" : ""}>清除凭据</button>
      </div>
    </div>
  </section>`;
}

function renderAntDigitalErrorPanel(message) {
  return `<section class="panel state-panel antdigital-setup-panel" aria-label="蚂蚁数科 MaaS 额度查询失败">
    <div class="state-head">
      <span class="state-icon state-icon--danger" aria-hidden="true">${ICONS.alert}</span>
      <div>
        <h2 class="state-title">暂时无法获取蚂蚁数科 MaaS 额度</h2>
        <p class="state-desc">${escapeHtml(message || "请稍后重试。")}</p>
      </div>
    </div>
    <div class="state-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="antdigital-refresh"${state.antdigitalAction ? " disabled" : ""}>${ICONS.refresh}<span>重新检测</span></button>
    </div>
  </section>`;
}

function formatAntDigitalDate(value) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim().replace(/-/g, "/");
  }
  return formatDateTime(value);
}

function renderAntDigitalPackageRow(pkg) {
  const status = typeof pkg.status === "string" ? pkg.status.toUpperCase() : "";
  const statusLabel = ANTDIGITAL_STATUS_LABELS[status] || status || "状态未知";
  const statusTone =
    status === "ACTIVE"
      ? "active"
      : status === "PENDING"
        ? "pending"
        : status === "EXHAUSTED"
          ? "exhausted"
          : "muted";
  const total = numberOrNull(pkg.total);
  const remaining = numberOrNull(pkg.remaining);
  const used =
    numberOrNull(pkg.used) ??
    (total !== null && remaining !== null ? Math.max(0, total - remaining) : null);
  const percent =
    total !== null && total > 0 && used !== null
      ? Math.min(100, Math.max(0, (used / total) * 100))
      : null;

  const sourceType = typeof pkg.sourceType === "string" ? pkg.sourceType.toUpperCase() : "";
  const sourceLabel =
    ANTDIGITAL_SOURCE_LABELS[sourceType] ||
    (typeof pkg.sourceType === "string" ? pkg.sourceType : null);
  const metaParts = [];
  if (typeof pkg.expiresAt === "string" && pkg.expiresAt.trim() !== "") {
    metaParts.push(`到期 ${formatAntDigitalDate(pkg.expiresAt)}`);
  } else if (numberOrNull(pkg.expireDays) !== null) {
    metaParts.push(`剩余 ${formatNumber(pkg.expireDays)} 天`);
  }
  if (typeof pkg.effectiveAt === "string" && pkg.effectiveAt.trim() !== "") {
    metaParts.push(`生效 ${formatAntDigitalDate(pkg.effectiveAt)}`);
  }
  if (sourceLabel) {
    metaParts.push(sourceLabel);
  }
  if (pkg.isCurrentDeducting === true) {
    metaParts.push("当前扣减");
  }
  if (
    typeof pkg.packageCode === "string" &&
    pkg.packageCode.trim() !== "" &&
    pkg.packageCode !== pkg.label
  ) {
    metaParts.push(pkg.packageCode);
  }

  const meterHtml =
    percent !== null
      ? `<div class="antdigital-pack-meter" aria-hidden="true"><span style="width:${percent.toFixed(2)}%"></span></div>`
      : "";
  const usageText = `已用 ${formatNumber(used)}${total !== null ? ` / 总额 ${formatNumber(total)}` : ""} Credits`;

  return `<div class="trae-pack-row antdigital-pack-row">
    <div class="trae-pack-info">
      <div class="antdigital-pack-title">
        <span class="trae-pack-name">${escapeHtml(pkg.label || "Token Plan 套餐")}</span>
        <span class="antdigital-status antdigital-status--${statusTone}">${escapeHtml(statusLabel)}</span>
      </div>
      <span class="trae-pack-meta">${escapeHtml(metaParts.length > 0 ? metaParts.join(" · ") : "未返回有效期与来源信息")}</span>
      ${meterHtml}
      <span class="trae-pack-meta">${escapeHtml(usageText)}</span>
    </div>
    <div class="trae-pack-amount">
      <strong>${escapeHtml(formatNumber(remaining))}</strong>
      <span>剩余 Credits</span>
    </div>
  </div>`;
}

function renderAntDigitalCard(snapshot, stale) {
  const bucket = snapshot.bucket ?? {};
  const total = numberOrNull(snapshot.totalCredit) ?? numberOrNull(bucket.limit);
  const remaining =
    numberOrNull(bucket.remaining) ?? numberOrNull(snapshot.totalRemainingCredit) ?? 0;
  const used =
    numberOrNull(snapshot.totalConsumedCredit) ?? numberOrNull(bucket.used);
  const monthly = numberOrNull(snapshot.monthlyConsumedCredit);
  const percent = computePercent(used, total);
  const isLow = percent !== null && percent >= 85;
  const packages = Array.isArray(snapshot.packages) ? snapshot.packages : [];
  const activeCount = numberOrNull(snapshot.activePackageCount) ?? 0;
  const accountName =
    typeof snapshot.account?.displayName === "string" &&
    snapshot.account.displayName.trim() !== ""
      ? snapshot.account.displayName.trim()
      : typeof snapshot.account?.tenantId === "string" && snapshot.account.tenantId.trim() !== ""
        ? snapshot.account.tenantId.trim()
        : "蚂蚁数科账号";
  const confidenceLabel = CONFIDENCE_LABELS[bucket.confidence] ?? "接口原值";

  const badges = [
    `<span class="badge badge--blue">${escapeHtml(SOURCE_LABELS[bucket.source] ?? "网页会话")}</span>`,
    `<span class="badge ${bucket.confidence === "exact" ? "badge--violet" : "badge--neutral"}">${escapeHtml(confidenceLabel)}</span>`,
  ];
  if (stale) {
    badges.push('<span class="badge badge--stale">上次成功数据</span>');
  }

  let meterHtml = "";
  if (percent !== null && total !== null && used !== null) {
    meterHtml = `<div class="meter" role="progressbar" aria-label="蚂蚁数科 Credits 使用进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${escapeHtml(percentText(percent))}"><span class="meter-fill${isLow ? " is-low" : ""}" style="width:${percent.toFixed(2)}%"></span></div>
      <div class="meter-legend"><span>已消耗 ${escapeHtml(formatNumber(used))} Credits</span><span>总额度 ${escapeHtml(formatNumber(total))} Credits · 已用 ${escapeHtml(percentText(percent))}%</span></div>`;
  }

  const splitHtml = `<div class="antdigital-split">
    <div><span>总额度</span><strong>${escapeHtml(formatNumber(total))}</strong></div>
    <div><span>累计已消耗</span><strong>${escapeHtml(formatNumber(used))}</strong></div>
    <div><span>本月已消耗</span><strong>${escapeHtml(formatNumber(monthly))}</strong></div>
  </div>`;

  const balanceFootnote =
    total !== null
      ? "可用 Credits 余额为所有生效套餐剩余额度之和；月度消耗按自然月汇总，套餐到期后剩余额度会失效。"
      : "蚂蚁数科 MaaS 暂未返回完整 Credits 数据，请以官方页面为准。";

  const nearestDays = numberOrNull(snapshot.nearestExpireDays);
  let nearestText = "暂无即将到期套餐";
  if (nearestDays !== null) {
    const nearestName = snapshot.nearestExpirePackageName || "生效套餐";
    nearestText =
      nearestDays <= 0
        ? `最近到期：${nearestName} · 今天到期`
        : `最近到期：${nearestName} · 剩余 ${numberFormatter.format(nearestDays)} 天`;
  }

  const insightHtml = `<p class="insight-label">生效中套餐</p>
    <div class="expiry-amount"><strong>${escapeHtml(formatNumber(activeCount))} 个</strong></div>
    <p class="expiry-reason">${escapeHtml(nearestText)}</p>
    <div class="countdown">${ICONS.calendar}<span>Token Plan for Agent · 共 ${packages.length} 个套餐包</span></div>`;

  const packListHtml =
    packages.length > 0
      ? `<div class="trae-pack-list">${packages.map(renderAntDigitalPackageRow).join("")}</div>`
      : `<p class="trae-pack-meta">当前账号没有返回可展示的 Token Plan 套餐包。</p>`;

  const warnings = Array.isArray(snapshot.warnings) ? snapshot.warnings : [];
  const warningsHtml = warnings.length
    ? `<div class="banners" style="margin-top: 14px">${warnings
        .map((warning) => renderBanner("warning", "数据提示", warning))
        .join("")}</div>`
    : "";

  return `<section class="panel quota-card trae-card antdigital-card${stale ? " is-stale" : ""}" aria-label="蚂蚁数科 MaaS Credits 用量">
    <div class="platform-head">
      <div class="platform-id">
        <span class="platform-logo antdigital-logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"><path d="M12 3.2 4.6 19.4h3.7l1.5-3.5h4.4l1.5 3.5h3.7L12 3.2Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10.8 12.6h2.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="19.2" cy="5.2" r="1.7" fill="currentColor"/></svg>
        </span>
        <div>
          <div class="platform-title-row">
            <h2 class="platform-title">蚂蚁数科 MaaS</h2>
            <span class="platform-tag">Token Plan</span>
            <span class="platform-tag tag-antdigital">${escapeHtml(accountName)}</span>
          </div>
          <p class="platform-sub">Token Plan for Agent · Credits 与套餐包</p>
        </div>
      </div>
      <div class="platform-status">
        <span class="status-dot${stale ? " is-stale" : ""}" aria-hidden="true"></span>
        <span>${stale ? "上次同步" : "已同步"}</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtml(formatDateTime(snapshot.fetchedAt))}</span>
      </div>
    </div>

    <div class="metric-grid">
      <div class="balance-card">
        <div class="metric-label-row">
          <p class="metric-label">可用 Credits 余额</p>
          <div class="badge-row">${badges.join("")}</div>
        </div>
        <div class="balance-line">
          <span class="balance-value${isLow ? " is-low" : ""}">${escapeHtml(formatNumber(remaining))}</span>
          <span class="balance-unit">Credits</span>
        </div>
        ${meterHtml}
        ${splitHtml}
        <p class="balance-footnote">${escapeHtml(balanceFootnote)}</p>
      </div>
      <aside class="insight-card" aria-label="蚂蚁数科 MaaS 套餐与到期">
        ${insightHtml}
      </aside>
    </div>

    <section class="breakdown" aria-label="蚂蚁数科 MaaS 套餐包明细">
      <div class="section-head">
        <div>
          <h3 class="section-title">套餐包明细</h3>
          <p class="section-sub">列出每个 Token Plan 套餐包的总量、已用与剩余 Credits，以及到期时间与来源。</p>
        </div>
        <span class="chip">${escapeHtml(String(packages.length))} 个套餐包</span>
      </div>
      ${packListHtml}
    </section>
    ${warningsHtml}

    <p class="source-note">${escapeHtml(snapshot.sourceNote || "")}。<a class="ds-usage-link" href="${ANTDIGITAL_USAGE_URL}" target="_blank" rel="noopener noreferrer">在蚂蚁数科 MaaS 官方页面查看套餐与用量 ↗</a></p>
  </section>`;
}

function renderAntDigital() {
  const root = elements.antdigitalPanel;
  updatePlatformTabStatus();
  if (!root) {
    return;
  }

  const envelope = state.antdigitalEnvelope;
  const status = state.antdigitalStatus;
  const banners = [];

  const loginWaiting = Boolean(
    status &&
      (status.loginActive === true ||
        status.loginState === "starting" ||
        status.loginState === "waiting_login"),
  );
  if (loginWaiting) {
    setHtmlIfChanged(
      root,
      `<section class="panel pw-panel antdigital-pw-panel" aria-label="蚂蚁数科 MaaS 扫码登录">
        <div class="pw-head">
          <div class="pw-id">
            <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
            <div>
              <div class="pw-title-row">
                <h2 class="pw-title">蚂蚁数科 MaaS 扫码登录</h2>
                ${pwBadge("info", status.loginState === "starting" ? "正在启动" : "等待扫码")}
              </div>
              <p class="pw-desc">正在使用后端 Playwright 加载 <span class="code-inline">maas.antdigital.com/console/token-plan-agent</span>，登录态只会保存在本机 <span class="code-inline">.secrets/antdigital-profile</span>。</p>
            </div>
          </div>
          <span class="pw-poll">${status.headless ? "无头模式" : "有头模式"}</span>
        </div>
        ${buildAntDigitalWaitingBody(status)}
      </section>`,
    );
    return;
  }

  const actionPanelHtml = () => buildAntDigitalActionPanel(status);
  const credentialBarHtml = renderCredentialActions(
    "antdigital-clear-cookie",
    "已保存本机蚂蚁数科 MaaS 凭据（Cookie 或浏览器会话）。清除后会删除 Cookie 文件、浏览器 Profile 与缓存并返回登录/接入页。",
    Boolean(state.antdigitalAction),
  );

  if (!envelope) {
    if (state.antdigitalRequestError) {
      banners.push(
        renderBanner("danger", "无法连接 QuotaRadar 服务", state.antdigitalRequestError),
      );
      setHtmlIfChanged(
        root,
        `<div class="banners">${banners.join("")}</div>${renderAntDigitalErrorPanel(state.antdigitalRequestError)}${actionPanelHtml() || credentialBarHtml}`,
      );
    } else {
      setHtmlIfChanged(
        root,
        `<section class="panel loading-panel" aria-label="正在加载蚂蚁数科 MaaS 额度">
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-row" style="height: 120px"></div>
      </section>`,
      );
    }
    return;
  }

  const errorMessage = envelope.error?.message ?? "";
  const snapshot =
    envelope.snapshot && envelope.snapshot.provider === "antdigital"
      ? envelope.snapshot
      : null;

  if (state.antdigitalRequestError) {
    banners.push(
      renderBanner(
        "danger",
        "蚂蚁数科 MaaS 刷新失败",
        snapshot
          ? `${state.antdigitalRequestError} 下面展示的是上次成功同步的数据。`
          : state.antdigitalRequestError,
      ),
    );
  }

  let bodyHtml = "";
  if (envelope.status === "ok" && snapshot) {
    const stale = Boolean(envelope.stale);
    const statusInvalid =
      status &&
      status.loggedIn !== true &&
      (status.loginState === "expired" ||
        Boolean(status.error) ||
        Boolean(status.lastError));
    if (stale) {
      banners.push(
        renderBanner(
          "warning",
          "蚂蚁数科 MaaS 额度数据已过期",
          `请点击右上角「刷新额度」重新查询网页额度接口；下面展示的是 ${formatDateTime(snapshot.fetchedAt)} 的数据。`,
        ),
      );
    }
    if (statusInvalid) {
      banners.push(
        renderBanner(
          "warning",
          "蚂蚁数科 MaaS 登录态需要更新",
          `${status.error || status.lastError || "登录态已失效或过期。"} 请重新扫码登录，或粘贴新的 Cookie。`,
        ),
      );
    }
    bodyHtml =
      renderAntDigitalCard(snapshot, stale) +
      (statusInvalid
        ? renderAntDigitalSetupPanel(
            status.error || status.lastError || "登录态已失效或过期。",
            "auth",
          ) + actionPanelHtml()
        : actionPanelHtml() || credentialBarHtml);
  } else if (envelope.status === "not_configured") {
    if (status && status.loggedIn === true) {
      bodyHtml = `<section class="panel state-panel antdigital-setup-panel" aria-label="蚂蚁数科 MaaS 已登录">
        <div class="state-head">
          <span class="state-icon antdigital-state-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <h2 class="state-title">已登录蚂蚁数科 MaaS</h2>
            <p class="state-desc">${escapeHtml(errorMessage || "浏览器会话已登录，正在等待首次采集。")} 点击「立即采集」获取最新 Credits 余额、月度消耗与套餐包明细。</p>
          </div>
        </div>
      </section>${actionPanelHtml()}`;
    } else {
      const collectorAuth =
        status &&
        status.loggedIn !== true &&
        (status.loginState === "expired" ||
          status.loginState === "error" ||
          Boolean(status.error) ||
          Boolean(status.lastError));
      bodyHtml =
        renderAntDigitalSetupPanel(
          collectorAuth
            ? status.error || status.lastError || errorMessage
            : errorMessage,
          collectorAuth ? "auth" : "setup",
        ) + actionPanelHtml();
    }
  } else if (envelope.status === "auth_required") {
    bodyHtml =
      renderAntDigitalSetupPanel(errorMessage, "auth") + actionPanelHtml();
  } else if (envelope.status === "error" && snapshot) {
    banners.push(
      renderBanner(
        "warning",
        "蚂蚁数科 MaaS 额度刷新失败，正在显示上次成功数据",
        `${errorMessage || "请稍后重试。"} 数据时间为 ${formatDateTime(snapshot.fetchedAt)}。`,
      ),
    );
    bodyHtml =
      renderAntDigitalCard(snapshot, true) +
      (actionPanelHtml() || credentialBarHtml);
  } else {
    const collectorAuth =
      status &&
      status.loggedIn !== true &&
      (status.loginState === "expired" ||
        Boolean(status.error) ||
        Boolean(status.lastError));
    if (collectorAuth) {
      bodyHtml =
        renderAntDigitalSetupPanel(
          errorMessage || status.error || status.lastError || "登录态已失效。",
          "auth",
        ) + actionPanelHtml();
    } else {
      if (!state.antdigitalRequestError) {
        banners.push(
          renderBanner(
            "danger",
            "蚂蚁数科 MaaS 查询失败",
            errorMessage || "请稍后重试。",
          ),
        );
      }
      bodyHtml =
        renderAntDigitalErrorPanel(
          errorMessage || state.antdigitalRequestError || "请稍后重试。",
        ) +
        (actionPanelHtml() || credentialBarHtml);
    }
  }

  setHtmlIfChanged(
    root,
    `${
      banners.length > 0 ? `<div class="banners">${banners.join("")}</div>` : ""
    }${bodyHtml}`,
  );
}

async function loadAntDigital(force = false, mode = "auto") {
  if (state.antdigitalLoading) {
    return;
  }

  const useSync =
    mode === "sync" ||
    (force && state.antdigitalStatus?.loggedIn === true);
  const showBusy = useSync || force || !state.antdigitalEnvelope;
  state.antdigitalLoading = true;
  state.antdigitalBusy = showBusy;
  updateHeaderLoadingUi();
  updatePlatformTabStatus();
  if (showBusy && state.activePlatform === "antdigital") {
    elements.lastChecked.textContent = "正在同步蚂蚁数科 Credits…";
  }

  try {
    const response = await fetch(
      useSync ? "/api/antdigital/playwright/sync" : force ? "/api/antdigital/refresh" : "/api/antdigital/quota",
      {
        method: useSync || force ? "POST" : "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || !payload || typeof payload.status !== "string") {
      const message =
        payload?.error && typeof payload.error.message === "string"
          ? payload.error.message
          : `蚂蚁数科 MaaS 接口响应异常（HTTP ${response.status}）。`;
      throw new Error(message);
    }

    state.antdigitalEnvelope = payload;
    state.antdigitalRequestError = null;
  } catch (error) {
    const isNetworkError =
      error instanceof TypeError ||
      (error instanceof Error &&
        /Failed to fetch|NetworkError|Load failed|fetch resource/i.test(error.message));
    state.antdigitalRequestError = isNetworkError
      ? "无法连接 QuotaRadar 本地服务，请确认服务已启动。"
      : error instanceof Error
        ? error.message
        : "蚂蚁数科 MaaS 额度查询失败";
  } finally {
    state.antdigitalLoading = false;
    state.antdigitalBusy = false;
    updateHeaderLoadingUi();
    renderAntDigital();
    updateLastChecked();
    if (useSync) {
      void refreshAntDigitalStatus();
    }
  }
}

async function saveAntDigitalCookie() {
  if (state.antdigitalAction || state.antdigitalLoading) {
    return;
  }
  const input = document.getElementById("antdigital-cookie-input");
  const raw = input instanceof HTMLTextAreaElement ? input.value : "";
  if (!raw.trim()) {
    state.antdigitalFormError = "请先粘贴蚂蚁数科 MaaS 的完整 Cookie 请求头。";
    renderAntDigital();
    return;
  }
  state.antdigitalAction = "save";
  state.antdigitalFormError = null;
  updateHeaderLoadingUi();
  renderAntDigital();
  try {
    const response = await fetch("/api/antdigital/cookie", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ cookie: raw }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || payload.ok !== true) {
      const message =
        payload?.error?.message || `保存蚂蚁数科 MaaS Cookie 失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.antdigitalRequestError = null;
    state.antdigitalFormError = null;
    if (payload.quota && typeof payload.quota.status === "string") {
      state.antdigitalEnvelope = payload.quota;
    }
  } catch (error) {
    state.antdigitalFormError =
      error instanceof Error ? error.message : "保存蚂蚁数科 MaaS Cookie 失败。";
  } finally {
    state.antdigitalAction = null;
    updateHeaderLoadingUi();
    renderAntDigital();
    updateLastChecked();
    void refreshAntDigitalStatus();
  }
}

async function clearAntDigitalCookie() {
  if (state.antdigitalAction || state.antdigitalLoading) {
    return;
  }
  if (
    !window.confirm(
      "确定清除本机保存的蚂蚁数科 MaaS 凭据吗？清除后会删除 Cookie 文件、浏览器 Profile 与缓存并返回登录/接入页，需要重新登录或粘贴 Cookie。",
    )
  ) {
    return;
  }
  state.antdigitalAction = "clear";
  state.antdigitalFormError = null;
  updateHeaderLoadingUi();
  renderAntDigital();
  try {
    const response = await fetch("/api/antdigital/cookie", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || (payload && payload.ok === false)) {
      throw new Error(
        payload?.error?.message || `清除蚂蚁数科 MaaS 凭据失败（HTTP ${response.status}）。`,
      );
    }
    state.antdigitalRequestError = null;
    state.antdigitalFormError = null;
    state.antdigitalStatus = {
      loggedIn: false,
      loginState: "idle",
      loginActive: false,
      syncing: false,
      headless: state.antdigitalStatus?.headless !== false,
      pollSeconds: state.antdigitalStatus?.pollSeconds ?? 0,
      hasScreenshot: false,
      screenshotVersion: null,
      message: null,
      error: null,
      lastError: null,
      lastSyncAt: null,
    };
    state.antdigitalEnvelope = notConfiguredEnvelope(
      "ANTDIGITAL_NOT_CONFIGURED",
      "尚未登录蚂蚁数科 MaaS。",
    );
  } catch (error) {
    state.antdigitalRequestError =
      error instanceof Error ? error.message : "清除蚂蚁数科 MaaS 凭据失败。";
  } finally {
    state.antdigitalAction = null;
    updateHeaderLoadingUi();
    renderAntDigital();
    updateLastChecked();
    void refreshAntDigitalStatus();
  }
}

let antdigitalStatusPollTimer = null;

function scheduleAntDigitalStatusPoll() {
  if (antdigitalStatusPollTimer) {
    window.clearTimeout(antdigitalStatusPollTimer);
    antdigitalStatusPollTimer = null;
  }
  const status = state.antdigitalStatus;
  const fast =
    state.activePlatform === "antdigital" &&
    (state.antdigitalAction !== null ||
      status === null ||
      status.loginActive === true ||
      status.syncing === true ||
      status.loginState === "starting" ||
      status.loginState === "waiting_login");
  antdigitalStatusPollTimer = window.setTimeout(() => {
    antdigitalStatusPollTimer = null;
    void refreshAntDigitalStatus();
  }, fast ? 2000 : 15000);
}

function setAntDigitalLocalError(message) {
  const previous = state.antdigitalStatus || {
    loggedIn: false,
    loginState: "idle",
    loginActive: false,
    syncing: false,
    headless: true,
    pollSeconds: 0,
    hasScreenshot: false,
    screenshotVersion: null,
  };
  state.antdigitalStatus = {
    ...previous,
    loginActive: false,
    syncing: false,
    loginState: previous.loggedIn ? "authenticated" : "error",
    error: message,
    lastError: message,
  };
}

async function refreshAntDigitalStatus() {
  if (state.antdigitalStatusRefreshing) {
    return;
  }
  state.antdigitalStatusRefreshing = true;
  try {
    const response = await fetch("/api/antdigital/playwright/status", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (response.status === 404) {
      state.antdigitalUnavailable = true;
      renderAntDigital();
      return;
    }
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || typeof payload.loggedIn !== "boolean") {
      state.antdigitalUnavailable = true;
      renderAntDigital();
      return;
    }
    state.antdigitalUnavailable = false;
    const previous = state.antdigitalStatus;
    state.antdigitalStatus = payload;
    renderAntDigital();

    const justLoggedIn =
      previous !== null &&
      previous !== undefined &&
      previous.loggedIn !== true &&
      payload.loggedIn === true;
    const becameExpired =
      payload.loggedIn !== true &&
      (payload.loginState === "expired" || payload.loginState === "error") &&
      (previous === null ||
        previous === undefined ||
        previous.loggedIn === true ||
        previous.loginState !== payload.loginState);
    if (justLoggedIn && !state.antdigitalLoading) {
      void loadAntDigital(false);
    } else if (becameExpired && !state.antdigitalLoading) {
      void loadAntDigital(false);
    } else if (
      payload.loggedIn === true &&
      state.antdigitalEnvelope?.status === "not_configured" &&
      !state.antdigitalLoading
    ) {
      void loadAntDigital(false);
    }
  } catch {
    state.antdigitalUnavailable = true;
  } finally {
    state.antdigitalStatusRefreshing = false;
    scheduleAntDigitalStatusPoll();
  }
}

async function startAntDigitalLogin(reset = false) {
  if (state.antdigitalAction || state.antdigitalLoading) {
    return;
  }
  state.antdigitalAction = "login";
  state.antdigitalFormError = null;
  state.antdigitalRequestError = null;
  updateHeaderLoadingUi();
  renderAntDigital();
  try {
    const response = await fetch("/api/antdigital/playwright/login/start", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ reset }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || typeof payload.loggedIn !== "boolean") {
      const message =
        payload?.error?.message ||
        `启动蚂蚁数科 MaaS 扫码登录失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.antdigitalStatus = payload;
    state.antdigitalUnavailable = false;
    if (payload.loggedIn === true && payload.loginActive !== true) {
      await loadAntDigital(false);
    }
  } catch (error) {
    setAntDigitalLocalError(
      error instanceof Error ? error.message : "启动蚂蚁数科 MaaS 扫码登录失败。",
    );
  } finally {
    state.antdigitalAction = null;
    updateHeaderLoadingUi();
    renderAntDigital();
    updateLastChecked();
    void refreshAntDigitalStatus();
  }
}

async function cancelAntDigitalLogin() {
  if (state.antdigitalAction) {
    return;
  }
  state.antdigitalAction = "cancel";
  updateHeaderLoadingUi();
  renderAntDigital();
  try {
    const response = await fetch("/api/antdigital/playwright/login/cancel", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (response.ok && payload && typeof payload.loggedIn === "boolean") {
      state.antdigitalStatus = payload;
    }
  } catch (error) {
    setAntDigitalLocalError(
      error instanceof Error ? error.message : "取消蚂蚁数科 MaaS 扫码登录失败。",
    );
  } finally {
    state.antdigitalAction = null;
    updateHeaderLoadingUi();
    renderAntDigital();
    updateLastChecked();
    void refreshAntDigitalStatus();
  }
}

async function runAntDigitalSync() {
  if (state.antdigitalAction || state.antdigitalLoading) {
    return;
  }
  state.antdigitalAction = "sync";
  updateHeaderLoadingUi();
  renderAntDigital();
  try {
    await loadAntDigital(false, "sync");
  } finally {
    state.antdigitalAction = null;
    updateHeaderLoadingUi();
    renderAntDigital();
    updateLastChecked();
    void refreshAntDigitalStatus();
  }
}

const QINIU_RESPACK_URL = "https://portal.qiniu.com/financial/orders/respack-mgr/all";
const QINIU_STATUS_LABELS = {
  UNUSED: "未开始",
  IN_USE: "使用中",
  EXHAUSTED: "已用完",
  EXPIRED: "已过期",
};
const QINIU_POLICY_LABELS = {
  CARRY_OVER_POLICY_BIND_TO_END: "按月分配可结转",
  CARRY_OVER_POLICY_NO_CARRY_OVER: "按月分配不可结转",
  CARRY_OVER_POLICY_NO_CARRY_OVER_TO_BIND_END: "一次性分配",
};

function qiniuPolicyLabel(policy) {
  if (typeof policy !== "string" || policy.trim() === "") {
    return null;
  }
  return QINIU_POLICY_LABELS[policy.trim()] || policy.trim();
}

function renderQiniuSetupPanel(message, tone = "setup") {
  const isAuth = tone === "auth";
  const icon = isAuth ? ICONS.shield : ICONS.key;
  const iconClass = isAuth
    ? "state-icon state-icon--warm"
    : "state-icon qiniu-state-icon";
  const title = isAuth ? "七牛云登录需要更新" : "接入七牛云（财务资源包）";
  const description = isAuth
    ? `${escapeHtml(message || "七牛云登录态无效或已过期。")} 请重新微信扫码登录，或复制新的 Cookie 请求头粘贴到下方。`
    : `${escapeHtml(message || "尚未登录七牛云。")} 七牛云控制台财务中心的资源包管理页面没有公开的余量 API，QuotaRadar 支持微信扫码登录（后端 Playwright 持久化会话）或粘贴控制台 Cookie 直连读取资源包清单、有效期与当月资源包用量。`;

  return `<section class="panel state-panel qiniu-setup-panel" aria-label="配置七牛云登录">
    <div class="state-head">
      <span class="${iconClass}" aria-hidden="true">${icon}</span>
      <div>
        <h2 class="state-title">${title}</h2>
        <p class="state-desc">${description}</p>
      </div>
    </div>
    <ol class="steps">
      <li class="step">
        <span class="step-index">1</span>
        <div class="step-body"><p>点击下方「启动七牛云扫码登录」，后台会打开 <a class="code-inline ds-inline-link" href="${QINIU_RESPACK_URL}" target="_blank" rel="noopener noreferrer">portal.qiniu.com/financial/orders/respack-mgr/all</a> 并跳转到七牛云 SSO 登录页。</p></div>
      </li>
      <li class="step">
        <span class="step-index">2</span>
        <div class="step-body"><p>登录页默认展示账号密码登录；无头模式会自动切换到<strong>微信登录</strong>并展示二维码，用微信扫一扫确认即可。如需使用账号密码 / 短信验证码登录，请设置 <span class="code-inline">PLAYWRIGHT_HEADLESS=false</span> 打开可见浏览器窗口操作。</p></div>
      </li>
      <li class="step">
        <span class="step-index">3</span>
        <div class="step-body"><p>登录成功后自动采集资源包余量、当月资源包用量与资源包明细，并按间隔自动更新；登录态保存在本机 <span class="code-inline">.secrets/qiniu-profile</span>，之后也可以点击「立即采集」。</p></div>
      </li>
      <li class="step">
        <span class="step-index">4</span>
        <div class="step-body"><p>备用 Cookie 直连：在自己的浏览器登录七牛云控制台并打开资源包页面，打开开发者工具 <strong>Network</strong>，从发往 <span class="code-inline">portal.qiniu.com</span> 的接口请求（如 <span class="code-inline">/api/proxy/finance/janus/api/proxy/respack/v1/respack/list</span> 或 <span class="code-inline">month-overview</span>）的 Request Headers 复制完整 <strong>Cookie</strong>，粘贴到下方输入框点击「保存并采集」。Cookie 无效或过期时会返回本页，点击「清除凭据」可删除本机 Cookie 与浏览器会话后重新登录或粘贴。</p></div>
      </li>
    </ol>
    ${buildCookieForm(
      "qiniu",
      "粘贴 portal.qiniu.com 请求头里的完整 Cookie（可带 Cookie: 前缀，或每行一对 key=value）",
      "保存后后端会先清理旧 Playwright 会话，再写入 .secrets/qiniu.cookie（权限 600）并立即调用资源包列表与当月用量接口采集一次；Cookie 无效时会回到本页。若设置了环境变量 QINIU_COOKIE，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
      state.qiniuFormError,
    )}
    <p class="state-note">${ICONS.info}<span>登录态只保存在本机 <span class="code-inline">.secrets/qiniu-profile</span> 或 <span class="code-inline">.secrets/qiniu.cookie</span>，不会上传 Cookie。七牛云财务资源包与当月用量接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；资源包与用量以 <a class="ds-inline-link" href="${QINIU_RESPACK_URL}" target="_blank" rel="noopener noreferrer">七牛云财务中心资源包页面</a> 为准。</span></p>
    <div class="state-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="qiniu-login"${state.qiniuAction ? " disabled" : ""}>${ICONS.refresh}<span>${isAuth ? "重新扫码登录" : "启动七牛云扫码登录"}</span></button>
      <button class="btn btn-secondary btn-sm" type="button" data-action="qiniu-refresh"${state.qiniuAction ? " disabled" : ""}>${ICONS.refresh}<span>重新检测</span></button>
    </div>
  </section>`;
}

function buildQiniuWaitingBody(status) {
  const starting =
    state.qiniuAction === "login" || status.loginState === "starting";
  const hasShot =
    status.hasScreenshot === true &&
    status.screenshotVersion !== null &&
    status.screenshotVersion !== undefined;

  if (starting && !hasShot) {
    return `<div class="pw-loading-block">
      <span class="pw-spinner pw-spinner--lg" aria-hidden="true"></span>
      <div>
        <strong>正在启动浏览器并加载七牛云登录页…</strong>
        <p>首次加载登录页并切换到微信登录二维码可能需要十几秒，请稍候。</p>
      </div>
    </div>`;
  }

  const disabledAttr = state.qiniuAction ? " disabled" : "";
  const message = status.message || "请使用微信扫描二维码完成登录。";
  const shotBlock = hasShot
    ? `<div class="pw-qr-card">
        <img class="pw-qr-image qiniu-qr-image" src="/api/qiniu/playwright/login/screenshot?v=${encodeURIComponent(String(status.screenshotVersion))}" alt="七牛云微信登录二维码" width="270" height="270" />
        <span class="pw-qr-caption">${status.headless ? "微信扫码登录二维码" : "登录页截图 · 有头模式请直接在浏览器窗口登录"}</span>
      </div>`
    : "";

  return `<div class="pw-qr-layout${hasShot ? "" : " pw-qr-layout--empty"}">
    ${shotBlock}
    <div class="pw-qr-info">
      <h3 class="pw-subtitle">${starting ? "正在准备登录二维码…" : "使用微信扫码登录七牛云"}</h3>
      <p class="pw-text">${escapeHtml(message)}</p>
      <ul class="pw-tips">
        <li>打开微信扫一扫，扫描二维码并在手机上确认登录；登录成功后会自动跳回七牛云控制台资源包页面</li>
        <li>无头模式会自动切换到「微信登录」并展示扫码二维码；如需账号密码或短信验证码登录，请设置 <span class="code-inline">PLAYWRIGHT_HEADLESS=false</span> 打开可见浏览器窗口，或点击「刷新登录页」重新加载</li>
        <li>登录成功后会自动采集资源包余量、当月资源包用量与资源包明细并刷新看板；登录态保存在本机浏览器配置目录</li>
      </ul>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="qiniu-refresh-qr"${disabledAttr}>刷新登录页</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="qiniu-cancel-login"${disabledAttr}>取消登录</button>
      </div>
    </div>
  </div>`;
}

function buildQiniuActionPanel(status) {
  if (!status) {
    return "";
  }
  const loggedIn = status.loggedIn === true;

  if (!loggedIn) {
    const hasError =
      status.error ||
      status.lastError ||
      status.loginState === "error" ||
      status.loginState === "expired";
    if (!hasError) {
      return "";
    }
    const errorText =
      status.error || status.lastError || "七牛云登录态已失效，请重新登录。";
    return `<section class="panel pw-panel trae-pw-panel trae-action-panel" aria-label="七牛云登录状态">
      <div class="pw-head">
        <div class="pw-id">
          <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <div class="pw-title-row"><h2 class="pw-title">七牛云浏览器采集</h2>${pwBadge("warn", "需要登录")}</div>
            <p class="pw-desc">登录态已失效或需要更新，重新扫码登录或粘贴新的 Cookie 后会自动采集最新资源包与当月用量。</p>
          </div>
        </div>
      </div>
      <div class="pw-state-layout">
        <div class="pw-state-info">
          <p class="pw-state-title">等待重新登录</p>
          <p class="pw-error">${escapeHtml(errorText)}</p>
        </div>
        <div class="pw-actions">
          <button class="btn btn-primary btn-sm" type="button" data-action="qiniu-login"${state.qiniuAction ? " disabled" : ""}>重新扫码登录</button>
        </div>
      </div>
    </section>`;
  }

  const pollSeconds = Number.isFinite(status.pollSeconds) ? status.pollSeconds : 0;
  const pollLabel = pollSeconds > 0 ? `每 ${pollSeconds} 秒自动采集` : "自动采集已关闭";
  const busy =
    state.qiniuAction !== null || status.syncing === true || state.qiniuLoading;
  const errorText = status.lastError || status.error || "";
  const lastSyncText = status.lastSyncAt
    ? `上次采集：${formatDateTime(status.lastSyncAt)}`
    : "尚未记录采集时间";

  return `<section class="panel pw-panel trae-pw-panel trae-action-panel" aria-label="七牛云浏览器采集状态">
    <div class="pw-head">
      <div class="pw-id">
        <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
        <div>
          <div class="pw-title-row">
            <h2 class="pw-title">七牛云浏览器采集</h2>
            ${pwBadge(status.lastError ? "warn" : "ok", status.lastError ? "已登录 · 采集异常" : busy ? "正在采集" : "已登录")}
          </div>
          <p class="pw-desc">登录态保存在本机 <span class="code-inline">.secrets/qiniu-profile</span>（${status.headless ? "无头模式" : "有头模式"}）或 <span class="code-inline">.secrets/qiniu.cookie</span>，不会上传 Cookie。</p>
        </div>
      </div>
      <span class="pw-poll">${escapeHtml(pollLabel)} · ${status.headless ? "无头模式" : "有头模式"}</span>
    </div>
    <div class="pw-state-layout">
      <div class="pw-state-info">
        <p class="pw-state-title">已登录七牛云</p>
        <p class="pw-text">${escapeHtml(lastSyncText)} · ${
          pollSeconds > 0
            ? `后台每 ${pollSeconds} 秒自动采集一次`
            : "自动采集已关闭，可点击「立即采集」手动获取"
        }。</p>
        ${errorText ? `<p class="pw-error">${escapeHtml(errorText)}</p>` : ""}
      </div>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="qiniu-sync"${busy ? " disabled" : ""}>${ICONS.refresh}<span>${busy ? "采集中…" : "立即采集"}</span></button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="qiniu-relogin"${state.qiniuAction ? " disabled" : ""}>重新登录</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="qiniu-clear-cookie"${state.qiniuAction ? " disabled" : ""}>清除凭据</button>
      </div>
    </div>
  </section>`;
}

function renderQiniuErrorPanel(message) {
  return `<section class="panel state-panel qiniu-setup-panel" aria-label="七牛云资源包查询失败">
    <div class="state-head">
      <span class="state-icon state-icon--danger" aria-hidden="true">${ICONS.alert}</span>
      <div>
        <h2 class="state-title">暂时无法获取七牛云资源包</h2>
        <p class="state-desc">${escapeHtml(message || "请稍后重试。")}</p>
      </div>
    </div>
    <div class="state-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="qiniu-refresh"${state.qiniuAction ? " disabled" : ""}>${ICONS.refresh}<span>重新检测</span></button>
    </div>
  </section>`;
}

function renderQiniuPackageRow(pkg) {
  const status = typeof pkg.status === "string" ? pkg.status.toUpperCase() : "";
  const statusLabel = QINIU_STATUS_LABELS[status] || pkg.statusLabel || status || "状态未知";
  const statusTone =
    status === "IN_USE"
      ? "active"
      : status === "UNUSED"
        ? "pending"
        : status === "EXHAUSTED"
          ? "exhausted"
          : "muted";
  const unit = typeof pkg.unit === "string" ? pkg.unit : "";
  const total = numberOrNull(pkg.total);
  const remaining = numberOrNull(pkg.remaining);
  const used =
    numberOrNull(pkg.used) ??
    (total !== null && remaining !== null ? Math.max(0, total - remaining) : null);
  const percent =
    total !== null && total > 0 && used !== null
      ? Math.min(100, Math.max(0, (used / total) * 100))
      : null;

  const metaParts = [];
  if (typeof pkg.itemName === "string" && pkg.itemName.trim() !== "") {
    metaParts.push(pkg.itemName.trim());
  }
  if (typeof pkg.zoneName === "string" && pkg.zoneName.trim() !== "") {
    metaParts.push(pkg.zoneName.trim());
  }
  if (typeof pkg.availableTime === "string" && pkg.availableTime.trim() !== "") {
    metaParts.push(`时段 ${pkg.availableTime.trim()}`);
  }
  if (typeof pkg.expiresAt === "string" && pkg.expiresAt.trim() !== "") {
    metaParts.push(`到期 ${formatDateTime(pkg.expiresAt)}`);
  } else if (typeof pkg.expiresAt === "string") {
    metaParts.push("到期时间未知");
  }
  const policyLabel = qiniuPolicyLabel(pkg.policy);
  if (policyLabel) {
    metaParts.push(policyLabel);
  }
  if (typeof pkg.orderHash === "string" && pkg.orderHash.trim() !== "") {
    metaParts.push(`订单 ${pkg.orderHash.trim()}`);
  }

  const meterHtml =
    percent !== null
      ? `<div class="qiniu-pack-meter" aria-hidden="true"><span style="width:${percent.toFixed(2)}%"></span></div>`
      : "";
  const usageText = `已用 ${formatNumber(used)}${unit}${total !== null ? ` / 总量 ${formatNumber(total)}${unit}` : ""}`;
  const quantitySuffix = numberOrNull(pkg.quantity) > 1 ? ` × ${formatNumber(pkg.quantity)}` : "";
  const remainingUnit = unit ? `剩余 ${unit}` : "剩余";

  return `<div class="trae-pack-row qiniu-pack-row">
    <div class="trae-pack-info">
      <div class="qiniu-pack-title">
        <span class="trae-pack-name">${escapeHtml((pkg.label || "七牛云资源包") + quantitySuffix)}</span>
        <span class="qiniu-status qiniu-status--${statusTone}">${escapeHtml(statusLabel)}</span>
      </div>
      <span class="trae-pack-meta">${escapeHtml(metaParts.length > 0 ? metaParts.join(" · ") : "未返回资源包类型、区域与有效期信息")}</span>
      ${meterHtml}
      <span class="trae-pack-meta">${escapeHtml(usageText)}</span>
    </div>
    <div class="trae-pack-amount">
      <strong>${escapeHtml(formatNumber(remaining))}</strong>
      <span>${escapeHtml(remainingUnit)}</span>
    </div>
  </div>`;
}

function renderQiniuMonthRow(item) {
  const unit = typeof item.unit === "string" ? item.unit : "";
  const metaParts = [];
  if (typeof item.zoneName === "string" && item.zoneName.trim() !== "") {
    metaParts.push(item.zoneName.trim());
  }
  if (typeof item.availableTime === "string" && item.availableTime.trim() !== "") {
    metaParts.push(`时段 ${item.availableTime.trim()}`);
  }
  const meta = metaParts.length > 0 ? metaParts.join(" · ") : "全部区域 / 时段";
  return `<div class="qiniu-month-row">
    <div class="qiniu-month-head">
      <strong>${escapeHtml(item.itemName || "资源项")}</strong>
      <span class="trae-pack-meta">${escapeHtml(meta)}</span>
    </div>
    <div class="qiniu-month-stats">
      <div><span>累计结余</span><strong>${escapeHtml(formatNumber(item.totalSurplus))}${escapeHtml(unit)}</strong></div>
      <div><span>本月已用</span><strong>${escapeHtml(formatNumber(item.monthUsed))}${escapeHtml(unit)}</strong></div>
      <div><span>本月剩余</span><strong>${escapeHtml(formatNumber(item.monthRemain))}${escapeHtml(unit)}</strong></div>
    </div>
  </div>`;
}

function renderQiniuCard(snapshot, stale) {
  const bucket = snapshot.bucket ?? {};
  const unit = typeof snapshot.primaryUnit === "string" && snapshot.primaryUnit.trim() !== ""
    ? snapshot.primaryUnit.trim()
    : typeof bucket.unit === "string" && bucket.unit.trim() !== ""
      ? bucket.unit.trim()
      : "资源包";
  const total = numberOrNull(bucket.limit) ?? 0;
  const used = numberOrNull(bucket.used) ?? 0;
  const remaining = numberOrNull(bucket.remaining) ?? 0;
  const percent = computePercent(used, total);
  const isLow = percent !== null && percent >= 85;
  const packs = Array.isArray(snapshot.packs) ? snapshot.packs : [];
  const monthOverview = Array.isArray(snapshot.monthOverview) ? snapshot.monthOverview : [];
  const totalPacks = numberOrNull(snapshot.totalPacks) ?? packs.length;
  const activePacks = numberOrNull(snapshot.activePacks) ?? 0;
  const inUsePacks = numberOrNull(snapshot.inUsePacks) ?? 0;
  const expiringSoonPacks = numberOrNull(snapshot.expiringSoonPacks) ?? 0;
  const confidenceLabel = CONFIDENCE_LABELS[bucket.confidence] ?? "接口原值";

  const badges = [
    `<span class="badge badge--blue">${escapeHtml(SOURCE_LABELS[bucket.source] ?? "网页会话")}</span>`,
    `<span class="badge ${bucket.confidence === "exact" ? "badge--violet" : "badge--neutral"}">${escapeHtml(confidenceLabel)}</span>`,
  ];
  if (stale) {
    badges.push('<span class="badge badge--stale">上次成功数据</span>');
  }

  let meterHtml = "";
  if (percent !== null && total > 0) {
    meterHtml = `<div class="meter" role="progressbar" aria-label="七牛云${escapeHtml(unit)} 资源包使用进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${escapeHtml(percentText(percent))}"><span class="meter-fill${isLow ? " is-low" : ""}" style="width:${percent.toFixed(2)}%"></span></div>
      <div class="meter-legend"><span>已用 ${escapeHtml(formatNumber(used))} ${escapeHtml(unit)}</span><span>有效资源包总量 ${escapeHtml(formatNumber(total))} ${escapeHtml(unit)} · 已用 ${escapeHtml(percentText(percent))}%</span></div>`;
  }

  const splitHtml = `<div class="qiniu-split">
    <div><span>资源包总量</span><strong>${escapeHtml(formatNumber(total))} ${escapeHtml(unit)}</strong></div>
    <div><span>累计已用</span><strong>${escapeHtml(formatNumber(used))} ${escapeHtml(unit)}</strong></div>
    <div><span>资源包数量</span><strong>${escapeHtml(formatNumber(totalPacks))} 个</strong></div>
  </div>`;

  const balanceFootnote =
    packs.length > 0
      ? `可用余量为所有有效资源包（使用中 / 未开始）按「${unit}」汇总的剩余量；不同计量单位不会跨单位相加，实际可用量以七牛云控制台为准。`
      : "七牛云账号当前没有可展示的资源包记录；如刚购买资源包，请稍后刷新或前往控制台确认。";

  const insightHtml = `<p class="insight-label">有效资源包</p>
    <div class="expiry-amount"><strong>${escapeHtml(formatNumber(activePacks))} 个</strong></div>
    <p class="expiry-reason">使用中 ${escapeHtml(formatNumber(inUsePacks))} 个 · 30 天内到期 ${escapeHtml(formatNumber(expiringSoonPacks))} 个</p>
    <div class="countdown">${ICONS.calendar}<span>财务中心 · 共 ${escapeHtml(formatNumber(totalPacks))} 个资源包</span></div>`;

  const packListHtml =
    packs.length > 0
      ? `<div class="trae-pack-list">${packs.map(renderQiniuPackageRow).join("")}</div>`
      : `<p class="trae-pack-meta">当前账号没有返回可展示的资源包记录。</p>`;

  const monthListHtml =
    monthOverview.length > 0
      ? `<div class="qiniu-month-list">${monthOverview.map(renderQiniuMonthRow).join("")}</div>`
      : `<p class="trae-pack-meta">当前账号没有返回当月资源包用量记录。</p>`;

  const warnings = Array.isArray(snapshot.warnings) ? snapshot.warnings : [];
  const warningsHtml = warnings.length
    ? `<div class="banners" style="margin-top: 14px">${warnings
        .map((warning) => renderBanner("warning", "数据提示", warning))
        .join("")}</div>`
    : "";

  return `<section class="panel quota-card trae-card qiniu-card${stale ? " is-stale" : ""}" aria-label="七牛云资源包余量与当月用量">
    <div class="platform-head">
      <div class="platform-id">
        <span class="platform-logo qiniu-logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"><path d="M6.4 17.8h10.9a4 4 0 0 0 .7-7.94A6 6 0 0 0 6.15 9.2a4.35 4.35 0 0 0 .25 8.6Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.2 14.4h5.6M12 11.6v5.6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>
        </span>
        <div>
          <div class="platform-title-row">
            <h2 class="platform-title">七牛云</h2>
            <span class="platform-tag">财务中心</span>
            <span class="platform-tag tag-qiniu">资源包</span>
          </div>
          <p class="platform-sub">财务中心 · 资源包余量与当月用量</p>
        </div>
      </div>
      <div class="platform-status">
        <span class="status-dot${stale ? " is-stale" : ""}" aria-hidden="true"></span>
        <span>${stale ? "上次同步" : "已同步"}</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtml(formatDateTime(snapshot.fetchedAt))}</span>
      </div>
    </div>

    <div class="metric-grid">
      <div class="balance-card">
        <div class="metric-label-row">
          <p class="metric-label">可用资源包余量</p>
          <div class="badge-row">${badges.join("")}</div>
        </div>
        <div class="balance-line">
          <span class="balance-value${isLow ? " is-low" : ""}">${escapeHtml(formatNumber(remaining))}</span>
          <span class="balance-unit">${escapeHtml(unit)}</span>
        </div>
        ${meterHtml}
        ${splitHtml}
        <p class="balance-footnote">${escapeHtml(balanceFootnote)}</p>
      </div>
      <aside class="insight-card" aria-label="七牛云资源包状态">
        ${insightHtml}
      </aside>
    </div>

    <section class="breakdown" aria-label="七牛云当月资源包用量">
      <div class="section-head">
        <div>
          <h3 class="section-title">当月资源包用量</h3>
          <p class="section-sub">按资源项与区域汇总累计结余、本月已用与本月剩余；接口暂不可用时会在此处给出提示。</p>
        </div>
        <span class="chip">${escapeHtml(String(monthOverview.length))} 项</span>
      </div>
      ${monthListHtml}
    </section>

    <section class="breakdown" aria-label="七牛云资源包明细">
      <div class="section-head">
        <div>
          <h3 class="section-title">资源包明细</h3>
          <p class="section-sub">列出每个资源包的总量、已用与剩余量，以及资源类型、区域、可用时段、有效期、分配方式与订单号。</p>
        </div>
        <span class="chip">${escapeHtml(String(packs.length))} 个资源包</span>
      </div>
      ${packListHtml}
    </section>
    ${warningsHtml}

    <p class="source-note">${escapeHtml(snapshot.sourceNote || "")}。<a class="ds-usage-link" href="${QINIU_RESPACK_URL}" target="_blank" rel="noopener noreferrer">在七牛云财务中心查看资源包 ↗</a></p>
  </section>`;
}

function renderQiniu() {
  const root = elements.qiniuPanel;
  updatePlatformTabStatus();
  if (!root) {
    return;
  }

  const envelope = state.qiniuEnvelope;
  const status = state.qiniuStatus;
  const banners = [];

  const loginWaiting = Boolean(
    status &&
      (status.loginActive === true ||
        status.loginState === "starting" ||
        status.loginState === "waiting_login"),
  );
  if (loginWaiting) {
    setHtmlIfChanged(
      root,
      `<section class="panel pw-panel qiniu-pw-panel" aria-label="七牛云扫码登录">
        <div class="pw-head">
          <div class="pw-id">
            <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
            <div>
              <div class="pw-title-row">
                <h2 class="pw-title">七牛云扫码登录</h2>
                ${pwBadge("info", status.loginState === "starting" ? "正在启动" : "等待扫码")}
              </div>
              <p class="pw-desc">正在使用后端 Playwright 加载 <span class="code-inline">portal.qiniu.com/financial/orders/respack-mgr/all</span>，登录态只会保存在本机 <span class="code-inline">.secrets/qiniu-profile</span>。</p>
            </div>
          </div>
          <span class="pw-poll">${status.headless ? "无头模式" : "有头模式"}</span>
        </div>
        ${buildQiniuWaitingBody(status)}
      </section>`,
    );
    return;
  }

  const actionPanelHtml = () => buildQiniuActionPanel(status);
  const credentialBarHtml = renderCredentialActions(
    "qiniu-clear-cookie",
    "已保存本机七牛云凭据（Cookie 或浏览器会话）。清除后会删除 Cookie 文件、浏览器 Profile 与缓存并返回登录/接入页。",
    Boolean(state.qiniuAction),
  );

  if (!envelope) {
    if (state.qiniuRequestError) {
      banners.push(
        renderBanner("danger", "无法连接 QuotaRadar 服务", state.qiniuRequestError),
      );
      setHtmlIfChanged(
        root,
        `<div class="banners">${banners.join("")}</div>${renderQiniuErrorPanel(state.qiniuRequestError)}${actionPanelHtml() || credentialBarHtml}`,
      );
    } else {
      setHtmlIfChanged(
        root,
        `<section class="panel loading-panel" aria-label="正在加载七牛云资源包">
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-row" style="height: 120px"></div>
      </section>`,
      );
    }
    return;
  }

  const errorMessage = envelope.error?.message ?? "";
  const snapshot =
    envelope.snapshot && envelope.snapshot.provider === "qiniu"
      ? envelope.snapshot
      : null;

  if (state.qiniuRequestError) {
    banners.push(
      renderBanner(
        "danger",
        "七牛云刷新失败",
        snapshot
          ? `${state.qiniuRequestError} 下面展示的是上次成功同步的数据。`
          : state.qiniuRequestError,
      ),
    );
  }

  let bodyHtml = "";
  if (envelope.status === "ok" && snapshot) {
    const stale = Boolean(envelope.stale);
    const statusInvalid =
      status &&
      status.loggedIn !== true &&
      (status.loginState === "expired" ||
        Boolean(status.error) ||
        Boolean(status.lastError));
    if (stale) {
      banners.push(
        renderBanner(
          "warning",
          "七牛云数据已过期",
          `请点击右上角「刷新额度」重新查询七牛云资源包接口；下面展示的是 ${formatDateTime(snapshot.fetchedAt)} 的数据。`,
        ),
      );
    }
    if (statusInvalid) {
      banners.push(
        renderBanner(
          "warning",
          "七牛云登录态需要更新",
          `${status.error || status.lastError || "登录态已失效或过期。"} 请重新扫码登录，或粘贴新的 Cookie。`,
        ),
      );
    }
    bodyHtml =
      renderQiniuCard(snapshot, stale) +
      (statusInvalid
        ? renderQiniuSetupPanel(
            status.error || status.lastError || "登录态已失效或过期。",
            "auth",
          ) + actionPanelHtml()
        : actionPanelHtml() || credentialBarHtml);
  } else if (envelope.status === "not_configured") {
    if (status && status.loggedIn === true) {
      bodyHtml = `<section class="panel state-panel qiniu-setup-panel" aria-label="七牛云已登录">
        <div class="state-head">
          <span class="state-icon qiniu-state-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <h2 class="state-title">已登录七牛云</h2>
            <p class="state-desc">${escapeHtml(errorMessage || "浏览器会话已登录，正在等待首次采集。")} 点击「立即采集」获取最新资源包余量、当月用量与明细。</p>
          </div>
        </div>
      </section>${actionPanelHtml()}`;
    } else {
      const collectorAuth =
        status &&
        status.loggedIn !== true &&
        (status.loginState === "expired" ||
          status.loginState === "error" ||
          Boolean(status.error) ||
          Boolean(status.lastError));
      bodyHtml =
        renderQiniuSetupPanel(
          collectorAuth
            ? status.error || status.lastError || errorMessage
            : errorMessage,
          collectorAuth ? "auth" : "setup",
        ) + actionPanelHtml();
    }
  } else if (envelope.status === "auth_required") {
    bodyHtml =
      renderQiniuSetupPanel(errorMessage, "auth") + actionPanelHtml();
  } else if (envelope.status === "error" && snapshot) {
    banners.push(
      renderBanner(
        "warning",
        "七牛云资源包刷新失败，正在显示上次成功数据",
        `${errorMessage || "请稍后重试。"} 数据时间为 ${formatDateTime(snapshot.fetchedAt)}。`,
      ),
    );
    bodyHtml =
      renderQiniuCard(snapshot, true) +
      (actionPanelHtml() || credentialBarHtml);
  } else {
    const collectorAuth =
      status &&
      status.loggedIn !== true &&
      (status.loginState === "expired" ||
        Boolean(status.error) ||
        Boolean(status.lastError));
    if (collectorAuth) {
      bodyHtml =
        renderQiniuSetupPanel(
          errorMessage || status.error || status.lastError || "登录态已失效。",
          "auth",
        ) + actionPanelHtml();
    } else {
      if (!state.qiniuRequestError) {
        banners.push(
          renderBanner(
            "danger",
            "七牛云查询失败",
            errorMessage || "请稍后重试。",
          ),
        );
      }
      bodyHtml =
        renderQiniuErrorPanel(
          errorMessage || state.qiniuRequestError || "请稍后重试。",
        ) +
        (actionPanelHtml() || credentialBarHtml);
    }
  }

  setHtmlIfChanged(
    root,
    `${
      banners.length > 0 ? `<div class="banners">${banners.join("")}</div>` : ""
    }${bodyHtml}`,
  );
}

async function loadQiniu(force = false, mode = "auto") {
  if (state.qiniuLoading) {
    return;
  }

  const useSync =
    mode === "sync" ||
    (force && state.qiniuStatus?.loggedIn === true);
  const showBusy = useSync || force || !state.qiniuEnvelope;
  state.qiniuLoading = true;
  state.qiniuBusy = showBusy;
  updateHeaderLoadingUi();
  updatePlatformTabStatus();
  if (showBusy && state.activePlatform === "qiniu") {
    elements.lastChecked.textContent = "正在同步七牛云资源包…";
  }

  try {
    const response = await fetch(
      useSync ? "/api/qiniu/playwright/sync" : force ? "/api/qiniu/refresh" : "/api/qiniu/quota",
      {
        method: useSync || force ? "POST" : "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || !payload || typeof payload.status !== "string") {
      const message =
        payload?.error && typeof payload.error.message === "string"
          ? payload.error.message
          : `七牛云接口响应异常（HTTP ${response.status}）。`;
      throw new Error(message);
    }

    state.qiniuEnvelope = payload;
    state.qiniuRequestError = null;
  } catch (error) {
    const isNetworkError =
      error instanceof TypeError ||
      (error instanceof Error &&
        /Failed to fetch|NetworkError|Load failed|fetch resource/i.test(error.message));
    state.qiniuRequestError = isNetworkError
      ? "无法连接 QuotaRadar 本地服务，请确认服务已启动。"
      : error instanceof Error
        ? error.message
        : "七牛云资源包查询失败";
  } finally {
    state.qiniuLoading = false;
    state.qiniuBusy = false;
    updateHeaderLoadingUi();
    renderQiniu();
    updateLastChecked();
    if (useSync) {
      void refreshQiniuStatus();
    }
  }
}

async function saveQiniuCookie() {
  if (state.qiniuAction || state.qiniuLoading) {
    return;
  }
  const input = document.getElementById("qiniu-cookie-input");
  const raw = input instanceof HTMLTextAreaElement ? input.value : "";
  if (!raw.trim()) {
    state.qiniuFormError = "请先粘贴七牛云的完整 Cookie 请求头。";
    renderQiniu();
    return;
  }
  state.qiniuAction = "save";
  state.qiniuFormError = null;
  updateHeaderLoadingUi();
  renderQiniu();
  try {
    const response = await fetch("/api/qiniu/cookie", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ cookie: raw }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || payload.ok !== true) {
      const message =
        payload?.error?.message || `保存七牛云 Cookie 失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.qiniuRequestError = null;
    state.qiniuFormError = null;
    if (payload.quota && typeof payload.quota.status === "string") {
      state.qiniuEnvelope = payload.quota;
    }
  } catch (error) {
    state.qiniuFormError =
      error instanceof Error ? error.message : "保存七牛云 Cookie 失败。";
  } finally {
    state.qiniuAction = null;
    updateHeaderLoadingUi();
    renderQiniu();
    updateLastChecked();
    void refreshQiniuStatus();
  }
}

async function clearQiniuCookie() {
  if (state.qiniuAction || state.qiniuLoading) {
    return;
  }
  if (
    !window.confirm(
      "确定清除本机保存的七牛云凭据吗？清除后会删除 Cookie 文件、浏览器 Profile 与缓存并返回登录/接入页，需要重新登录或粘贴 Cookie。",
    )
  ) {
    return;
  }
  state.qiniuAction = "clear";
  state.qiniuFormError = null;
  updateHeaderLoadingUi();
  renderQiniu();
  try {
    const response = await fetch("/api/qiniu/cookie", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || (payload && payload.ok === false)) {
      throw new Error(
        payload?.error?.message || `清除七牛云凭据失败（HTTP ${response.status}）。`,
      );
    }
    state.qiniuRequestError = null;
    state.qiniuFormError = null;
    state.qiniuStatus = {
      loggedIn: false,
      loginState: "idle",
      loginActive: false,
      syncing: false,
      headless: state.qiniuStatus?.headless !== false,
      pollSeconds: state.qiniuStatus?.pollSeconds ?? 0,
      hasScreenshot: false,
      screenshotVersion: null,
      message: null,
      error: null,
      lastError: null,
      lastSyncAt: null,
    };
    state.qiniuEnvelope = notConfiguredEnvelope(
      "QINIU_NOT_CONFIGURED",
      "尚未登录七牛云。",
    );
  } catch (error) {
    state.qiniuRequestError =
      error instanceof Error ? error.message : "清除七牛云凭据失败。";
  } finally {
    state.qiniuAction = null;
    updateHeaderLoadingUi();
    renderQiniu();
    updateLastChecked();
    void refreshQiniuStatus();
  }
}

let qiniuStatusPollTimer = null;

function scheduleQiniuStatusPoll() {
  if (qiniuStatusPollTimer) {
    window.clearTimeout(qiniuStatusPollTimer);
    qiniuStatusPollTimer = null;
  }
  const status = state.qiniuStatus;
  const fast =
    state.activePlatform === "qiniu" &&
    (state.qiniuAction !== null ||
      status === null ||
      status.loginActive === true ||
      status.syncing === true ||
      status.loginState === "starting" ||
      status.loginState === "waiting_login");
  qiniuStatusPollTimer = window.setTimeout(() => {
    qiniuStatusPollTimer = null;
    void refreshQiniuStatus();
  }, fast ? 2000 : 15000);
}

function setQiniuLocalError(message) {
  const previous = state.qiniuStatus || {
    loggedIn: false,
    loginState: "idle",
    loginActive: false,
    syncing: false,
    headless: true,
    pollSeconds: 0,
    hasScreenshot: false,
    screenshotVersion: null,
  };
  state.qiniuStatus = {
    ...previous,
    loginActive: false,
    syncing: false,
    loginState: previous.loggedIn ? "authenticated" : "error",
    error: message,
    lastError: message,
  };
}

async function refreshQiniuStatus() {
  if (state.qiniuStatusRefreshing) {
    return;
  }
  state.qiniuStatusRefreshing = true;
  try {
    const response = await fetch("/api/qiniu/playwright/status", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (response.status === 404) {
      state.qiniuUnavailable = true;
      renderQiniu();
      return;
    }
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || typeof payload.loggedIn !== "boolean") {
      state.qiniuUnavailable = true;
      renderQiniu();
      return;
    }
    state.qiniuUnavailable = false;
    const previous = state.qiniuStatus;
    state.qiniuStatus = payload;
    renderQiniu();

    const justLoggedIn =
      previous !== null &&
      previous !== undefined &&
      previous.loggedIn !== true &&
      payload.loggedIn === true;
    const becameExpired =
      payload.loggedIn !== true &&
      (payload.loginState === "expired" || payload.loginState === "error") &&
      (previous === null ||
        previous === undefined ||
        previous.loggedIn === true ||
        previous.loginState !== payload.loginState);
    if (justLoggedIn && !state.qiniuLoading) {
      void loadQiniu(false);
    } else if (becameExpired && !state.qiniuLoading) {
      void loadQiniu(false);
    } else if (
      payload.loggedIn === true &&
      state.qiniuEnvelope?.status === "not_configured" &&
      !state.qiniuLoading
    ) {
      void loadQiniu(false);
    }
  } catch {
    state.qiniuUnavailable = true;
  } finally {
    state.qiniuStatusRefreshing = false;
    scheduleQiniuStatusPoll();
  }
}

async function startQiniuLogin(reset = false) {
  if (state.qiniuAction || state.qiniuLoading) {
    return;
  }
  state.qiniuAction = "login";
  state.qiniuFormError = null;
  state.qiniuRequestError = null;
  updateHeaderLoadingUi();
  renderQiniu();
  try {
    const response = await fetch("/api/qiniu/playwright/login/start", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ reset }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || typeof payload.loggedIn !== "boolean") {
      const message =
        payload?.error?.message ||
        `启动七牛云扫码登录失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.qiniuStatus = payload;
    state.qiniuUnavailable = false;
    if (payload.loggedIn === true && payload.loginActive !== true) {
      await loadQiniu(false);
    }
  } catch (error) {
    setQiniuLocalError(
      error instanceof Error ? error.message : "启动七牛云扫码登录失败。",
    );
  } finally {
    state.qiniuAction = null;
    updateHeaderLoadingUi();
    renderQiniu();
    updateLastChecked();
    void refreshQiniuStatus();
  }
}

async function cancelQiniuLogin() {
  if (state.qiniuAction) {
    return;
  }
  state.qiniuAction = "cancel";
  updateHeaderLoadingUi();
  renderQiniu();
  try {
    const response = await fetch("/api/qiniu/playwright/login/cancel", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (response.ok && payload && typeof payload.loggedIn === "boolean") {
      state.qiniuStatus = payload;
    }
  } catch (error) {
    setQiniuLocalError(
      error instanceof Error ? error.message : "取消七牛云扫码登录失败。",
    );
  } finally {
    state.qiniuAction = null;
    updateHeaderLoadingUi();
    renderQiniu();
    updateLastChecked();
    void refreshQiniuStatus();
  }
}

async function runQiniuSync() {
  if (state.qiniuAction || state.qiniuLoading) {
    return;
  }
  state.qiniuAction = "sync";
  updateHeaderLoadingUi();
  renderQiniu();
  try {
    await loadQiniu(false, "sync");
  } finally {
    state.qiniuAction = null;
    updateHeaderLoadingUi();
    renderQiniu();
    updateLastChecked();
    void refreshQiniuStatus();
  }
}


const ARK_USAGE_URL =
  "https://console.volcengine.com/ark/region:cn-beijing/openManagement?LLM=%7B%7D&advancedActiveKey=model";
const ARK_STATE_LABELS = {
  Available: "已开通",
  Unavailable: "未开通",
  Activated: "已开通",
  Enabled: "已开通",
};

function renderArkSetupPanel(message, tone = "setup") {
  const isAuth = tone === "auth";
  const icon = isAuth ? ICONS.shield : ICONS.key;
  const iconClass = isAuth
    ? "state-icon state-icon--warm"
    : "state-icon ark-state-icon";
  const title = isAuth ? "火山方舟登录需要更新" : "接入火山方舟（模型开通管理与免费额度）";
  const description = isAuth
    ? `${escapeHtml(message || "火山方舟登录态无效或已过期。")} 请重新使用抖音扫码登录，或复制新的 Cookie 请求头粘贴到下方。`
    : `${escapeHtml(message || "尚未登录火山方舟。")} 火山方舟控制台模型开通管理页面没有公开的额度 API，QuotaRadar 默认使用抖音授权扫码登录（后端 Playwright 持久化会话）或粘贴网页 Cookie 直连读取模型开通状态与免费推理额度。`;

  return `<section class="panel state-panel ark-setup-panel" aria-label="配置火山方舟登录">
    <div class="state-head">
      <span class="${iconClass}" aria-hidden="true">${icon}</span>
      <div>
        <h2 class="state-title">${title}</h2>
        <p class="state-desc">${description}</p>
      </div>
    </div>
    <ol class="steps">
      <li class="step">
        <span class="step-index">1</span>
        <div class="step-body"><p>点击下方「启动火山方舟扫码登录」，后台会打开 <a class="code-inline ds-inline-link" href="${ARK_USAGE_URL}" target="_blank" rel="noopener noreferrer">console.volcengine.com/ark/.../openManagement</a> 的模型开通管理页面。</p></div>
      </li>
      <li class="step">
        <span class="step-index">2</span>
        <div class="step-body"><p>后端会自动打开登录弹窗并选择<strong>抖音授权登录</strong>（其他登录方式中的抖音图标），看板展示抖音授权二维码；请使用抖音 App 扫描二维码并在手机上确认授权。</p></div>
      </li>
      <li class="step">
        <span class="step-index">3</span>
        <div class="step-body"><p>授权成功后页面会自动回调火山引擎控制台，自动采集模型开通状态与免费推理 / 数据权限资源包额度，并按间隔自动更新；登录态保存在本机 <span class="code-inline">.secrets/ark-profile</span> 与 <span class="code-inline">.secrets/ark-playwright-cookies.json</span>，之后也可以点击「立即采集」。</p></div>
      </li>
      <li class="step">
        <span class="step-index">4</span>
        <div class="step-body"><p>备用 Cookie 直连：在自己的浏览器登录火山方舟控制台后，打开开发者工具 <strong>Network</strong>，从任一发往 <span class="code-inline">console.volcengine.com</span> 的接口请求（如 <span class="code-inline">ListModelActivations</span>）的 Request Headers 复制完整 <strong>Cookie</strong>（需包含 <span class="code-inline">csrfToken</span>），粘贴到下方输入框点击「保存并采集」。Cookie 无效或过期时会返回本页，点击「清除凭据」可删除本机 Cookie 与浏览器会话后重新登录或粘贴。</p></div>
      </li>
    </ol>
    ${buildCookieForm(
      "ark",
      "粘贴 console.volcengine.com 请求头里的完整 Cookie（需包含 csrfToken，可带 Cookie: 前缀或每行一对 key=value）",
      "保存后后端会先清理旧 Playwright 会话，再写入 .secrets/ark.cookie（权限 600）并立即调用 ListModelActivations 接口采集一次；Cookie 缺少 csrfToken 或已失效时会回到本页。若设置了环境变量 ARK_COOKIE，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
      state.arkFormError,
    )}
    <p class="state-note">${ICONS.info}<span>登录态只保存在本机 <span class="code-inline">.secrets/ark-profile</span>、<span class="code-inline">.secrets/ark-playwright-cookies.json</span> 或 <span class="code-inline">.secrets/ark.cookie</span>，不会上传 Cookie。火山方舟额度接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；模型开通与额度以 <a class="ds-inline-link" href="${ARK_USAGE_URL}" target="_blank" rel="noopener noreferrer">火山方舟控制台开通管理页面</a> 为准。</span></p>
    <div class="state-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="ark-login"${state.arkAction ? " disabled" : ""}>${ICONS.refresh}<span>${isAuth ? "重新扫码登录" : "启动火山方舟扫码登录"}</span></button>
      <button class="btn btn-secondary btn-sm" type="button" data-action="ark-refresh"${state.arkAction ? " disabled" : ""}>${ICONS.refresh}<span>重新检测</span></button>
    </div>
  </section>`;
}

function buildArkWaitingBody(status) {
  const starting =
    state.arkAction === "login" || status.loginState === "starting";
  const hasShot =
    status.hasScreenshot === true &&
    status.screenshotVersion !== null &&
    status.screenshotVersion !== undefined;

  if (starting && !hasShot) {
    return `<div class="pw-loading-block">
      <span class="pw-spinner pw-spinner--lg" aria-hidden="true"></span>
      <div>
        <strong>正在启动浏览器并切换到火山方舟抖音授权登录…</strong>
        <p>首次加载控制台并打开抖音授权二维码可能需要十几秒，请稍候。</p>
      </div>
    </div>`;
  }

  const disabledAttr = state.arkAction ? " disabled" : "";
  const message =
    status.message || "请在抖音授权页使用抖音 App 扫描二维码完成登录。";
  const shotBlock = hasShot
    ? `<div class="pw-qr-card">
        <img class="pw-qr-image ark-qr-image" src="/api/ark/playwright/login/screenshot?v=${encodeURIComponent(String(status.screenshotVersion))}" alt="火山方舟抖音授权登录二维码" width="270" height="270" />
        <span class="pw-qr-caption">${status.headless ? "抖音授权登录二维码" : "登录页截图 · 有头模式请直接在浏览器窗口操作"}</span>
      </div>`
    : "";

  return `<div class="pw-qr-layout${hasShot ? "" : " pw-qr-layout--empty"}">
    ${shotBlock}
    <div class="pw-qr-info">
      <h3 class="pw-subtitle">${starting ? "正在准备抖音授权二维码…" : "使用抖音授权登录火山方舟"}</h3>
      <p class="pw-text">${escapeHtml(message)}</p>
      <ul class="pw-tips">
        <li>打开抖音 App 扫描二维码，并在手机上确认授权火山引擎登录；登录成功后会自动跳回火山方舟控制台</li>
        <li>默认自动点击登录弹窗中的抖音授权图标；如页面加载慢或改版导致未显示二维码，请点击「刷新登录页」重试，或设置 <span class="code-inline">PLAYWRIGHT_HEADLESS=false</span> 在有头窗口手动操作</li>
        <li>登录成功后会自动采集模型开通状态与免费推理额度并刷新看板；登录态与 csrfToken 会话 Cookie 会保存在本机</li>
      </ul>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="ark-refresh-qr"${disabledAttr}>刷新登录页</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="ark-cancel-login"${disabledAttr}>取消登录</button>
      </div>
    </div>
  </div>`;
}

function buildArkActionPanel(status) {
  if (!status) {
    return "";
  }
  const loggedIn = status.loggedIn === true;

  if (!loggedIn) {
    const hasError =
      status.error ||
      status.lastError ||
      status.loginState === "error" ||
      status.loginState === "expired";
    if (!hasError) {
      return "";
    }
    const errorText =
      status.error || status.lastError || "火山方舟登录态已失效，请重新登录。";
    return `<section class="panel pw-panel trae-pw-panel trae-action-panel" aria-label="火山方舟登录状态">
      <div class="pw-head">
        <div class="pw-id">
          <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <div class="pw-title-row"><h2 class="pw-title">火山方舟浏览器采集</h2>${pwBadge("warn", "需要登录")}</div>
            <p class="pw-desc">登录态已失效或需要更新，重新使用抖音扫码登录或粘贴新的 Cookie 后会自动采集最新模型额度。</p>
          </div>
        </div>
      </div>
      <div class="pw-state-layout">
        <div class="pw-state-info">
          <p class="pw-state-title">等待重新登录</p>
          <p class="pw-error">${escapeHtml(errorText)}</p>
        </div>
        <div class="pw-actions">
          <button class="btn btn-primary btn-sm" type="button" data-action="ark-login"${state.arkAction ? " disabled" : ""}>重新扫码登录</button>
        </div>
      </div>
    </section>`;
  }

  const pollSeconds = Number.isFinite(status.pollSeconds) ? status.pollSeconds : 0;
  const pollLabel = pollSeconds > 0 ? `每 ${pollSeconds} 秒自动采集` : "自动采集已关闭";
  const busy =
    state.arkAction !== null || status.syncing === true || state.arkLoading;
  const errorText = status.lastError || status.error || "";
  const lastSyncText = status.lastSyncAt
    ? `上次采集：${formatDateTime(status.lastSyncAt)}`
    : "尚未记录采集时间";

  return `<section class="panel pw-panel trae-pw-panel trae-action-panel" aria-label="火山方舟浏览器采集状态">
    <div class="pw-head">
      <div class="pw-id">
        <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
        <div>
          <div class="pw-title-row">
            <h2 class="pw-title">火山方舟浏览器采集</h2>
            ${pwBadge(status.lastError ? "warn" : "ok", status.lastError ? "已登录 · 采集异常" : busy ? "正在采集" : "已登录")}
          </div>
          <p class="pw-desc">登录态保存在本机 <span class="code-inline">.secrets/ark-profile</span>（${status.headless ? "无头模式" : "有头模式"}）、<span class="code-inline">.secrets/ark-playwright-cookies.json</span> 或 <span class="code-inline">.secrets/ark.cookie</span>，不会上传 Cookie。</p>
        </div>
      </div>
      <span class="pw-poll">${escapeHtml(pollLabel)} · ${status.headless ? "无头模式" : "有头模式"}</span>
    </div>
    <div class="pw-state-layout">
      <div class="pw-state-info">
        <p class="pw-state-title">已登录火山方舟</p>
        <p class="pw-text">${escapeHtml(lastSyncText)} · ${
          pollSeconds > 0
            ? `后台每 ${pollSeconds} 秒自动采集一次`
            : "自动采集已关闭，可点击「立即采集」手动获取"
        }。</p>
        ${errorText ? `<p class="pw-error">${escapeHtml(errorText)}</p>` : ""}
      </div>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="ark-sync"${busy ? " disabled" : ""}>${ICONS.refresh}<span>${busy ? "采集中…" : "立即采集"}</span></button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="ark-relogin"${state.arkAction ? " disabled" : ""}>重新登录</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="ark-clear-cookie"${state.arkAction ? " disabled" : ""}>清除凭据</button>
      </div>
    </div>
  </section>`;
}

function renderArkErrorPanel(message) {
  return `<section class="panel state-panel ark-setup-panel" aria-label="火山方舟模型额度查询失败">
    <div class="state-head">
      <span class="state-icon state-icon--danger" aria-hidden="true">${ICONS.alert}</span>
      <div>
        <h2 class="state-title">暂时无法获取火山方舟模型额度</h2>
        <p class="state-desc">${escapeHtml(message || "请稍后重试。")}</p>
      </div>
    </div>
    <div class="state-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="ark-refresh"${state.arkAction ? " disabled" : ""}>${ICONS.refresh}<span>重新检测</span></button>
    </div>
  </section>`;
}

function renderArkModelRow(model) {
  const stateKey = typeof model.state === "string" ? model.state : "";
  const stateLabel = model.active
    ? "已开通"
    : ARK_STATE_LABELS[stateKey] || stateKey || "未开通";
  const statusTone = model.active ? "active" : "muted";
  const total = numberOrNull(model.freeTotal);
  const used = numberOrNull(model.freeUsed);
  const remaining = numberOrNull(model.freeRemaining);
  const reclaimed = numberOrNull(model.freeReclaimed);
  const percent =
    total !== null && total > 0 && used !== null
      ? Math.min(100, Math.max(0, (used / total) * 100))
      : null;

  const metaParts = [];
  if (typeof model.foundationModelName === "string" && model.foundationModelName.trim()) {
    metaParts.push(model.foundationModelName.trim());
  }
  if (typeof model.vendorName === "string" && model.vendorName.trim()) {
    metaParts.push(model.vendorName.trim());
  }
  const metaText = metaParts.length > 0 ? metaParts.join(" · ") : "未返回模型 ID 与厂商";

  let usageText = "无免费推理额度";
  let meterHtml = "";
  if (total !== null) {
    const usedText = formatNumber(used);
    const reclaimedPart =
      reclaimed !== null && reclaimed > 0 ? ` · 已过期 ${formatNumber(reclaimed)}` : "";
    usageText = `已用 ${usedText} / 总额 ${formatNumber(total)}${reclaimedPart} tokens`;
    if (percent !== null) {
      meterHtml = `<div class="ark-model-meter" aria-hidden="true"><span style="width:${percent.toFixed(2)}%"></span></div>`;
    }
  }

  return `<div class="trae-pack-row ark-model-row">
    <div class="trae-pack-info">
      <div class="ark-model-title">
        <span class="trae-pack-name">${escapeHtml(model.displayName || model.foundationModelName || "未命名模型")}</span>
        <span class="ark-status ark-status--${statusTone}">${escapeHtml(stateLabel)}</span>
      </div>
      <span class="trae-pack-meta">${escapeHtml(metaText)}</span>
      ${meterHtml}
      <span class="trae-pack-meta">${escapeHtml(usageText)}</span>
    </div>
    <div class="trae-pack-amount">
      <strong>${escapeHtml(total !== null ? formatNumber(remaining) : "—")}</strong>
      <span>${total !== null ? "剩余 tokens" : "无免费额度"}</span>
    </div>
  </div>`;
}

function renderArkCard(snapshot, stale) {
  const bucket = snapshot.bucket ?? {};
  const total = numberOrNull(snapshot.totalFreeTokens) ?? numberOrNull(bucket.limit) ?? 0;
  const remaining =
    numberOrNull(snapshot.totalFreeRemaining) ?? numberOrNull(bucket.remaining) ?? 0;
  const used = numberOrNull(snapshot.totalFreeUsed) ?? numberOrNull(bucket.used) ?? 0;
  const reclaimed = numberOrNull(snapshot.totalFreeReclaimed) ?? 0;
  const percent = computePercent(used, total);
  const isLow = percent !== null && percent >= 85;
  const models = Array.isArray(snapshot.models) ? snapshot.models : [];
  const activeCount = numberOrNull(snapshot.activeModelCount) ?? 0;
  const totalModelCount = numberOrNull(snapshot.totalModelCount) ?? models.length;
  const accountName =
    typeof snapshot.account?.displayName === "string" &&
    snapshot.account.displayName.trim() !== ""
      ? snapshot.account.displayName.trim()
      : "火山引擎账号";
  const confidenceLabel = CONFIDENCE_LABELS[bucket.confidence] ?? "接口原值";

  const badges = [
    `<span class="badge badge--blue">${escapeHtml(SOURCE_LABELS[bucket.source] ?? "网页会话")}</span>`,
    `<span class="badge ${bucket.confidence === "exact" ? "badge--violet" : "badge--neutral"}">${escapeHtml(confidenceLabel)}</span>`,
  ];
  if (stale) {
    badges.push('<span class="badge badge--stale">上次成功数据</span>');
  }

  let meterHtml = "";
  if (percent !== null && total > 0) {
    meterHtml = `<div class="meter" role="progressbar" aria-label="火山方舟免费推理额度使用进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${escapeHtml(percentText(percent))}"><span class="meter-fill${isLow ? " is-low" : ""}" style="width:${percent.toFixed(2)}%"></span></div>
      <div class="meter-legend"><span>已消耗 ${escapeHtml(formatNumber(used))} tokens</span><span>免费总额度 ${escapeHtml(formatNumber(total))} tokens · 已用 ${escapeHtml(percentText(percent))}%</span></div>`;
  }

  const splitHtml = `<div class="ark-split">
    <div><span>免费总额度</span><strong>${escapeHtml(formatNumber(total))}</strong></div>
    <div><span>已消耗</span><strong>${escapeHtml(formatNumber(used))}</strong></div>
    <div><span>已过期回收</span><strong>${escapeHtml(formatNumber(reclaimed))}</strong></div>
  </div>`;

  const balanceFootnote =
    total > 0
      ? "可用免费额度为各模型免费推理额度与数据权限资源包（扣除已消耗与过期回收）之和；各模型额度独立计算，以控制台为准。"
      : "火山方舟暂未返回可用的免费推理额度，仍可在下方查看模型开通状态，或前往控制台确认。";

  const insightHtml = `<p class="insight-label">已开通模型</p>
    <div class="expiry-amount"><strong>${escapeHtml(formatNumber(activeCount))} 个</strong></div>
    <p class="expiry-reason">共返回 ${escapeHtml(formatNumber(totalModelCount))} 个模型，汇总免费推理与数据权限资源包</p>
    <div class="countdown">${ICONS.calendar}<span>模型开通管理 · 免费推理额度</span></div>`;

  const visibleModels = models
    .filter(
      (model) =>
        model.active === true ||
        model.freeTotal !== null ||
        model.freeRemaining !== null ||
        (numberOrNull(model.freeUsed) ?? 0) > 0,
    )
    .sort((left, right) => {
      const activeDiff = Number(Boolean(right.active)) - Number(Boolean(left.active));
      if (activeDiff !== 0) {
        return activeDiff;
      }
      return Number(right.freeTotal !== null) - Number(left.freeTotal !== null);
    });
  const listModels = visibleModels.length > 0 ? visibleModels : models;

  const packListHtml =
    listModels.length > 0
      ? `<div class="trae-pack-list ark-model-list">${listModels.map(renderArkModelRow).join("")}</div>`
      : `<p class="trae-pack-meta">当前账号没有返回可展示的模型开通记录。</p>`;

  const warnings = Array.isArray(snapshot.warnings) ? snapshot.warnings : [];
  const warningsHtml = warnings.length
    ? `<div class="banners" style="margin-top: 14px">${warnings
        .map((warning) => renderBanner("warning", "数据提示", warning))
        .join("")}</div>`
    : "";

  return `<section class="panel quota-card trae-card ark-card${stale ? " is-stale" : ""}" aria-label="火山方舟模型免费额度与开通状态">
    <div class="platform-head">
      <div class="platform-id">
        <span class="platform-logo ark-logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"><path d="M12 3.2 19 19.4H5L12 3.2Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 9.4 14.8 16H9.2L12 9.4Z" fill="currentColor" opacity="0.25"/><circle cx="18.4" cy="6.2" r="1.6" fill="currentColor"/></svg>
        </span>
        <div>
          <div class="platform-title-row">
            <h2 class="platform-title">火山方舟</h2>
            <span class="platform-tag">Ark</span>
            <span class="platform-tag tag-ark">${escapeHtml(accountName)}</span>
          </div>
          <p class="platform-sub">模型开通管理 · 免费推理额度与模型状态</p>
        </div>
      </div>
      <div class="platform-status">
        <span class="status-dot${stale ? " is-stale" : ""}" aria-hidden="true"></span>
        <span>${stale ? "上次同步" : "已同步"}</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtml(formatDateTime(snapshot.fetchedAt))}</span>
      </div>
    </div>

    <div class="metric-grid">
      <div class="balance-card">
        <div class="metric-label-row">
          <p class="metric-label">可用免费推理额度</p>
          <div class="badge-row">${badges.join("")}</div>
        </div>
        <div class="balance-line">
          <span class="balance-value${isLow ? " is-low" : ""}">${escapeHtml(formatNumber(remaining))}</span>
          <span class="balance-unit">tokens</span>
        </div>
        ${meterHtml}
        ${splitHtml}
        <p class="balance-footnote">${escapeHtml(balanceFootnote)}</p>
      </div>
      <aside class="insight-card" aria-label="火山方舟模型开通与额度">
        ${insightHtml}
      </aside>
    </div>

    <section class="breakdown" aria-label="火山方舟模型免费额度与开通状态明细">
      <div class="section-head">
        <div>
          <h3 class="section-title">模型免费额度与开通状态</h3>
          <p class="section-sub">按已开通、带免费额度优先展示；列出每个模型的免费推理 / 数据权限资源包总量、已用、剩余与开通状态。</p>
        </div>
        <span class="chip">${escapeHtml(String(listModels.length))} 个模型</span>
      </div>
      ${packListHtml}
    </section>
    ${warningsHtml}

    <p class="source-note">${escapeHtml(snapshot.sourceNote || "")}。<a class="ds-usage-link" href="${ARK_USAGE_URL}" target="_blank" rel="noopener noreferrer">在火山方舟控制台查看模型开通与额度 ↗</a></p>
  </section>`;
}

function renderArk() {
  const root = elements.arkPanel;
  updatePlatformTabStatus();
  if (!root) {
    return;
  }

  const envelope = state.arkEnvelope;
  const status = state.arkStatus;
  const banners = [];

  const loginWaiting = Boolean(
    status &&
      (status.loginActive === true ||
        status.loginState === "starting" ||
        status.loginState === "waiting_login"),
  );
  if (loginWaiting) {
    setHtmlIfChanged(
      root,
      `<section class="panel pw-panel ark-pw-panel" aria-label="火山方舟授权登录">
        <div class="pw-head">
          <div class="pw-id">
            <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
            <div>
              <div class="pw-title-row">
                <h2 class="pw-title">火山方舟抖音授权登录</h2>
                ${pwBadge("info", status.loginState === "starting" ? "正在启动" : "等待扫码")}
              </div>
              <p class="pw-desc">正在使用后端 Playwright 加载 <span class="code-inline">console.volcengine.com/ark/.../openManagement</span>，并自动选择抖音授权登录；登录态只会保存在本机 <span class="code-inline">.secrets/ark-profile</span>。</p>
            </div>
          </div>
          <span class="pw-poll">${status.headless ? "无头模式" : "有头模式"}</span>
        </div>
        ${buildArkWaitingBody(status)}
      </section>`,
    );
    return;
  }

  const actionPanelHtml = () => buildArkActionPanel(status);
  const credentialBarHtml = renderCredentialActions(
    "ark-clear-cookie",
    "已保存本机火山方舟凭据（Cookie 或浏览器会话）。清除后会删除 Cookie 文件、浏览器 Profile、会话 Cookie 文件与缓存并返回登录/接入页。",
    Boolean(state.arkAction),
  );

  if (!envelope) {
    if (state.arkRequestError) {
      banners.push(
        renderBanner("danger", "无法连接 QuotaRadar 服务", state.arkRequestError),
      );
      setHtmlIfChanged(
        root,
        `<div class="banners">${banners.join("")}</div>${renderArkErrorPanel(state.arkRequestError)}${actionPanelHtml() || credentialBarHtml}`,
      );
    } else {
      setHtmlIfChanged(
        root,
        `<section class="panel loading-panel" aria-label="正在加载火山方舟模型额度">
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-row" style="height: 120px"></div>
      </section>`,
      );
    }
    return;
  }

  const errorMessage = envelope.error?.message ?? "";
  const snapshot =
    envelope.snapshot && envelope.snapshot.provider === "ark"
      ? envelope.snapshot
      : null;

  if (state.arkRequestError) {
    banners.push(
      renderBanner(
        "danger",
        "火山方舟刷新失败",
        snapshot
          ? `${state.arkRequestError} 下面展示的是上次成功同步的数据。`
          : state.arkRequestError,
      ),
    );
  }

  let bodyHtml = "";
  if (envelope.status === "ok" && snapshot) {
    const stale = Boolean(envelope.stale);
    const statusInvalid =
      status &&
      status.loggedIn !== true &&
      (status.loginState === "expired" ||
        Boolean(status.error) ||
        Boolean(status.lastError));
    if (stale) {
      banners.push(
        renderBanner(
          "warning",
          "火山方舟模型额度数据已过期",
          `请点击右上角「刷新额度」重新查询模型开通接口；下面展示的是 ${formatDateTime(snapshot.fetchedAt)} 的数据。`,
        ),
      );
    }
    if (statusInvalid) {
      banners.push(
        renderBanner(
          "warning",
          "火山方舟登录态需要更新",
          `${status.error || status.lastError || "登录态已失效或过期。"} 请重新扫码登录，或粘贴新的 Cookie。`,
        ),
      );
    }
    bodyHtml =
      renderArkCard(snapshot, stale) +
      (statusInvalid
        ? renderArkSetupPanel(
            status.error || status.lastError || "登录态已失效或过期。",
            "auth",
          ) + actionPanelHtml()
        : actionPanelHtml() || credentialBarHtml);
  } else if (envelope.status === "not_configured") {
    if (status && status.loggedIn === true) {
      bodyHtml = `<section class="panel state-panel ark-setup-panel" aria-label="火山方舟已登录">
        <div class="state-head">
          <span class="state-icon ark-state-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <h2 class="state-title">已登录火山方舟</h2>
            <p class="state-desc">${escapeHtml(errorMessage || "浏览器会话已登录，正在等待首次采集。")} 点击「立即采集」获取最新模型开通状态与免费推理额度。</p>
          </div>
        </div>
      </section>${actionPanelHtml()}`;
    } else {
      const collectorAuth =
        status &&
        status.loggedIn !== true &&
        (status.loginState === "expired" ||
          status.loginState === "error" ||
          Boolean(status.error) ||
          Boolean(status.lastError));
      bodyHtml =
        renderArkSetupPanel(
          collectorAuth
            ? status.error || status.lastError || errorMessage
            : errorMessage,
          collectorAuth ? "auth" : "setup",
        ) + actionPanelHtml();
    }
  } else if (envelope.status === "auth_required") {
    bodyHtml = renderArkSetupPanel(errorMessage, "auth") + actionPanelHtml();
  } else if (envelope.status === "error" && snapshot) {
    banners.push(
      renderBanner(
        "warning",
        "火山方舟模型额度刷新失败，正在显示上次成功数据",
        `${errorMessage || "请稍后重试。"} 数据时间为 ${formatDateTime(snapshot.fetchedAt)}。`,
      ),
    );
    bodyHtml =
      renderArkCard(snapshot, true) + (actionPanelHtml() || credentialBarHtml);
  } else {
    const collectorAuth =
      status &&
      status.loggedIn !== true &&
      (status.loginState === "expired" ||
        Boolean(status.error) ||
        Boolean(status.lastError));
    if (collectorAuth) {
      bodyHtml =
        renderArkSetupPanel(
          errorMessage || status.error || status.lastError || "登录态已失效。",
          "auth",
        ) + actionPanelHtml();
    } else {
      if (!state.arkRequestError) {
        banners.push(
          renderBanner(
            "danger",
            "火山方舟查询失败",
            errorMessage || "请稍后重试。",
          ),
        );
      }
      bodyHtml =
        renderArkErrorPanel(
          errorMessage || state.arkRequestError || "请稍后重试。",
        ) + (actionPanelHtml() || credentialBarHtml);
    }
  }

  setHtmlIfChanged(
    root,
    `${
      banners.length > 0 ? `<div class="banners">${banners.join("")}</div>` : ""
    }${bodyHtml}`,
  );
}

async function loadArk(force = false, mode = "auto") {
  if (state.arkLoading) {
    return;
  }

  const useSync =
    mode === "sync" || (force && state.arkStatus?.loggedIn === true);
  const showBusy = useSync || force || !state.arkEnvelope;
  state.arkLoading = true;
  state.arkBusy = showBusy;
  updateHeaderLoadingUi();
  updatePlatformTabStatus();
  if (showBusy && state.activePlatform === "ark") {
    elements.lastChecked.textContent = "正在同步火山方舟模型额度…";
  }

  try {
    const response = await fetch(
      useSync ? "/api/ark/playwright/sync" : force ? "/api/ark/refresh" : "/api/ark/quota",
      {
        method: useSync || force ? "POST" : "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || !payload || typeof payload.status !== "string") {
      const message =
        payload?.error && typeof payload.error.message === "string"
          ? payload.error.message
          : `火山方舟接口响应异常（HTTP ${response.status}）。`;
      throw new Error(message);
    }

    state.arkEnvelope = payload;
    state.arkRequestError = null;
  } catch (error) {
    const isNetworkError =
      error instanceof TypeError ||
      (error instanceof Error &&
        /Failed to fetch|NetworkError|Load failed|fetch resource/i.test(error.message));
    state.arkRequestError = isNetworkError
      ? "无法连接 QuotaRadar 本地服务，请确认服务已启动。"
      : error instanceof Error
        ? error.message
        : "火山方舟模型额度查询失败";
  } finally {
    state.arkLoading = false;
    state.arkBusy = false;
    updateHeaderLoadingUi();
    renderArk();
    updateLastChecked();
    if (useSync) {
      void refreshArkStatus();
    }
  }
}

async function saveArkCookie() {
  if (state.arkAction || state.arkLoading) {
    return;
  }
  const input = document.getElementById("ark-cookie-input");
  const raw = input instanceof HTMLTextAreaElement ? input.value : "";
  if (!raw.trim()) {
    state.arkFormError = "请先粘贴火山方舟控制台的完整 Cookie 请求头。";
    renderArk();
    return;
  }
  state.arkAction = "save";
  state.arkFormError = null;
  updateHeaderLoadingUi();
  renderArk();
  try {
    const response = await fetch("/api/ark/cookie", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ cookie: raw }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || payload.ok !== true) {
      const message =
        payload?.error?.message || `保存火山方舟 Cookie 失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.arkRequestError = null;
    state.arkFormError = null;
    if (payload.quota && typeof payload.quota.status === "string") {
      state.arkEnvelope = payload.quota;
    }
  } catch (error) {
    state.arkFormError =
      error instanceof Error ? error.message : "保存火山方舟 Cookie 失败。";
  } finally {
    state.arkAction = null;
    updateHeaderLoadingUi();
    renderArk();
    updateLastChecked();
    void refreshArkStatus();
  }
}

async function clearArkCookie() {
  if (state.arkAction || state.arkLoading) {
    return;
  }
  if (
    !window.confirm(
      "确定清除本机保存的火山方舟凭据吗？清除后会删除 Cookie 文件、浏览器 Profile、会话 Cookie 文件与缓存并返回登录/接入页，需要重新登录或粘贴 Cookie。",
    )
  ) {
    return;
  }
  state.arkAction = "clear";
  state.arkFormError = null;
  updateHeaderLoadingUi();
  renderArk();
  try {
    const response = await fetch("/api/ark/cookie", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || (payload && payload.ok === false)) {
      throw new Error(
        payload?.error?.message || `清除火山方舟凭据失败（HTTP ${response.status}）。`,
      );
    }
    state.arkRequestError = null;
    state.arkFormError = null;
    state.arkStatus = {
      loggedIn: false,
      loginState: "idle",
      loginActive: false,
      syncing: false,
      headless: state.arkStatus?.headless !== false,
      pollSeconds: state.arkStatus?.pollSeconds ?? 0,
      hasScreenshot: false,
      screenshotVersion: null,
      message: null,
      error: null,
      lastError: null,
      lastSyncAt: null,
    };
    state.arkEnvelope = notConfiguredEnvelope(
      "ARK_NOT_CONFIGURED",
      "尚未登录火山方舟。",
    );
  } catch (error) {
    state.arkRequestError =
      error instanceof Error ? error.message : "清除火山方舟凭据失败。";
  } finally {
    state.arkAction = null;
    updateHeaderLoadingUi();
    renderArk();
    updateLastChecked();
    void refreshArkStatus();
  }
}

let arkStatusPollTimer = null;

function scheduleArkStatusPoll() {
  if (arkStatusPollTimer) {
    window.clearTimeout(arkStatusPollTimer);
    arkStatusPollTimer = null;
  }
  const status = state.arkStatus;
  const fast =
    state.activePlatform === "ark" &&
    (state.arkAction !== null ||
      status === null ||
      status.loginActive === true ||
      status.syncing === true ||
      status.loginState === "starting" ||
      status.loginState === "waiting_login");
  arkStatusPollTimer = window.setTimeout(() => {
    arkStatusPollTimer = null;
    void refreshArkStatus();
  }, fast ? 2000 : 15000);
}

function setArkLocalError(message) {
  const previous = state.arkStatus || {
    loggedIn: false,
    loginState: "idle",
    loginActive: false,
    syncing: false,
    headless: true,
    pollSeconds: 0,
    hasScreenshot: false,
    screenshotVersion: null,
  };
  state.arkStatus = {
    ...previous,
    loginActive: false,
    syncing: false,
    loginState: previous.loggedIn ? "authenticated" : "error",
    error: message,
    lastError: message,
  };
}

async function refreshArkStatus() {
  if (state.arkStatusRefreshing) {
    return;
  }
  state.arkStatusRefreshing = true;
  try {
    const response = await fetch("/api/ark/playwright/status", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (response.status === 404) {
      state.arkUnavailable = true;
      renderArk();
      return;
    }
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || typeof payload.loggedIn !== "boolean") {
      state.arkUnavailable = true;
      renderArk();
      return;
    }
    state.arkUnavailable = false;
    const previous = state.arkStatus;
    state.arkStatus = payload;
    renderArk();

    const justLoggedIn =
      previous !== null &&
      previous !== undefined &&
      previous.loggedIn !== true &&
      payload.loggedIn === true;
    const becameExpired =
      payload.loggedIn !== true &&
      (payload.loginState === "expired" || payload.loginState === "error") &&
      (previous === null ||
        previous === undefined ||
        previous.loggedIn === true ||
        previous.loginState !== payload.loginState);
    if (justLoggedIn && !state.arkLoading) {
      void loadArk(false);
    } else if (becameExpired && !state.arkLoading) {
      void loadArk(false);
    } else if (
      payload.loggedIn === true &&
      state.arkEnvelope?.status === "not_configured" &&
      !state.arkLoading
    ) {
      void loadArk(false);
    }
  } catch {
    state.arkUnavailable = true;
  } finally {
    state.arkStatusRefreshing = false;
    scheduleArkStatusPoll();
  }
}

async function startArkLogin(reset = false) {
  if (state.arkAction || state.arkLoading) {
    return;
  }
  state.arkAction = "login";
  state.arkFormError = null;
  state.arkRequestError = null;
  updateHeaderLoadingUi();
  renderArk();
  try {
    const response = await fetch("/api/ark/playwright/login/start", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ reset }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || typeof payload.loggedIn !== "boolean") {
      const message =
        payload?.error?.message ||
        `启动火山方舟扫码登录失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.arkStatus = payload;
    state.arkUnavailable = false;
    if (payload.loggedIn === true && payload.loginActive !== true) {
      await loadArk(false);
    }
  } catch (error) {
    setArkLocalError(
      error instanceof Error ? error.message : "启动火山方舟扫码登录失败。",
    );
  } finally {
    state.arkAction = null;
    updateHeaderLoadingUi();
    renderArk();
    updateLastChecked();
    void refreshArkStatus();
  }
}

async function cancelArkLogin() {
  if (state.arkAction) {
    return;
  }
  state.arkAction = "cancel";
  updateHeaderLoadingUi();
  renderArk();
  try {
    const response = await fetch("/api/ark/playwright/login/cancel", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (response.ok && payload && typeof payload.loggedIn === "boolean") {
      state.arkStatus = payload;
    }
  } catch (error) {
    setArkLocalError(
      error instanceof Error ? error.message : "取消火山方舟扫码登录失败。",
    );
  } finally {
    state.arkAction = null;
    updateHeaderLoadingUi();
    renderArk();
    updateLastChecked();
    void refreshArkStatus();
  }
}

async function runArkSync() {
  if (state.arkAction || state.arkLoading) {
    return;
  }
  state.arkAction = "sync";
  updateHeaderLoadingUi();
  renderArk();
  try {
    await loadArk(false, "sync");
  } finally {
    state.arkAction = null;
    updateHeaderLoadingUi();
    renderArk();
    updateLastChecked();
    void refreshArkStatus();
  }
}

const TRAE_USAGE_URL = "https://www.trae.cn/dashboard#usage";

function buildTraeWaitingBody(status) {
  const starting =
    state.traeAction === "login" || status.loginState === "starting";
  const hasQr =
    status.hasScreenshot === true &&
    status.screenshotVersion !== null &&
    status.screenshotVersion !== undefined;

  if (starting && !hasQr) {
    return `<div class="pw-loading-block">
      <span class="pw-spinner pw-spinner--lg" aria-hidden="true"></span>
      <div>
        <strong>正在启动浏览器并加载 Trae 登录页…</strong>
        <p>首次加载豆包 / 飞书登录页可能需要十几秒，请稍候。</p>
      </div>
    </div>`;
  }

  const disabledAttr = state.traeAction ? " disabled" : "";
  const message = status.message || "请使用豆包 / 飞书 App 扫描二维码登录 Trae。";
  const qrBlock = hasQr
    ? `<div class="pw-qr-card">
        <img class="pw-qr-image" src="/api/trae/playwright/login/screenshot?v=${encodeURIComponent(String(status.screenshotVersion))}" alt="Trae 登录二维码" width="300" height="300" />
        <span class="pw-qr-caption">${status.headless ? "豆包 / 飞书 App 扫码登录" : "登录页截图 · 有头模式请直接查看浏览器窗口"}</span>
      </div>`
    : "";

  return `<div class="pw-qr-layout${hasQr ? "" : " pw-qr-layout--empty"}">
    ${qrBlock}
    <div class="pw-qr-info">
      <h3 class="pw-subtitle">${starting ? "正在准备登录页…" : "使用豆包 / 飞书 App 扫码登录 Trae"}</h3>
      <p class="pw-text">${escapeHtml(message)}</p>
      <ul class="pw-tips">
        <li>打开手机上的豆包 / 飞书 App 扫描二维码并确认登录</li>
        <li>登录成功后会自动读取 Trae 积分、套餐与周期消耗</li>
        <li>二维码过期时点击「刷新二维码」重新生成</li>
      </ul>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="trae-refresh-qr"${disabledAttr}>刷新二维码</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="trae-cancel-login"${disabledAttr}>取消登录</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="trae-clear-credentials"${disabledAttr}>清除凭据</button>
      </div>
    </div>
  </div>`;
}

function renderTraeSetupPanel(message, tone = "setup") {
  const isAuth = tone === "auth";
  const icon = isAuth ? ICONS.shield : ICONS.key;
  const iconClass = isAuth ? "state-icon state-icon--warm" : "state-icon trae-state-icon";
  const title = isAuth ? "Trae 登录需要更新" : "接入 Trae（网页用量）";
  const description = isAuth
    ? `${escapeHtml(message || "Trae 登录态无效或已过期。")} 请重新扫码登录以继续采集积分与用量。`
    : `${escapeHtml(message || "尚未登录 Trae。")} Trae 个人用量页没有公开 API，QuotaRadar 通过 Playwright 打开 Trae 官方登录页，扫码登录一次后在本机持久化登录态，并定时采集积分、当前套餐与近 30 天消耗。`;

  return `<section class="panel state-panel trae-setup-panel" aria-label="配置 Trae 登录态">
    <div class="state-head">
      <span class="${iconClass}" aria-hidden="true">${icon}</span>
      <div>
        <h2 class="state-title">${title}</h2>
        <p class="state-desc">${description}</p>
      </div>
    </div>
    <ol class="steps">
      <li class="step">
        <span class="step-index">1</span>
        <div class="step-body"><p>点击下方「启动 Trae 扫码登录」，后台会打开 Trae 登录页并在页面中显示二维码。</p></div>
      </li>
      <li class="step">
        <span class="step-index">2</span>
        <div class="step-body"><p>使用<strong>豆包 / 飞书 App</strong> 扫描二维码并确认登录（需要已注册 trae.cn 账号）。</p></div>
      </li>
      <li class="step">
        <span class="step-index">3</span>
        <div class="step-body"><p>登录成功后自动采集剩余积分、当前套餐和近 30 天消耗；之后按间隔自动更新，也可以点击「立即采集」。</p></div>
      </li>
    </ol>
    <p class="state-note">${ICONS.info}<span>登录态只保存在本机 <span class="code-inline">.secrets/trae-profile</span>，不会上传 Cookie；可随时点击「清除凭据」清理本机登录态并返回此页。Trae 用量接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；详细用量以 <a class="ds-inline-link" href="${TRAE_USAGE_URL}" target="_blank" rel="noopener noreferrer">Trae 官方用量页</a> 为准。</span></p>
    <div class="state-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="trae-login">${ICONS.refresh}<span>${isAuth ? "重新扫码登录" : "启动 Trae 扫码登录"}</span></button>
      <button class="btn btn-secondary btn-sm" type="button" data-action="trae-clear-credentials"${state.traeAction ? " disabled" : ""}>清除凭据</button>
    </div>
  </section>`;
}

function buildTraeActionPanel(status) {
  if (!status) {
    return "";
  }
  const loggedIn = status.loggedIn === true;

  if (!loggedIn) {
    const hasError =
      status.error ||
      status.lastError ||
      status.loginState === "error" ||
      status.loginState === "expired";
    if (!hasError) {
      return "";
    }
    const errorText =
      status.error || status.lastError || "Trae 登录态已失效，请重新扫码登录。";
    return `<section class="panel pw-panel trae-pw-panel trae-action-panel" aria-label="Trae 登录状态">
      <div class="pw-head">
        <div class="pw-id">
          <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <div class="pw-title-row"><h2 class="pw-title">Trae 浏览器采集</h2>${pwBadge("warn", "需要登录")}</div>
            <p class="pw-desc">登录态已失效或需要更新，重新扫码后会自动采集最新积分数据。</p>
          </div>
        </div>
      </div>
      <div class="pw-state-layout">
        <div class="pw-state-info">
          <p class="pw-state-title">等待重新登录</p>
          <p class="pw-error">${escapeHtml(errorText)}</p>
        </div>
        <div class="pw-actions">
          <button class="btn btn-primary btn-sm" type="button" data-action="trae-login"${state.traeAction ? " disabled" : ""}>重新扫码登录</button>
          <button class="btn btn-secondary btn-sm" type="button" data-action="trae-clear-credentials"${state.traeAction ? " disabled" : ""}>清除凭据</button>
        </div>
      </div>
    </section>`;
  }

  const pollSeconds = Number.isFinite(status.pollSeconds) ? status.pollSeconds : 0;
  const pollLabel = pollSeconds > 0 ? `每 ${pollSeconds} 秒自动采集` : "自动采集已关闭";
  const busy =
    state.traeAction !== null || status.syncing === true || state.traeLoading;
  const errorText = status.lastError || status.error || "";
  const lastSyncText = status.lastSyncAt
    ? `上次采集：${formatDateTime(status.lastSyncAt)}`
    : "尚未记录采集时间";

  return `<section class="panel pw-panel trae-pw-panel trae-action-panel" aria-label="Trae 浏览器采集状态">
    <div class="pw-head">
      <div class="pw-id">
        <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
        <div>
          <div class="pw-title-row">
            <h2 class="pw-title">Trae 浏览器采集</h2>
            ${pwBadge(status.lastError ? "warn" : "ok", status.lastError ? "已登录 · 采集异常" : busy ? "正在采集" : "已登录")}
          </div>
          <p class="pw-desc">登录态保存在本机浏览器配置目录（${status.headless ? "无头模式" : "有头模式"}），不会上传 Cookie。</p>
        </div>
      </div>
      <span class="pw-poll">${escapeHtml(pollLabel)} · ${status.headless ? "无头模式" : "有头模式"}</span>
    </div>
    <div class="pw-state-layout">
      <div class="pw-state-info">
        <p class="pw-state-title">已登录 Trae</p>
        <p class="pw-text">${escapeHtml(lastSyncText)} · ${
          pollSeconds > 0
            ? `后台每 ${pollSeconds} 秒自动采集一次`
            : "自动采集已关闭，可点击「立即采集」手动获取"
        }。</p>
        ${errorText ? `<p class="pw-error">${escapeHtml(errorText)}</p>` : ""}
      </div>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="trae-sync"${busy ? " disabled" : ""}>${ICONS.refresh}<span>${busy ? "采集中…" : "立即采集"}</span></button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="trae-relogin"${state.traeAction ? " disabled" : ""}>重新登录</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="trae-clear-credentials"${state.traeAction ? " disabled" : ""}>清除凭据</button>
      </div>
    </div>
  </section>`;
}

function renderTraeCard(snapshot, stale) {
  const bucket = snapshot.bucket ?? {};
  const total = numberOrNull(bucket.limit);
  const remaining = numberOrNull(bucket.remaining);
  const used = numberOrNull(bucket.used);
  const percent = computePercent(used, total);
  const isLow = percent !== null && percent >= 85;
  const planName =
    typeof snapshot.planName === "string" && snapshot.planName.trim() !== ""
      ? snapshot.planName.trim()
      : "Trae 账号";
  const planExpiresAt =
    typeof snapshot.planExpiresAt === "string" ? snapshot.planExpiresAt : null;
  const windowUsage = snapshot.windowUsage ?? null;
  const windowTotal = windowUsage ? numberOrNull(windowUsage.totalUsage) : null;
  const windowRange =
    windowUsage && windowUsage.startDate && windowUsage.endDate
      ? `${windowUsage.startDate} ~ ${windowUsage.endDate}`
      : "近 30 天";
  const confidenceLabel =
    CONFIDENCE_LABELS[bucket.confidence] ?? bucket.confidence ?? "接口原值";

  const badges = [
    '<span class="badge badge--blue">Playwright 浏览器</span>',
    `<span class="badge ${bucket.confidence === "exact" ? "badge--violet" : "badge--neutral"}">${escapeHtml(confidenceLabel)}</span>`,
  ];
  if (stale) {
    badges.push('<span class="badge badge--stale">上次成功数据</span>');
  }

  let meterHtml = "";
  if (percent !== null && used !== null && total !== null) {
    meterHtml = `<div class="meter" role="progressbar" aria-label="Trae 积分使用进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${escapeHtml(percentText(percent))}"><span class="meter-fill${isLow ? " is-low" : ""}" style="width:${percent.toFixed(2)}%"></span></div>
      <div class="meter-legend"><span>已用 ${escapeHtml(formatNumber(used))} 积分</span><span>共 ${escapeHtml(formatNumber(total))} 积分 · 已用 ${escapeHtml(percentText(percent))}%</span></div>`;
  }

  const balanceFootnote =
    total !== null && remaining !== null && used !== null
      ? `当前套餐：${planName}。积分按 Trae 套餐与奖励规则扣减，剩余为 0 的批次可能不在页面展示。`
      : remaining === null && total === null
        ? "Trae 暂未返回可用积分，请稍后刷新重试。"
        : "Trae 接口只返回了部分积分数据，请以官方用量页为准。";

  let insightHtml;
  if (windowUsage && windowTotal !== null) {
    insightHtml = `<p class="insight-label">近 30 天消耗</p>
      <div class="expiry-amount"><strong>${escapeHtml(formatNumber(windowTotal))}</strong><span>积分</span></div>
      <p class="expiry-reason">统计区间 ${escapeHtml(windowRange)}</p>
      <div class="countdown">${ICONS.calendar}<span>${
        planExpiresAt
          ? `套餐到期 ${escapeHtml(formatDateTime(planExpiresAt))}`
          : "数据来自 Trae 用量页"
      }</span></div>`;
  } else {
    insightHtml = `<p class="insight-label">周期消耗</p>
      <div class="insight-empty"><strong>${escapeHtml(formatNumber(windowTotal))}</strong><span>Trae 用量窗口接口暂未返回数据，当前展示权益接口中的套餐与积分信息。</span></div>
      <p class="expiry-reason">${
        planExpiresAt
          ? `套餐到期 ${escapeHtml(formatDateTime(planExpiresAt))}`
          : `当前套餐：${escapeHtml(planName)}`
      }</p>`;
  }

  const rawPacks = Array.isArray(snapshot.packs) ? snapshot.packs : [];
  const eligiblePacks = rawPacks.filter(
    (pack) =>
      (numberOrNull(pack.remaining) ?? 0) > 0 || (numberOrNull(pack.total) ?? 0) > 0,
  );
  const visibleLimit = Math.max(
    TRAE_PACK_PAGE_SIZE,
    numberOrNull(state.traePacksVisible) ?? TRAE_PACK_PAGE_SIZE,
  );
  const packs = eligiblePacks.slice(0, visibleLimit);
  const remainingPackCount = Math.max(eligiblePacks.length - packs.length, 0);
  const packToggleHtml =
    eligiblePacks.length > TRAE_PACK_PAGE_SIZE && packs.length > 0
      ? `<div class="batch-actions"><button type="button" class="link-button" data-action="trae-load-more">${
          remainingPackCount > 0
            ? `加载更多（还有 ${remainingPackCount} 个）`
            : "收起积分包"
        }</button></div>`
      : "";
  const packListHtml =
    packs.length > 0
      ? `<div class="trae-pack-list">${packs
          .map((pack) => {
            const expiresText = pack.expiresAt
              ? `到期 ${formatDateTime(pack.expiresAt)}`
              : "未返回到期时间";
            const productText = pack.productType ? ` · 类型 ${pack.productType}` : "";
            return `<div class="trae-pack-row">
              <div class="trae-pack-info">
                <span class="trae-pack-name">${escapeHtml(pack.label || "Trae 积分包")}</span>
                <span class="trae-pack-meta">${escapeHtml(expiresText + productText)}</span>
              </div>
              <div class="trae-pack-amount">
                <strong>${escapeHtml(formatNumber(pack.remaining))} / ${escapeHtml(formatNumber(pack.total))}</strong>
                <span>剩余 / 总额（积分）</span>
              </div>
            </div>`;
          })
          .join("")}</div>${packToggleHtml}`
      : `<p class="trae-pack-meta">当前权益接口没有返回可展示的积分包明细。</p>`;

  return `<section class="panel quota-card trae-card${stale ? " is-stale" : ""}" aria-label="Trae 积分与用量">
    <div class="platform-head">
      <div class="platform-id">
        <span class="platform-logo trae-logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"><path d="M5 5.5h14v3.6h-5.1v9.4h-3.8V9.1H5V5.5Z" fill="currentColor"/></svg>
        </span>
        <div>
          <div class="platform-title-row">
            <h2 class="platform-title">Trae CN</h2>
            <span class="platform-tag">网页用量</span>
            <span class="platform-tag tag-trae">${escapeHtml(planName)}</span>
          </div>
          <p class="platform-sub">AI IDE · 积分与周期消耗</p>
        </div>
      </div>
      <div class="platform-status">
        <span class="status-dot${stale ? " is-stale" : ""}" aria-hidden="true"></span>
        <span>${stale ? "上次同步" : "已同步"}</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtml(formatDateTime(snapshot.fetchedAt))}</span>
      </div>
    </div>

    <div class="metric-grid">
      <div class="balance-card">
        <div class="metric-label-row">
          <p class="metric-label">剩余积分</p>
          <div class="badge-row">${badges.join("")}</div>
        </div>
        <div class="balance-line">
          <span class="balance-value${isLow ? " is-low" : ""}">${escapeHtml(formatNumber(remaining))}</span>
          <span class="balance-unit">积分</span>
        </div>
        ${meterHtml}
        <p class="balance-footnote">${escapeHtml(balanceFootnote)}</p>
      </div>
      <aside class="insight-card" aria-label="Trae 周期消耗">
        ${insightHtml}
      </aside>
    </div>

    <section class="breakdown" aria-label="Trae 积分包">
      <div class="section-head">
        <div>
          <h3 class="section-title">积分包 / 批次</h3>
          <p class="section-sub">按到期时间排序；默认展示前 6 个有余额的积分包，可点击「加载更多」查看全部，完整明细请前往官方用量页查看。</p>
        </div>
        <span class="chip">${escapeHtml(String(eligiblePacks.length))} 个积分包</span>
      </div>
      ${packListHtml}
    </section>

    <p class="source-note">${escapeHtml(snapshot.sourceNote || "")}。<a class="ds-usage-link" href="${TRAE_USAGE_URL}" target="_blank" rel="noopener noreferrer">在 Trae 官方页面查看用量明细 ↗</a></p>
  </section>`;
}

function renderTrae() {
  const root = elements.traePanel;
  updatePlatformTabStatus();
  if (!root) {
    return;
  }
  if (state.traeUnavailable) {
    setHtmlIfChanged(root, "");
    return;
  }

  const status = state.traeStatus;
  const envelope = state.traeEnvelope;
  const waiting =
    status &&
    (status.loginActive === true ||
      status.loginState === "starting" ||
      status.loginState === "waiting_login");

  if (waiting) {
    const starting =
      state.traeAction === "login" || status.loginState === "starting";
    setHtmlIfChanged(
      root,
      `<section class="panel pw-panel trae-pw-panel trae-login-panel" aria-label="Trae 扫码登录">
      <div class="pw-head">
        <div class="pw-id">
          <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <div class="pw-title-row">
              <h2 class="pw-title">Trae 扫码登录</h2>
              ${pwBadge("info", starting ? "正在启动" : "等待扫码")}
            </div>
            <p class="pw-desc">Trae 个人用量页需要豆包 / 飞书账号登录。扫码成功后会自动采集积分、套餐与周期消耗；登录态保存在本机浏览器配置目录。</p>
          </div>
        </div>
        <span class="pw-poll">${status.headless ? "无头模式" : "有头模式"}</span>
      </div>
      ${buildTraeWaitingBody(status)}
    </section>`,
    );
    return;
  }

  const banners = [];
  let content = "";

  if (!envelope) {
    if (state.traeRequestError) {
      banners.push(renderBanner("danger", "无法连接 QuotaRadar 服务", state.traeRequestError));
      content = renderTraeSetupPanel(state.traeRequestError, "setup");
    } else if (state.traeLoading) {
      content = `<section class="panel loading-panel" aria-label="正在加载 Trae 积分">
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-row" style="height: 120px"></div>
      </section>`;
    } else {
      content = renderTraeSetupPanel("", "setup");
    }
  } else {
    const errorMessage = envelope.error?.message ?? "";
    const snapshot =
      envelope.snapshot && envelope.snapshot.provider === "trae"
        ? envelope.snapshot
        : null;

    if (state.traeRequestError) {
      banners.push(
        renderBanner(
          "danger",
          "Trae 刷新失败",
          snapshot
            ? `${state.traeRequestError} 下面展示的是上次成功同步的数据。`
            : state.traeRequestError,
        ),
      );
    }

    if (envelope.status === "ok" && snapshot) {
      const stale = Boolean(envelope.stale);
      if (stale) {
        banners.push(
          renderBanner(
            "warning",
            "Trae 采集数据已过期",
            `请点击右上角「刷新额度」重新采集；下面展示的是 ${formatDateTime(snapshot.fetchedAt)} 的数据。`,
          ),
        );
      }
      if (
        status &&
        status.loggedIn !== true &&
        (status.loginState === "expired" ||
          status.loginState === "error" ||
          status.error ||
          status.lastError)
      ) {
        banners.push(
          renderBanner(
            "warning",
            "Trae 登录态已失效",
            status.error || status.lastError || "请重新扫码登录 Trae，以继续更新积分与用量。",
          ),
        );
      }
      content = renderTraeCard(snapshot, stale) + buildTraeActionPanel(status);
    } else if (envelope.status === "not_configured") {
      if (status && status.loggedIn === true) {
        content = `<section class="panel state-panel trae-setup-panel" aria-label="Trae 等待首次采集">
            <div class="state-head">
              <span class="state-icon trae-state-icon" aria-hidden="true">${ICONS.key}</span>
              <div>
                <h2 class="state-title">Trae 已登录，正在等待首次采集</h2>
                <p class="state-desc">后台正在读取 Trae 积分与用量，稍等片刻，或点击下方「立即采集」。</p>
              </div>
            </div>
            <div class="state-actions">
              <button class="btn btn-primary btn-sm" type="button" data-action="trae-sync"${state.traeAction ? " disabled" : ""}>${ICONS.refresh}<span>立即采集</span></button>
              <button class="btn btn-secondary btn-sm" type="button" data-action="trae-clear-credentials"${state.traeAction ? " disabled" : ""}>清除凭据</button>
            </div>
          </section>` + buildTraeActionPanel(status);
      } else {
        content = renderTraeSetupPanel(errorMessage, "setup") + buildTraeActionPanel(status);
      }
    } else if (envelope.status === "error" && snapshot) {
      banners.push(
        renderBanner(
          "warning",
          "Trae 积分刷新失败，正在显示上次成功数据",
          `${errorMessage || "请稍后重试。"} 数据时间为 ${formatDateTime(snapshot.fetchedAt)}。`,
        ),
      );
      content = renderTraeCard(snapshot, true) + buildTraeActionPanel(status);
    } else if (envelope.status === "auth_required") {
      content = renderTraeSetupPanel(errorMessage, "auth") + buildTraeActionPanel(status);
    } else {
      if (!state.traeRequestError) {
        banners.push(
          renderBanner("danger", "Trae 积分查询失败", errorMessage || "请稍后重试。"),
        );
      }
      content =
        renderTraeSetupPanel(errorMessage || "请稍后重试。", "auth") +
        buildTraeActionPanel(status);
    }
  }

  setHtmlIfChanged(
    root,
    `${
      banners.length > 0 ? `<div class="banners">${banners.join("")}</div>` : ""
    }${content}`,
  );
}

async function loadTrae(force = false, mode = "auto") {
  if (state.traeLoading) {
    return;
  }
  const useSync =
    mode === "sync" || (force && state.traeStatus?.loggedIn === true);
  const showBusy = useSync || force || !state.traeEnvelope;

  state.traeLoading = true;
  state.traeBusy = showBusy;
  updateHeaderLoadingUi();
  updatePlatformTabStatus();
  if (showBusy && state.activePlatform === "trae") {
    elements.lastChecked.textContent = useSync
      ? "正在同步 Trae 积分…"
      : "正在读取 Trae 数据…";
  }

  try {
    const response = await fetch(
      useSync ? "/api/trae/playwright/sync" : "/api/trae/quota",
      {
        method: useSync ? "POST" : "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || typeof payload.status !== "string") {
      const message =
        payload?.error?.message || `Trae 接口响应异常（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.traeEnvelope = payload;
    state.traeRequestError = null;
    if (useSync && payload.status === "ok" && state.traeStatus) {
      state.traeStatus = {
        ...state.traeStatus,
        loggedIn: true,
        lastSyncAt: payload.snapshot?.fetchedAt ?? state.traeStatus.lastSyncAt,
        lastError: null,
      };
    }
  } catch (error) {
    const isNetworkError =
      error instanceof TypeError ||
      (error instanceof Error &&
        /Failed to fetch|NetworkError|Load failed|fetch resource/i.test(error.message));
    state.traeRequestError = isNetworkError
      ? "无法连接 QuotaRadar 本地服务，请确认服务已启动。"
      : error instanceof Error
        ? error.message
        : "Trae 积分查询失败";
  } finally {
    state.traeLoading = false;
    state.traeBusy = false;
    updateHeaderLoadingUi();
    renderTrae();
    updateLastChecked();
    if (useSync) {
      void refreshTraeStatus();
    }
  }
}

let traeStatusPollTimer = null;

function scheduleTraeStatusPoll() {
  if (traeStatusPollTimer) {
    clearTimeout(traeStatusPollTimer);
  }
  const status = state.traeStatus;
  const fast =
    Boolean(state.traeAction) ||
    !status ||
    status.loginActive === true ||
    status.syncing === true ||
    status.loginState === "starting" ||
    status.loginState === "waiting_login";
  traeStatusPollTimer = setTimeout(() => {
    void refreshTraeStatus();
  }, fast ? 2_000 : 15_000);
}

async function refreshTraeStatus() {
  try {
    const response = await fetch("/api/trae/playwright/status", {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (response.status === 404) {
      state.traeUnavailable = true;
      renderTrae();
      return;
    }
    if (!response.ok) {
      throw new Error(`Trae status HTTP ${response.status}`);
    }

    const status = await response.json();
    if (!status || typeof status.loginState !== "string") {
      throw new Error("Trae status payload invalid");
    }

    const previous = state.traeStatus;
    state.traeStatus = status;
    state.traeUnavailable = false;
    renderTrae();

    const loginJustCompleted =
      previous &&
      (previous.loginActive === true ||
        previous.loginState === "starting" ||
        previous.loginState === "waiting_login") &&
      status.loginState === "authenticated" &&
      status.loggedIn === true;

    if (loginJustCompleted) {
      state.traePacksVisible = TRAE_PACK_PAGE_SIZE;
      if (state.traeLoading) {
        setTimeout(() => {
          void loadTrae(false);
        }, 600);
      } else {
        await loadTrae(false);
      }
    } else if (
      status.loggedIn === true &&
      state.traeEnvelope?.status === "not_configured" &&
      !state.traeLoading
    ) {
      await loadTrae(false);
    } else if (
      status.loggedIn !== true &&
      (status.loginState === "expired" || status.loginState === "error") &&
      state.traeEnvelope &&
      state.traeEnvelope.status !== "not_configured" &&
      state.traeEnvelope.status !== "auth_required" &&
      !state.traeLoading
    ) {
      // Session expired in the background: refresh the quota envelope so the
      // page leaves the old account's data and returns to the login page.
      await loadTrae(false);
    }
  } catch {
    // Keep the previous state on transient status-poll failures.
  } finally {
    scheduleTraeStatusPoll();
  }
}

function setTraeLocalError(message) {
  const base = state.traeStatus;
  if (base) {
    const keepLoggedIn = base.loggedIn === true;
    state.traeStatus = {
      ...base,
      loginState: keepLoggedIn ? base.loginState : "error",
      loginActive: false,
      message: null,
      error: keepLoggedIn ? base.error : message,
      lastError: message,
    };
  } else {
    state.traeStatus = {
      loggedIn: false,
      loginState: "error",
      loginActive: false,
      syncing: false,
      message: null,
      error: message,
      hasScreenshot: false,
      screenshotVersion: null,
      lastSyncAt: null,
      lastError: message,
      pollSeconds: 300,
      headless: true,
      updatedAt: new Date().toISOString(),
    };
  }
  state.traeUnavailable = false;
  renderTrae();
}

async function startTraeLogin(reset) {
  if (state.traeAction) {
    return;
  }
  state.traeAction = "login";
  updateHeaderLoadingUi();
  renderTrae();

  try {
    const response = await fetch("/api/trae/playwright/login/start", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ reset: Boolean(reset) }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      const message =
        payload?.error?.message || `启动 Trae 登录失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    if (payload && typeof payload.loginState === "string") {
      state.traeStatus = payload;
      state.traeUnavailable = false;
    }
  } catch (error) {
    setTraeLocalError(
      error instanceof Error ? error.message : "启动 Trae 登录失败。",
    );
  } finally {
    state.traeAction = null;
    updateHeaderLoadingUi();
    await refreshTraeStatus();
  }
}

async function cancelTraeLogin() {
  if (state.traeAction) {
    return;
  }
  state.traeAction = "login";
  updateHeaderLoadingUi();
  renderTrae();
  try {
    await fetch("/api/trae/playwright/login/cancel", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
  } catch {
    // refreshTraeStatus will surface the actual server state below.
  } finally {
    state.traeAction = null;
    updateHeaderLoadingUi();
    await refreshTraeStatus();
  }
}

async function runTraeSync() {
  if (state.traeLoading || state.traeAction) {
    return;
  }
  state.traeAction = "sync";
  updateHeaderLoadingUi();
  renderTrae();
  try {
    await loadTrae(false, "sync");
  } finally {
    state.traeAction = null;
    updateHeaderLoadingUi();
    await refreshTraeStatus();
  }
}

async function clearTraeCredentials() {
  if (state.traeAction || state.traeLoading) {
    return;
  }
  if (
    !window.confirm(
      "确定清除本机保存的 Trae 登录态吗？清除后会删除浏览器会话、登录标记与缓存数据并返回登录页，需要重新扫码登录。",
    )
  ) {
    return;
  }
  state.traeAction = "clear-credentials";
  state.traeRequestError = null;
  updateHeaderLoadingUi();
  renderTrae();
  try {
    const response = await fetch("/api/trae/credentials", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || (payload && payload.ok === false)) {
      throw new Error(
        payload?.error?.message || `清除 Trae 凭据失败（HTTP ${response.status}）。`,
      );
    }
    state.traeRequestError = null;
    state.traeEnvelope = notConfiguredEnvelope(
      "TRAE_NOT_CONFIGURED",
      "尚未登录 Trae，请在下方启动扫码登录。",
    );
    if (state.traeStatus) {
      state.traeStatus = {
        ...state.traeStatus,
        loggedIn: false,
        loginState: "idle",
        loginActive: false,
        syncing: false,
        message: null,
        error: null,
        hasScreenshot: false,
        screenshotVersion: null,
        lastSyncAt: null,
        lastError: null,
        updatedAt: new Date().toISOString(),
      };
    }
  } catch (error) {
    setTraeLocalError(
      error instanceof Error ? error.message : "清除 Trae 凭据失败。",
    );
  } finally {
    state.traeAction = null;
    updateHeaderLoadingUi();
    renderTrae();
    updateLastChecked();
    void refreshTraeStatus();
  }
}

/* ---------- Qoder CN ---------- */

const QODER_USAGE_URL = "https://qoder.com.cn/account/usage";

function buildQoderWaitingBody(status) {
  const starting =
    state.qoderAction === "login" || status.loginState === "starting";
  const hasQr =
    status.hasScreenshot === true &&
    status.screenshotVersion !== null &&
    status.screenshotVersion !== undefined;

  if (starting && !hasQr) {
    return `<div class="pw-loading-block">
      <span class="pw-spinner pw-spinner--lg" aria-hidden="true"></span>
      <div>
        <strong>正在启动浏览器并加载 Qoder CN 登录页…</strong>
        <p>首次加载阿里云登录页可能需要十几秒，请稍候。</p>
      </div>
    </div>`;
  }

  const disabledAttr = state.qoderAction ? " disabled" : "";
  const message = status.message || "请在登录页使用阿里云账号完成登录。";
  const qrBlock = hasQr
    ? `<div class="pw-qr-card">
        <img class="pw-qr-image" src="/api/qoder/playwright/login/screenshot?v=${encodeURIComponent(String(status.screenshotVersion))}" alt="Qoder CN 登录页截图" width="300" height="300" />
        <span class="pw-qr-caption">${status.headless ? "阿里云账号登录页截图" : "登录页截图 · 有头模式请直接在浏览器窗口登录"}</span>
      </div>`
    : "";

  return `<div class="pw-qr-layout${hasQr ? "" : " pw-qr-layout--empty"}">
    ${qrBlock}
    <div class="pw-qr-info">
      <h3 class="pw-subtitle">${starting ? "正在准备登录页…" : "使用阿里云账号登录 Qoder CN"}</h3>
      <p class="pw-text">${escapeHtml(message)}</p>
      <ul class="pw-tips">
        <li>无头模式下请在登录页截图对应的浏览器中无法直接输入；推荐在你自己的浏览器登录后复制 Cookie 到 <span class="code-inline" style="word-break:break-all">.secrets/qoder.cookie</span>，或设置 <span class="code-inline">QODER_COOKIE</span>，点「启动 Qoder CN 登录」即可直连采集</li>
        <li>也可以设置 <span class="code-inline">PLAYWRIGHT_HEADLESS=false</span> 打开可见浏览器窗口，在窗口内输入阿里云账号密码登录</li>
        <li>登录页超时或失效时点击「刷新登录页」重新加载</li>
      </ul>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="qoder-refresh-qr"${disabledAttr}>刷新登录页</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="qoder-cancel-login"${disabledAttr}>取消登录</button>
      </div>
    </div>
  </div>`;
}

function buildCookieForm(idPrefix, placeholder, note, formError = null) {
  const cookiePlatformLabel =
    idPrefix === "antdigital"
      ? "蚂蚁数科 MaaS"
      : idPrefix === "qiniu"
        ? "七牛云"
      : idPrefix === "ark"
        ? "火山方舟"
      : idPrefix === "qoder"
        ? "Qoder CN"
        : idPrefix === "loomy"
          ? "Loomy"
          : idPrefix === "workbuddy"
            ? "WorkBuddy"
            : "豆包工作";
  return `<div class="cookie-form" aria-label="粘贴 ${cookiePlatformLabel} Cookie">
    <label class="cookie-form-label" for="${idPrefix}-cookie-input">或者直接粘贴 Cookie（后端会写入本机 .secrets/ 文件，不需要手动编辑）</label>
    <textarea id="${idPrefix}-cookie-input" class="cookie-form-input" rows="3" placeholder="${placeholder}" spellcheck="false" autocomplete="off"></textarea>
    <div class="pw-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="${idPrefix}-save-cookie">保存并采集</button>
      <button class="btn btn-secondary btn-sm" type="button" data-action="${idPrefix}-clear-cookie">清除凭据</button>
    </div>
    ${formError ? `<p class="cookie-form-error">${escapeHtml(formError)}</p>` : ""}
    <p class="cookie-form-note">${note}</p>
  </div>`;
}

function renderQoderSetupPanel(message, tone = "setup") {
  const isAuth = tone === "auth";
  const icon = isAuth ? ICONS.shield : ICONS.key;
  const iconClass = isAuth ? "state-icon state-icon--warm" : "state-icon qoder-state-icon";
  const title = isAuth ? "Qoder CN 登录需要更新" : "接入 Qoder CN（账号用量）";
  const description = isAuth
    ? `${escapeHtml(message || "Qoder CN 登录态无效或已过期。")} 请重新登录以继续采集 Credits 用量。`
    : `${escapeHtml(message || "尚未登录 Qoder CN。")} Qoder CN 个人用量页没有公开 API，QuotaRadar 通过 Playwright 打开官方用量页，使用阿里云账号登录一次后在本机持久化登录态，并定时采集套餐与资源包 Credits。`;

  return `<section class="panel state-panel trae-setup-panel" aria-label="配置 Qoder CN 登录态">
    <div class="state-head">
      <span class="${iconClass}" aria-hidden="true">${icon}</span>
      <div>
        <h2 class="state-title">${title}</h2>
        <p class="state-desc">${description}</p>
      </div>
    </div>
    <ol class="steps">
      <li class="step">
        <span class="step-index">1</span>
        <div class="step-body"><p>点击下方「启动 Qoder CN 登录」，后台会打开用量页并跳转阿里云登录页。</p></div>
      </li>
      <li class="step">
        <span class="step-index">2</span>
        <div class="step-body"><p>使用<strong>阿里云账号密码或手机验证码</strong>完成登录（需已注册 Qoder CN 的阿里云账号）；如登录页展示二维码，也可用阿里云 App 扫码。</p></div>
      </li>
      <li class="step">
        <span class="step-index">3</span>
        <div class="step-body"><p>登录成功后自动采集套餐 Credits、加量资源包与到期时间；之后按间隔自动更新，也可以点击「立即采集」。</p></div>
      </li>
      <li class="step">
        <span class="step-index">4</span>
        <div class="step-body"><p>无头模式不方便输入账号密码？推荐 Cookie 直连：在你自己的浏览器登录 <span class="code-inline">qoder.com.cn/account/usage</span>，复制请求的 <strong>Cookie 请求头</strong>，粘贴到下方输入框点击「保存并采集」，后端会写入 <span class="code-inline">.secrets/qoder.cookie</span> 并立即采集。</p></div>
      </li>
    </ol>
    ${buildCookieForm(
      "qoder",
      "粘贴 qoder.com.cn 请求头里的完整 Cookie（可带 Cookie: 前缀，建议包含 qoder_csrf_token）",
      "保存后立即用 Cookie 直连采集一次；Cookie 过期或无效时会返回本页，重新粘贴即可。若设置了环境变量 QODER_COOKIE，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
    )}
    <p class="state-note">${ICONS.info}<span>登录态只保存在本机 <span class="code-inline">.secrets/qoder-profile</span> 或 <span class="code-inline">.secrets/qoder.cookie</span>，不会上传 Cookie。Qoder CN 用量接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；详细用量以 <a class="ds-inline-link" href="${QODER_USAGE_URL}" target="_blank" rel="noopener noreferrer">Qoder CN 官方用量页</a> 为准。</span></p>
    <div class="state-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="qoder-login">${ICONS.refresh}<span>${isAuth ? "重新登录" : "启动 Qoder CN 登录"}</span></button>
    </div>
  </section>`;
}

function buildQoderActionPanel(status) {
  if (!status) {
    return "";
  }
  const loggedIn = status.loggedIn === true;

  if (!loggedIn) {
    const hasError =
      status.error ||
      status.lastError ||
      status.loginState === "error" ||
      status.loginState === "expired";
    if (!hasError) {
      return "";
    }
    const errorText =
      status.error || status.lastError || "Qoder CN 登录态已失效，请重新登录。";
    return `<section class="panel pw-panel trae-pw-panel trae-action-panel" aria-label="Qoder CN 登录状态">
      <div class="pw-head">
        <div class="pw-id">
          <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <div class="pw-title-row"><h2 class="pw-title">Qoder CN 浏览器采集</h2>${pwBadge("warn", "需要登录")}</div>
            <p class="pw-desc">登录态已失效或需要更新，重新登录后会自动采集最新 Credits 用量。</p>
          </div>
        </div>
      </div>
      <div class="pw-state-layout">
        <div class="pw-state-info">
          <p class="pw-state-title">等待重新登录</p>
          <p class="pw-error">${escapeHtml(errorText)}</p>
        </div>
        <div class="pw-actions">
          <button class="btn btn-primary btn-sm" type="button" data-action="qoder-login">重新登录</button>
        </div>
      </div>
    </section>`;
  }

  const pollSeconds = Number.isFinite(status.pollSeconds) ? status.pollSeconds : 0;
  const pollLabel = pollSeconds > 0 ? `每 ${pollSeconds} 秒自动采集` : "自动采集已关闭";
  const busy =
    state.qoderAction !== null || status.syncing === true || state.qoderLoading;
  const errorText = status.lastError || status.error || "";
  const lastSyncText = status.lastSyncAt
    ? `上次采集：${formatDateTime(status.lastSyncAt)}`
    : "尚未记录采集时间";

  return `<section class="panel pw-panel trae-pw-panel trae-action-panel" aria-label="Qoder CN 浏览器采集状态">
    <div class="pw-head">
      <div class="pw-id">
        <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
        <div>
          <div class="pw-title-row">
            <h2 class="pw-title">Qoder CN 浏览器采集</h2>
            ${pwBadge(status.lastError ? "warn" : "ok", status.lastError ? "已登录 · 采集异常" : busy ? "正在采集" : "已登录")}
          </div>
          <p class="pw-desc">登录态保存在本机浏览器配置目录（${status.headless ? "无头模式" : "有头模式"}），不会上传 Cookie。</p>
        </div>
      </div>
      <span class="pw-poll">${escapeHtml(pollLabel)} · ${status.headless ? "无头模式" : "有头模式"}</span>
    </div>
    <div class="pw-state-layout">
      <div class="pw-state-info">
        <p class="pw-state-title">已登录 Qoder CN</p>
        <p class="pw-text">${escapeHtml(lastSyncText)} · ${
          pollSeconds > 0
            ? `后台每 ${pollSeconds} 秒自动采集一次`
            : "自动采集已关闭，可点击「立即采集」手动获取"
        }。</p>
        ${errorText ? `<p class="pw-error">${escapeHtml(errorText)}</p>` : ""}
      </div>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="qoder-sync"${busy ? " disabled" : ""}>${ICONS.refresh}<span>${busy ? "采集中…" : "立即采集"}</span></button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="qoder-relogin"${state.qoderAction ? " disabled" : ""}>重新登录</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="qoder-clear-cookie"${state.qoderAction ? " disabled" : ""}>清除凭据</button>
      </div>
    </div>
  </section>`;
}

function renderQoderQuotaGroup(label, group) {
  if (!group) {
    return "";
  }
  const total = numberOrNull(group.total);
  const used = numberOrNull(group.used);
  const remaining = numberOrNull(group.remaining);
  return `<div class="trae-pack-row">
    <div class="trae-pack-info">
      <span class="trae-pack-name">${escapeHtml(label)}</span>
      <span class="trae-pack-meta">已用 ${escapeHtml(formatNumber(used))} Credits</span>
    </div>
    <div class="trae-pack-amount">
      <strong>${escapeHtml(formatNumber(remaining))} / ${escapeHtml(formatNumber(total))}</strong>
      <span>剩余 / 总额（Credits）</span>
    </div>
  </div>`;
}

function renderQoderCard(snapshot, stale) {
  const bucket = snapshot.bucket ?? {};
  const total = numberOrNull(bucket.limit);
  const remaining = numberOrNull(bucket.remaining);
  const used = numberOrNull(bucket.used);
  const percent = computePercent(used, total);
  const isLow = percent !== null && percent >= 85;
  const planName =
    typeof snapshot.planName === "string" && snapshot.planName.trim() !== ""
      ? snapshot.planName.trim()
      : "Qoder CN 账号";
  const nextRefreshAt =
    typeof snapshot.nextRefreshAt === "string" ? snapshot.nextRefreshAt : null;
  const confidenceLabel =
    CONFIDENCE_LABELS[bucket.confidence] ?? bucket.confidence ?? "接口原值";

  const badges = [
    '<span class="badge badge--blue">Playwright 浏览器</span>',
    `<span class="badge ${bucket.confidence === "exact" ? "badge--violet" : "badge--neutral"}">${escapeHtml(confidenceLabel)}</span>`,
  ];
  if (stale) {
    badges.push('<span class="badge badge--stale">上次成功数据</span>');
  }

  let meterHtml = "";
  if (percent !== null && used !== null && total !== null) {
    meterHtml = `<div class="meter" role="progressbar" aria-label="Qoder CN Credits 使用进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${escapeHtml(percentText(percent))}"><span class="meter-fill${isLow ? " is-low" : ""}" style="width:${percent.toFixed(2)}%"></span></div>
      <div class="meter-legend"><span>已用 ${escapeHtml(formatNumber(used))} Credits</span><span>共 ${escapeHtml(formatNumber(total))} Credits · 已用 ${escapeHtml(percentText(percent))}%</span></div>`;
  }

  const balanceFootnote =
    total !== null && remaining !== null && used !== null
      ? `当前方案：${planName}。套餐 Credits 按订阅周期重置，资源包有独立有效期。`
      : "Qoder CN 暂未返回完整额度数据，请以官方用量页为准。";

  const insightHtml = `<p class="insight-label">套餐与重置</p>
    <div class="expiry-amount"><strong>${escapeHtml(planName)}</strong></div>
    <p class="expiry-reason">${
      nextRefreshAt
        ? `下次刷新：${formatDateTime(nextRefreshAt)}`
        : "未返回套餐刷新日期"
    }</p>
    <div class="countdown">${ICONS.calendar}<span>数据来自 Qoder CN 账号用量页</span></div>`;

  const groupRows = [
    renderQoderQuotaGroup("套餐 Credits（Plan）", snapshot.planQuota),
    renderQoderQuotaGroup("加量资源包（Add-on）", snapshot.resourceQuota),
    renderQoderQuotaGroup("专属资源包（Dedicated）", snapshot.dedicatedQuota),
  ].filter(Boolean);

  const rawPacks = Array.isArray(snapshot.packs) ? snapshot.packs : [];
  const eligiblePacks = rawPacks.filter(
    (pack) =>
      (numberOrNull(pack.remaining) ?? 0) > 0 || (numberOrNull(pack.total) ?? 0) > 0,
  );
  const visibleLimit = Math.max(
    QODER_PACK_PAGE_SIZE,
    numberOrNull(state.qoderPacksVisible) ?? QODER_PACK_PAGE_SIZE,
  );
  const packs = eligiblePacks.slice(0, visibleLimit);
  const remainingPackCount = Math.max(eligiblePacks.length - packs.length, 0);
  const packToggleHtml =
    eligiblePacks.length > QODER_PACK_PAGE_SIZE && packs.length > 0
      ? `<div class="batch-actions"><button type="button" class="link-button" data-action="qoder-load-more">${
          remainingPackCount > 0
            ? `加载更多（还有 ${remainingPackCount} 个）`
            : "收起资源包"
        }</button></div>`
      : "";
  const packListHtml =
    packs.length > 0
      ? `<div class="trae-pack-list">${packs
          .map((pack) => {
            const expiresText = pack.expiresAt
              ? `到期 ${formatDateTime(pack.expiresAt)}`
              : "未返回到期时间";
            const statusText = pack.status ? ` · ${pack.status}` : "";
            return `<div class="trae-pack-row">
              <div class="trae-pack-info">
                <span class="trae-pack-name">${escapeHtml(pack.label || "Qoder 资源包")}</span>
                <span class="trae-pack-meta">${escapeHtml(expiresText + statusText)}</span>
              </div>
              <div class="trae-pack-amount">
                <strong>${escapeHtml(formatNumber(pack.remaining))} / ${escapeHtml(formatNumber(pack.total))}</strong>
                <span>剩余 / 总额（Credits）</span>
              </div>
            </div>`;
          })
          .join("")}</div>${packToggleHtml}`
      : `<p class="trae-pack-meta">当前账号没有返回可展示的资源包明细。</p>`;

  const warnings = Array.isArray(snapshot.warnings) ? snapshot.warnings : [];
  const warningsHtml = warnings.length
    ? `<div class="banners" style="margin-top: 14px">${warnings
        .map((warning) => renderBanner("warning", "数据提示", warning))
        .join("")}</div>`
    : "";

  return `<section class="panel quota-card trae-card qoder-card${stale ? " is-stale" : ""}" aria-label="Qoder CN Credits 用量">
    <div class="platform-head">
      <div class="platform-id">
        <span class="platform-logo qoder-logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="2"/><path d="M15.8 15.8 20.5 20.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M8.2 11.2 10.4 13.4 14.2 9.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </span>
        <div>
          <div class="platform-title-row">
            <h2 class="platform-title">Qoder CN</h2>
            <span class="platform-tag">网页用量</span>
            <span class="platform-tag tag-qoder">${escapeHtml(planName)}</span>
          </div>
          <p class="platform-sub">AI 编程平台 · Credits 与资源包</p>
        </div>
      </div>
      <div class="platform-status">
        <span class="status-dot${stale ? " is-stale" : ""}" aria-hidden="true"></span>
        <span>${stale ? "上次同步" : "已同步"}</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtml(formatDateTime(snapshot.fetchedAt))}</span>
      </div>
    </div>

    <div class="metric-grid">
      <div class="balance-card">
        <div class="metric-label-row">
          <p class="metric-label">剩余 Credits</p>
          <div class="badge-row">${badges.join("")}</div>
        </div>
        <div class="balance-line">
          <span class="balance-value${isLow ? " is-low" : ""}">${escapeHtml(formatNumber(remaining))}</span>
          <span class="balance-unit">Credits</span>
        </div>
        ${meterHtml}
        <p class="balance-footnote">${escapeHtml(balanceFootnote)}</p>
      </div>
      <aside class="insight-card" aria-label="Qoder CN 套餐与重置">
        ${insightHtml}
      </aside>
    </div>

    <section class="breakdown" aria-label="Qoder CN 额度分组">
      <div class="section-head">
        <div>
          <h3 class="section-title">额度分组</h3>
          <p class="section-sub">套餐 Credits 与资源包独立计费；下方列出资源包明细与到期时间。</p>
        </div>
        <span class="chip">${escapeHtml(String(eligiblePacks.length))} 个资源包</span>
      </div>
      ${groupRows.length ? `<div class="trae-pack-list">${groupRows.join("")}</div>` : ""}
      ${packListHtml}
    </section>
    ${warningsHtml}

    <p class="source-note">${escapeHtml(snapshot.sourceNote || "")}。<a class="ds-usage-link" href="${QODER_USAGE_URL}" target="_blank" rel="noopener noreferrer">在 Qoder CN 官方页面查看用量明细 ↗</a></p>
  </section>`;
}

function renderQoder() {
  const root = elements.qoderPanel;
  updatePlatformTabStatus();
  if (!root) {
    return;
  }
  if (state.qoderUnavailable) {
    setHtmlIfChanged(root, "");
    return;
  }

  const status = state.qoderStatus;
  const envelope = state.qoderEnvelope;
  const waiting =
    status &&
    (status.loginActive === true ||
      status.loginState === "starting" ||
      status.loginState === "waiting_login");

  if (waiting) {
    const starting =
      state.qoderAction === "login" || status.loginState === "starting";
    setHtmlIfChanged(
      root,
      `<section class="panel pw-panel trae-pw-panel" aria-label="Qoder CN 账号登录">
      <div class="pw-head">
        <div class="pw-id">
          <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <div class="pw-title-row">
              <h2 class="pw-title">Qoder CN 账号登录</h2>
              ${pwBadge("info", starting ? "正在启动" : "等待登录")}
            </div>
            <p class="pw-desc">Qoder CN 账号用量页需要阿里云账号登录。登录成功后会自动采集 Credits 与资源包；登录态保存在本机浏览器配置目录。</p>
          </div>
        </div>
        <span class="pw-poll">${status.headless ? "无头模式" : "有头模式"}</span>
      </div>
      ${buildQoderWaitingBody(status)}
    </section>`,
    );
    return;
  }

  const banners = [];
  let content = "";

  if (!envelope) {
    if (state.qoderRequestError) {
      banners.push(renderBanner("danger", "无法连接 QuotaRadar 服务", state.qoderRequestError));
      content = renderQoderSetupPanel(state.qoderRequestError, "setup");
    } else if (state.qoderLoading) {
      content = `<section class="panel loading-panel" aria-label="正在加载 Qoder CN 用量">
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-row" style="height: 120px"></div>
      </section>`;
    } else {
      content = renderQoderSetupPanel("", "setup");
    }
  } else {
    const errorMessage = envelope.error?.message ?? "";
    const snapshot =
      envelope.snapshot && envelope.snapshot.provider === "qoder"
        ? envelope.snapshot
        : null;

    if (state.qoderRequestError) {
      banners.push(
        renderBanner(
          "danger",
          "Qoder CN 刷新失败",
          snapshot
            ? `${state.qoderRequestError} 下面展示的是上次成功同步的数据。`
            : state.qoderRequestError,
        ),
      );
    }

    if (envelope.status === "ok" && snapshot) {
      const stale = Boolean(envelope.stale);
      if (stale) {
        banners.push(
          renderBanner(
            "warning",
            "Qoder CN 采集数据已过期",
            `请点击右上角「刷新额度」重新采集；下面展示的是 ${formatDateTime(snapshot.fetchedAt)} 的数据。`,
          ),
        );
      }
      if (
        status &&
        status.loggedIn !== true &&
        (status.loginState === "expired" ||
          status.loginState === "error" ||
          status.error ||
          status.lastError)
      ) {
        banners.push(
          renderBanner(
            "warning",
            "Qoder CN 登录态已失效",
            status.error || status.lastError || "请重新登录 Qoder CN，以继续更新 Credits 用量。",
          ),
        );
      }
      content = renderQoderCard(snapshot, stale) + buildQoderActionPanel(status);
    } else if (envelope.status === "not_configured") {
      if (status && status.loggedIn === true) {
        content = `<section class="panel state-panel trae-setup-panel" aria-label="Qoder CN 等待首次采集">
            <div class="state-head">
              <span class="state-icon qoder-state-icon" aria-hidden="true">${ICONS.key}</span>
              <div>
                <h2 class="state-title">Qoder CN 已登录，正在等待首次采集</h2>
                <p class="state-desc">后台正在读取 Qoder CN Credits 用量，稍等片刻，或点击下方「立即采集」。</p>
              </div>
            </div>
            <div class="state-actions">
              <button class="btn btn-primary btn-sm" type="button" data-action="qoder-sync"${state.qoderAction ? " disabled" : ""}>${ICONS.refresh}<span>立即采集</span></button>
              <button class="btn btn-secondary btn-sm" type="button" data-action="qoder-clear-cookie"${state.qoderAction ? " disabled" : ""}>清除凭据</button>
            </div>
          </section>` + buildQoderActionPanel(status);
      } else {
        content = renderQoderSetupPanel(errorMessage, "setup") + buildQoderActionPanel(status);
      }
    } else if (envelope.status === "error" && snapshot) {
      banners.push(
        renderBanner(
          "warning",
          "Qoder CN 用量刷新失败，正在显示上次成功数据",
          `${errorMessage || "请稍后重试。"} 数据时间为 ${formatDateTime(snapshot.fetchedAt)}。`,
        ),
      );
      content = renderQoderCard(snapshot, true) + buildQoderActionPanel(status);
    } else if (envelope.status === "auth_required") {
      content = renderQoderSetupPanel(errorMessage, "auth") + buildQoderActionPanel(status);
    } else {
      if (!state.qoderRequestError) {
        banners.push(
          renderBanner("danger", "Qoder CN 用量查询失败", errorMessage || "请稍后重试。"),
        );
      }
      content =
        renderQoderSetupPanel(errorMessage || "请稍后重试。", "auth") +
        buildQoderActionPanel(status);
    }
  }

  setHtmlIfChanged(
    root,
    `${
      banners.length > 0 ? `<div class="banners">${banners.join("")}</div>` : ""
    }${content}`,
  );
}

async function loadQoder(force = false, mode = "auto") {
  if (state.qoderLoading) {
    return;
  }
  const useSync =
    mode === "sync" || (force && state.qoderStatus?.loggedIn === true);
  const showBusy = useSync || force || !state.qoderEnvelope;

  state.qoderLoading = true;
  state.qoderBusy = showBusy;
  updateHeaderLoadingUi();
  updatePlatformTabStatus();
  if (showBusy && state.activePlatform === "qoder") {
    elements.lastChecked.textContent = useSync
      ? "正在同步 Qoder CN Credits…"
      : "正在读取 Qoder CN 数据…";
  }

  try {
    const response = await fetch(
      useSync ? "/api/qoder/playwright/sync" : "/api/qoder/quota",
      {
        method: useSync ? "POST" : "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || typeof payload.status !== "string") {
      const message =
        payload?.error?.message || `Qoder CN 接口响应异常（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.qoderEnvelope = payload;
    state.qoderRequestError = null;
    if (useSync && payload.status === "ok" && state.qoderStatus) {
      state.qoderStatus = {
        ...state.qoderStatus,
        loggedIn: true,
        lastSyncAt: payload.snapshot?.fetchedAt ?? state.qoderStatus.lastSyncAt,
        lastError: null,
      };
    }
  } catch (error) {
    const isNetworkError =
      error instanceof TypeError ||
      (error instanceof Error &&
        /Failed to fetch|NetworkError|Load failed|fetch resource/i.test(error.message));
    state.qoderRequestError = isNetworkError
      ? "无法连接 QuotaRadar 本地服务，请确认服务已启动。"
      : error instanceof Error
        ? error.message
        : "Qoder CN 用量查询失败";
  } finally {
    state.qoderLoading = false;
    state.qoderBusy = false;
    updateHeaderLoadingUi();
    renderQoder();
    updateLastChecked();
    if (useSync) {
      void refreshQoderStatus();
    }
  }
}

let qoderStatusPollTimer = null;

function scheduleQoderStatusPoll() {
  if (qoderStatusPollTimer) {
    clearTimeout(qoderStatusPollTimer);
  }
  const status = state.qoderStatus;
  const fast =
    Boolean(state.qoderAction) ||
    !status ||
    status.loginActive === true ||
    status.syncing === true ||
    status.loginState === "starting" ||
    status.loginState === "waiting_login";
  qoderStatusPollTimer = setTimeout(() => {
    void refreshQoderStatus();
  }, fast ? 2_000 : 15_000);
}

async function refreshQoderStatus() {
  try {
    const response = await fetch("/api/qoder/playwright/status", {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (response.status === 404) {
      state.qoderUnavailable = true;
      renderQoder();
      return;
    }
    if (!response.ok) {
      throw new Error(`Qoder CN status HTTP ${response.status}`);
    }

    const status = await response.json();
    if (!status || typeof status.loginState !== "string") {
      throw new Error("Qoder CN status payload invalid");
    }

    const previous = state.qoderStatus;
    state.qoderStatus = status;
    state.qoderUnavailable = false;
    renderQoder();

    const loginJustCompleted =
      previous &&
      (previous.loginActive === true ||
        previous.loginState === "starting" ||
        previous.loginState === "waiting_login") &&
      status.loginState === "authenticated" &&
      status.loggedIn === true;

    if (loginJustCompleted) {
      state.qoderPacksVisible = QODER_PACK_PAGE_SIZE;
      if (state.qoderLoading) {
        setTimeout(() => {
          void loadQoder(false);
        }, 600);
      } else {
        await loadQoder(false);
      }
    } else if (
      status.loggedIn === true &&
      state.qoderEnvelope?.status === "not_configured" &&
      !state.qoderLoading
    ) {
      await loadQoder(false);
    }
  } catch {
    // Keep the previous state on transient status-poll failures.
  } finally {
    scheduleQoderStatusPoll();
  }
}

function setQoderLocalError(message) {
  const base = state.qoderStatus;
  if (base) {
    const keepLoggedIn = base.loggedIn === true;
    state.qoderStatus = {
      ...base,
      loginState: keepLoggedIn ? base.loginState : "error",
      loginActive: false,
      message: null,
      error: keepLoggedIn ? base.error : message,
      lastError: message,
    };
  } else {
    state.qoderStatus = {
      loggedIn: false,
      loginState: "error",
      loginActive: false,
      syncing: false,
      message: null,
      error: message,
      hasScreenshot: false,
      screenshotVersion: null,
      lastSyncAt: null,
      lastError: message,
      pollSeconds: 300,
      headless: true,
      updatedAt: new Date().toISOString(),
    };
  }
  state.qoderUnavailable = false;
  renderQoder();
}

async function startQoderLogin(reset) {
  if (state.qoderAction) {
    return;
  }
  state.qoderAction = "login";
  updateHeaderLoadingUi();
  renderQoder();

  try {
    const response = await fetch("/api/qoder/playwright/login/start", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ reset: Boolean(reset) }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      const message =
        payload?.error?.message || `启动 Qoder CN 登录失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    if (payload && typeof payload.loginState === "string") {
      state.qoderStatus = payload;
      state.qoderUnavailable = false;
    }
  } catch (error) {
    setQoderLocalError(
      error instanceof Error ? error.message : "启动 Qoder CN 登录失败。",
    );
  } finally {
    state.qoderAction = null;
    updateHeaderLoadingUi();
    await refreshQoderStatus();
  }
}

async function cancelQoderLogin() {
  if (state.qoderAction) {
    return;
  }
  state.qoderAction = "login";
  updateHeaderLoadingUi();
  renderQoder();
  try {
    await fetch("/api/qoder/playwright/login/cancel", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
  } catch {
    // refreshQoderStatus will surface the actual server state below.
  } finally {
    state.qoderAction = null;
    updateHeaderLoadingUi();
    await refreshQoderStatus();
  }
}

async function runQoderSync() {
  if (state.qoderLoading || state.qoderAction) {
    return;
  }
  state.qoderAction = "sync";
  updateHeaderLoadingUi();
  renderQoder();
  try {
    await loadQoder(false, "sync");
  } finally {
    state.qoderAction = null;
    updateHeaderLoadingUi();
    await refreshQoderStatus();
  }
}

async function saveQoderCookie() {
  if (state.qoderAction || state.qoderLoading) {
    return;
  }
  const input = document.getElementById("qoder-cookie-input");
  const raw = input instanceof HTMLTextAreaElement ? input.value : "";
  if (!raw.trim()) {
    setQoderLocalError("请先粘贴 qoder.com.cn 的 Cookie 请求头。");
    return;
  }
  state.qoderAction = "save-cookie";
  updateHeaderLoadingUi();
  renderQoder();
  try {
    const response = await fetch("/api/qoder/cookie", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ cookie: raw }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || payload.ok !== true) {
      const message =
        payload?.error?.message || `保存 Cookie 失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.qoderRequestError = null;
    if (payload.quota && typeof payload.quota.status === "string") {
      state.qoderEnvelope = payload.quota;
      renderQoder();
      updateLastChecked();
      await refreshQoderStatus();
    } else {
      await refreshQoderStatus();
      await loadQoder(true);
    }
  } catch (error) {
    setQoderLocalError(
      error instanceof Error ? error.message : "保存 Qoder CN Cookie 失败。",
    );
  } finally {
    state.qoderAction = null;
    updateHeaderLoadingUi();
  }
}

async function clearQoderCookie() {
  if (state.qoderAction) {
    return;
  }
  if (
    !window.confirm(
      "确定清除本机保存的 Qoder CN Cookie 与浏览器登录态吗？清除后会返回接入页，可以粘贴新的 Cookie。",
    )
  ) {
    return;
  }
  state.qoderAction = "clear-cookie";
  updateHeaderLoadingUi();
  renderQoder();
  try {
    const response = await fetch("/api/qoder/cookie", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || (payload && payload.ok === false)) {
      throw new Error(
        payload?.error?.message || `清除 Qoder CN 凭据失败（HTTP ${response.status}）。`,
      );
    }
    state.qoderRequestError = null;
    state.qoderEnvelope = notConfiguredEnvelope(
      "QODER_NOT_CONFIGURED",
      "尚未登录 Qoder CN，请在下方粘贴 Cookie 或启动账号登录。",
    );
    if (state.qoderStatus) {
      state.qoderStatus = {
        ...state.qoderStatus,
        loggedIn: false,
        loginState: "idle",
        loginActive: false,
        syncing: false,
        message: null,
        error: null,
        hasScreenshot: false,
        screenshotVersion: null,
        lastSyncAt: null,
        lastError: null,
        updatedAt: new Date().toISOString(),
      };
    }
  } catch (error) {
    setQoderLocalError(
      error instanceof Error ? error.message : "清除 Qoder CN 凭据失败。",
    );
  } finally {
    state.qoderAction = null;
    updateHeaderLoadingUi();
    renderQoder();
    updateLastChecked();
    void refreshQoderStatus();
  }
}

/* ---------- Loomy ---------- */

const LOOMY_USAGE_URL = "https://loomy.xunfei.cn/profile/usage";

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

function buildLoomyWaitingBody(status) {
  const starting =
    state.loomyAction === "login" || status.loginState === "starting";
  const hasShot =
    status.hasScreenshot === true &&
    status.screenshotVersion !== null &&
    status.screenshotVersion !== undefined;

  if (starting && !hasShot) {
    return `<div class="pw-loading-block">
      <span class="pw-spinner pw-spinner--lg" aria-hidden="true"></span>
      <div>
        <strong>正在启动浏览器并加载 Loomy 登录页…</strong>
        <p>首次加载 Loomy 登录页可能需要十几秒，请稍候。</p>
      </div>
    </div>`;
  }

  const disabledAttr = state.loomyAction ? " disabled" : "";
  const message = status.message || "请在登录页使用手机号与短信验证码完成登录。";
  const shotBlock = hasShot
    ? `<div class="pw-qr-card">
        <img class="pw-qr-image" src="/api/loomy/playwright/login/screenshot?v=${encodeURIComponent(String(status.screenshotVersion))}" alt="Loomy 登录页截图" width="320" height="230" />
        <span class="pw-qr-caption">${status.headless ? "Loomy 登录页截图" : "登录页截图 · 有头模式请直接在浏览器窗口登录"}</span>
      </div>`
    : "";

  return `<div class="pw-qr-layout${hasShot ? "" : " pw-qr-layout--empty"}">
    ${shotBlock}
    <div class="pw-qr-info">
      <h3 class="pw-subtitle">${starting ? "正在准备登录页…" : "使用手机号验证码登录 Loomy"}</h3>
      <p class="pw-text">${escapeHtml(message)}</p>
      <ul class="pw-tips">
        <li>无头模式的截图无法直接输入手机号；推荐直接粘贴 Cookie：在你已登录 Loomy 的浏览器或桌面端复制 <span class="code-inline">loomy_web_session</span> 请求头，填入下方 Cookie 输入框保存并采集</li>
        <li>也可以设置 <span class="code-inline">PLAYWRIGHT_HEADLESS=false</span> 打开可见浏览器窗口，在窗口内输入手机号并完成短信验证</li>
        <li>登录成功后会自动采集积分与用量并刷新上方看板</li>
      </ul>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="loomy-refresh-qr"${disabledAttr}>刷新登录页</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="loomy-cancel-login"${disabledAttr}>取消登录</button>
      </div>
    </div>
  </div>`;
}

function renderLoomySetupPanel(message, tone = "setup") {
  const isAuth = tone === "auth";
  const icon = isAuth ? ICONS.shield : ICONS.key;
  const iconClass = isAuth
    ? "state-icon state-icon--warm"
    : "state-icon loomy-state-icon";
  const title = isAuth ? "Loomy 登录需要更新" : "接入 Loomy（个人积分与用量）";
  const description = isAuth
    ? `${escapeHtml(message || "Loomy 登录态无效或已过期。")} 请重新登录以继续采集积分与用量。`
    : `${escapeHtml(message || "尚未登录 Loomy。")} Loomy 个人用量页没有公开 API，QuotaRadar 通过 Playwright 打开官方用量页，登录一次后在本机持久化登录态，并定时采集积分余额、近 7 天用量、消耗构成与积分明细。`;

  return `<section class="panel state-panel trae-setup-panel" aria-label="配置 Loomy 登录态">
    <div class="state-head">
      <span class="${iconClass}" aria-hidden="true">${icon}</span>
      <div>
        <h2 class="state-title">${title}</h2>
        <p class="state-desc">${description}</p>
      </div>
    </div>
    <ol class="steps">
      <li class="step">
        <span class="step-index">1</span>
        <div class="step-body"><p>点击下方「启动 Loomy 登录」，后台会打开 <span class="code-inline">loomy.xunfei.cn/profile/usage</span> 并跳转登录页。</p></div>
      </li>
      <li class="step">
        <span class="step-index">2</span>
        <div class="step-body"><p>使用<strong>手机号与短信验证码</strong>完成登录（需为已注册 Loomy 的手机号）；有头模式下可直接在浏览器窗口输入，无头模式请改用下方 Cookie 直连。</p></div>
      </li>
      <li class="step">
        <span class="step-index">3</span>
        <div class="step-body"><p>登录成功后自动采集长期积分、今日可用积分、近 7 天积分消耗、消耗构成、最近记录与积分入账；之后按间隔自动更新，也可以点击「立即采集」。</p></div>
      </li>
      <li class="step">
        <span class="step-index">4</span>
        <div class="step-body"><p>推荐 Cookie 直连：在你自己的浏览器登录 <span class="code-inline">loomy.xunfei.cn</span>，复制请求头里的 <strong>Cookie</strong>（需包含 <span class="code-inline">loomy_web_session</span>），粘贴到下方输入框点击「保存并采集」，后端会写入 <span class="code-inline">.secrets/loomy.cookie</span> 并立即采集。</p></div>
      </li>
    </ol>
    ${buildCookieForm(
      "loomy",
      "粘贴 loomy.xunfei.cn 请求头里的完整 Cookie（可带 Cookie: 前缀，必须包含 loomy_web_session）",
      "保存后立即用 Cookie 直连采集一次；Cookie 过期或无效时会返回本页，重新粘贴即可。若设置了环境变量 LOOMY_COOKIE，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
    )}
    <p class="state-note">${ICONS.info}<span>登录态只保存在本机 <span class="code-inline">.secrets/loomy-profile</span> 或 <span class="code-inline">.secrets/loomy.cookie</span>，不会上传 Cookie。Loomy 用量接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；详细用量以 <a class="ds-inline-link" href="${LOOMY_USAGE_URL}" target="_blank" rel="noopener noreferrer">Loomy 官方用量页</a> 为准。</span></p>
    <div class="state-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="loomy-login">${ICONS.refresh}<span>${isAuth ? "重新登录" : "启动 Loomy 登录"}</span></button>
    </div>
  </section>`;
}

function buildLoomyActionPanel(status) {
  if (!status) {
    return "";
  }
  const loggedIn = status.loggedIn === true;

  if (!loggedIn) {
    const hasError =
      status.error ||
      status.lastError ||
      status.loginState === "error" ||
      status.loginState === "expired";
    if (!hasError) {
      return "";
    }
    const errorText =
      status.error || status.lastError || "Loomy 登录态已失效，请重新登录。";
    return `<section class="panel pw-panel trae-pw-panel trae-action-panel" aria-label="Loomy 登录状态">
      <div class="pw-head">
        <div class="pw-id">
          <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <div class="pw-title-row"><h2 class="pw-title">Loomy 浏览器采集</h2>${pwBadge("warn", "需要登录")}</div>
            <p class="pw-desc">登录态已失效或需要更新，重新登录或粘贴新的 Cookie 后会自动采集最新积分用量。</p>
          </div>
        </div>
      </div>
      <div class="pw-state-layout">
        <div class="pw-state-info">
          <p class="pw-state-title">等待重新登录</p>
          <p class="pw-error">${escapeHtml(errorText)}</p>
        </div>
        <div class="pw-actions">
          <button class="btn btn-primary btn-sm" type="button" data-action="loomy-login">重新登录</button>
        </div>
      </div>
    </section>`;
  }

  const pollSeconds = Number.isFinite(status.pollSeconds) ? status.pollSeconds : 0;
  const pollLabel = pollSeconds > 0 ? `每 ${pollSeconds} 秒自动采集` : "自动采集已关闭";
  const busy =
    state.loomyAction !== null || status.syncing === true || state.loomyLoading;
  const errorText = status.lastError || status.error || "";
  const lastSyncText = status.lastSyncAt
    ? `上次采集：${formatDateTime(status.lastSyncAt)}`
    : "尚未记录采集时间";

  return `<section class="panel pw-panel trae-pw-panel trae-action-panel" aria-label="Loomy 浏览器采集状态">
    <div class="pw-head">
      <div class="pw-id">
        <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
        <div>
          <div class="pw-title-row">
            <h2 class="pw-title">Loomy 浏览器采集</h2>
            ${pwBadge(status.lastError ? "warn" : "ok", status.lastError ? "已登录 · 采集异常" : busy ? "正在采集" : "已登录")}
          </div>
          <p class="pw-desc">登录态保存在本机浏览器配置目录（${status.headless ? "无头模式" : "有头模式"}）或 <span class="code-inline">.secrets/loomy.cookie</span>，不会上传 Cookie。</p>
        </div>
      </div>
      <span class="pw-poll">${escapeHtml(pollLabel)} · ${status.headless ? "无头模式" : "有头模式"}</span>
    </div>
    <div class="pw-state-layout">
      <div class="pw-state-info">
        <p class="pw-state-title">已登录 Loomy</p>
        <p class="pw-text">${escapeHtml(lastSyncText)} · ${
          pollSeconds > 0
            ? `后台每 ${pollSeconds} 秒自动采集一次`
            : "自动采集已关闭，可点击「立即采集」手动获取"
        }。</p>
        ${errorText ? `<p class="pw-error">${escapeHtml(errorText)}</p>` : ""}
      </div>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="loomy-sync"${busy ? " disabled" : ""}>${ICONS.refresh}<span>${busy ? "采集中…" : "立即采集"}</span></button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="loomy-relogin"${state.loomyAction ? " disabled" : ""}>重新登录</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="loomy-clear-cookie"${state.loomyAction ? " disabled" : ""}>清除凭据</button>
      </div>
    </div>
  </section>`;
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
  return `<section class="breakdown" aria-label="Loomy 最近积分入账">
    <div class="section-head">
      <div>
        <h3 class="section-title">最近积分入账</h3>
        <p class="section-sub">来自 Loomy 积分明细接口（direction=credit），仅展示最近入账记录。</p>
      </div>
      <span class="chip">${escapeHtml(formatNumber(credits.total))} 条</span>
    </div>
    <div class="loomy-ledger-list">${items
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
      .join("")}</div>
  </section>`;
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
    snapshot.account?.nickname ||
    snapshot.account?.maskedPhone ||
    "Loomy 账号";
  const confidenceLabel =
    CONFIDENCE_LABELS[bucket.confidence] ?? bucket.confidence ?? "接口原值";
  const sourceLabel = SOURCE_LABELS[bucket.source] ?? "网页会话";
  const resetAt = snapshot.dailyResetAt || bucket.window?.resetAt || null;

  const badges = [
    `<span class="badge badge--blue">${escapeHtml(sourceLabel)}</span>`,
    `<span class="badge ${bucket.confidence === "exact" ? "badge--violet" : "badge--neutral"}">${escapeHtml(confidenceLabel)}</span>`,
  ];
  if (stale) {
    badges.push('<span class="badge badge--stale">上次成功数据</span>');
  }

  const checkInText = loomyCheckInLabel(snapshot.dailyCheckIn);

  const warnings = Array.isArray(snapshot.warnings) ? snapshot.warnings : [];
  const warningsHtml = warnings.length
    ? `<div class="banners" style="margin-top: 14px">${warnings
        .map((warning) => renderBanner("warning", "数据提示", warning))
        .join("")}</div>`
    : "";

  const purposeCount = Array.isArray(consumption?.byPurpose)
    ? consumption.byPurpose.length
    : 0;
  const purposeSection = `<section class="breakdown" aria-label="Loomy 消耗构成">
    <div class="section-head">
      <div>
        <h3 class="section-title">消耗构成</h3>
        <p class="section-sub">按功能汇总最近消耗记录（${escapeHtml(
          consumption?.chatCount === null || consumption?.chatCount === undefined
            ? "—"
            : String(consumption.chatCount),
        )} 个会话 · ${escapeHtml(
          consumption?.otherCount === null || consumption?.otherCount === undefined
            ? "—"
            : String(consumption.otherCount),
        )} 条其他消耗），并非全量历史。</p>
      </div>
      <span class="chip">${escapeHtml(String(purposeCount))} 类功能</span>
    </div>
    ${renderLoomyPurposeList(consumption?.byPurpose)}
  </section>`;

  return `<section class="panel quota-card trae-card loomy-card${stale ? " is-stale" : ""}" aria-label="Loomy 积分用量">
    <div class="platform-head">
      <div class="platform-id">
        <span class="platform-logo loomy-logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="7.5" stroke="currentColor" stroke-width="1.9"/><path d="M9.2 8.8v6.4h5.6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17.8" cy="6.4" r="1.6" fill="currentColor"/></svg>
        </span>
        <div>
          <div class="platform-title-row">
            <h2 class="platform-title">Loomy</h2>
            <span class="platform-tag">网页用量</span>
            <span class="platform-tag tag-loomy">${escapeHtml(accountLabel)}</span>
          </div>
          <p class="platform-sub">讯飞 Loomy · 个人积分与用量</p>
        </div>
      </div>
      <div class="platform-status">
        <span class="status-dot${stale ? " is-stale" : ""}" aria-hidden="true"></span>
        <span>${stale ? "上次同步" : "已同步"}</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtml(formatDateTime(snapshot.fetchedAt))}</span>
      </div>
    </div>

    <div class="metric-grid">
      <div class="balance-card">
        <div class="metric-label-row">
          <p class="metric-label">可用积分</p>
          <div class="badge-row">${badges.join("")}</div>
        </div>
        <div class="balance-line">
          <span class="balance-value">${escapeHtml(formatNumber(remaining))}</span>
          <span class="balance-unit">积分</span>
        </div>
        <div class="loomy-balance-split">
          <div><span>长期积分</span><strong>${escapeHtml(formatNumber(permanent))}</strong></div>
          <div><span>今日可用积分</span><strong>${escapeHtml(formatNumber(daily))}</strong></div>
        </div>
        <p class="balance-footnote">可用积分 = 长期积分 + 今日可用积分。今日积分每日重置${escapeHtml(loomyResetLabel(resetAt))}${checkInText ? `；${escapeHtml(checkInText)}` : ""}。</p>
      </div>
      <aside class="insight-card" aria-label="Loomy 今日消耗">
        <p class="insight-label">今日消耗</p>
        <div class="expiry-amount"><strong>${escapeHtml(formatNumber(todayPoints))}</strong> <span class="balance-unit">积分</span></div>
        <p class="expiry-reason">昨日 ${escapeHtml(formatNumber(yesterdayPoints))} 积分 · 较昨日 ${escapeHtml(formatSignedPercent(changePercent))}</p>
        <div class="countdown">${ICONS.calendar}<span>近 7 天共 ${escapeHtml(formatNumber(weekTotal))} 积分 · 日均 ${escapeHtml(formatNumber(average === null ? null : Math.round(average * 100) / 100))}</span></div>
      </aside>
    </div>

    <section class="breakdown" aria-label="Loomy 近 7 天积分消耗">
      <div class="section-head">
        <div>
          <h3 class="section-title">近 7 天积分消耗</h3>
          <p class="section-sub">来自 Loomy 个人用量接口${usage?.timezone ? `（时区 ${escapeHtml(usage.timezone)}）` : ""}${usage?.today ? `，业务日 ${escapeHtml(usage.today)}` : ""}。</p>
        </div>
        <span class="chip">7 天合计 ${escapeHtml(formatNumber(weekTotal))} 积分</span>
      </div>
      ${renderLoomyUsageBars(usage)}
    </section>

    ${purposeSection}

    <section class="breakdown" aria-label="Loomy 最近消耗记录">
      <div class="section-head">
        <div>
          <h3 class="section-title">最近消耗记录</h3>
          <p class="section-sub">按时间倒序合并会话消耗与非会话消耗（各取最近 10 条）。</p>
        </div>
        <span class="chip">最近 ${escapeHtml(String(Array.isArray(consumption?.recent) ? consumption.recent.length : 0))} 条</span>
      </div>
      ${renderLoomyConsumptionRows(consumption?.recent)}
    </section>

    ${renderLoomyCreditRows(credits)}
    ${warningsHtml}

    <p class="source-note">${escapeHtml(snapshot.sourceNote || "")}。<a class="ds-usage-link" href="${LOOMY_USAGE_URL}" target="_blank" rel="noopener noreferrer">在 Loomy 官方页面查看用量明细 ↗</a></p>
  </section>`;
}

function renderLoomy() {
  const root = elements.loomyPanel;
  updatePlatformTabStatus();
  if (!root) {
    return;
  }
  if (state.loomyUnavailable) {
    setHtmlIfChanged(root, "");
    return;
  }

  const status = state.loomyStatus;
  const envelope = state.loomyEnvelope;
  const waiting =
    status &&
    (status.loginActive === true ||
      status.loginState === "starting" ||
      status.loginState === "waiting_login");

  if (waiting) {
    const starting =
      state.loomyAction === "login" || status.loginState === "starting";
    setHtmlIfChanged(
      root,
      `<section class="panel pw-panel trae-pw-panel" aria-label="Loomy 账号登录">
      <div class="pw-head">
        <div class="pw-id">
          <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <div class="pw-title-row">
              <h2 class="pw-title">Loomy 账号登录</h2>
              ${pwBadge("info", starting ? "正在启动" : "等待登录")}
            </div>
            <p class="pw-desc">Loomy 个人积分页需要手机号验证码登录。登录成功后会自动采集积分、近 7 天用量与消耗记录；登录态保存在本机浏览器配置目录。</p>
          </div>
        </div>
        <span class="pw-poll">${status.headless ? "无头模式" : "有头模式"}</span>
      </div>
      ${buildLoomyWaitingBody(status)}
    </section>`,
    );
    return;
  }

  const banners = [];
  let content = "";

  if (!envelope) {
    if (state.loomyRequestError) {
      banners.push(renderBanner("danger", "无法连接 QuotaRadar 服务", state.loomyRequestError));
      content = renderLoomySetupPanel(state.loomyRequestError, "setup");
    } else if (state.loomyLoading) {
      content = `<section class="panel loading-panel" aria-label="正在加载 Loomy 积分">
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-row" style="height: 120px"></div>
      </section>`;
    } else {
      content = renderLoomySetupPanel("", "setup");
    }
  } else {
    const errorMessage = envelope.error?.message ?? "";
    const snapshot =
      envelope.snapshot && envelope.snapshot.provider === "loomy"
        ? envelope.snapshot
        : null;

    if (state.loomyRequestError) {
      banners.push(
        renderBanner(
          "danger",
          "Loomy 刷新失败",
          snapshot
            ? `${state.loomyRequestError} 下面展示的是上次成功同步的数据。`
            : state.loomyRequestError,
        ),
      );
    }

    if (envelope.status === "ok" && snapshot) {
      const stale = Boolean(envelope.stale);
      if (stale) {
        banners.push(
          renderBanner(
            "warning",
            "Loomy 采集数据已过期",
            `请点击右上角「刷新额度」重新采集；下面展示的是 ${formatDateTime(snapshot.fetchedAt)} 的数据。`,
          ),
        );
      }
      if (
        status &&
        status.loggedIn !== true &&
        (status.loginState === "expired" ||
          status.loginState === "error" ||
          status.error ||
          status.lastError)
      ) {
        banners.push(
          renderBanner(
            "warning",
            "Loomy 登录态已失效",
            status.error || status.lastError || "请重新登录 Loomy，以继续更新积分用量。",
          ),
        );
      }
      content = renderLoomyCard(snapshot, stale) + buildLoomyActionPanel(status);
    } else if (envelope.status === "not_configured") {
      if (status && status.loggedIn === true) {
        content = `<section class="panel state-panel trae-setup-panel" aria-label="Loomy 等待首次采集">
            <div class="state-head">
              <span class="state-icon loomy-state-icon" aria-hidden="true">${ICONS.key}</span>
              <div>
                <h2 class="state-title">Loomy 已登录，正在等待首次采集</h2>
                <p class="state-desc">后台正在读取 Loomy 个人积分与用量，稍等片刻，或点击下方「立即采集」。</p>
              </div>
            </div>
            <div class="state-actions">
              <button class="btn btn-primary btn-sm" type="button" data-action="loomy-sync"${state.loomyAction ? " disabled" : ""}>${ICONS.refresh}<span>立即采集</span></button>
              <button class="btn btn-secondary btn-sm" type="button" data-action="loomy-clear-cookie"${state.loomyAction ? " disabled" : ""}>清除凭据</button>
            </div>
          </section>` + buildLoomyActionPanel(status);
      } else {
        content = renderLoomySetupPanel(errorMessage, "setup") + buildLoomyActionPanel(status);
      }
    } else if (envelope.status === "error" && snapshot) {
      banners.push(
        renderBanner(
          "warning",
          "Loomy 积分刷新失败，正在显示上次成功数据",
          `${errorMessage || "请稍后重试。"} 数据时间为 ${formatDateTime(snapshot.fetchedAt)}。`,
        ),
      );
      content = renderLoomyCard(snapshot, true) + buildLoomyActionPanel(status);
    } else if (envelope.status === "auth_required") {
      content = renderLoomySetupPanel(errorMessage, "auth") + buildLoomyActionPanel(status);
    } else {
      if (!state.loomyRequestError) {
        banners.push(
          renderBanner("danger", "Loomy 积分查询失败", errorMessage || "请稍后重试。"),
        );
      }
      content =
        renderLoomySetupPanel(errorMessage || "请稍后重试。", "auth") +
        buildLoomyActionPanel(status);
    }
  }

  setHtmlIfChanged(
    root,
    `${
      banners.length > 0 ? `<div class="banners">${banners.join("")}</div>` : ""
    }${content}`,
  );
}

async function loadLoomy(force = false, mode = "auto") {
  if (state.loomyLoading) {
    return;
  }
  const useSync =
    mode === "sync" || (force && state.loomyStatus?.loggedIn === true);
  const showBusy = useSync || force || !state.loomyEnvelope;

  state.loomyLoading = true;
  state.loomyBusy = showBusy;
  updateHeaderLoadingUi();
  updatePlatformTabStatus();
  if (showBusy && state.activePlatform === "loomy") {
    elements.lastChecked.textContent = useSync
      ? "正在同步 Loomy 积分…"
      : "正在读取 Loomy 数据…";
  }

  try {
    const response = await fetch(
      useSync ? "/api/loomy/playwright/sync" : "/api/loomy/quota",
      {
        method: useSync ? "POST" : "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || typeof payload.status !== "string") {
      const message =
        payload?.error?.message || `Loomy 接口响应异常（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.loomyEnvelope = payload;
    state.loomyRequestError = null;
    if (useSync && payload.status === "ok" && state.loomyStatus) {
      state.loomyStatus = {
        ...state.loomyStatus,
        loggedIn: true,
        lastSyncAt: payload.snapshot?.fetchedAt ?? state.loomyStatus.lastSyncAt,
        lastError: null,
      };
    }
  } catch (error) {
    const isNetworkError =
      error instanceof TypeError ||
      (error instanceof Error &&
        /Failed to fetch|NetworkError|Load failed|fetch resource/i.test(error.message));
    state.loomyRequestError = isNetworkError
      ? "无法连接 QuotaRadar 本地服务，请确认服务已启动。"
      : error instanceof Error
        ? error.message
        : "Loomy 积分查询失败";
  } finally {
    state.loomyLoading = false;
    state.loomyBusy = false;
    updateHeaderLoadingUi();
    renderLoomy();
    updateLastChecked();
    if (useSync) {
      void refreshLoomyStatus();
    }
  }
}

let loomyStatusPollTimer = null;

function scheduleLoomyStatusPoll() {
  if (loomyStatusPollTimer) {
    clearTimeout(loomyStatusPollTimer);
  }
  const status = state.loomyStatus;
  const fast =
    Boolean(state.loomyAction) ||
    !status ||
    status.loginActive === true ||
    status.syncing === true ||
    status.loginState === "starting" ||
    status.loginState === "waiting_login";
  loomyStatusPollTimer = setTimeout(() => {
    void refreshLoomyStatus();
  }, fast ? 2_000 : 15_000);
}

async function refreshLoomyStatus() {
  try {
    const response = await fetch("/api/loomy/playwright/status", {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (response.status === 404) {
      state.loomyUnavailable = true;
      renderLoomy();
      return;
    }
    if (!response.ok) {
      throw new Error(`Loomy status HTTP ${response.status}`);
    }

    const status = await response.json();
    if (!status || typeof status.loginState !== "string") {
      throw new Error("Loomy status payload invalid");
    }

    const previous = state.loomyStatus;
    state.loomyStatus = status;
    state.loomyUnavailable = false;
    renderLoomy();

    const loginJustCompleted =
      previous &&
      (previous.loginActive === true ||
        previous.loginState === "starting" ||
        previous.loginState === "waiting_login") &&
      status.loginState === "authenticated" &&
      status.loggedIn === true;

    if (loginJustCompleted) {
      if (state.loomyLoading) {
        setTimeout(() => {
          void loadLoomy(false);
        }, 600);
      } else {
        await loadLoomy(false);
      }
    } else if (
      status.loggedIn === true &&
      state.loomyEnvelope?.status === "not_configured" &&
      !state.loomyLoading
    ) {
      await loadLoomy(false);
    }
  } catch {
    // Keep the previous state on transient status-poll failures.
  } finally {
    scheduleLoomyStatusPoll();
  }
}

function setLoomyLocalError(message) {
  const base = state.loomyStatus;
  if (base) {
    const keepLoggedIn = base.loggedIn === true;
    state.loomyStatus = {
      ...base,
      loginState: keepLoggedIn ? base.loginState : "error",
      loginActive: false,
      message: null,
      error: keepLoggedIn ? base.error : message,
      lastError: message,
    };
  } else {
    state.loomyStatus = {
      loggedIn: false,
      loginState: "error",
      loginActive: false,
      syncing: false,
      message: null,
      error: message,
      hasScreenshot: false,
      screenshotVersion: null,
      lastSyncAt: null,
      lastError: message,
      pollSeconds: 300,
      headless: true,
      updatedAt: new Date().toISOString(),
    };
  }
  state.loomyUnavailable = false;
  renderLoomy();
}

async function startLoomyLogin(reset) {
  if (state.loomyAction) {
    return;
  }
  state.loomyAction = "login";
  updateHeaderLoadingUi();
  renderLoomy();

  try {
    const response = await fetch("/api/loomy/playwright/login/start", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ reset: Boolean(reset) }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      const message =
        payload?.error?.message || `启动 Loomy 登录失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    if (payload && typeof payload.loginState === "string") {
      state.loomyStatus = payload;
      state.loomyUnavailable = false;
    }
  } catch (error) {
    setLoomyLocalError(
      error instanceof Error ? error.message : "启动 Loomy 登录失败。",
    );
  } finally {
    state.loomyAction = null;
    updateHeaderLoadingUi();
    await refreshLoomyStatus();
  }
}

async function cancelLoomyLogin() {
  if (state.loomyAction) {
    return;
  }
  state.loomyAction = "login";
  updateHeaderLoadingUi();
  renderLoomy();
  try {
    await fetch("/api/loomy/playwright/login/cancel", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
  } catch {
    // refreshLoomyStatus will surface the actual server state below.
  } finally {
    state.loomyAction = null;
    updateHeaderLoadingUi();
    await refreshLoomyStatus();
  }
}

async function runLoomySync() {
  if (state.loomyLoading || state.loomyAction) {
    return;
  }
  state.loomyAction = "sync";
  updateHeaderLoadingUi();
  renderLoomy();
  try {
    await loadLoomy(false, "sync");
  } finally {
    state.loomyAction = null;
    updateHeaderLoadingUi();
    await refreshLoomyStatus();
  }
}

async function saveLoomyCookie() {
  if (state.loomyAction || state.loomyLoading) {
    return;
  }
  const input = document.getElementById("loomy-cookie-input");
  const raw = input instanceof HTMLTextAreaElement ? input.value : "";
  if (!raw.trim()) {
    setLoomyLocalError("请先粘贴 loomy.xunfei.cn 的 Cookie 请求头。");
    return;
  }
  state.loomyAction = "save-cookie";
  updateHeaderLoadingUi();
  renderLoomy();
  try {
    const response = await fetch("/api/loomy/cookie", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ cookie: raw }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || payload.ok !== true) {
      const message =
        payload?.error?.message || `保存 Cookie 失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.loomyRequestError = null;
    if (payload.quota && typeof payload.quota.status === "string") {
      state.loomyEnvelope = payload.quota;
      renderLoomy();
      updateLastChecked();
      await refreshLoomyStatus();
    } else {
      await refreshLoomyStatus();
      await loadLoomy(true);
    }
  } catch (error) {
    setLoomyLocalError(
      error instanceof Error ? error.message : "保存 Loomy Cookie 失败。",
    );
  } finally {
    state.loomyAction = null;
    updateHeaderLoadingUi();
  }
}

async function clearLoomyCookie() {
  if (state.loomyAction) {
    return;
  }
  if (
    !window.confirm(
      "确定清除本机保存的 Loomy Cookie 与浏览器登录态吗？清除后会返回接入页，可以粘贴新的 Cookie。",
    )
  ) {
    return;
  }
  state.loomyAction = "clear-cookie";
  updateHeaderLoadingUi();
  renderLoomy();
  try {
    const response = await fetch("/api/loomy/cookie", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || (payload && payload.ok === false)) {
      throw new Error(
        payload?.error?.message || `清除 Loomy 凭据失败（HTTP ${response.status}）。`,
      );
    }
    state.loomyRequestError = null;
    state.loomyEnvelope = notConfiguredEnvelope(
      "LOOMY_NOT_CONFIGURED",
      "尚未登录 Loomy，请在下方粘贴 Cookie 或启动账号登录。",
    );
    if (state.loomyStatus) {
      state.loomyStatus = {
        ...state.loomyStatus,
        loggedIn: false,
        loginState: "idle",
        loginActive: false,
        syncing: false,
        message: null,
        error: null,
        hasScreenshot: false,
        screenshotVersion: null,
        lastSyncAt: null,
        lastError: null,
        updatedAt: new Date().toISOString(),
      };
    }
  } catch (error) {
    setLoomyLocalError(
      error instanceof Error ? error.message : "清除 Loomy 凭据失败。",
    );
  } finally {
    state.loomyAction = null;
    updateHeaderLoadingUi();
    renderLoomy();
    updateLastChecked();
    void refreshLoomyStatus();
  }
}

const DOUBAO_WORK_QUOTA_URL = "https://www.doubao.com/member/quota-management";

function buildDoubaoWaitingBody(status) {
  const starting =
    state.doubaoAction === "login" || status.loginState === "starting";
  const hasQr =
    status.hasScreenshot === true &&
    status.screenshotVersion !== null &&
    status.screenshotVersion !== undefined;

  if (starting && !hasQr) {
    return `<div class="pw-loading-block">
      <span class="pw-spinner pw-spinner--lg" aria-hidden="true"></span>
      <div>
        <strong>正在启动浏览器并加载豆包工作登录页…</strong>
        <p>首次加载豆包登录页可能需要十几秒，请稍候。</p>
      </div>
    </div>`;
  }

  const disabledAttr = state.doubaoAction ? " disabled" : "";
  const message = status.message || "请使用豆包 / 飞书 App 扫描二维码登录豆包工作。";
  const qrBlock = hasQr
    ? `<div class="pw-qr-card">
        <img class="pw-qr-image" src="/api/doubao-work/playwright/login/screenshot?v=${encodeURIComponent(String(status.screenshotVersion))}" alt="豆包工作登录二维码" width="300" height="300" />
        <span class="pw-qr-caption">${status.headless ? "豆包 / 飞书 App 扫码登录" : "登录页截图 · 有头模式请直接查看浏览器窗口"}</span>
      </div>`
    : "";

  const confirmed =
    typeof status.message === "string" && status.message.includes("已确认");
  const subtitle = starting
    ? "正在准备登录页…"
    : confirmed
      ? "手机已确认，正在完成登录…"
      : status.message && status.message.includes("已扫描")
        ? "已扫码，请在手机上确认登录"
        : "使用豆包 / 飞书 App 扫码登录豆包工作";
  return `<div class="pw-qr-layout${hasQr ? "" : " pw-qr-layout--empty"}">
    ${qrBlock}
    <div class="pw-qr-info">
      <h3 class="pw-subtitle">${subtitle}</h3>
      <p class="pw-text">${escapeHtml(message)}</p>
      <ul class="pw-tips">
        <li>打开手机上的豆包 / 飞书 App 扫描二维码，并在手机上点击确认登录</li>
        <li>如提示身份验证，请改用已登录的抖音 App 扫码验证（豆包账号通用）</li>
        <li>二维码约 60 秒自动刷新；扫码后超时失效会自动重新生成</li>
        <li>登录成功后会自动读取可用点数、套餐与赠送额度</li>
      </ul>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="doubao-refresh-qr"${disabledAttr}>刷新二维码</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="doubao-cancel-login"${disabledAttr}>取消登录</button>
      </div>
    </div>
  </div>`;
}

function renderDoubaoSetupPanel(message, tone = "setup") {
  const isAuth = tone === "auth";
  const icon = isAuth ? ICONS.shield : ICONS.key;
  const iconClass = isAuth ? "state-icon state-icon--warm" : "state-icon doubao-state-icon";
  const title = isAuth ? "豆包工作登录需要更新" : "接入豆包工作（网页额度）";
  const description = isAuth
    ? `${escapeHtml(message || "豆包工作登录态无效或已过期。")} 请重新扫码登录以继续采集可用点数与额度。`
    : `${escapeHtml(message || "尚未登录豆包工作。")} 豆包订阅与额度管理页没有公开 API，QuotaRadar 通过 Playwright 打开豆包官方登录页，扫码登录一次后在本机持久化登录态，并定时采集可用点数、当前套餐与赠送额度。`;

  return `<section class="panel state-panel doubao-setup-panel" aria-label="配置豆包工作登录态">
    <div class="state-head">
      <span class="${iconClass}" aria-hidden="true">${icon}</span>
      <div>
        <h2 class="state-title">${title}</h2>
        <p class="state-desc">${description}</p>
      </div>
    </div>
    <ol class="steps">
      <li class="step">
        <span class="step-index">1</span>
        <div class="step-body"><p>点击下方「启动豆包工作扫码登录」，后台会打开豆包额度管理页并显示登录二维码。</p></div>
      </li>
      <li class="step">
        <span class="step-index">2</span>
        <div class="step-body"><p>使用<strong>豆包 / 飞书 App</strong> 扫描二维码并确认登录（需要已登录豆包账号）。</p></div>
      </li>
      <li class="step">
        <span class="step-index">3</span>
        <div class="step-body"><p>登录成功后自动采集可用点数、套餐与赠送额度；之后按间隔自动更新，也可以点击「立即采集」。</p></div>
      </li>
      <li class="step">
        <span class="step-index">4</span>
        <div class="step-body"><p>若扫码确认一直被豆包风控拦截（如反复返回 <span class="code-inline">2156</span>），推荐 Cookie 直连：在你自己的浏览器登录豆包网页后复制请求的 <strong>Cookie 请求头</strong>，粘贴到下方输入框点击「保存并采集」，后端会写入 <span class="code-inline">.secrets/doubao-work.cookie</span> 并立即采集，无需扫码。</p></div>
      </li>
    </ol>
    ${buildCookieForm(
      "doubao",
      "粘贴 www.doubao.com 请求头里的完整 Cookie（需包含 sessionid / sessionid_ss / sid_tt / sid_guard）",
      "保存后立即用 Cookie 直连采集一次；Cookie 过期或无效时会返回本页，重新粘贴即可。若设置了环境变量 DOUBAO_WORK_COOKIE，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
    )}
    <p class="state-note">${ICONS.info}<span>登录态只保存在本机 <span class="code-inline">.secrets/doubao-work-profile</span> 或 <span class="code-inline">.secrets/doubao-work.cookie</span>，不会上传 Cookie。豆包额度接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；详细额度明细以 <a class="ds-inline-link" href="${DOUBAO_WORK_QUOTA_URL}" target="_blank" rel="noopener noreferrer">豆包额度管理页</a> 为准。</span></p>
    <div class="state-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="doubao-login">${ICONS.refresh}<span>${isAuth ? "重新扫码登录" : "启动豆包工作扫码登录"}</span></button>
    </div>
  </section>`;
}

function buildDoubaoActionPanel(status) {
  if (!status) {
    return "";
  }
  const loggedIn = status.loggedIn === true;

  if (!loggedIn) {
    const hasError =
      status.error ||
      status.lastError ||
      status.loginState === "error" ||
      status.loginState === "expired";
    if (!hasError) {
      return "";
    }
    const errorText =
      status.error || status.lastError || "豆包工作登录态已失效，请重新扫码登录。";
    return `<section class="panel pw-panel doubao-pw-panel doubao-action-panel" aria-label="豆包工作登录状态">
      <div class="pw-head">
        <div class="pw-id">
          <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <div class="pw-title-row"><h2 class="pw-title">豆包工作浏览器采集</h2>${pwBadge("warn", "需要登录")}</div>
            <p class="pw-desc">登录态已失效或需要更新，重新扫码后会自动采集最新点数数据。</p>
          </div>
        </div>
      </div>
      <div class="pw-state-layout">
        <div class="pw-state-info">
          <p class="pw-state-title">等待重新登录</p>
          <p class="pw-error">${escapeHtml(errorText)}</p>
        </div>
        <div class="pw-actions">
          <button class="btn btn-primary btn-sm" type="button" data-action="doubao-login">重新扫码登录</button>
        </div>
      </div>
    </section>`;
  }

  const pollSeconds = Number.isFinite(status.pollSeconds) ? status.pollSeconds : 0;
  const pollLabel = pollSeconds > 0 ? `每 ${pollSeconds} 秒自动采集` : "自动采集已关闭";
  const busy =
    state.doubaoAction !== null || status.syncing === true || state.doubaoLoading;
  const errorText = status.lastError || status.error || "";
  const lastSyncText = status.lastSyncAt
    ? `上次采集：${formatDateTime(status.lastSyncAt)}`
    : "尚未记录采集时间";

  return `<section class="panel pw-panel doubao-pw-panel doubao-action-panel" aria-label="豆包工作浏览器采集状态">
    <div class="pw-head">
      <div class="pw-id">
        <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
        <div>
          <div class="pw-title-row">
            <h2 class="pw-title">豆包工作浏览器采集</h2>
            ${pwBadge(status.lastError ? "warn" : "ok", status.lastError ? "已登录 · 采集异常" : busy ? "正在采集" : "已登录")}
          </div>
          <p class="pw-desc">登录态保存在本机浏览器配置目录（${status.headless ? "无头模式" : "有头模式"}），不会上传 Cookie。</p>
        </div>
      </div>
      <span class="pw-poll">${escapeHtml(pollLabel)} · ${status.headless ? "无头模式" : "有头模式"}</span>
    </div>
    <div class="pw-state-layout">
      <div class="pw-state-info">
        <p class="pw-state-title">已登录豆包工作</p>
        <p class="pw-text">${escapeHtml(lastSyncText)} · ${
          pollSeconds > 0
            ? `后台每 ${pollSeconds} 秒自动采集一次`
            : "自动采集已关闭，可点击「立即采集」手动获取"
        }。</p>
        ${errorText ? `<p class="pw-error">${escapeHtml(errorText)}</p>` : ""}
      </div>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="doubao-sync"${busy ? " disabled" : ""}>${ICONS.refresh}<span>${busy ? "采集中…" : "立即采集"}</span></button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="doubao-relogin"${state.doubaoAction ? " disabled" : ""}>重新登录</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="doubao-clear-cookie"${state.doubaoAction ? " disabled" : ""}>清除凭据</button>
      </div>
    </div>
  </section>`;
}

function renderDoubaoCard(snapshot, stale) {
  const bucket = snapshot.bucket ?? {};
  const total = numberOrNull(bucket.limit);
  const remaining = numberOrNull(bucket.remaining);
  const used = numberOrNull(bucket.used);
  const percent = computePercent(used, total);
  const isLow = percent !== null && percent >= 85;
  const planName =
    typeof snapshot.planName === "string" && snapshot.planName.trim() !== ""
      ? snapshot.planName.trim()
      : "豆包账号";
  const planProductName =
    typeof snapshot.planProductName === "string" &&
    snapshot.planProductName.trim() !== "" &&
    snapshot.planProductName.trim() !== planName
      ? snapshot.planProductName.trim()
      : "";
  const planExpiresAt =
    typeof snapshot.planExpiresAt === "string" ? snapshot.planExpiresAt : null;
  const planRemaining = numberOrNull(snapshot.planRemaining);
  const giftRemaining = numberOrNull(snapshot.giftRemaining);
  const confidenceLabel =
    CONFIDENCE_LABELS[bucket.confidence] ?? bucket.confidence ?? "接口原值";

  const sourceBadge =
    bucket.source === "web_session"
      ? '<span class="badge badge--blue">网页会话 Cookie</span>'
      : '<span class="badge badge--blue">Playwright 浏览器</span>';
  const badges = [
    sourceBadge,
    `<span class="badge ${bucket.confidence === "exact" ? "badge--violet" : "badge--neutral"}">${escapeHtml(confidenceLabel)}</span>`,
  ];
  if (stale) {
    badges.push('<span class="badge badge--stale">上次成功数据</span>');
  }

  let meterHtml = "";
  if (percent !== null && used !== null && total !== null) {
    meterHtml = `<div class="meter" role="progressbar" aria-label="豆包工作点数使用进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${escapeHtml(percentText(percent))}"><span class="meter-fill${isLow ? " is-low" : ""}" style="width:${percent.toFixed(2)}%"></span></div>
      <div class="meter-legend"><span>已用 ${escapeHtml(formatNumber(used))} 点</span><span>共 ${escapeHtml(formatNumber(total))} 点 · 已用 ${escapeHtml(percentText(percent))}%</span></div>`;
  }

  const balanceFootnote =
    total !== null && remaining !== null && used !== null
      ? `当前套餐：${planName}${planProductName ? `（${planProductName}）` : ""}。点数按套餐与赠送额度规则扣减，已用完或已过期的批次不展示。`
      : remaining === null && total === null
        ? "豆包工作暂未返回可用点数，请稍后刷新重试。"
        : "豆包工作接口只返回了部分点数数据，请以官方额度管理页为准。";

  const insightHtml = `<p class="insight-label">额度构成</p>
    <div class="doubao-split">
      <div class="doubao-split-item"><span>套餐剩余</span><strong>${escapeHtml(formatNumber(planRemaining))}</strong><em>点</em></div>
      <div class="doubao-split-item"><span>赠送剩余</span><strong>${escapeHtml(formatNumber(giftRemaining))}</strong><em>点</em></div>
    </div>
    <p class="expiry-reason">可用点数合计 ${escapeHtml(formatNumber(remaining))} 点；套餐与赠送额度按规则优先扣减即将到期的批次。</p>
    <div class="countdown">${ICONS.calendar}<span>${
      planExpiresAt
        ? `套餐到期 ${escapeHtml(formatDateTime(planExpiresAt))}`
        : "数据来自豆包额度管理页"
    }</span></div>`;

  const rawPacks = Array.isArray(snapshot.packs) ? snapshot.packs : [];
  const eligiblePacks = rawPacks.filter(
    (pack) =>
      (numberOrNull(pack.remaining) ?? 0) > 0 ||
      (pack.kind === "plan" && (numberOrNull(pack.total) ?? 0) > 0),
  );
  const visibleLimit = Math.max(
    DOUBAO_WORK_PACK_PAGE_SIZE,
    numberOrNull(state.doubaoPacksVisible) ?? DOUBAO_WORK_PACK_PAGE_SIZE,
  );
  const packs = eligiblePacks.slice(0, visibleLimit);
  const remainingPackCount = Math.max(eligiblePacks.length - packs.length, 0);
  const packToggleHtml =
    eligiblePacks.length > DOUBAO_WORK_PACK_PAGE_SIZE && packs.length > 0
      ? `<div class="batch-actions"><button type="button" class="link-button" data-action="doubao-load-more">${
          remainingPackCount > 0
            ? `加载更多（还有 ${remainingPackCount} 个）`
            : "收起额度批次"
        }</button></div>`
      : "";
  const kindLabels = { plan: "套餐", gift: "赠送", other: "额度包" };
  const packListHtml =
    packs.length > 0
      ? `<div class="doubao-pack-list">${packs
          .map((pack) => {
            const kindText = kindLabels[pack.kind] ?? "额度";
            const expiresText = pack.expiresAt
              ? `到期 ${formatDateTime(pack.expiresAt)}`
              : "未返回到期时间";
            return `<div class="doubao-pack-row">
              <div class="doubao-pack-info">
                <span class="doubao-pack-name">${escapeHtml(pack.label || "豆包工作额度")}</span>
                <span class="doubao-pack-meta">${escapeHtml(`${kindText} · ${expiresText}`)}</span>
              </div>
              <div class="doubao-pack-amount">
                <strong>${escapeHtml(formatNumber(pack.remaining))} / ${escapeHtml(formatNumber(pack.total))}</strong>
                <span>剩余 / 总额（点）</span>
              </div>
            </div>`;
          })
          .join("")}</div>${packToggleHtml}`
      : `<p class="doubao-pack-meta">当前额度接口没有返回可展示的额度批次明细。</p>`;

  return `<section class="panel quota-card doubao-card${stale ? " is-stale" : ""}" aria-label="豆包工作点数与额度">
    <div class="platform-head">
      <div class="platform-id">
        <span class="platform-logo doubao-logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M12 3.2c4.5 0 8.2 3.4 8.2 7.8 0 4.6-3.6 8-8.2 8-4.6 0-8.2-3.4-8.2-8 0-4.4 3.7-7.8 8.2-7.8Z" fill="currentColor" opacity="0.2"/>
            <path d="M8 11.2c1.5-2.4 4.4-3.8 7.4-3.4M7.2 15c2 2 5.2 2.6 7.7 1.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>
            <circle cx="10" cy="11.5" r="1.2" fill="currentColor"/>
            <circle cx="14.4" cy="11.1" r="1.2" fill="currentColor"/>
          </svg>
        </span>
        <div>
          <div class="platform-title-row">
            <h2 class="platform-title">豆包工作</h2>
            <span class="platform-tag">网页额度</span>
            <span class="platform-tag tag-doubao">${escapeHtml(planName)}</span>
          </div>
          <p class="platform-sub">AI 办公 Agent · 点数与套餐额度${planProductName ? ` · ${escapeHtml(planProductName)}` : ""}</p>
        </div>
      </div>
      <div class="platform-status">
        <span class="status-dot${stale ? " is-stale" : ""}" aria-hidden="true"></span>
        <span>${stale ? "上次同步" : "已同步"}</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtml(formatDateTime(snapshot.fetchedAt))}</span>
      </div>
    </div>

    <div class="metric-grid">
      <div class="balance-card">
        <div class="metric-label-row">
          <p class="metric-label">可用点数</p>
          <div class="badge-row">${badges.join("")}</div>
        </div>
        <div class="balance-line">
          <span class="balance-value${isLow ? " is-low" : ""}">${escapeHtml(formatNumber(remaining))}</span>
          <span class="balance-unit">点</span>
        </div>
        ${meterHtml}
        <p class="balance-footnote">${escapeHtml(balanceFootnote)}</p>
      </div>
      <aside class="insight-card" aria-label="豆包工作额度构成">
        ${insightHtml}
      </aside>
    </div>

    <section class="breakdown" aria-label="豆包工作额度批次">
      <div class="section-head">
        <div>
          <h3 class="section-title">套餐 / 赠送批次</h3>
          <p class="section-sub">按到期时间排序；默认展示前 6 个有余额的批次，可点击「加载更多」查看全部，完整明细请前往官方额度管理页查看。</p>
        </div>
        <span class="chip">${escapeHtml(String(eligiblePacks.length))} 个批次</span>
      </div>
      ${packListHtml}
    </section>

    <p class="source-note">${escapeHtml(snapshot.sourceNote || "")}。<a class="ds-usage-link" href="${DOUBAO_WORK_QUOTA_URL}" target="_blank" rel="noopener noreferrer">在豆包额度管理页查看明细 ↗</a></p>
  </section>`;
}

function renderDoubao() {
  const root = elements.doubaoPanel;
  updatePlatformTabStatus();
  if (!root) {
    return;
  }
  if (state.doubaoUnavailable) {
    setHtmlIfChanged(root, "");
    return;
  }

  const status = state.doubaoStatus;
  const envelope = state.doubaoEnvelope;
  const waiting =
    status &&
    (status.loginActive === true ||
      status.loginState === "starting" ||
      status.loginState === "waiting_login");

  if (waiting) {
    const starting =
      state.doubaoAction === "login" || status.loginState === "starting";
    const confirmed =
      typeof status.message === "string" && status.message.includes("已确认");
    const scanned =
      typeof status.message === "string" && status.message.includes("已扫描");
    setHtmlIfChanged(
      root,
      `<section class="panel pw-panel doubao-pw-panel doubao-login-panel" aria-label="豆包工作扫码登录">
      <div class="pw-head">
        <div class="pw-id">
          <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <div class="pw-title-row">
              <h2 class="pw-title">豆包工作扫码登录</h2>
              ${pwBadge("info", starting ? "正在启动" : confirmed ? "正在完成登录" : scanned ? "等待手机确认" : "等待扫码")}
            </div>
            <p class="pw-desc">豆包额度管理页需要豆包 / 飞书账号登录。扫码成功后会自动采集可用点数、套餐与赠送额度；登录态保存在本机浏览器配置目录。</p>
          </div>
        </div>
        <span class="pw-poll">${status.headless ? "无头模式" : "有头模式"}</span>
      </div>
      ${buildDoubaoWaitingBody(status)}
    </section>`,
    );
    return;
  }

  const banners = [];
  let content = "";

  if (!envelope) {
    if (state.doubaoRequestError) {
      banners.push(renderBanner("danger", "无法连接 QuotaRadar 服务", state.doubaoRequestError));
      content = renderDoubaoSetupPanel(state.doubaoRequestError, "setup");
    } else if (state.doubaoLoading) {
      content = `<section class="panel loading-panel" aria-label="正在加载豆包工作点数">
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-row" style="height: 120px"></div>
      </section>`;
    } else {
      content = renderDoubaoSetupPanel("", "setup");
    }
  } else {
    const errorMessage = envelope.error?.message ?? "";
    const snapshot =
      envelope.snapshot && envelope.snapshot.provider === "doubao-work"
        ? envelope.snapshot
        : null;

    if (state.doubaoRequestError) {
      banners.push(
        renderBanner(
          "danger",
          "豆包工作刷新失败",
          snapshot
            ? `${state.doubaoRequestError} 下面展示的是上次成功同步的数据。`
            : state.doubaoRequestError,
        ),
      );
    }

    if (envelope.status === "ok" && snapshot) {
      const stale = Boolean(envelope.stale);
      if (stale) {
        banners.push(
          renderBanner(
            "warning",
            "豆包工作采集数据已过期",
            `请点击右上角「刷新额度」重新采集；下面展示的是 ${formatDateTime(snapshot.fetchedAt)} 的数据。`,
          ),
        );
      }
      if (
        status &&
        status.loggedIn !== true &&
        (status.loginState === "expired" ||
          status.loginState === "error" ||
          status.error ||
          status.lastError)
      ) {
        banners.push(
          renderBanner(
            "warning",
            "豆包工作登录态已失效",
            status.error || status.lastError || "请重新扫码登录豆包工作，以继续更新点数与额度。",
          ),
        );
      }
      content = renderDoubaoCard(snapshot, stale) + buildDoubaoActionPanel(status);
    } else if (envelope.status === "not_configured") {
      if (status && status.loggedIn === true) {
        content = `<section class="panel state-panel doubao-setup-panel" aria-label="豆包工作等待首次采集">
            <div class="state-head">
              <span class="state-icon doubao-state-icon" aria-hidden="true">${ICONS.key}</span>
              <div>
                <h2 class="state-title">豆包工作已登录，正在等待首次采集</h2>
                <p class="state-desc">后台正在读取豆包工作点数与额度，稍等片刻，或点击下方「立即采集」。</p>
              </div>
            </div>
            <div class="state-actions">
              <button class="btn btn-primary btn-sm" type="button" data-action="doubao-sync"${state.doubaoAction ? " disabled" : ""}>${ICONS.refresh}<span>立即采集</span></button>
              <button class="btn btn-secondary btn-sm" type="button" data-action="doubao-clear-cookie"${state.doubaoAction ? " disabled" : ""}>清除凭据</button>
            </div>
          </section>` + buildDoubaoActionPanel(status);
      } else {
        content = renderDoubaoSetupPanel(errorMessage, "setup") + buildDoubaoActionPanel(status);
      }
    } else if (envelope.status === "error" && snapshot) {
      banners.push(
        renderBanner(
          "warning",
          "豆包工作点数刷新失败，正在显示上次成功数据",
          `${errorMessage || "请稍后重试。"} 数据时间为 ${formatDateTime(snapshot.fetchedAt)}。`,
        ),
      );
      content = renderDoubaoCard(snapshot, true) + buildDoubaoActionPanel(status);
    } else if (envelope.status === "auth_required") {
      content = renderDoubaoSetupPanel(errorMessage, "auth") + buildDoubaoActionPanel(status);
    } else {
      if (!state.doubaoRequestError) {
        banners.push(
          renderBanner("danger", "豆包工作点数查询失败", errorMessage || "请稍后重试。"),
        );
      }
      content =
        renderDoubaoSetupPanel(errorMessage || "请稍后重试。", "auth") +
        buildDoubaoActionPanel(status);
    }
  }

  setHtmlIfChanged(
    root,
    `${
      banners.length > 0 ? `<div class="banners">${banners.join("")}</div>` : ""
    }${content}`,
  );
}

async function loadDoubao(force = false, mode = "auto") {
  if (state.doubaoLoading) {
    return;
  }
  const useSync =
    mode === "sync" || (force && state.doubaoStatus?.loggedIn === true);
  const showBusy = useSync || force || !state.doubaoEnvelope;

  state.doubaoLoading = true;
  state.doubaoBusy = showBusy;
  updateHeaderLoadingUi();
  updatePlatformTabStatus();
  if (showBusy && state.activePlatform === "doubao-work") {
    elements.lastChecked.textContent = useSync
      ? "正在同步豆包工作点数…"
      : "正在读取豆包工作数据…";
  }

  try {
    const response = await fetch(
      useSync ? "/api/doubao-work/playwright/sync" : "/api/doubao-work/quota",
      {
        method: useSync ? "POST" : "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      },
    );
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || typeof payload.status !== "string") {
      const message =
        payload?.error?.message || `豆包工作接口响应异常（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.doubaoEnvelope = payload;
    state.doubaoRequestError = null;
    if (useSync && payload.status === "ok" && state.doubaoStatus) {
      state.doubaoStatus = {
        ...state.doubaoStatus,
        loggedIn: true,
        lastSyncAt: payload.snapshot?.fetchedAt ?? state.doubaoStatus.lastSyncAt,
        lastError: null,
      };
    }
  } catch (error) {
    const isNetworkError =
      error instanceof TypeError ||
      (error instanceof Error &&
        /Failed to fetch|NetworkError|Load failed|fetch resource/i.test(error.message));
    state.doubaoRequestError = isNetworkError
      ? "无法连接 QuotaRadar 本地服务，请确认服务已启动。"
      : error instanceof Error
        ? error.message
        : "豆包工作点数查询失败";
  } finally {
    state.doubaoLoading = false;
    state.doubaoBusy = false;
    updateHeaderLoadingUi();
    renderDoubao();
    updateLastChecked();
    if (useSync) {
      void refreshDoubaoStatus();
    }
  }
}

let doubaoStatusPollTimer = null;

function scheduleDoubaoStatusPoll() {
  if (doubaoStatusPollTimer) {
    clearTimeout(doubaoStatusPollTimer);
  }
  const status = state.doubaoStatus;
  const fast =
    Boolean(state.doubaoAction) ||
    !status ||
    status.loginActive === true ||
    status.syncing === true ||
    status.loginState === "starting" ||
    status.loginState === "waiting_login";
  doubaoStatusPollTimer = setTimeout(() => {
    void refreshDoubaoStatus();
  }, fast ? 2_000 : 15_000);
}

async function refreshDoubaoStatus() {
  try {
    const response = await fetch("/api/doubao-work/playwright/status", {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (response.status === 404) {
      state.doubaoUnavailable = true;
      renderDoubao();
      return;
    }
    if (!response.ok) {
      throw new Error(`Doubao Work status HTTP ${response.status}`);
    }

    const status = await response.json();
    if (!status || typeof status.loginState !== "string") {
      throw new Error("Doubao Work status payload invalid");
    }

    const previous = state.doubaoStatus;
    state.doubaoStatus = status;
    state.doubaoUnavailable = false;
    renderDoubao();

    const loginJustCompleted =
      previous &&
      (previous.loginActive === true ||
        previous.loginState === "starting" ||
        previous.loginState === "waiting_login") &&
      status.loginState === "authenticated" &&
      status.loggedIn === true;

    if (loginJustCompleted) {
      state.doubaoPacksVisible = DOUBAO_WORK_PACK_PAGE_SIZE;
      if (state.doubaoLoading) {
        setTimeout(() => {
          void loadDoubao(false);
        }, 600);
      } else {
        await loadDoubao(false);
      }
    } else if (
      status.loggedIn === true &&
      state.doubaoEnvelope?.status === "not_configured" &&
      !state.doubaoLoading
    ) {
      await loadDoubao(false);
    }
  } catch {
    // Keep the previous state on transient status-poll failures.
  } finally {
    scheduleDoubaoStatusPoll();
  }
}

function setDoubaoLocalError(message) {
  const base = state.doubaoStatus;
  if (base) {
    const keepLoggedIn = base.loggedIn === true;
    state.doubaoStatus = {
      ...base,
      loginState: keepLoggedIn ? base.loginState : "error",
      loginActive: false,
      message: null,
      error: keepLoggedIn ? base.error : message,
      lastError: message,
    };
  } else {
    state.doubaoStatus = {
      loggedIn: false,
      loginState: "error",
      loginActive: false,
      syncing: false,
      message: null,
      error: message,
      hasScreenshot: false,
      screenshotVersion: null,
      lastSyncAt: null,
      lastError: message,
      pollSeconds: 300,
      headless: true,
      updatedAt: new Date().toISOString(),
    };
  }
  state.doubaoUnavailable = false;
  renderDoubao();
}

async function startDoubaoLogin(reset) {
  if (state.doubaoAction) {
    return;
  }
  state.doubaoAction = "login";
  updateHeaderLoadingUi();
  renderDoubao();

  try {
    const response = await fetch("/api/doubao-work/playwright/login/start", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ reset: Boolean(reset) }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      const message =
        payload?.error?.message || `启动豆包工作登录失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    if (payload && typeof payload.loginState === "string") {
      state.doubaoStatus = payload;
      state.doubaoUnavailable = false;
    }
  } catch (error) {
    setDoubaoLocalError(
      error instanceof Error ? error.message : "启动豆包工作登录失败。",
    );
  } finally {
    state.doubaoAction = null;
    updateHeaderLoadingUi();
    await refreshDoubaoStatus();
  }
}

async function cancelDoubaoLogin() {
  if (state.doubaoAction) {
    return;
  }
  state.doubaoAction = "login";
  updateHeaderLoadingUi();
  renderDoubao();
  try {
    await fetch("/api/doubao-work/playwright/login/cancel", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
  } catch {
    // refreshDoubaoStatus will surface the actual server state below.
  } finally {
    state.doubaoAction = null;
    updateHeaderLoadingUi();
    await refreshDoubaoStatus();
  }
}

async function runDoubaoSync() {
  if (state.doubaoLoading || state.doubaoAction) {
    return;
  }
  state.doubaoAction = "sync";
  updateHeaderLoadingUi();
  renderDoubao();
  try {
    await loadDoubao(false, "sync");
  } finally {
    state.doubaoAction = null;
    updateHeaderLoadingUi();
    await refreshDoubaoStatus();
  }
}

async function saveDoubaoCookie() {
  if (state.doubaoAction || state.doubaoLoading) {
    return;
  }
  const input = document.getElementById("doubao-cookie-input");
  const raw = input instanceof HTMLTextAreaElement ? input.value : "";
  if (!raw.trim()) {
    setDoubaoLocalError("请先粘贴 www.doubao.com 的 Cookie 请求头。");
    return;
  }
  state.doubaoAction = "save-cookie";
  updateHeaderLoadingUi();
  renderDoubao();
  try {
    const response = await fetch("/api/doubao-work/cookie", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ cookie: raw }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || payload.ok !== true) {
      const message =
        payload?.error?.message || `保存 Cookie 失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.doubaoRequestError = null;
    if (payload.quota && typeof payload.quota.status === "string") {
      state.doubaoEnvelope = payload.quota;
      renderDoubao();
      updateLastChecked();
      await refreshDoubaoStatus();
    } else {
      await refreshDoubaoStatus();
      await loadDoubao(true);
    }
  } catch (error) {
    setDoubaoLocalError(
      error instanceof Error ? error.message : "保存豆包工作 Cookie 失败。",
    );
  } finally {
    state.doubaoAction = null;
    updateHeaderLoadingUi();
  }
}

async function clearDoubaoCookie() {
  if (state.doubaoAction) {
    return;
  }
  if (
    !window.confirm(
      "确定清除本机保存的豆包工作 Cookie 与浏览器登录态吗？清除后会返回接入页，可以粘贴新的 Cookie。",
    )
  ) {
    return;
  }
  state.doubaoAction = "clear-cookie";
  updateHeaderLoadingUi();
  renderDoubao();
  try {
    const response = await fetch("/api/doubao-work/cookie", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || (payload && payload.ok === false)) {
      throw new Error(
        payload?.error?.message || `清除豆包工作凭据失败（HTTP ${response.status}）。`,
      );
    }
    state.doubaoRequestError = null;
    state.doubaoEnvelope = notConfiguredEnvelope(
      "DOUBAO_WORK_NOT_CONFIGURED",
      "尚未登录豆包工作，请在下方粘贴 Cookie 或启动账号登录。",
    );
    if (state.doubaoStatus) {
      state.doubaoStatus = {
        ...state.doubaoStatus,
        loggedIn: false,
        loginState: "idle",
        loginActive: false,
        syncing: false,
        message: null,
        error: null,
        hasScreenshot: false,
        screenshotVersion: null,
        lastSyncAt: null,
        lastError: null,
        updatedAt: new Date().toISOString(),
      };
    }
  } catch (error) {
    setDoubaoLocalError(
      error instanceof Error ? error.message : "清除豆包工作凭据失败。",
    );
  } finally {
    state.doubaoAction = null;
    updateHeaderLoadingUi();
    renderDoubao();
    updateLastChecked();
    void refreshDoubaoStatus();
  }
}

async function saveWorkBuddyCookie() {
  if (state.workbuddyAction || state.loading) {
    return;
  }
  const input = document.getElementById("workbuddy-cookie-input");
  const raw = input instanceof HTMLTextAreaElement ? input.value : "";
  if (!raw.trim()) {
    state.workbuddyFormError = "请先粘贴 www.workbuddy.cn 的 Cookie 请求头。";
    render();
    return;
  }
  state.workbuddyAction = "save-cookie";
  state.workbuddyFormError = null;
  updateHeaderLoadingUi();
  render();
  try {
    const response = await fetch("/api/workbuddy/cookie", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ cookie: raw }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload || payload.ok !== true) {
      const message =
        payload?.error?.message || `保存 WorkBuddy Cookie 失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    state.requestError = null;
    state.workbuddyFormError = null;
    if (payload.quota && typeof payload.quota.status === "string") {
      state.envelope = payload.quota;
      state.showAllBatches = false;
    } else {
      await load(true);
    }
    void refreshPlaywrightStatus();
  } catch (error) {
    state.workbuddyFormError =
      error instanceof Error ? error.message : "保存 WorkBuddy Cookie 失败。";
  } finally {
    state.workbuddyAction = null;
    updateHeaderLoadingUi();
    render();
    updateLastChecked();
  }
}

async function clearWorkBuddyCookie() {
  if (state.workbuddyAction || state.loading) {
    return;
  }
  if (
    !window.confirm(
      "确定清除本机保存的 WorkBuddy Cookie、Playwright 登录态和已缓存额度数据吗？清除后会返回接入页，可以粘贴新的 Cookie。",
    )
  ) {
    return;
  }
  state.workbuddyAction = "clear";
  state.workbuddyFormError = null;
  updateHeaderLoadingUi();
  render();
  try {
    const response = await fetch("/api/workbuddy/cookie", {
      method: "DELETE",
      headers: { Accept: "application/json" },
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || (payload && payload.ok === false)) {
      throw new Error(
        payload?.error?.message || `清除 WorkBuddy 凭据失败（HTTP ${response.status}）。`,
      );
    }
    state.requestError = null;
    state.workbuddyFormError = null;
    state.envelope = notConfiguredEnvelope(
      "WORKBUDDY_NOT_CONFIGURED",
      "尚未配置 WorkBuddy 数据源，可以在下方粘贴 Cookie，或使用浏览器扩展 / Playwright 登录。",
    );
    if (state.playwright) {
      state.playwright = {
        ...state.playwright,
        loggedIn: false,
        loginState: "idle",
        loginActive: false,
        syncing: false,
        message: null,
        error: null,
        hasScreenshot: false,
        screenshotVersion: null,
        lastSyncAt: null,
        lastError: null,
        updatedAt: new Date().toISOString(),
      };
    }
  } catch (error) {
    state.requestError =
      error instanceof Error ? error.message : "清除 WorkBuddy 凭据失败。";
  } finally {
    state.workbuddyAction = null;
    updateHeaderLoadingUi();
    render();
    updateLastChecked();
    void refreshPlaywrightStatus();
  }
}

function refreshActivePlatform() {
  if (state.activePlatform === "deepseek") {
    void loadDeepSeek(true);
  } else if (state.activePlatform === "trae") {
    void loadTrae(true);
  } else if (state.activePlatform === "qoder") {
    void loadQoder(true);
  } else if (state.activePlatform === "doubao-work") {
    void loadDoubao(true);
  } else if (state.activePlatform === "loomy") {
    void loadLoomy(true);
  } else if (state.activePlatform === "antdigital") {
    void loadAntDigital(true);
  } else if (state.activePlatform === "qiniu") {
    void loadQiniu(true);
  } else if (state.activePlatform === "ark") {
    void loadArk(true);
  } else {
    void load(true);
  }
}

let playwrightPollTimer = null;

function schedulePlaywrightPoll() {
  if (playwrightPollTimer) {
    clearTimeout(playwrightPollTimer);
  }
  const status = state.playwright;
  const fast =
    Boolean(state.playwrightAction) ||
    !status ||
    status.loginActive === true ||
    status.syncing === true ||
    status.loginState === "starting" ||
    status.loginState === "waiting_login";
  playwrightPollTimer = setTimeout(() => {
    void refreshPlaywrightStatus();
  }, fast ? 2_000 : 15_000);
}

async function refreshPlaywrightStatus() {
  try {
    const response = await fetch("/api/workbuddy/playwright/status", {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (response.status === 404) {
      state.playwrightUnavailable = true;
      renderPlaywrightPanel();
      return;
    }

    if (!response.ok) {
      throw new Error(`Playwright status HTTP ${response.status}`);
    }

    const status = await response.json();
    if (!status || typeof status.loginState !== "string") {
      throw new Error("Playwright status payload invalid");
    }

    const previous = state.playwright;
    state.playwright = status;
    state.playwrightUnavailable = false;
    renderPlaywrightPanel();

    const loginJustCompleted =
      previous &&
      (previous.loginActive === true ||
        previous.loginState === "starting" ||
        previous.loginState === "waiting_login") &&
      status.loginState === "authenticated" &&
      status.loggedIn === true;

    if (loginJustCompleted) {
      if (state.loading) {
        setTimeout(() => {
          void load(false);
        }, 600);
      } else {
        await load(false);
      }
    }
  } catch {
    // Keep the previous state on transient status-poll failures.
  } finally {
    schedulePlaywrightPoll();
  }
}

function pwBadge(tone, text) {
  return `<span class="pw-badge pw-badge--${tone}">${escapeHtml(text)}</span>`;
}

function buildPlaywrightWaitingBody(status, actionBusy) {
  const starting =
    state.playwrightAction === "login" || status.loginState === "starting";
  const hasQr =
    status.hasScreenshot === true &&
    status.screenshotVersion !== null &&
    status.screenshotVersion !== undefined;

  if (starting && !hasQr) {
    return `<div class="pw-loading-block">
      <span class="pw-spinner pw-spinner--lg" aria-hidden="true"></span>
      <div>
        <strong>正在启动浏览器并加载 WorkBuddy 登录页…</strong>
        <p>首次启动 Chrome 并等待登录二维码可能需要十几秒，请稍候。</p>
      </div>
    </div>`;
  }

  const disabledAttr = actionBusy ? " disabled" : "";
  const message = status.message || "请使用微信扫描二维码登录 WorkBuddy。";
  const qrBlock = hasQr
    ? `<div class="pw-qr-card">
        <img class="pw-qr-image" src="/api/workbuddy/playwright/login/screenshot?v=${encodeURIComponent(String(status.screenshotVersion))}" alt="WorkBuddy 登录二维码" width="300" height="320" />
        <span class="pw-qr-caption">${status.headless ? "微信扫码登录" : "登录页截图 · 有头模式请直接查看浏览器窗口"}</span>
      </div>`
    : "";

  return `<div class="pw-qr-layout${hasQr ? "" : " pw-qr-layout--empty"}">
    ${qrBlock}
    <div class="pw-qr-info">
      <h3 class="pw-subtitle">${starting ? "正在准备登录页…" : "使用微信扫码登录 WorkBuddy"}</h3>
      <p class="pw-text">${escapeHtml(message)}</p>
      <ul class="pw-tips">
        <li>用手机微信扫描二维码并确认登录</li>
        <li>登录成功后会自动采集额度并刷新上方看板</li>
        <li>二维码过期时点击「刷新二维码」重新生成</li>
      </ul>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="playwright-refresh-qr"${disabledAttr}>刷新二维码</button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="playwright-cancel"${disabledAttr}>取消登录</button>
      </div>
    </div>
  </div>`;
}

function buildPlaywrightPanelHtml(status) {
  const loggedIn = status.loggedIn === true;
  const waiting =
    status.loginActive === true ||
    status.loginState === "starting" ||
    status.loginState === "waiting_login";
  const syncingNow = status.syncing === true || state.playwrightAction === "sync";
  const actionBusy = state.playwrightAction !== null;
  const pollSeconds = Number.isFinite(status.pollSeconds) ? status.pollSeconds : 0;
  const pollLabel =
    pollSeconds > 0 ? `每 ${pollSeconds} 秒自动采集` : "自动采集已关闭";
  const modeLabel = status.headless ? "无头模式" : "有头模式";

  let badge;
  if (waiting) {
    badge = pwBadge("info", state.playwrightAction === "login" || status.loginState === "starting" ? "正在启动" : "等待扫码");
  } else if (loggedIn && status.lastError) {
    badge = pwBadge("warn", syncingNow ? "正在采集" : "已登录 · 采集异常");
  } else if (loggedIn) {
    badge = pwBadge("ok", syncingNow ? "正在采集" : "已登录");
  } else if (
    status.loginState === "error" ||
    status.loginState === "expired" ||
    status.error ||
    status.lastError
  ) {
    badge = pwBadge("warn", "需要登录");
  } else {
    badge = pwBadge("neutral", "未登录");
  }

  let bodyHtml;
  if (waiting) {
    bodyHtml = buildPlaywrightWaitingBody(status, actionBusy);
  } else if (loggedIn) {
    const errorText = status.error || status.lastError || "";
    const extraError =
      status.error && status.lastError && status.lastError !== status.error
        ? status.lastError
        : "";
    const lastSyncText = status.lastSyncAt
      ? `上次采集：${formatDateTime(status.lastSyncAt)}`
      : "尚未记录采集时间";
    const autoText =
      pollSeconds > 0
        ? `后台每 ${pollSeconds} 秒自动采集一次`
        : "自动采集已关闭，可点击「立即采集」手动获取";
    const syncDisabled = actionBusy || syncingNow ? " disabled" : "";
    bodyHtml = `<div class="pw-state-layout">
      <div class="pw-state-info">
        <p class="pw-state-title">${status.error ? "登录态需要更新" : "已登录 WorkBuddy"}</p>
        <p class="pw-text">${escapeHtml(lastSyncText)} · ${escapeHtml(autoText)}。登录态保存在本机浏览器配置目录（${escapeHtml(modeLabel)}），不会上传 Cookie。</p>
        ${errorText ? `<p class="pw-error">${escapeHtml(errorText)}</p>` : ""}
        ${extraError ? `<p class="pw-error">${escapeHtml(extraError)}</p>` : ""}
      </div>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="playwright-sync"${syncDisabled}>${ICONS.refresh}<span>${syncingNow ? "采集中…" : "立即采集"}</span></button>
        <button class="btn btn-secondary btn-sm" type="button" data-action="playwright-relogin"${actionBusy ? " disabled" : ""}>重新登录</button>
      </div>
    </div>`;
  } else {
    const errorText = status.error || status.lastError || "";
    const needsRetry =
      status.loginState === "error" ||
      status.loginState === "expired" ||
      Boolean(errorText);
    bodyHtml = `<div class="pw-state-layout">
      <div class="pw-state-info">
        <p class="pw-state-title">${needsRetry ? "Playwright 登录未完成" : "尚未登录 Playwright 浏览器"}</p>
        <p class="pw-text">登录后由后端在真实浏览器页面内读取额度，登录态保存在本机浏览器配置目录，可按间隔自动采集；无需复制 Cookie，也无需安装浏览器扩展。${status.headless ? "" : "当前为有头模式，登录窗口会打开在运行服务的机器上。"}</p>
        ${errorText ? `<p class="pw-error">${escapeHtml(errorText)}</p>` : ""}
      </div>
      <div class="pw-actions">
        <button class="btn btn-primary btn-sm" type="button" data-action="playwright-login"${actionBusy ? " disabled" : ""}>${needsRetry ? "重新扫码登录" : "启动 Playwright 登录"}</button>
      </div>
    </div>`;
  }

  return `<section class="panel pw-panel" aria-label="Playwright 浏览器采集">
    <div class="pw-head">
      <div class="pw-id">
        <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
        <div>
          <div class="pw-title-row">
            <h2 class="pw-title">Playwright 浏览器采集</h2>
            ${badge}
          </div>
          <p class="pw-desc">由后端按需启动真实 Chrome，在极简同源页面内读取额度，采集完成后立即关闭；登录一次后可定时自动采集，登录态仅保存在本机浏览器配置目录。空闲时不驻留浏览器进程。</p>
        </div>
      </div>
      <span class="pw-poll">${escapeHtml(pollLabel)} · ${escapeHtml(modeLabel)}</span>
    </div>
    ${bodyHtml}
  </section>`;
}

function renderPlaywrightPanel() {
  const root = elements.playwrightPanel;
  if (!root) {
    return;
  }

  if (state.playwrightUnavailable) {
    if (root.dataset.signature !== "unavailable") {
      root.dataset.signature = "unavailable";
      root.innerHTML = "";
    }
    return;
  }

  const status = state.playwright;
  if (!status) {
    if (root.dataset.signature !== "loading") {
      root.dataset.signature = "loading";
      root.innerHTML = `<section class="panel pw-panel"><div class="pw-loading-line"><span class="pw-spinner" aria-hidden="true"></span><span>正在检测 Playwright 浏览器状态…</span></div></section>`;
    }
    return;
  }

  const signature = JSON.stringify({
    loggedIn: status.loggedIn,
    loginState: status.loginState,
    loginActive: status.loginActive,
    syncing: status.syncing,
    message: status.message,
    error: status.error,
    hasScreenshot: status.hasScreenshot,
    screenshotVersion: status.screenshotVersion,
    lastSyncAt: status.lastSyncAt,
    lastError: status.lastError,
    pollSeconds: status.pollSeconds,
    headless: status.headless,
    action: state.playwrightAction,
  });
  if (root.dataset.signature === signature) {
    return;
  }
  root.dataset.signature = signature;
  root.innerHTML = buildPlaywrightPanelHtml(status);
}

function setPlaywrightLocalError(message) {
  const base = state.playwright;
  if (base) {
    const keepLoggedIn = base.loggedIn === true;
    state.playwright = {
      ...base,
      loginState: keepLoggedIn ? base.loginState : "error",
      loginActive: false,
      message: null,
      error: keepLoggedIn ? base.error : message,
      lastError: message,
    };
  } else {
    state.playwright = {
      loggedIn: false,
      loginState: "error",
      loginActive: false,
      syncing: false,
      message: null,
      error: message,
      hasScreenshot: false,
      screenshotVersion: null,
      lastSyncAt: null,
      lastError: message,
      pollSeconds: 300,
      headless: true,
      updatedAt: new Date().toISOString(),
    };
  }
  state.playwrightUnavailable = false;
  renderPlaywrightPanel();
}

async function startPlaywrightLogin(reset) {
  if (state.playwrightAction) {
    return;
  }
  state.playwrightAction = "login";
  renderPlaywrightPanel();

  try {
    const response = await fetch("/api/workbuddy/playwright/login/start", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ reset: Boolean(reset) }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      const message =
        payload?.error?.message || `启动 Playwright 登录失败（HTTP ${response.status}）。`;
      throw new Error(message);
    }
    if (payload && typeof payload.loginState === "string") {
      state.playwright = payload;
      state.playwrightUnavailable = false;
    }
  } catch (error) {
    setPlaywrightLocalError(
      error instanceof Error ? error.message : "启动 Playwright 登录失败。",
    );
  } finally {
    state.playwrightAction = null;
    await refreshPlaywrightStatus();
  }
}

async function cancelPlaywrightLogin() {
  if (state.playwrightAction) {
    return;
  }
  state.playwrightAction = "login";
  renderPlaywrightPanel();
  try {
    await fetch("/api/workbuddy/playwright/login/cancel", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
  } catch {
    // refreshPlaywrightStatus will surface the actual server state below.
  } finally {
    state.playwrightAction = null;
    await refreshPlaywrightStatus();
  }
}

async function runPlaywrightSync() {
  if (state.loading || state.playwrightAction) {
    return;
  }
  state.playwrightAction = "sync";
  renderPlaywrightPanel();
  try {
    await load(false, "playwright");
  } finally {
    state.playwrightAction = null;
    await refreshPlaywrightStatus();
  }
}

function setThemeMenuOpen(open, options = {}) {
  if (!elements.themeMenu || !elements.themeButton) {
    return;
  }
  elements.themeMenu.hidden = !open;
  elements.themeButton.setAttribute("aria-expanded", open ? "true" : "false");
  elements.themePicker?.classList.toggle("is-open", open);
  if (open && options.focusOption) {
    const selected =
      elements.themeMenu.querySelector('[data-theme-option][aria-selected="true"]') ??
      elements.themeMenu.querySelector("[data-theme-option]");
    if (selected instanceof HTMLElement) {
      selected.focus();
    }
  }
}

if (elements.themeButton && elements.themeMenu) {
  elements.themeButton.addEventListener("click", () => {
    setThemeMenuOpen(elements.themeMenu.hidden, { focusOption: true });
  });
  elements.themeButton.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setThemeMenuOpen(true, { focusOption: true });
    }
  });
  elements.themeMenu.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    const option = event.target.closest("[data-theme-option]");
    if (!option) {
      return;
    }
    applyThemePreference(option.getAttribute("data-theme-option"), { persist: true });
    setThemeMenuOpen(false);
    elements.themeButton?.focus();
  });
  elements.themeMenu.addEventListener("keydown", (event) => {
    const options = [...elements.themeMenu.querySelectorAll("[data-theme-option]")];
    const currentIndex = options.indexOf(document.activeElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const nextIndex = (Math.max(0, currentIndex) + delta + options.length) % options.length;
      options[nextIndex]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      options[event.key === "Home" ? 0 : options.length - 1]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setThemeMenuOpen(false);
      elements.themeButton?.focus();
    }
  });
  document.addEventListener("click", (event) => {
    if (event.target instanceof Element && !event.target.closest("#theme-picker")) {
      setThemeMenuOpen(false);
    }
  });
}

if (darkModeQuery) {
  const handleSystemThemeChange = () => {
    if (state.themePreference === "system") {
      applyThemePreference("system");
    }
  };
  if (typeof darkModeQuery.addEventListener === "function") {
    darkModeQuery.addEventListener("change", handleSystemThemeChange);
  } else if (typeof darkModeQuery.addListener === "function") {
    darkModeQuery.addListener(handleSystemThemeChange);
  }
}

elements.refreshButton.addEventListener("click", () => {
  refreshActivePlatform();
});

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) {
    return;
  }

  const platformTab = event.target.closest("[data-platform-tab]");
  if (platformTab) {
    switchPlatform(platformTab.getAttribute("data-platform-tab"));
    return;
  }

  const target = event.target.closest("[data-action]");
  if (!target) {
    return;
  }

  const action = target.getAttribute("data-action");
  if (action === "refresh") {
    void load(true);
  } else if (action === "deepseek-refresh") {
    void loadDeepSeek(true);
  } else if (action === "deepseek-save-key") {
    void saveDeepSeekKey();
  } else if (action === "deepseek-clear-credential") {
    void clearDeepSeekCredential();
  } else if (action === "antdigital-refresh") {
    void loadAntDigital(true);
  } else if (action === "antdigital-save-cookie") {
    void saveAntDigitalCookie();
  } else if (action === "antdigital-clear-cookie") {
    void clearAntDigitalCookie();
  } else if (action === "antdigital-login") {
    void startAntDigitalLogin(false);
  } else if (action === "antdigital-refresh-qr" || action === "antdigital-relogin") {
    void startAntDigitalLogin(true);
  } else if (action === "antdigital-cancel-login") {
    void cancelAntDigitalLogin();
  } else if (action === "antdigital-sync") {
    void runAntDigitalSync();
  } else if (action === "qiniu-refresh") {
    void loadQiniu(true);
  } else if (action === "qiniu-save-cookie") {
    void saveQiniuCookie();
  } else if (action === "qiniu-clear-cookie") {
    void clearQiniuCookie();
  } else if (action === "qiniu-login") {
    void startQiniuLogin(false);
  } else if (action === "qiniu-refresh-qr" || action === "qiniu-relogin") {
    void startQiniuLogin(true);
  } else if (action === "qiniu-cancel-login") {
    void cancelQiniuLogin();
  } else if (action === "qiniu-sync") {
    void runQiniuSync();
  } else if (action === "ark-refresh") {
    void loadArk(true);
  } else if (action === "ark-save-cookie") {
    void saveArkCookie();
  } else if (action === "ark-clear-cookie") {
    void clearArkCookie();
  } else if (action === "ark-login") {
    void startArkLogin(false);
  } else if (action === "ark-refresh-qr" || action === "ark-relogin") {
    void startArkLogin(true);
  } else if (action === "ark-cancel-login") {
    void cancelArkLogin();
  } else if (action === "ark-sync") {
    void runArkSync();
  } else if (action === "workbuddy-save-cookie") {
    void saveWorkBuddyCookie();
  } else if (action === "workbuddy-clear-cookie") {
    void clearWorkBuddyCookie();
  } else if (action === "toggle-batches") {
    state.showAllBatches = !state.showAllBatches;
    render();
  } else if (action === "playwright-login") {
    // Keep the existing Profile so a still-valid login can be reused without
    // scanning again; explicit "重新登录" performs a full reset instead.
    void startPlaywrightLogin(false);
  } else if (action === "playwright-refresh-qr") {
    void startPlaywrightLogin(false);
  } else if (action === "playwright-cancel") {
    void cancelPlaywrightLogin();
  } else if (action === "playwright-sync") {
    void runPlaywrightSync();
  } else if (action === "playwright-relogin") {
    if (window.confirm("重新登录会清除当前 Playwright 浏览器会话，确定继续吗？")) {
      void startPlaywrightLogin(true);
    }
  } else if (action === "trae-login") {
    void startTraeLogin(false);
  } else if (action === "trae-refresh-qr") {
    void startTraeLogin(false);
  } else if (action === "trae-cancel-login") {
    void cancelTraeLogin();
  } else if (action === "trae-sync") {
    void runTraeSync();
  } else if (action === "trae-relogin") {
    if (window.confirm("重新登录会清除当前 Trae 浏览器会话，确定继续吗？")) {
      void startTraeLogin(true);
    }
  } else if (action === "trae-clear-credentials") {
    void clearTraeCredentials();
  } else if (action === "trae-load-more") {
    const snapshot =
      state.traeEnvelope?.snapshot?.provider === "trae"
        ? state.traeEnvelope.snapshot
        : null;
    const packs = Array.isArray(snapshot?.packs) ? snapshot.packs : [];
    const eligibleCount = packs.filter(
      (pack) =>
        (numberOrNull(pack.remaining) ?? 0) > 0 || (numberOrNull(pack.total) ?? 0) > 0,
    ).length;
    const current = Math.max(
      TRAE_PACK_PAGE_SIZE,
      numberOrNull(state.traePacksVisible) ?? TRAE_PACK_PAGE_SIZE,
    );
    state.traePacksVisible =
      current >= eligibleCount ? TRAE_PACK_PAGE_SIZE : current + TRAE_PACK_PAGE_SIZE;
    renderTrae();
  } else if (action === "qoder-login") {
    void startQoderLogin(false);
  } else if (action === "qoder-refresh-qr") {
    void startQoderLogin(false);
  } else if (action === "qoder-cancel-login") {
    void cancelQoderLogin();
  } else if (action === "qoder-sync") {
    void runQoderSync();
  } else if (action === "qoder-relogin") {
    if (window.confirm("重新登录会清除当前 Qoder CN 浏览器会话，确定继续吗？")) {
      void startQoderLogin(true);
    }
  } else if (action === "qoder-load-more") {
    const snapshot =
      state.qoderEnvelope?.snapshot?.provider === "qoder"
        ? state.qoderEnvelope.snapshot
        : null;
    const packs = Array.isArray(snapshot?.packs) ? snapshot.packs : [];
    const eligibleCount = packs.filter(
      (pack) =>
        (numberOrNull(pack.remaining) ?? 0) > 0 || (numberOrNull(pack.total) ?? 0) > 0,
    ).length;
    const current = Math.max(
      QODER_PACK_PAGE_SIZE,
      numberOrNull(state.qoderPacksVisible) ?? QODER_PACK_PAGE_SIZE,
    );
    state.qoderPacksVisible =
      current >= eligibleCount ? QODER_PACK_PAGE_SIZE : current + QODER_PACK_PAGE_SIZE;
    renderQoder();
  } else if (action === "doubao-login") {
    void startDoubaoLogin(false);
  } else if (action === "doubao-refresh-qr") {
    void startDoubaoLogin(false);
  } else if (action === "doubao-cancel-login") {
    void cancelDoubaoLogin();
  } else if (action === "doubao-sync") {
    void runDoubaoSync();
  } else if (action === "doubao-relogin") {
    if (window.confirm("重新登录会清除当前豆包工作浏览器会话，确定继续吗？")) {
      void startDoubaoLogin(true);
    }
  } else if (action === "doubao-load-more") {
    const snapshot =
      state.doubaoEnvelope?.snapshot?.provider === "doubao-work"
        ? state.doubaoEnvelope.snapshot
        : null;
    const packs = Array.isArray(snapshot?.packs) ? snapshot.packs : [];
    const eligibleCount = packs.filter(
      (pack) =>
        (numberOrNull(pack.remaining) ?? 0) > 0 ||
        (pack.kind === "plan" && (numberOrNull(pack.total) ?? 0) > 0),
    ).length;
    const current = Math.max(
      DOUBAO_WORK_PACK_PAGE_SIZE,
      numberOrNull(state.doubaoPacksVisible) ?? DOUBAO_WORK_PACK_PAGE_SIZE,
    );
    state.doubaoPacksVisible =
      current >= eligibleCount
        ? DOUBAO_WORK_PACK_PAGE_SIZE
        : current + DOUBAO_WORK_PACK_PAGE_SIZE;
    renderDoubao();
  } else if (action === "loomy-login") {
    void startLoomyLogin(false);
  } else if (action === "loomy-refresh-qr") {
    void startLoomyLogin(false);
  } else if (action === "loomy-cancel-login") {
    void cancelLoomyLogin();
  } else if (action === "loomy-sync") {
    void runLoomySync();
  } else if (action === "loomy-relogin") {
    if (window.confirm("重新登录会清除当前 Loomy 浏览器会话，确定继续吗？")) {
      void startLoomyLogin(true);
    }
  } else if (action === "loomy-save-cookie") {
    void saveLoomyCookie();
  } else if (action === "loomy-clear-cookie") {
    void clearLoomyCookie();
  } else if (action === "qoder-save-cookie") {
    void saveQoderCookie();
  } else if (action === "qoder-clear-cookie") {
    void clearQoderCookie();
  } else if (action === "doubao-save-cookie") {
    void saveDoubaoCookie();
  } else if (action === "doubao-clear-cookie") {
    void clearDoubaoCookie();
  }
});

document.addEventListener("keydown", (event) => {
  if (!(event.target instanceof Element)) {
    return;
  }
  const tab = event.target.closest("[data-platform-tab]");
  if (!tab) {
    return;
  }
  const keys = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"];
  if (!keys.includes(event.key)) {
    return;
  }
  event.preventDefault();
  const tabs = Array.from(document.querySelectorAll("[data-platform-tab]"));
  const index = tabs.indexOf(tab);
  if (index < 0) {
    return;
  }
  let nextIndex = index;
  if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = tabs.length - 1;
  } else {
    const delta =
      event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
    nextIndex = (index + delta + tabs.length) % tabs.length;
  }
  const nextTab = tabs[nextIndex];
  if (!nextTab) {
    return;
  }
  switchPlatform(nextTab.getAttribute("data-platform-tab"));
  nextTab.focus();
});

function shouldAutoRefresh() {
  // Do not keep hitting WorkBuddy with a rejected cookie every minute; the
  // user can retry manually or push fresh data from the browser extension.
  return state.envelope?.status !== "auth_required" && !state.workbuddyAction;
}

function shouldAutoRefreshDeepSeek() {
  // Invalid API keys return to the setup page; stop polling until the user
  // saves a new key or manually retries.
  return state.deepseekEnvelope?.status !== "auth_required" && !state.deepseekAction;
}

function shouldAutoRefreshAntDigital() {
  // Invalid/expired MaaS cookies return to the login/setup page; stop quota polling
  // until the user logs in again, pastes a fresh cookie, or manually retries.
  if (
    state.antdigitalStatus?.loginActive === true ||
    state.antdigitalStatus?.loginState === "waiting_login" ||
    state.antdigitalStatus?.loginState === "starting"
  ) {
    return false;
  }
  return (
    state.antdigitalEnvelope?.status !== "auth_required" &&
    !state.antdigitalAction &&
    !state.antdigitalBusy
  );
}

function shouldAutoRefreshQiniu() {
  if (
    state.qiniuStatus?.loginActive === true ||
    state.qiniuStatus?.loginState === "waiting_login" ||
    state.qiniuStatus?.loginState === "starting"
  ) {
    return false;
  }
  return (
    state.qiniuEnvelope?.status !== "auth_required" &&
    !state.qiniuAction &&
    !state.qiniuBusy
  );
}

function shouldAutoRefreshArk() {
  if (
    state.arkStatus?.loginActive === true ||
    state.arkStatus?.loginState === "waiting_login" ||
    state.arkStatus?.loginState === "starting"
  ) {
    return false;
  }
  return (
    state.arkEnvelope?.status !== "auth_required" &&
    !state.arkAction &&
    !state.arkBusy
  );
}

setInterval(() => {
  if (document.visibilityState === "visible" && !state.loading && shouldAutoRefresh()) {
    void load(false);
  }
  if (document.visibilityState === "visible" && shouldAutoRefreshDeepSeek()) {
    void loadDeepSeek(false);
  }
  if (document.visibilityState === "visible" && shouldAutoRefreshAntDigital()) {
    void loadAntDigital(false);
  }
  if (document.visibilityState === "visible" && shouldAutoRefreshQiniu()) {
    void loadQiniu(false);
  }
  if (document.visibilityState === "visible" && shouldAutoRefreshArk()) {
    void loadArk(false);
  }
  if (document.visibilityState === "visible") {
    void loadTrae(false);
  }
  if (document.visibilityState === "visible") {
    void loadQoder(false);
  }
  if (document.visibilityState === "visible") {
    void loadDoubao(false);
  }
  if (document.visibilityState === "visible") {
    void loadLoomy(false);
  }
}, REFRESH_INTERVAL_MS);

document.addEventListener("visibilitychange", () => {
  if (
    document.visibilityState === "visible" &&
    Date.now() - lastLoadFinishedAt > REFRESH_INTERVAL_MS &&
    !state.loading &&
    shouldAutoRefresh()
  ) {
    void load(false);
  }
  if (document.visibilityState === "visible" && shouldAutoRefreshDeepSeek()) {
    void loadDeepSeek(false);
  }
  if (document.visibilityState === "visible" && shouldAutoRefreshAntDigital()) {
    void loadAntDigital(false);
  }
  if (document.visibilityState === "visible" && shouldAutoRefreshQiniu()) {
    void loadQiniu(false);
  }
  if (document.visibilityState === "visible" && shouldAutoRefreshArk()) {
    void loadArk(false);
  }
  if (document.visibilityState === "visible") {
    void loadTrae(false);
  }
  if (document.visibilityState === "visible") {
    void loadQoder(false);
  }
  if (document.visibilityState === "visible") {
    void loadDoubao(false);
  }
  if (document.visibilityState === "visible") {
    void loadLoomy(false);
  }
});

applyThemePreference(state.themePreference);
applyPlatformUi();
void refreshPlaywrightStatus();
void refreshTraeStatus();
void refreshQoderStatus();
void refreshDoubaoStatus();
void refreshLoomyStatus();
void refreshAntDigitalStatus();
void refreshQiniuStatus();
void refreshArkStatus();
void load(false);
void loadDeepSeek(false);
void loadAntDigital(false);
void loadQiniu(false);
void loadArk(false);
void loadTrae(false);
void loadQoder(false);
void loadDoubao(false);
void loadLoomy(false);

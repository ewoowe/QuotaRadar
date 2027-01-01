import {
  ICONS,
  COLLAPSED_BATCH_COUNT,
  escapeHtml,
  numberOrNull,
  formatNumber,
  formatDateTime,
  formatBatchDate,
  formatRelative,
  urgencyClass,
  computePercent,
  percentText,
} from "../core/utils.js";
import {
  renderQuotaCardShell,
  renderBadges,
  renderMeter,
  renderSection,
  renderFootnote,
} from "../core/ui.js";

const WORKBUDDY_LOGO = `<svg viewBox="0 0 32 32" fill="none">
  <circle cx="16" cy="16" r="11.5" stroke="currentColor" stroke-width="2" opacity="0.45" />
  <circle cx="16" cy="16" r="6.5" stroke="currentColor" stroke-width="2" opacity="0.75" />
  <path d="M16 16 24.5 7.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
  <circle cx="16" cy="16" r="2.4" fill="currentColor" />
  <circle cx="24.5" cy="7.5" r="2.2" fill="currentColor" />
</svg>`;

const TAB_ICON = `<svg viewBox="0 0 24 24" fill="none">
  <path d="M13 2.2 5.4 13.1h4.9L9.6 21.8l8.8-11.9h-5.2L13 2.2Z" fill="currentColor" />
</svg>`;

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
  const label =
    typeof batch.label === "string" && batch.label.trim() !== ""
      ? batch.label
      : "积分批次";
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

function renderBatches(snapshot, showAllBatches) {
  const batches = Array.isArray(snapshot.expiry?.batches) ? snapshot.expiry.batches : [];
  const activeCount = numberOrNull(snapshot.expiry?.activeBatchCount) ?? batches.length;
  let bodyHtml;
  if (batches.length === 0) {
    bodyHtml = `<div class="empty-batches">${ICONS.info}<span>暂无可用积分批次。若刚获得积分，可稍后刷新重试；若尚未使用过 WorkBuddy，也可能没有发放记录。</span></div>`;
  } else {
    const visible = showAllBatches ? batches : batches.slice(0, COLLAPSED_BATCH_COUNT);
    const toggleHtml =
      batches.length > COLLAPSED_BATCH_COUNT
        ? `<div class="batch-actions"><button type="button" class="link-button" data-action="workbuddy-toggle-batches">${showAllBatches ? "收起部分批次" : `展开全部 ${batches.length} 个批次`}</button></div>`
        : "";
    bodyHtml = `<ul class="batch-list">${visible.map(renderBatchRow).join("")}</ul>${toggleHtml}`;
  }
  return renderSection({
    ariaLabel: "积分批次",
    title: "积分批次",
    description: "按到期时间排序，系统会优先扣减最早到期的积分。",
    chip: `${activeCount} 个可用批次`,
    bodyHtml,
    className: "batches",
  });
}

function renderWorkBuddyCard(snapshot, stale, runtime) {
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

  let meterHtml = "";
  let footNote = "";
  if (percent !== null && used !== null && total !== null) {
    meterHtml = renderMeter({
      ariaLabel: "积分使用进度",
      percent,
      low: isLow,
      leftText: `已用 ${formatNumber(used)} 积分`,
      rightText: `共 ${formatNumber(total)} 积分 · 已用 ${percentText(percent)}%`,
    });
  } else if (remaining === null && total === null) {
    footNote = "WorkBuddy 暂未返回可用积分，请稍后刷新重试。";
  } else if (total === null) {
    footNote = "当前接口只返回了可用积分，暂时没有总额度与已用数据。";
  } else if (remaining === null) {
    footNote = "接口返回了总额度，但未返回可用积分。";
  } else if (total === 0) {
    footNote = "当前账户没有可用的积分额度。";
  }

  const expiry = snapshot.expiry ?? {};
  let insightLabel = "到期提醒";
  let insightHtml;
  if (expiry.nextExpiresAt) {
    insightLabel = "最近到期";
    const urgency = urgencyClass(expiry.nextExpiresAt);
    insightHtml = `<div class="expiry-amount"><strong>${escapeHtml(formatNumber(expiry.nextRemaining))}</strong><span>积分</span></div>
      <p class="expiry-reason">${escapeHtml(expiry.nextLabel || "积分批次")}</p>
      <div class="countdown ${urgency}">${ICONS.calendar}<span>${escapeHtml(formatDateTime(expiry.nextExpiresAt))} 到期 · ${escapeHtml(formatRelative(expiry.nextExpiresAt))}</span></div>`;
  } else if ((numberOrNull(expiry.activeBatchCount) ?? 0) > 0) {
    insightHtml = `<div class="insight-empty"><strong>暂无到期时间</strong><span>当前有 ${escapeHtml(formatNumber(expiry.activeBatchCount))} 个可用批次，但接口未返回到期时间。</span></div>`;
  } else {
    insightHtml = `<div class="insight-empty"><strong>暂无待到期积分</strong><span>接口没有返回可用的积分批次。积分发放后，这里会显示最近一笔到期信息。</span></div>`;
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

  const platformName =
    typeof snapshot.providerLabel === "string" && snapshot.providerLabel.trim() !== ""
      ? snapshot.providerLabel.trim()
      : "腾讯 WorkBuddy";

  return renderQuotaCardShell({
    id: "workbuddy",
    ariaLabel: "WorkBuddy 额度",
    logoHtml: WORKBUDDY_LOGO,
    title: platformName,
    tagsHtml: accountTag,
    subtitle: "个人账户 · 积分（Credits）",
    fetchedAt: snapshot.fetchedAt,
    stale,
    badgesHtml: renderBadges(snapshot, stale),
    metric: {
      label: "剩余积分",
      valueHtml: escapeHtml(formatNumber(remaining)),
      unit: "积分",
      low: isLow,
      meterHtml,
      footnoteHtml: footNote ? renderFootnote(footNote) : "",
    },
    insight: {
      ariaLabel: "最近到期信息",
      label: insightLabel,
      html: insightHtml,
    },
    sectionsHtml: breakdownHtml + renderBatches(snapshot, runtime.state.extra.showAllBatches),
    footerHtml: `<p class="source-note">${escapeHtml(snapshot.sourceNote || "")}。上次同步：${escapeHtml(formatDateTime(snapshot.fetchedAt))}。积分仅作个人参考，实际额度以官方页面为准。</p>`,
  });
}

export default {
  id: "workbuddy",
  name: "WorkBuddy",
  capabilities: { browser: true },
  meta: {
    tabLabel: "WorkBuddy",
    tabSubtitle: "积分 · 批次 · 到期",
    tabIconClass: "platform-tab-icon--workbuddy",
    tabIconSvg: TAB_ICON,
    logoClass: "",
    logoHtml: WORKBUDDY_LOGO,
    stateIconClass: "",
    cardClass: "",
  },
  endpoints: {
    quota: "/api/quota",
    refresh: "/api/quota/refresh",
    credential: "/api/workbuddy/cookie",
    browserBase: "/api/workbuddy/playwright",
    sync: "/api/workbuddy/playwright/sync",
  },
  labels: {
    platformLabel: "WorkBuddy",
    errorTitle: "暂时无法获取 WorkBuddy 额度",
    errorActionLabel: "重新检测",
    notConfiguredCode: "WORKBUDDY_NOT_CONFIGURED",
    notConfiguredMessage:
      "尚未配置 WorkBuddy 数据源，可以在下方粘贴 Cookie，或使用 Playwright 扫码登录。",
    credentialBar:
      "已保存本机 WorkBuddy Cookie / Playwright 登录态。清除后会清理 Cookie、浏览器会话和缓存并返回接入页，可粘贴新的凭据。",
    clearConfirm:
      "确定清除本机保存的 WorkBuddy 凭据吗？清除后会删除 Cookie 文件、浏览器 Profile 与缓存并返回登录/接入页，需要重新登录或粘贴 Cookie。",
    lastCheckedOk: "WorkBuddy 网页会话",
  },
  initialExtraState: () => ({ showAllBatches: false }),
  onSnapshotRefresh(runtime) {
    runtime.state.extra.showAllBatches = false;
  },
  handleAction(suffix, runtime) {
    if (suffix === "toggle-batches") {
      runtime.state.extra.showAllBatches = !runtime.state.extra.showAllBatches;
      runtime.render();
    }
  },
  shouldSyncOnForce(runtime) {
    const currentSource = runtime.state.envelope?.snapshot?.bucket?.source;
    return (
      runtime.state.status?.loggedIn === true &&
      (!currentSource || currentSource === "playwright")
    );
  },
  credential: {
    kind: "cookie",
    inputId: "workbuddy-cookie-input",
    payloadKey: "cookie",
    placeholder:
      "粘贴 www.workbuddy.cn 请求头里的完整 Cookie（可带 Cookie: 前缀，必须包含 session 或 session_2）",
    note: "保存后会写入 .secrets/workbuddy.cookie 并立即用 Cookie 查询额度；Cookie 无效时会返回本页，重新粘贴即可。",
    emptyMessage: "请先粘贴 WorkBuddy 的完整 Cookie 请求头。",
  },
  setup: {
    ariaLabel: "接入 WorkBuddy",
    authAriaLabel: "更新 WorkBuddy 连接",
    title: "接入 WorkBuddy",
    authTitle: "WorkBuddy 连接需要更新",
    description: (message) =>
      `${escapeHtml(message || "尚未登录 WorkBuddy。")} WorkBuddy 套餐与用量页没有公开 API，QuotaRadar 通过 Playwright 打开官方登录页，微信扫码登录一次后在本机持久化登录态，并定时采集积分、批次与到期信息。`,
    authDescription: (message) =>
      `${escapeHtml(message || "WorkBuddy 登录态已失效或无法访问。")} 请重新使用浏览器扫码登录，或粘贴新的 Cookie。`,
    steps: [
      "点击下方「启动 WorkBuddy 扫码登录」，后台会打开 WorkBuddy 登录页并在看板展示二维码。",
      "使用<strong>微信</strong>扫描二维码并确认登录；登录成功后自动采集积分、批次与到期信息，并按间隔自动更新。",
      "备用 Cookie 直连：从返回 200 的 <span class=\"code-inline\">get-user-resource-summary</span> 请求的 Request Headers 复制完整 Cookie（必须包含 <span class=\"code-inline\">session</span> 或 <span class=\"code-inline\">session_2</span>），粘贴到下方输入框点击「保存并采集」。",
    ],
    noteHtml:
      '登录态只保存在本机 <span class="code-inline">.secrets/workbuddy-profile</span> 或 <span class="code-inline">.secrets/workbuddy.cookie</span>，不会上传 Cookie。',
    actions: (tone) => [
      {
        label: tone === "auth" ? "重新扫码登录" : "启动 WorkBuddy 扫码登录",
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
    panelTitle: "WorkBuddy 浏览器采集",
    loginTitle: "WorkBuddy 扫码登录",
    loginDesc:
      "WorkBuddy 套餐与用量页需要微信登录。扫码成功后会自动采集积分、批次与到期信息；登录态保存在本机浏览器配置目录。",
    loadingTitle: "正在启动浏览器并加载 WorkBuddy 登录页…",
    loadingDesc: "首次启动 Chrome 并等待登录二维码可能需要十几秒，请稍候。",
    preparingTitle: "正在准备登录页…",
    waitingTitle: "使用微信扫码登录 WorkBuddy",
    defaultMessage: "请使用微信扫描二维码登录 WorkBuddy。",
    qrAlt: "WorkBuddy 登录二维码",
    qrWidth: 300,
    qrHeight: 320,
    captionHeadless: "微信扫码登录",
    captionHeaded: "登录页截图 · 有头模式请直接查看浏览器窗口",
    tips: [
      "打开微信扫一扫，扫描二维码并在手机上确认登录",
      "二维码约 60 秒自动刷新；扫码后超时失效会自动重新生成",
      "登录成功后会自动读取积分、批次与到期信息并刷新看板",
    ],
    refreshLabel: "刷新二维码",
    cancelLabel: "取消登录",
    reloginLabel: "重新登录",
    reloginConfirm: "重新登录会清除当前 WorkBuddy 浏览器会话，确定继续吗？",
    expiredDesc:
      "登录态已失效或需要更新，重新扫码登录或粘贴新的 Cookie 后会自动采集最新积分与批次。",
    expiredMessage: "WorkBuddy 登录态已失效，请重新登录。",
    loggedInTitle: "已登录 WorkBuddy",
    refreshQrReset: false,
  },
  renderCard: renderWorkBuddyCard,
};

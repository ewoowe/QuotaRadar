import {
  ICONS,
  escapeHtml,
  numberOrNull,
  formatNumber,
  formatDateTime,
  computePercent,
  percentText,
} from "../core/utils.js";
import {
  renderQuotaCardShell,
  renderBadges,
  renderMeter,
  renderSection,
  renderSourceNote,
  renderFootnote,
} from "../core/ui.js";

const QINIU_RESPACK_URL = "https://portal.qiniu.com/financial/orders/respack-mgr/all";
const STATUS_LABELS = {
  UNUSED: "未开始",
  IN_USE: "使用中",
  EXHAUSTED: "已用完",
  EXPIRED: "已过期",
};
const POLICY_LABELS = {
  CARRY_OVER_POLICY_BIND_TO_END: "按月分配可结转",
  CARRY_OVER_POLICY_NO_CARRY_OVER: "按月分配不可结转",
  CARRY_OVER_POLICY_NO_CARRY_OVER_TO_BIND_END: "一次性分配",
};

const LOGO_SVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M6.4 17.8h10.9a4 4 0 0 0 .7-7.94A6 6 0 0 0 6.15 9.2a4.35 4.35 0 0 0 .25 8.6Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.2 14.4h5.6M12 11.6v5.6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;
const TAB_ICON = `<svg viewBox="0 0 24 24" fill="none">
  <path d="M6.4 17.8h10.9a4 4 0 0 0 .7-7.94A6 6 0 0 0 6.15 9.2a4.35 4.35 0 0 0 .25 8.6Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
  <path d="M9.2 14.4h5.6M12 11.6v5.6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
</svg>`;

function policyLabel(policy) {
  if (typeof policy !== "string" || policy.trim() === "") {
    return null;
  }
  return POLICY_LABELS[policy.trim()] || policy.trim();
}

function renderPackageRow(pkg) {
  const status = typeof pkg.status === "string" ? pkg.status.toUpperCase() : "";
  const statusLabel = STATUS_LABELS[status] || pkg.statusLabel || status || "状态未知";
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
  const policy = policyLabel(pkg.policy);
  if (policy) {
    metaParts.push(policy);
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

function renderMonthRow(item) {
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
  const unit =
    typeof snapshot.primaryUnit === "string" && snapshot.primaryUnit.trim() !== ""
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
  const monthOverview = Array.isArray(snapshot.monthOverview)
    ? snapshot.monthOverview
    : [];
  const totalPacks = numberOrNull(snapshot.totalPacks) ?? packs.length;
  const activePacks = numberOrNull(snapshot.activePacks) ?? 0;
  const inUsePacks = numberOrNull(snapshot.inUsePacks) ?? 0;
  const expiringSoonPacks = numberOrNull(snapshot.expiringSoonPacks) ?? 0;

  const meterHtml = renderMeter({
    ariaLabel: `七牛云${unit} 资源包使用进度`,
    percent,
    low: isLow,
    leftText: `已用 ${formatNumber(used)} ${unit}`,
    rightText: `有效资源包总量 ${formatNumber(total)} ${unit} · 已用 ${percent !== null ? percentText(percent) : "—"}%`,
  });
  const splitHtml = `<div class="qiniu-split">
    <div><span>资源包总量</span><strong>${escapeHtml(formatNumber(total))} ${escapeHtml(unit)}</strong></div>
    <div><span>累计已用</span><strong>${escapeHtml(formatNumber(used))} ${escapeHtml(unit)}</strong></div>
    <div><span>资源包数量</span><strong>${escapeHtml(formatNumber(totalPacks))} 个</strong></div>
  </div>`;
  const balanceFootnote =
    packs.length > 0
      ? `可用余量为所有有效资源包（使用中 / 未开始）按「${unit}」汇总的剩余量；不同计量单位不会跨单位相加，实际可用量以七牛云控制台为准。`
      : "七牛云账号当前没有可展示的资源包记录；如刚购买资源包，请稍后刷新或前往控制台确认。";

  const insightHtml = `<div class="expiry-amount"><strong>${escapeHtml(formatNumber(activePacks))} 个</strong></div>
    <p class="expiry-reason">使用中 ${escapeHtml(formatNumber(inUsePacks))} 个 · 30 天内到期 ${escapeHtml(formatNumber(expiringSoonPacks))} 个</p>
    <div class="countdown">${ICONS.calendar}<span>财务中心 · 共 ${escapeHtml(formatNumber(totalPacks))} 个资源包</span></div>`;

  const monthListHtml =
    monthOverview.length > 0
      ? `<div class="qiniu-month-list">${monthOverview.map(renderMonthRow).join("")}</div>`
      : `<p class="trae-pack-meta">当前账号没有返回当月资源包用量记录。</p>`;
  const packListHtml =
    packs.length > 0
      ? `<div class="trae-pack-list">${packs.map(renderPackageRow).join("")}</div>`
      : `<p class="trae-pack-meta">当前账号没有返回可展示的资源包记录。</p>`;

  return renderQuotaCardShell({
    id: "qiniu",
    ariaLabel: "七牛云资源包余量与当月用量",
    cardClass: "trae-card qiniu-card",
    logoClass: "qiniu-logo",
    logoHtml: LOGO_SVG,
    title: "七牛云",
    tagsHtml: '<span class="platform-tag">财务中心</span><span class="platform-tag tag-qiniu">资源包</span>',
    subtitle: "财务中心 · 资源包余量与当月用量",
    fetchedAt: snapshot.fetchedAt,
    stale,
    badgesHtml: renderBadges(snapshot, stale),
    metric: {
      label: "可用资源包余量",
      valueHtml: escapeHtml(formatNumber(remaining)),
      unit,
      low: isLow,
      meterHtml,
      extraHtml: splitHtml,
      footnoteHtml: renderFootnote(balanceFootnote),
    },
    insight: {
      ariaLabel: "七牛云资源包状态",
      label: "有效资源包",
      html: insightHtml,
    },
    sectionsHtml:
      renderSection({
        ariaLabel: "七牛云当月资源包用量",
        title: "当月资源包用量",
        description:
          "按资源项与区域汇总累计结余、本月已用与本月剩余；接口暂不可用时会在此处给出提示。",
        chip: `${monthOverview.length} 项`,
        bodyHtml: monthListHtml,
      }) +
      renderSection({
        ariaLabel: "七牛云资源包明细",
        title: "资源包明细",
        description:
          "列出每个资源包的总量、已用与剩余量，以及资源类型、区域、可用时段、有效期、分配方式与订单号。",
        chip: `${packs.length} 个资源包`,
        bodyHtml: packListHtml,
      }),
    footerHtml: renderSourceNote(
      snapshot,
      `<a class="ds-usage-link" href="${QINIU_RESPACK_URL}" target="_blank" rel="noopener noreferrer">在七牛云财务中心查看资源包 ↗</a>`,
    ),
  });
}

export default {
  id: "qiniu",
  name: "七牛云",
  capabilities: { browser: true },
  meta: {
    tabLabel: "七牛云",
    tabSubtitle: "资源包 · 余量",
    tabIconClass: "platform-tab-icon--qiniu",
    tabIconSvg: TAB_ICON,
    logoClass: "qiniu-logo",
    logoHtml: LOGO_SVG,
    stateIconClass: "qiniu-state-icon",
    cardClass: "trae-card qiniu-card",
  },
  endpoints: {
    quota: "/api/qiniu/quota",
    refresh: "/api/qiniu/refresh",
    credential: "/api/qiniu/cookie",
    browserBase: "/api/qiniu/playwright",
    sync: "/api/qiniu/playwright/sync",
  },
  labels: {
    platformLabel: "七牛云",
    errorTitle: "暂时无法获取七牛云资源包",
    errorActionLabel: "重新检测",
    notConfiguredCode: "QINIU_NOT_CONFIGURED",
    notConfiguredMessage: "尚未登录七牛云。",
    clearConfirm:
      "确定清除本机保存的七牛云凭据吗？清除后会删除 Cookie 文件、浏览器 Profile 与缓存并返回登录/接入页，需要重新登录或粘贴 Cookie。",
    lastCheckedOk: "七牛云网页会话",
  },
  credential: {
    kind: "cookie",
    inputId: "qiniu-cookie-input",
    payloadKey: "cookie",
    placeholder:
      "粘贴 portal.qiniu.com 请求头里的完整 Cookie（可带 Cookie: 前缀，或每行一对 key=value）",
    note: "保存后后端会先清理旧 Playwright 会话，再写入 .secrets/qiniu.cookie（权限 600）并立即调用资源包列表与当月用量接口采集一次；Cookie 无效时会回到本页。若设置了环境变量 QINIU_COOKIE，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
    emptyMessage: "请先粘贴七牛云的完整 Cookie 请求头。",
  },
  setup: {
    ariaLabel: "配置七牛云登录",
    authAriaLabel: "更新七牛云登录",
    title: "接入七牛云（财务资源包）",
    authTitle: "七牛云登录需要更新",
    description: (message) =>
      `${escapeHtml(message || "尚未登录七牛云。")} 七牛云控制台财务中心的资源包管理页面没有公开的余量 API，QuotaRadar 支持微信扫码登录（后端 Playwright 持久化会话）或粘贴控制台 Cookie 直连读取资源包清单、有效期与当月资源包用量。`,
    authDescription: (message) =>
      `${escapeHtml(message || "七牛云登录态无效或已过期。")} 请重新微信扫码登录，或复制新的 Cookie 请求头粘贴到下方。`,
    steps: [
      `点击下方「启动七牛云扫码登录」，后台会打开 <a class="code-inline ds-inline-link" href="${QINIU_RESPACK_URL}" target="_blank" rel="noopener noreferrer">portal.qiniu.com/financial/orders/respack-mgr/all</a> 并跳转到七牛云 SSO 登录页。`,
      `登录页默认展示账号密码登录；无头模式会自动切换到<strong>微信登录</strong>并展示二维码，用微信扫一扫确认即可。如需使用账号密码 / 短信验证码登录，请设置 <span class="code-inline">PLAYWRIGHT_HEADLESS=false</span> 打开可见浏览器窗口操作。`,
      `登录成功后自动采集资源包余量、当月资源包用量与资源包明细，并按间隔自动更新；登录态保存在本机 <span class="code-inline">.secrets/qiniu-profile</span>，之后也可以点击「立即采集」。`,
      `备用 Cookie 直连：在自己的浏览器登录七牛云控制台并打开资源包页面，打开开发者工具 <strong>Network</strong>，从发往 <span class="code-inline">portal.qiniu.com</span> 的接口请求（如 <span class="code-inline">/api/proxy/finance/janus/api/proxy/respack/v1/respack/list</span> 或 <span class="code-inline">month-overview</span>）的 Request Headers 复制完整 <strong>Cookie</strong>，粘贴到下方输入框点击「保存并采集」。Cookie 无效或过期时会返回本页，点击「清除凭据」可删除本机 Cookie 与浏览器会话后重新登录或粘贴。`,
    ],
    noteHtml: `登录态只保存在本机 <span class="code-inline">.secrets/qiniu-profile</span> 或 <span class="code-inline">.secrets/qiniu.cookie</span>，不会上传 Cookie。七牛云财务资源包与当月用量接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；资源包与用量以 <a class="ds-inline-link" href="${QINIU_RESPACK_URL}" target="_blank" rel="noopener noreferrer">七牛云财务中心资源包页面</a> 为准。`,
    actions: (tone) => [
      {
        label: tone === "auth" ? "重新扫码登录" : "启动七牛云扫码登录",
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
    panelTitle: "七牛云浏览器采集",
    panelClass: "trae-pw-panel",
    loginTitle: "七牛云扫码登录",
    loginDesc:
      "七牛云财务中心需要登录后查看资源包。登录成功后会自动采集资源包余量、当月用量与明细；登录态保存在本机浏览器配置目录。",
    loadingTitle: "正在启动浏览器并加载七牛云登录页…",
    loadingDesc: "首次加载登录页并切换到微信登录二维码可能需要十几秒，请稍候。",
    preparingTitle: "正在准备登录二维码…",
    waitingTitle: "使用微信扫码登录七牛云",
    defaultMessage: "请使用微信扫描二维码完成登录。",
    qrAlt: "七牛云微信登录二维码",
    qrWidth: 270,
    qrHeight: 270,
    qrImageClass: "qiniu-qr-image",
    captionHeadless: "微信扫码登录二维码",
    captionHeaded: "登录页截图 · 有头模式请直接在浏览器窗口登录",
    tips: [
      "打开微信扫一扫，扫描二维码并在手机上确认登录；登录成功后会自动跳回七牛云控制台资源包页面",
      "无头模式会自动切换到「微信登录」并展示扫码二维码；如需账号密码或短信验证码登录，请设置 <span class=\"code-inline\">PLAYWRIGHT_HEADLESS=false</span> 打开可见浏览器窗口，或点击「刷新登录页」重新加载",
      "登录成功后会自动采集资源包余量、当月资源包用量与资源包明细并刷新看板；登录态保存在本机浏览器配置目录",
    ],
    refreshLabel: "刷新登录页",
    cancelLabel: "取消登录",
    reloginLabel: "重新登录",
    reloginConfirm: "重新登录会清除当前七牛云浏览器会话，确定继续吗？",
    expiredDesc:
      "登录态已失效或需要更新，重新扫码登录或粘贴新的 Cookie 后会自动采集最新资源包与当月用量。",
    expiredMessage: "七牛云登录态已失效，请重新登录。",
    loggedInTitle: "已登录七牛云",
    refreshQrReset: true,
  },
  renderCard: renderQiniuCard,
};

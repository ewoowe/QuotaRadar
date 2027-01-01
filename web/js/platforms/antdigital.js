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

const ANTDIGITAL_USAGE_URL = "https://maas.antdigital.com/console/token-plan-agent";
const STATUS_LABELS = {
  ACTIVE: "生效中",
  PENDING: "待生效",
  EXHAUSTED: "已耗尽",
  EXPIRED: "已到期",
  STOPPED: "已停用",
};
const SOURCE_LABELS = {
  FREE_TRIAL: "免费试用",
  PURCHASE: "购买套餐",
  GIFT: "赠送",
};

const LOGO_SVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M12 3.2 4.6 19.4h3.7l1.5-3.5h4.4l1.5 3.5h3.7L12 3.2Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10.8 12.6h2.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="19.2" cy="5.2" r="1.7" fill="currentColor"/></svg>`;
const TAB_ICON = `<svg viewBox="0 0 24 24" fill="none">
  <path d="M12 3.2 4.6 19.4h3.7l1.5-3.5h4.4l1.5 3.5h3.7L12 3.2Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
  <path d="M10.8 12.6h2.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
  <circle cx="19.2" cy="5.2" r="1.7" fill="currentColor" />
</svg>`;

function formatAntDigitalDate(value) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim().replace(/-/g, "/");
  }
  return formatDateTime(value);
}

function renderPackageRow(pkg) {
  const status = typeof pkg.status === "string" ? pkg.status.toUpperCase() : "";
  const statusLabel = STATUS_LABELS[status] || status || "状态未知";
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
    SOURCE_LABELS[sourceType] ||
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
      : typeof snapshot.account?.tenantId === "string" &&
          snapshot.account.tenantId.trim() !== ""
        ? snapshot.account.tenantId.trim()
        : "蚂蚁数科账号";

  const meterHtml = renderMeter({
    ariaLabel: "蚂蚁数科 Credits 使用进度",
    percent,
    low: isLow,
    leftText: `已消耗 ${formatNumber(used ?? 0)} Credits`,
    rightText: `总额度 ${formatNumber(total ?? 0)} Credits · 已用 ${percent !== null ? percentText(percent) : "—"}%`,
  });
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
        : `最近到期：${nearestName} · 剩余 ${formatNumber(nearestDays)} 天`;
  }
  const insightHtml = `<div class="expiry-amount"><strong>${escapeHtml(formatNumber(activeCount))} 个</strong></div>
    <p class="expiry-reason">${escapeHtml(nearestText)}</p>
    <div class="countdown">${ICONS.calendar}<span>Token Plan for Agent · 共 ${packages.length} 个套餐包</span></div>`;

  const packListHtml =
    packages.length > 0
      ? `<div class="trae-pack-list">${packages.map(renderPackageRow).join("")}</div>`
      : `<p class="trae-pack-meta">当前账号没有返回可展示的 Token Plan 套餐包。</p>`;

  return renderQuotaCardShell({
    id: "antdigital",
    ariaLabel: "蚂蚁数科 MaaS Credits 用量",
    cardClass: "trae-card antdigital-card",
    logoClass: "antdigital-logo",
    logoHtml: LOGO_SVG,
    title: "蚂蚁数科 MaaS",
    tagsHtml: `<span class="platform-tag">Token Plan</span><span class="platform-tag tag-antdigital">${escapeHtml(accountName)}</span>`,
    subtitle: "Token Plan for Agent · Credits 与套餐包",
    fetchedAt: snapshot.fetchedAt,
    stale,
    badgesHtml: renderBadges(snapshot, stale),
    metric: {
      label: "可用 Credits 余额",
      valueHtml: escapeHtml(formatNumber(remaining)),
      unit: "Credits",
      low: isLow,
      meterHtml,
      extraHtml: splitHtml,
      footnoteHtml: renderFootnote(balanceFootnote),
    },
    insight: {
      ariaLabel: "蚂蚁数科 MaaS 套餐与到期",
      label: "生效中套餐",
      html: insightHtml,
    },
    sectionsHtml: renderSection({
      ariaLabel: "蚂蚁数科 MaaS 套餐包明细",
      title: "套餐包明细",
      description:
        "列出每个 Token Plan 套餐包的总量、已用与剩余 Credits，以及到期时间与来源。",
      chip: `${packages.length} 个套餐包`,
      bodyHtml: packListHtml,
    }),
    footerHtml: renderSourceNote(
      snapshot,
      `<a class="ds-usage-link" href="${ANTDIGITAL_USAGE_URL}" target="_blank" rel="noopener noreferrer">在蚂蚁数科 MaaS 官方页面查看套餐与用量 ↗</a>`,
    ),
  });
}

export default {
  id: "antdigital",
  name: "蚂蚁数科 MaaS",
  capabilities: { browser: true },
  meta: {
    tabLabel: "蚂蚁数科",
    tabSubtitle: "Token Plan · Credits",
    tabIconClass: "platform-tab-icon--antdigital",
    tabIconSvg: TAB_ICON,
    logoClass: "antdigital-logo",
    logoHtml: LOGO_SVG,
    stateIconClass: "antdigital-state-icon",
    cardClass: "trae-card antdigital-card",
  },
  endpoints: {
    quota: "/api/antdigital/quota",
    refresh: "/api/antdigital/refresh",
    credential: "/api/antdigital/cookie",
    browserBase: "/api/antdigital/playwright",
    sync: "/api/antdigital/playwright/sync",
  },
  labels: {
    platformLabel: "蚂蚁数科 MaaS",
    errorTitle: "暂时无法获取蚂蚁数科 MaaS 额度",
    errorActionLabel: "重新检测",
    notConfiguredCode: "ANTDIGITAL_NOT_CONFIGURED",
    notConfiguredMessage: "尚未登录蚂蚁数科 MaaS。",
    clearConfirm:
      "确定清除本机保存的蚂蚁数科 MaaS 凭据吗？清除后会删除 Cookie 文件、浏览器 Profile 与缓存并返回登录/接入页，需要重新登录或粘贴 Cookie。",
    lastCheckedOk: "蚂蚁数科 MaaS 网页会话",
  },
  credential: {
    kind: "cookie",
    inputId: "antdigital-cookie-input",
    payloadKey: "cookie",
    placeholder:
      "粘贴 maas.antdigital.com 请求头里的完整 Cookie（可带 Cookie: 前缀，或每行一对 key=value）",
    note: "保存后后端会先清理旧 Playwright 会话，再写入 .secrets/antdigital.cookie（权限 600）并立即调用 userInfo、credit/plan/overview 与 credit/plan/packages 接口采集一次；Cookie 无效时会回到本页。若设置了环境变量 ANTDIGITAL_COOKIE，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
    emptyMessage: "请先粘贴蚂蚁数科 MaaS 的完整 Cookie 请求头。",
  },
  setup: {
    ariaLabel: "配置蚂蚁数科 MaaS 登录",
    authAriaLabel: "更新蚂蚁数科 MaaS 登录",
    title: "接入蚂蚁数科 MaaS（Token Plan）",
    authTitle: "蚂蚁数科 MaaS 登录需要更新",
    description: (message) =>
      `${escapeHtml(message || "尚未登录蚂蚁数科 MaaS。")} 蚂蚁数科 MaaS 的 Token Plan for Agent 页面没有公开的额度 API，QuotaRadar 支持支付宝扫码登录（后端 Playwright 持久化会话）或粘贴网页 Cookie 直连读取 Credits 余额、月度消耗与套餐包明细。`,
    authDescription: (message) =>
      `${escapeHtml(message || "蚂蚁数科 MaaS 登录态无效或已过期。")} 请重新扫码登录，或复制新的 Cookie 请求头粘贴到下方。`,
    steps: [
      `点击下方「启动蚂蚁数科扫码登录」，后台会打开 <a class="code-inline ds-inline-link" href="${ANTDIGITAL_USAGE_URL}" target="_blank" rel="noopener noreferrer">maas.antdigital.com/console/token-plan-agent</a> 并跳转到数字科技统一登录页。`,
      `登录页默认提供<strong>支付宝快捷扫码登录</strong>：用支付宝 App 扫描看板中显示的二维码并在手机上确认；无头模式只显示扫码二维码，如需切换账密 / 手机号登录，请设置 <span class="code-inline">PLAYWRIGHT_HEADLESS=false</span> 打开可见浏览器窗口操作。`,
      `登录成功后自动采集 Credits 余额、月度消耗与套餐包明细，并按间隔自动更新；登录态保存在本机 <span class="code-inline">.secrets/antdigital-profile</span>，之后也可以点击「立即采集」。`,
      `备用 Cookie 直连：在自己的浏览器登录后，打开开发者工具 <strong>Network</strong>，从任一发往 <span class="code-inline">maas.antdigital.com</span> 的接口请求（如 <span class="code-inline">/onexapi/common/spi/userInfo</span> 或 <span class="code-inline">/api/v1/tenants/.../credit/plan/overview</span>）的 Request Headers 复制完整 <strong>Cookie</strong>，粘贴到下方输入框点击「保存并采集」。Cookie 无效或过期时会返回本页，点击「清除凭据」可删除本机 Cookie 与浏览器会话后重新登录或粘贴。`,
    ],
    noteHtml: `登录态只保存在本机 <span class="code-inline">.secrets/antdigital-profile</span> 或 <span class="code-inline">.secrets/antdigital.cookie</span>，不会上传 Cookie。蚂蚁数科 MaaS 额度接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；套餐与用量以 <a class="ds-inline-link" href="${ANTDIGITAL_USAGE_URL}" target="_blank" rel="noopener noreferrer">蚂蚁数科 MaaS 官方 Token Plan 页面</a> 为准。`,
    actions: (tone) => [
      {
        label: tone === "auth" ? "重新扫码登录" : "启动蚂蚁数科扫码登录",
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
    panelTitle: "蚂蚁数科浏览器采集",
    panelClass: "trae-pw-panel",
    loginTitle: "蚂蚁数科 MaaS 扫码登录",
    loginDesc:
      "蚂蚁数科 MaaS 控制台需要支付宝扫码登录。登录成功后会自动采集 Credits 余额、月度消耗与套餐包明细；登录态保存在本机浏览器配置目录。",
    loadingTitle: "正在启动浏览器并加载蚂蚁数科 MaaS 登录页…",
    loadingDesc: "首次加载登录页并生成支付宝二维码可能需要十几秒，请稍候。",
    preparingTitle: "正在准备登录二维码…",
    waitingTitle: "使用支付宝扫码登录蚂蚁数科 MaaS",
    defaultMessage: "请在登录页使用支付宝扫描二维码完成登录。",
    qrAlt: "蚂蚁数科 MaaS 支付宝登录二维码",
    qrWidth: 270,
    qrHeight: 270,
    qrImageClass: "antdigital-qr-image",
    captionHeadless: "支付宝扫码登录二维码",
    captionHeaded: "登录页截图 · 有头模式请直接在浏览器窗口登录",
    tips: [
      "打开支付宝 App 扫描二维码，并在手机上确认登录；登录成功后会自动跳回蚂蚁数科 MaaS 控制台",
      "无头模式只展示扫码二维码；如二维码无法扫描、需要切换账密 / 手机号登录，请设置 <span class=\"code-inline\">PLAYWRIGHT_HEADLESS=false</span> 打开可见浏览器窗口，或点击「刷新登录页」重新加载",
      "登录成功后会自动采集 Credits 余额、月度消耗与套餐包明细并刷新看板；登录态保存在本机浏览器配置目录",
    ],
    refreshLabel: "刷新登录页",
    cancelLabel: "取消登录",
    reloginLabel: "重新登录",
    reloginConfirm: "重新登录会清除当前蚂蚁数科 MaaS 浏览器会话，确定继续吗？",
    expiredDesc:
      "登录态已失效或需要更新，重新扫码登录或粘贴新的 Cookie 后会自动采集最新 Credits 用量。",
    expiredMessage: "蚂蚁数科 MaaS 登录态已失效，请重新登录。",
    loggedInTitle: "已登录蚂蚁数科 MaaS",
    refreshQrReset: true,
  },
  renderCard: renderAntDigitalCard,
};

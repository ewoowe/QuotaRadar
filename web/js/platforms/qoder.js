import {
  ICONS,
  DEFAULT_PACK_PAGE_SIZE,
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

const QODER_USAGE_URL = "https://qoder.com.cn/account/usage";

const LOGO_SVG = `<svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="2"/><path d="M15.8 15.8 20.5 20.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M8.2 11.2 10.4 13.4 14.2 9.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const TAB_ICON = `<svg viewBox="0 0 24 24" fill="none">
  <circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="2" />
  <path d="M15.8 15.8 20.5 20.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
  <path d="M8.2 11.2 10.4 13.4 14.2 9.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
</svg>`;

function eligiblePacks(snapshot) {
  const rawPacks = Array.isArray(snapshot?.packs) ? snapshot.packs : [];
  return rawPacks.filter(
    (pack) =>
      (numberOrNull(pack.remaining) ?? 0) > 0 || (numberOrNull(pack.total) ?? 0) > 0,
  );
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

function renderQoderCard(snapshot, stale, runtime) {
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

  const meterHtml = renderMeter({
    ariaLabel: "Qoder CN Credits 使用进度",
    percent,
    low: isLow,
    leftText: `已用 ${formatNumber(used ?? 0)} Credits`,
    rightText: `共 ${formatNumber(total ?? 0)} Credits · 已用 ${percent !== null ? percentText(percent) : "—"}%`,
  });
  const balanceFootnote =
    total !== null && remaining !== null && used !== null
      ? `当前方案：${planName}。套餐 Credits 按订阅周期重置，资源包有独立有效期。`
      : "Qoder CN 暂未返回完整额度数据，请以官方用量页为准。";

  const insightHtml = `<div class="expiry-amount"><strong>${escapeHtml(planName)}</strong></div>
    <p class="expiry-reason">${
      nextRefreshAt ? `下次刷新：${formatDateTime(nextRefreshAt)}` : "未返回套餐刷新日期"
    }</p>
    <div class="countdown">${ICONS.calendar}<span>数据来自 Qoder CN 账号用量页</span></div>`;

  const groupRows = [
    renderQoderQuotaGroup("套餐 Credits（Plan）", snapshot.planQuota),
    renderQoderQuotaGroup("加量资源包（Add-on）", snapshot.resourceQuota),
    renderQoderQuotaGroup("专属资源包（Dedicated）", snapshot.dedicatedQuota),
  ].filter(Boolean);

  const packsAll = eligiblePacks(snapshot);
  const visibleLimit = Math.max(
    DEFAULT_PACK_PAGE_SIZE,
    numberOrNull(runtime.state.visibleCount) ?? DEFAULT_PACK_PAGE_SIZE,
  );
  const packs = packsAll.slice(0, visibleLimit);
  const remainingPackCount = Math.max(packsAll.length - packs.length, 0);
  const packToggleHtml =
    packsAll.length > DEFAULT_PACK_PAGE_SIZE && packs.length > 0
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

  return renderQuotaCardShell({
    id: "qoder",
    ariaLabel: "Qoder CN Credits 用量",
    cardClass: "trae-card qoder-card",
    logoClass: "qoder-logo",
    logoHtml: LOGO_SVG,
    title: "Qoder CN",
    tagsHtml: `<span class="platform-tag">网页用量</span><span class="platform-tag tag-qoder">${escapeHtml(planName)}</span>`,
    subtitle: "AI 编程平台 · Credits 与资源包",
    fetchedAt: snapshot.fetchedAt,
    stale,
    badgesHtml: renderBadges(snapshot, stale, { sourceLabel: "Playwright 浏览器" }),
    metric: {
      label: "剩余 Credits",
      valueHtml: escapeHtml(formatNumber(remaining)),
      unit: "Credits",
      low: isLow,
      meterHtml,
      footnoteHtml: renderFootnote(balanceFootnote),
    },
    insight: {
      ariaLabel: "Qoder CN 套餐与重置",
      label: "套餐与重置",
      html: insightHtml,
    },
    sectionsHtml: renderSection({
      ariaLabel: "Qoder CN 额度分组",
      title: "额度分组",
      description: "套餐 Credits 与资源包独立计费；下方列出资源包明细与到期时间。",
      chip: `${packsAll.length} 个资源包`,
      bodyHtml: `${groupRows.length ? `<div class="trae-pack-list">${groupRows.join("")}</div>` : ""}${packListHtml}`,
    }),
    footerHtml: renderSourceNote(
      snapshot,
      `<a class="ds-usage-link" href="${QODER_USAGE_URL}" target="_blank" rel="noopener noreferrer">在 Qoder CN 官方页面查看用量明细 ↗</a>`,
    ),
  });
}

export default {
  id: "qoder",
  name: "Qoder CN",
  capabilities: { browser: true },
  meta: {
    tabLabel: "Qoder CN",
    tabSubtitle: "Credits · 资源包",
    tabIconClass: "platform-tab-icon--qoder",
    tabIconSvg: TAB_ICON,
    logoClass: "qoder-logo",
    logoHtml: LOGO_SVG,
    stateIconClass: "qoder-state-icon",
    cardClass: "trae-card qoder-card",
  },
  pageSize: DEFAULT_PACK_PAGE_SIZE,
  countLoadMoreItems(snapshot) {
    return eligiblePacks(snapshot).length;
  },
  endpoints: {
    quota: "/api/qoder/quota",
    credential: "/api/qoder/cookie",
    browserBase: "/api/qoder/playwright",
    sync: "/api/qoder/playwright/sync",
  },
  labels: {
    platformLabel: "Qoder CN",
    errorTitle: "暂时无法获取 Qoder CN 用量",
    errorActionLabel: "重新检测",
    notConfiguredCode: "QODER_NOT_CONFIGURED",
    notConfiguredMessage: "尚未登录 Qoder CN。",
    clearConfirm:
      "确定清除本机保存的 Qoder CN 凭据吗？清除后会删除 Cookie 文件、浏览器 Profile 与缓存并返回登录/接入页，需要重新登录或粘贴 Cookie。",
    lastCheckedOk: "Qoder CN 网页会话",
  },
  credential: {
    kind: "cookie",
    inputId: "qoder-cookie-input",
    payloadKey: "cookie",
    placeholder:
      "粘贴 qoder.com.cn 请求头里的完整 Cookie（可带 Cookie: 前缀，建议包含 qoder_csrf_token）",
    note: "保存后立即用 Cookie 直连采集一次；Cookie 过期或无效时会返回本页，重新粘贴即可。若设置了环境变量 QODER_COOKIE，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
    emptyMessage: "请先粘贴 Qoder CN 的完整 Cookie 请求头。",
  },
  setup: {
    ariaLabel: "配置 Qoder CN 登录态",
    authAriaLabel: "更新 Qoder CN 登录态",
    title: "接入 Qoder CN（账号用量）",
    authTitle: "Qoder CN 登录需要更新",
    description: (message) =>
      `${escapeHtml(message || "尚未登录 Qoder CN。")} Qoder CN 个人用量页没有公开 API，QuotaRadar 通过 Playwright 打开官方用量页，使用阿里云账号登录一次后在本机持久化登录态，并定时采集套餐与资源包 Credits。`,
    authDescription: (message) =>
      `${escapeHtml(message || "Qoder CN 登录态无效或已过期。")} 请重新登录以继续采集 Credits 用量。`,
    steps: [
      "点击下方「启动 Qoder CN 登录」，后台会打开用量页并跳转阿里云登录页。",
      "使用<strong>阿里云账号密码或手机验证码</strong>完成登录（需已注册 Qoder CN 的阿里云账号）；如登录页展示二维码，也可用阿里云 App 扫码。",
      "登录成功后自动采集套餐 Credits、加量资源包与到期时间；之后按间隔自动更新，也可以点击「立即采集」。",
      "无头模式不方便输入账号密码？推荐 Cookie 直连：在你自己的浏览器登录 <span class=\"code-inline\">qoder.com.cn/account/usage</span>，复制请求的 <strong>Cookie 请求头</strong>，粘贴到下方输入框点击「保存并采集」，后端会写入 <span class=\"code-inline\">.secrets/qoder.cookie</span> 并立即采集。",
    ],
    noteHtml: `登录态只保存在本机 <span class="code-inline">.secrets/qoder-profile</span> 或 <span class="code-inline">.secrets/qoder.cookie</span>，不会上传 Cookie。Qoder CN 用量接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；详细用量以 <a class="ds-inline-link" href="${QODER_USAGE_URL}" target="_blank" rel="noopener noreferrer">Qoder CN 官方用量页</a> 为准。`,
    actions: (tone) => [
      {
        label: tone === "auth" ? "重新登录" : "启动 Qoder CN 登录",
        action: "login",
        variant: "primary",
        icon: "refresh",
      },
    ],
  },
  browser: {
    panelTitle: "Qoder CN 浏览器采集",
    panelClass: "trae-pw-panel",
    loginTitle: "Qoder CN 账号登录",
    loginDesc:
      "Qoder CN 账号用量页需要阿里云账号登录。登录成功后会自动采集 Credits 与资源包；登录态保存在本机浏览器配置目录。",
    loadingTitle: "正在启动浏览器并加载 Qoder CN 登录页…",
    loadingDesc: "首次加载阿里云登录页可能需要十几秒，请稍候。",
    preparingTitle: "正在准备登录页…",
    waitingTitle: "使用阿里云账号登录 Qoder CN",
    defaultMessage: "请在登录页使用阿里云账号完成登录。",
    qrAlt: "Qoder CN 登录页截图",
    qrWidth: 300,
    qrHeight: 300,
    captionHeadless: "阿里云账号登录页截图",
    captionHeaded: "登录页截图 · 有头模式请直接在浏览器窗口登录",
    tips: [
      "无头模式下无法直接输入账号密码；可在下方粘贴 Cookie 直连采集，或设置 <span class=\"code-inline\">PLAYWRIGHT_HEADLESS=false</span> 打开可见浏览器窗口登录",
      "如登录页展示二维码，也可以使用阿里云 App 扫码登录",
      "登录页超时或失效时点击「刷新登录页」重新加载",
    ],
    refreshLabel: "刷新登录页",
    cancelLabel: "取消登录",
    reloginLabel: "重新登录",
    reloginConfirm: "重新登录会清除当前 Qoder CN 浏览器会话，确定继续吗？",
    expiredDesc: "登录态已失效或需要更新，重新登录后会自动采集最新 Credits 用量。",
    expiredMessage: "Qoder CN 登录态已失效，请重新登录。",
    loggedInTitle: "已登录 Qoder CN",
    refreshQrReset: false,
  },
  renderCard: renderQoderCard,
};

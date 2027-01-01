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

const ICON_HTML = '<img class="platform-icon-img" src="/icons/trae.png" alt="" aria-hidden="true" />';

const TRAE_USAGE_URL = "https://www.trae.cn/dashboard#usage";


function listPacks(snapshot) {
  const rawPacks = Array.isArray(snapshot?.packs) ? snapshot.packs : [];
  return rawPacks.filter(
    (pack) =>
      numberOrNull(pack.total) !== null ||
      numberOrNull(pack.remaining) !== null ||
      numberOrNull(pack.used) !== null,
  );
}

function renderTraeCard(snapshot, stale, runtime) {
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

  const meterHtml = renderMeter({
    ariaLabel: "Trae 积分使用进度",
    percent,
    low: isLow,
    leftText: `已用 ${formatNumber(used ?? 0)} 积分`,
    rightText: `共 ${formatNumber(total ?? 0)} 积分 · 已用 ${percent !== null ? percentText(percent) : "—"}%`,
  });

  const balanceFootnote =
    total !== null && remaining !== null && used !== null
      ? `当前套餐：${planName}。积分按 Trae 规则扣减，已用完或已过期积分包仍保留在明细中。`
      : remaining === null && total === null
        ? "Trae 暂未返回可用积分，请稍后刷新重试。"
        : "Trae 接口只返回了部分积分数据，请以官方用量页为准。";

  let insightLabel = "周期消耗";
  let insightHtml;
  if (windowUsage && windowTotal !== null) {
    insightLabel = "近 30 天消耗";
    insightHtml = `<div class="expiry-amount"><strong>${escapeHtml(formatNumber(windowTotal))}</strong><span>积分</span></div>
      <p class="expiry-reason">统计区间 ${escapeHtml(windowRange)}</p>
      <div class="countdown">${ICONS.calendar}<span>${
        planExpiresAt
          ? `套餐到期 ${escapeHtml(formatDateTime(planExpiresAt))}`
          : "数据来自 Trae 用量页"
      }</span></div>`;
  } else {
    insightHtml = `<div class="insight-empty"><strong>${escapeHtml(formatNumber(windowTotal))}</strong><span>Trae 用量窗口接口暂未返回数据，当前展示权益接口中的套餐与积分信息。</span></div>
      <p class="expiry-reason">${
        planExpiresAt
          ? `套餐到期 ${escapeHtml(formatDateTime(planExpiresAt))}`
          : `当前套餐：${escapeHtml(planName)}`
      }</p>`;
  }

  const packsAll = listPacks(snapshot);
  const visibleLimit = Math.max(
    DEFAULT_PACK_PAGE_SIZE,
    numberOrNull(runtime.state.visibleCount) ?? DEFAULT_PACK_PAGE_SIZE,
  );
  const packs = packsAll.slice(0, visibleLimit);
  const remainingPackCount = Math.max(packsAll.length - packs.length, 0);
  const packToggleHtml =
    packsAll.length > DEFAULT_PACK_PAGE_SIZE && packs.length > 0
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
            const total = numberOrNull(pack.total);
            const used = numberOrNull(pack.used);
            const remaining = numberOrNull(pack.remaining);
            const inactive = pack.active === false;
            const exhausted =
              total !== null &&
              ((remaining !== null && remaining <= 0) ||
                (used !== null && used >= total));
            const statusLabel = exhausted ? "已用完" : inactive ? "已过期" : "";
            const statusTone = exhausted ? "exhausted" : "muted";
            const expiresText = pack.expiresAt
              ? `到期 ${formatDateTime(pack.expiresAt)}`
              : "未返回到期时间";
            const productText = pack.productType ? ` · 类型 ${pack.productType}` : "";
            return `<div class="trae-pack-row${exhausted ? " is-exhausted" : ""}${inactive ? " is-inactive" : ""}">
              <div class="trae-pack-info">
                <div class="trae-pack-title-row">
                  <span class="trae-pack-name">${escapeHtml(pack.label || "Trae 积分包")}</span>
                  ${
                    statusLabel
                      ? `<span class="trae-pack-status trae-pack-status--${statusTone}">${statusLabel}</span>`
                      : ""
                  }
                </div>
                <span class="trae-pack-meta">${escapeHtml(expiresText + productText)}</span>
              </div>
              <div class="trae-pack-amount">
                <strong>${escapeHtml(formatNumber(remaining))} / ${escapeHtml(formatNumber(total))}</strong>
                <span>剩余 / 总额（积分）</span>
              </div>
            </div>`;
          })
          .join("")}</div>${packToggleHtml}`
      : `<p class="trae-pack-meta">当前权益接口没有返回可展示的积分包明细。</p>`;

  return renderQuotaCardShell({
    id: "trae",
    ariaLabel: "Trae 积分与用量",
    cardClass: "trae-card",
    logoClass: "trae-logo",
    logoHtml: ICON_HTML,
    title: "Trae CN",
    tagsHtml: `<span class="platform-tag">网页用量</span><span class="platform-tag tag-trae">${escapeHtml(planName)}</span>`,
    subtitle: "AI IDE · 积分与周期消耗",
    fetchedAt: snapshot.fetchedAt,
    stale,
    badgesHtml: renderBadges(snapshot, stale, { sourceLabel: "Playwright 浏览器" }),
    metric: {
      label: "剩余积分",
      valueHtml: escapeHtml(formatNumber(remaining)),
      unit: "积分",
      low: isLow,
      meterHtml,
      footnoteHtml: renderFootnote(balanceFootnote),
    },
    insight: {
      ariaLabel: "Trae 周期消耗",
      label: insightLabel,
      html: insightHtml,
    },
    sectionsHtml: renderSection({
      ariaLabel: "Trae 积分包",
      title: "积分包 / 批次",
      description:
        "按到期时间排序；展示全部积分包（含已用完 / 已过期），默认显示前 6 个，可点击「加载更多」查看全部，完整明细请前往官方用量页查看。",
      chip: `${packsAll.length} 个积分包`,
      bodyHtml: packListHtml,
    }),
    footerHtml: renderSourceNote(
      snapshot,
      `<a class="ds-usage-link" href="${TRAE_USAGE_URL}" target="_blank" rel="noopener noreferrer">在 Trae 官方页面查看用量明细 ↗</a>`,
    ),
  });
}

export default {
  id: "trae",
  name: "Trae",
  capabilities: { browser: true },
  meta: {
    tabLabel: "Trae",
    tabSubtitle: "积分 · 周期消耗",
    tabIconClass: "platform-tab-icon--trae",
    tabIconSvg: ICON_HTML,
    logoClass: "trae-logo",
    logoHtml: ICON_HTML,
    stateIconClass: "trae-state-icon",
    cardClass: "trae-card",
  },
  pageSize: DEFAULT_PACK_PAGE_SIZE,
  countLoadMoreItems(snapshot) {
    return listPacks(snapshot).length;
  },
  endpoints: {
    quota: "/api/trae/quota",
    browserBase: "/api/trae/playwright",
    sync: "/api/trae/playwright/sync",
    clearCredentials: "/api/trae/credentials",
  },
  labels: {
    platformLabel: "Trae",
    errorTitle: "暂时无法获取 Trae 积分",
    errorActionLabel: "重新检测",
    notConfiguredCode: "TRAE_NOT_CONFIGURED",
    notConfiguredMessage: "尚未登录 Trae。",
    clearConfirm:
      "确定清除本机保存的 Trae 登录态吗？清除后会删除浏览器会话、登录标记与缓存数据并返回登录页，需要重新扫码登录。",
    lastCheckedOk: "Trae 网页会话",
  },
  setup: {
    ariaLabel: "配置 Trae 登录态",
    authAriaLabel: "更新 Trae 登录态",
    title: "接入 Trae（网页用量）",
    authTitle: "Trae 登录需要更新",
    description: (message) =>
      `${escapeHtml(message || "尚未登录 Trae。")} Trae 个人用量页没有公开 API，QuotaRadar 通过 Playwright 打开 Trae 官方登录页，扫码登录一次后在本机持久化登录态，并定时采集积分、当前套餐与近 30 天消耗。`,
    authDescription: (message) =>
      `${escapeHtml(message || "Trae 登录态无效或已过期。")} 请重新扫码登录以继续采集积分与用量。`,
    steps: [
      "点击下方「启动 Trae 扫码登录」，后台会打开 Trae 登录页并在页面中显示二维码。",
      "使用<strong>豆包 / 飞书 App</strong> 扫描二维码并确认登录（需要已注册 trae.cn 账号）。",
      "登录成功后自动采集剩余积分、当前套餐和近 30 天消耗；之后按间隔自动更新，也可以点击「立即采集」。",
    ],
    noteHtml: `登录态只保存在本机 <span class="code-inline">.secrets/trae-profile</span>，不会上传 Cookie；可随时点击「清除凭据」清理本机登录态并返回此页。Trae 用量接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；详细用量以 <a class="ds-inline-link" href="${TRAE_USAGE_URL}" target="_blank" rel="noopener noreferrer">Trae 官方用量页</a> 为准。`,
    actions: (tone) => [
      {
        label: tone === "auth" ? "重新扫码登录" : "启动 Trae 扫码登录",
        action: "login",
        variant: "primary",
        icon: "refresh",
      },
      {
        label: "清除凭据",
        action: "clear-credentials",
        variant: "secondary",
      },
    ],
  },
  browser: {
    panelTitle: "Trae 浏览器采集",
    panelClass: "trae-pw-panel",
    loginTitle: "Trae 扫码登录",
    loginDesc:
      "Trae 个人用量页需要豆包 / 飞书账号登录。扫码成功后会自动采集积分、套餐与周期消耗；登录态保存在本机浏览器配置目录。",
    loadingTitle: "正在启动浏览器并加载 Trae 登录页…",
    loadingDesc: "首次加载豆包 / 飞书登录页可能需要十几秒，请稍候。",
    preparingTitle: "正在准备登录页…",
    waitingTitle: "使用豆包 / 飞书 App 扫码登录 Trae",
    defaultMessage: "请使用豆包 / 飞书 App 扫描二维码登录 Trae。",
    qrAlt: "Trae 登录二维码",
    qrWidth: 300,
    qrHeight: 300,
    captionHeadless: "豆包 / 飞书 App 扫码登录",
    captionHeaded: "登录页截图 · 有头模式请直接查看浏览器窗口",
    tips: [
      "打开手机上的豆包 / 飞书 App 扫描二维码并确认登录",
      "登录成功后会自动读取 Trae 积分、套餐与周期消耗",
      "二维码过期时点击「刷新二维码」重新生成",
    ],
    refreshLabel: "刷新二维码",
    cancelLabel: "取消登录",
    reloginLabel: "重新登录",
    reloginConfirm: "重新登录会清除当前 Trae 浏览器会话，确定继续吗？",
    expiredDesc: "登录态已失效或需要更新，重新扫码后会自动采集最新积分数据。",
    expiredMessage: "Trae 登录态已失效，请重新扫码登录。",
    loggedInTitle: "已登录 Trae",
    refreshQrReset: false,
  },
  renderCard: renderTraeCard,
};

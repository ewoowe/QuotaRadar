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

const DOUBAO_WORK_QUOTA_URL = "https://www.doubao.com/member/quota-management";

const LOGO_SVG = `<svg viewBox="0 0 24 24" fill="none">
  <path d="M12 3.2c4.5 0 8.2 3.4 8.2 7.8 0 4.6-3.6 8-8.2 8-4.6 0-8.2-3.4-8.2-8 0-4.4 3.7-7.8 8.2-7.8Z" fill="currentColor" opacity="0.2"/>
  <path d="M8 11.2c1.5-2.4 4.4-3.8 7.4-3.4M7.2 15c2 2 5.2 2.6 7.7 1.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>
  <circle cx="10" cy="11.5" r="1.2" fill="currentColor"/>
  <circle cx="14.4" cy="11.1" r="1.2" fill="currentColor"/>
</svg>`;

const TAB_ICON = `<svg viewBox="0 0 24 24" fill="none">
  <path d="M12 3.2c4.5 0 8.2 3.4 8.2 7.8 0 4.6-3.6 8-8.2 8-4.6 0-8.2-3.4-8.2-8 0-4.4 3.7-7.8 8.2-7.8Z" fill="currentColor" opacity="0.2" />
  <path d="M8 11.2c1.5-2.4 4.4-3.8 7.4-3.4M7.2 15c2 2 5.2 2.6 7.7 1.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
  <circle cx="10" cy="11.5" r="1.2" fill="currentColor" />
  <circle cx="14.4" cy="11.1" r="1.2" fill="currentColor" />
</svg>`;

function eligiblePacks(snapshot) {
  const rawPacks = Array.isArray(snapshot?.packs) ? snapshot.packs : [];
  return rawPacks.filter(
    (pack) =>
      (numberOrNull(pack.remaining) ?? 0) > 0 ||
      (pack.kind === "plan" && (numberOrNull(pack.total) ?? 0) > 0),
  );
}

function renderDoubaoCard(snapshot, stale, runtime) {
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
  const sourceLabel =
    bucket.source === "web_session" ? "网页会话 Cookie" : "Playwright 浏览器";

  const meterHtml = renderMeter({
    ariaLabel: "豆包工作点数使用进度",
    percent,
    low: isLow,
    leftText: `已用 ${formatNumber(used ?? 0)} 点`,
    rightText: `共 ${formatNumber(total ?? 0)} 点 · 已用 ${percent !== null ? percentText(percent) : "—"}%`,
  });
  const balanceFootnote =
    total !== null && remaining !== null && used !== null
      ? `当前套餐：${planName}${planProductName ? `（${planProductName}）` : ""}。点数按套餐与赠送额度规则扣减，已用完或已过期的批次不展示。`
      : remaining === null && total === null
        ? "豆包工作暂未返回可用点数，请稍后刷新重试。"
        : "豆包工作接口只返回了部分点数数据，请以官方额度管理页为准。";

  const insightHtml = `<div class="doubao-split">
      <div class="doubao-split-item"><span>套餐剩余</span><strong>${escapeHtml(formatNumber(planRemaining))}</strong><em>点</em></div>
      <div class="doubao-split-item"><span>赠送剩余</span><strong>${escapeHtml(formatNumber(giftRemaining))}</strong><em>点</em></div>
    </div>
    <p class="expiry-reason">可用点数合计 ${escapeHtml(formatNumber(remaining))} 点；套餐与赠送额度按规则优先扣减即将到期的批次。</p>
    <div class="countdown">${ICONS.calendar}<span>${
      planExpiresAt
        ? `套餐到期 ${escapeHtml(formatDateTime(planExpiresAt))}`
        : "数据来自豆包额度管理页"
    }</span></div>`;

  const packsAll = eligiblePacks(snapshot);
  const visibleLimit = Math.max(
    DEFAULT_PACK_PAGE_SIZE,
    numberOrNull(runtime.state.visibleCount) ?? DEFAULT_PACK_PAGE_SIZE,
  );
  const packs = packsAll.slice(0, visibleLimit);
  const remainingPackCount = Math.max(packsAll.length - packs.length, 0);
  const packToggleHtml =
    packsAll.length > DEFAULT_PACK_PAGE_SIZE && packs.length > 0
      ? `<div class="batch-actions"><button type="button" class="link-button" data-action="doubao-work-load-more">${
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

  return renderQuotaCardShell({
    id: "doubao-work",
    ariaLabel: "豆包工作点数与额度",
    cardClass: "doubao-card",
    logoClass: "doubao-logo",
    logoHtml: LOGO_SVG,
    title: "豆包工作",
    tagsHtml: `<span class="platform-tag">网页额度</span><span class="platform-tag tag-doubao">${escapeHtml(planName)}</span>`,
    subtitle: `AI 办公 Agent · 点数与套餐额度${planProductName ? ` · ${planProductName}` : ""}`,
    fetchedAt: snapshot.fetchedAt,
    stale,
    badgesHtml: renderBadges(snapshot, stale, { sourceLabel }),
    metric: {
      label: "可用点数",
      valueHtml: escapeHtml(formatNumber(remaining)),
      unit: "点",
      low: isLow,
      meterHtml,
      footnoteHtml: renderFootnote(balanceFootnote),
    },
    insight: {
      ariaLabel: "豆包工作额度构成",
      label: "额度构成",
      html: insightHtml,
    },
    sectionsHtml: renderSection({
      ariaLabel: "豆包工作额度批次",
      title: "套餐 / 赠送批次",
      description:
        "按到期时间排序；默认展示前 6 个有余额的批次，可点击「加载更多」查看全部，完整明细请前往官方额度管理页查看。",
      chip: `${packsAll.length} 个批次`,
      bodyHtml: packListHtml,
    }),
    footerHtml: renderSourceNote(
      snapshot,
      `<a class="ds-usage-link" href="${DOUBAO_WORK_QUOTA_URL}" target="_blank" rel="noopener noreferrer">在豆包额度管理页查看明细 ↗</a>`,
    ),
  });
}

export default {
  id: "doubao-work",
  name: "豆包工作",
  capabilities: { browser: true },
  meta: {
    tabLabel: "豆包工作",
    tabSubtitle: "点数 · 套餐 · 赠送",
    tabIconClass: "platform-tab-icon--doubao-work",
    tabIconSvg: TAB_ICON,
    logoClass: "doubao-logo",
    logoHtml: LOGO_SVG,
    stateIconClass: "doubao-state-icon",
    cardClass: "doubao-card",
  },
  pageSize: DEFAULT_PACK_PAGE_SIZE,
  countLoadMoreItems(snapshot) {
    return eligiblePacks(snapshot).length;
  },
  endpoints: {
    quota: "/api/doubao-work/quota",
    credential: "/api/doubao-work/cookie",
    browserBase: "/api/doubao-work/playwright",
    sync: "/api/doubao-work/playwright/sync",
  },
  labels: {
    platformLabel: "豆包工作",
    errorTitle: "暂时无法获取豆包工作点数",
    errorActionLabel: "重新检测",
    notConfiguredCode: "DOUBAO_WORK_NOT_CONFIGURED",
    notConfiguredMessage: "尚未登录豆包工作。",
    clearConfirm:
      "确定清除本机保存的豆包工作凭据吗？清除后会删除 Cookie 文件、浏览器 Profile 与缓存并返回登录/接入页，需要重新登录或粘贴 Cookie。",
    lastCheckedOk: "豆包工作网页会话",
  },
  credential: {
    kind: "cookie",
    inputId: "doubao-work-cookie-input",
    payloadKey: "cookie",
    placeholder:
      "粘贴 www.doubao.com 请求头里的完整 Cookie（需包含 sessionid / sessionid_ss / sid_tt / sid_guard）",
    note: "保存后立即用 Cookie 直连采集一次；Cookie 过期或无效时会返回本页，重新粘贴即可。若设置了环境变量 DOUBAO_WORK_COOKIE，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
    emptyMessage: "请先粘贴豆包工作的完整 Cookie 请求头。",
  },
  setup: {
    ariaLabel: "配置豆包工作登录态",
    authAriaLabel: "更新豆包工作登录态",
    title: "接入豆包工作（网页额度）",
    authTitle: "豆包工作登录需要更新",
    description: (message) =>
      `${escapeHtml(message || "尚未登录豆包工作。")} 豆包订阅与额度管理页没有公开 API，QuotaRadar 通过 Playwright 打开豆包官方登录页，扫码登录一次后在本机持久化登录态，并定时采集可用点数、当前套餐与赠送额度。`,
    authDescription: (message) =>
      `${escapeHtml(message || "豆包工作登录态无效或已过期。")} 请重新扫码登录以继续采集可用点数与额度。`,
    steps: [
      "点击下方「启动豆包工作扫码登录」，后台会打开豆包额度管理页并显示登录二维码。",
      "使用<strong>豆包 / 飞书 App</strong> 扫描二维码并确认登录（需要已登录豆包账号）。",
      "登录成功后自动采集可用点数、套餐与赠送额度；之后按间隔自动更新，也可以点击「立即采集」。",
      "若扫码确认一直被豆包风控拦截（如反复返回 <span class=\"code-inline\">2156</span>），推荐 Cookie 直连：在你自己的浏览器登录豆包网页后复制请求的 <strong>Cookie 请求头</strong>，粘贴到下方输入框点击「保存并采集」，后端会写入 <span class=\"code-inline\">.secrets/doubao-work.cookie</span> 并立即采集，无需扫码。",
    ],
    noteHtml: `登录态只保存在本机 <span class="code-inline">.secrets/doubao-work-profile</span> 或 <span class="code-inline">.secrets/doubao-work.cookie</span>，不会上传 Cookie。豆包额度接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；详细额度明细以 <a class="ds-inline-link" href="${DOUBAO_WORK_QUOTA_URL}" target="_blank" rel="noopener noreferrer">豆包额度管理页</a> 为准。`,
    actions: (tone) => [
      {
        label: tone === "auth" ? "重新扫码登录" : "启动豆包工作扫码登录",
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
    panelTitle: "豆包工作浏览器采集",
    panelClass: "doubao-pw-panel",
    loginTitle: "豆包工作扫码登录",
    loginDesc:
      "豆包额度管理页需要豆包 / 飞书账号登录。扫码成功后会自动采集可用点数、套餐与赠送额度；登录态保存在本机浏览器配置目录。",
    loadingTitle: "正在启动浏览器并加载豆包工作登录页…",
    loadingDesc: "首次加载豆包登录页可能需要十几秒，请稍候。",
    preparingTitle: "正在准备登录页…",
    waitingTitle: "使用豆包 / 飞书 App 扫码登录豆包工作",
    waitingSubtitle(status, starting) {
      const message = typeof status.message === "string" ? status.message : "";
      if (starting) {
        return "正在准备登录页…";
      }
      if (message.includes("已确认")) {
        return "手机已确认，正在完成登录…";
      }
      if (message.includes("已扫描")) {
        return "已扫码，请在手机上确认登录";
      }
      return "使用豆包 / 飞书 App 扫码登录豆包工作";
    },
    defaultMessage: "请使用豆包 / 飞书 App 扫描二维码登录豆包工作。",
    qrAlt: "豆包工作登录二维码",
    qrWidth: 300,
    qrHeight: 300,
    captionHeadless: "豆包 / 飞书 App 扫码登录",
    captionHeaded: "登录页截图 · 有头模式请直接查看浏览器窗口",
    tips: [
      "打开手机上的豆包 / 飞书 App 扫描二维码，并在手机上点击确认登录",
      "如提示身份验证，请改用已登录的抖音 App 扫码验证（豆包账号通用）",
      "二维码约 60 秒自动刷新；扫码后超时失效会自动重新生成",
      "登录成功后会自动读取可用点数、套餐与赠送额度",
    ],
    refreshLabel: "刷新二维码",
    cancelLabel: "取消登录",
    reloginLabel: "重新登录",
    reloginConfirm: "重新登录会清除当前豆包工作浏览器会话，确定继续吗？",
    expiredDesc:
      "登录态已失效或需要更新，重新扫码或粘贴新的 Cookie 后会自动采集最新点数数据。",
    expiredMessage: "豆包工作登录态已失效，请重新扫码登录。",
    loggedInTitle: "已登录豆包工作",
    refreshQrReset: false,
  },
  renderCard: renderDoubaoCard,
};

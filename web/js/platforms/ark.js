import {
  ICONS,
  escapeHtml,
  numberOrNull,
  formatNumber,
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

const ARK_USAGE_URL =
  "https://console.volcengine.com/ark/region:cn-beijing/openManagement?LLM=%7B%7D&advancedActiveKey=model";
const STATE_LABELS = {
  Available: "已开通",
  Unavailable: "未开通",
  Activated: "已开通",
  Enabled: "已开通",
};

const LOGO_SVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M12 3.2 19 19.4H5L12 3.2Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 9.4 14.8 16H9.2L12 9.4Z" fill="currentColor" opacity="0.25"/><circle cx="18.4" cy="6.2" r="1.6" fill="currentColor"/></svg>`;
const TAB_ICON = `<svg viewBox="0 0 24 24" fill="none">
  <path d="M12 3.2 19 19.4H5L12 3.2Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
  <path d="M12 9.4 14.8 16H9.2L12 9.4Z" fill="currentColor" opacity="0.25" />
  <circle cx="18.4" cy="6.2" r="1.6" fill="currentColor" />
</svg>`;

function renderModelRow(model) {
  const stateKey = typeof model.state === "string" ? model.state : "";
  const stateLabel = model.active
    ? "已开通"
    : STATE_LABELS[stateKey] || stateKey || "未开通";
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

  const meterHtml = renderMeter({
    ariaLabel: "火山方舟免费推理额度使用进度",
    percent,
    low: isLow,
    leftText: `已消耗 ${formatNumber(used)} tokens`,
    rightText: `免费总额度 ${formatNumber(total)} tokens · 已用 ${percent !== null ? percentText(percent) : "—"}%`,
  });
  const splitHtml = `<div class="ark-split">
    <div><span>免费总额度</span><strong>${escapeHtml(formatNumber(total))}</strong></div>
    <div><span>已消耗</span><strong>${escapeHtml(formatNumber(used))}</strong></div>
    <div><span>已过期回收</span><strong>${escapeHtml(formatNumber(reclaimed))}</strong></div>
  </div>`;
  const balanceFootnote =
    total > 0
      ? "可用免费额度为各模型免费推理额度与数据权限资源包（扣除已消耗与过期回收）之和；各模型额度独立计算，以控制台为准。"
      : "火山方舟暂未返回可用的免费推理额度，仍可在下方查看模型开通状态，或前往控制台确认。";

  const insightHtml = `<div class="expiry-amount"><strong>${escapeHtml(formatNumber(activeCount))} 个</strong></div>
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
  const listHtml =
    listModels.length > 0
      ? `<div class="trae-pack-list ark-model-list">${listModels.map(renderModelRow).join("")}</div>`
      : `<p class="trae-pack-meta">当前账号没有返回可展示的模型开通记录。</p>`;

  return renderQuotaCardShell({
    id: "ark",
    ariaLabel: "火山方舟模型免费额度与开通状态",
    cardClass: "trae-card ark-card",
    logoClass: "ark-logo",
    logoHtml: LOGO_SVG,
    title: "火山方舟",
    tagsHtml: `<span class="platform-tag">Ark</span><span class="platform-tag tag-ark">${escapeHtml(accountName)}</span>`,
    subtitle: "模型开通管理 · 免费推理额度与模型状态",
    fetchedAt: snapshot.fetchedAt,
    stale,
    badgesHtml: renderBadges(snapshot, stale),
    metric: {
      label: "可用免费推理额度",
      valueHtml: escapeHtml(formatNumber(remaining)),
      unit: "tokens",
      low: isLow,
      meterHtml,
      extraHtml: splitHtml,
      footnoteHtml: renderFootnote(balanceFootnote),
    },
    insight: {
      ariaLabel: "火山方舟模型开通与额度",
      label: "已开通模型",
      html: insightHtml,
    },
    sectionsHtml: renderSection({
      ariaLabel: "火山方舟模型免费额度与开通状态明细",
      title: "模型免费额度与开通状态",
      description:
        "按已开通、带免费额度优先展示；列出每个模型的免费推理 / 数据权限资源包总量、已用、剩余与开通状态。",
      chip: `${listModels.length} 个模型`,
      bodyHtml: listHtml,
    }),
    footerHtml: renderSourceNote(
      snapshot,
      `<a class="ds-usage-link" href="${ARK_USAGE_URL}" target="_blank" rel="noopener noreferrer">在火山方舟控制台查看模型开通与额度 ↗</a>`,
    ),
  });
}

export default {
  id: "ark",
  name: "火山方舟",
  capabilities: { browser: true },
  meta: {
    tabLabel: "火山方舟",
    tabSubtitle: "模型开通 · 免费额度",
    tabIconClass: "platform-tab-icon--ark",
    tabIconSvg: TAB_ICON,
    logoClass: "ark-logo",
    logoHtml: LOGO_SVG,
    stateIconClass: "ark-state-icon",
    cardClass: "trae-card ark-card",
  },
  endpoints: {
    quota: "/api/ark/quota",
    refresh: "/api/ark/refresh",
    credential: "/api/ark/cookie",
    browserBase: "/api/ark/playwright",
    sync: "/api/ark/playwright/sync",
  },
  labels: {
    platformLabel: "火山方舟",
    errorTitle: "暂时无法获取火山方舟模型额度",
    errorActionLabel: "重新检测",
    notConfiguredCode: "ARK_NOT_CONFIGURED",
    notConfiguredMessage: "尚未登录火山方舟。",
    clearConfirm:
      "确定清除本机保存的火山方舟凭据吗？清除后会删除 Cookie 文件、浏览器 Profile 与缓存并返回登录/接入页，需要重新登录或粘贴 Cookie。",
    lastCheckedOk: "火山方舟网页会话",
  },
  credential: {
    kind: "cookie",
    inputId: "ark-cookie-input",
    payloadKey: "cookie",
    placeholder:
      "粘贴 console.volcengine.com 请求头里的完整 Cookie（需包含 csrfToken，可带 Cookie: 前缀或每行一对 key=value）",
    note: "保存后后端会先清理旧 Playwright 会话，再写入 .secrets/ark.cookie（权限 600）并立即调用 ListModelActivations 接口采集一次；Cookie 缺少 csrfToken 或已失效时会回到本页。若设置了环境变量 ARK_COOKIE，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
    emptyMessage: "请先粘贴火山方舟的完整 Cookie 请求头。",
  },
  setup: {
    ariaLabel: "配置火山方舟登录",
    authAriaLabel: "更新火山方舟登录",
    title: "接入火山方舟（模型开通管理与免费额度）",
    authTitle: "火山方舟登录需要更新",
    description: (message) =>
      `${escapeHtml(message || "尚未登录火山方舟。")} 火山方舟控制台模型开通管理页面没有公开的额度 API，QuotaRadar 默认使用抖音授权扫码登录（后端 Playwright 持久化会话）或粘贴网页 Cookie 直连读取模型开通状态与免费推理额度。`,
    authDescription: (message) =>
      `${escapeHtml(message || "火山方舟登录态无效或已过期。")} 请重新使用抖音扫码登录，或复制新的 Cookie 请求头粘贴到下方。`,
    steps: [
      `点击下方「启动火山方舟扫码登录」，后台会打开 <a class="code-inline ds-inline-link" href="${ARK_USAGE_URL}" target="_blank" rel="noopener noreferrer">console.volcengine.com/ark/.../openManagement</a> 的模型开通管理页面。`,
      `后端会自动打开登录弹窗并选择<strong>抖音授权登录</strong>（其他登录方式中的抖音图标），看板展示抖音授权二维码；请使用抖音 App 扫描二维码并在手机上确认授权。`,
      `授权成功后页面会自动回调火山引擎控制台，自动采集模型开通状态与免费推理 / 数据权限资源包额度，并按间隔自动更新；登录态保存在本机 <span class="code-inline">.secrets/ark-profile</span> 与 <span class="code-inline">.secrets/ark-playwright-cookies.json</span>，之后也可以点击「立即采集」。`,
      `备用 Cookie 直连：在自己的浏览器登录火山方舟控制台后，打开开发者工具 <strong>Network</strong>，从任一发往 <span class="code-inline">console.volcengine.com</span> 的接口请求（如 <span class="code-inline">ListModelActivations</span>）的 Request Headers 复制完整 <strong>Cookie</strong>（需包含 <span class="code-inline">csrfToken</span>），粘贴到下方输入框点击「保存并采集」。Cookie 无效或过期时会返回本页，点击「清除凭据」可删除本机 Cookie 与浏览器会话后重新登录或粘贴。`,
    ],
    noteHtml: `登录态只保存在本机 <span class="code-inline">.secrets/ark-profile</span>、<span class="code-inline">.secrets/ark-playwright-cookies.json</span> 或 <span class="code-inline">.secrets/ark.cookie</span>，不会上传 Cookie。火山方舟额度接口属于网页私有接口，非官方公开 API，请仅在本机个人账户使用；模型开通与额度以 <a class="ds-inline-link" href="${ARK_USAGE_URL}" target="_blank" rel="noopener noreferrer">火山方舟控制台开通管理页面</a> 为准。`,
    actions: (tone) => [
      {
        label: tone === "auth" ? "重新扫码登录" : "启动火山方舟扫码登录",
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
    panelTitle: "火山方舟浏览器采集",
    panelClass: "trae-pw-panel",
    loginTitle: "火山方舟抖音授权登录",
    loginDesc:
      "火山方舟控制台需要登录后查看模型开通管理与免费额度。默认使用抖音授权扫码登录，登录成功后会自动采集模型状态与免费推理 / 数据权限资源包额度。",
    loadingTitle: "正在启动浏览器并切换到火山方舟抖音授权登录…",
    loadingDesc: "首次加载控制台并打开抖音授权二维码可能需要十几秒，请稍候。",
    preparingTitle: "正在准备抖音授权二维码…",
    waitingTitle: "使用抖音授权登录火山方舟",
    defaultMessage: "请在抖音授权页使用抖音 App 扫描二维码完成登录。",
    qrAlt: "火山方舟抖音授权登录二维码",
    qrWidth: 270,
    qrHeight: 270,
    qrImageClass: "ark-qr-image",
    captionHeadless: "抖音授权登录二维码",
    captionHeaded: "登录页截图 · 有头模式请直接在浏览器窗口操作",
    tips: [
      "打开抖音 App 扫描二维码，并在手机上确认授权火山引擎登录；登录成功后会自动跳回火山方舟控制台",
      "默认自动点击登录弹窗中的抖音授权图标；如页面加载慢或改版导致未显示二维码，请点击「刷新登录页」重试，或设置 <span class=\"code-inline\">PLAYWRIGHT_HEADLESS=false</span> 在有头窗口手动操作",
      "登录成功后会自动采集模型开通状态与免费推理额度并刷新看板；登录态与 csrfToken 会话 Cookie 会保存在本机",
    ],
    refreshLabel: "刷新登录页",
    cancelLabel: "取消登录",
    reloginLabel: "重新登录",
    reloginConfirm: "重新登录会清除当前火山方舟浏览器会话，确定继续吗？",
    expiredDesc:
      "登录态已失效或需要更新，重新使用抖音扫码登录或粘贴新的 Cookie 后会自动采集最新模型额度。",
    expiredMessage: "火山方舟登录态已失效，请重新登录。",
    loggedInTitle: "已登录火山方舟",
    refreshQrReset: true,
  },
  renderCard: renderArkCard,
};

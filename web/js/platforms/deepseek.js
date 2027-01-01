import {
  escapeHtml,
  numberOrNull,
  formatNumber,
  formatDateTime,
} from "../core/utils.js";
import {
  renderQuotaCardShell,
  renderBadges,
  renderSourceNote,
  renderFootnote,
  renderSection,
} from "../core/ui.js";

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
  return amount === null
    ? "—"
    : `${currencySymbol(currency)}${moneyFormatter.format(amount)}`;
}

const LOGO_SVG = `<svg viewBox="0 0 32 32" fill="none">
  <path d="M5 20.5c3.2-1.2 5.1-4 6.2-7.1 1.4 3.3 3.7 5.6 7.2 6.9 2.8 1 5.5.8 8.6-.4-1.2 4.2-4.6 7.1-9.4 7.6-5.4.6-10.2-1.9-12.6-7Z" fill="currentColor" opacity="0.92"/>
  <circle cx="21.6" cy="10.8" r="2" fill="currentColor"/>
  <path d="M9.2 10.4c2.3-.2 4.6.6 6.3 2.3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity="0.75"/>
</svg>`;

const TAB_ICON = `<svg viewBox="0 0 32 32" fill="none">
  <path d="M5 20.5c3.2-1.2 5.1-4 6.2-7.1 1.4 3.3 3.7 5.6 7.2 6.9 2.8 1 5.5.8 8.6-.4-1.2 4.2-4.6 7.1-9.4 7.6-5.4.6-10.2-1.9-12.6-7Z" fill="currentColor" opacity="0.92"/>
  <circle cx="21.6" cy="10.8" r="2" fill="currentColor"/>
  <path d="M9.2 10.4c2.3-.2 4.6.6 6.3 2.3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity="0.75"/>
</svg>`;

export default {
  id: "deepseek",
  name: "DeepSeek",
  capabilities: { browser: false },
  meta: {
    tabLabel: "DeepSeek",
    tabSubtitle: "官方余额 · 充值 · 赠金",
    tabIconClass: "platform-tab-icon--deepseek",
    tabIconSvg: TAB_ICON,
    logoClass: "ds-logo",
    logoHtml: LOGO_SVG,
    stateIconClass: "ds-state-icon",
    cardClass: "ds-card",
    gridClass: "ds-metric-grid",
  },
  endpoints: {
    quota: "/api/deepseek/quota",
    refresh: "/api/deepseek/refresh",
    credential: "/api/deepseek/key",
  },
  labels: {
    platformLabel: "DeepSeek",
    errorTitle: "暂时无法获取 DeepSeek 余额",
    errorActionLabel: "重新获取",
    notConfiguredCode: "DEEPSEEK_NOT_CONFIGURED",
    notConfiguredMessage: "尚未配置 DeepSeek API Key。",
    credentialBar: "已保存本机 DeepSeek API Key。清除后会删除 Key 文件并返回接入页，可重新粘贴 API Key。",
    clearConfirm:
      "确定清除本机保存的 DeepSeek API Key 吗？清除后会删除 Key 文件并返回接入页，需要重新粘贴 API Key。",
    lastCheckedOk: "DeepSeek 官方 API",
  },
  credential: {
    kind: "apiKey",
    inputId: "deepseek-key-input",
    payloadKey: "apiKey",
    label:
      "直接粘贴 API Key（后端会写入本机 .secrets/deepseek.api_key，不需要手动编辑）",
    placeholder: "sk-...（也支持 Authorization: Bearer sk-...）",
    saveLabel: "保存并检测",
    note: "保存后立即调用官方余额接口检测。若设置了环境变量 DEEPSEEK_API_KEY，在页面保存或清除后以页面操作为准（服务重启后恢复环境变量优先）。",
    emptyMessage: "请先粘贴 DeepSeek API Key。",
  },
  setup: {
    ariaLabel: "配置 DeepSeek API Key",
    authAriaLabel: "更新 DeepSeek API Key",
    title: "接入 DeepSeek 官方余额 API",
    authTitle: "DeepSeek API Key 无效或已失效",
    description: (message) =>
      `${escapeHtml(message || "尚未配置 DeepSeek API Key。")} 在 DeepSeek 开放平台创建 API Key 后写入本机，即可通过官方接口查询总余额、充值余额与赠金余额。详细用量和消费明细目前只在官方网页 platform.deepseek.com/usage 提供，官方 API 未开放该数据。`,
    authDescription: (message) =>
      `${escapeHtml(message || "DeepSeek API Key 无效或无权限。")} 请更新 API Key 后重新检测。`,
    steps: [
      `登录 <a class="code-inline ds-inline-link" href="${DEEPSEEK_USAGE_URL}" target="_blank" rel="noopener noreferrer">platform.deepseek.com</a> → <strong>API Keys</strong> → 创建 API Key（通常以 <span class="code-inline">sk-</span> 开头）。`,
      `直接粘贴到下方输入框并点击「保存并检测」，后端会写入 <span class="code-inline">.secrets/deepseek.api_key</span>（权限 600）；也可以手动写入该文件或设置环境变量 <span class="code-inline">DEEPSEEK_API_KEY</span>。`,
      `保存后立即调用官方 <span class="code-inline">GET https://api.deepseek.com/user/balance</span> 检测；API Key 无效时会返回本页，重新粘贴即可。`,
    ],
    noteHtml: `API Key 只保存在服务端本机，不会写入页面或日志。这里只展示账户余额；累计消费、Token 用量与分模型明细请前往 <a class="ds-inline-link" href="${DEEPSEEK_USAGE_URL}" target="_blank" rel="noopener noreferrer">DeepSeek 官方用量页面</a> 查看。`,
    actions: () => [
      {
        label: "重新检测",
        action: "refresh",
        variant: "primary",
        icon: "refresh",
      },
    ],
  },
  renderCard(snapshot, stale) {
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
    const platformName =
      typeof snapshot.providerLabel === "string" && snapshot.providerLabel.trim() !== ""
        ? snapshot.providerLabel.trim()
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
    const breakdownHtml = renderSection({
      ariaLabel: "DeepSeek 余额构成",
      title: "余额构成",
      bodyHtml: `<div class="breakdown-grid">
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
      </div>`,
    });
    return renderQuotaCardShell({
      id: "deepseek",
      ariaLabel: "DeepSeek 余额",
      cardClass: "ds-card",
      gridClass: "ds-metric-grid",
      logoClass: "ds-logo",
      logoHtml: LOGO_SVG,
      title: platformName,
      tagsHtml: '<span class="platform-tag tag-ds">官方 API</span>',
      subtitle: `API 账户 · 余额（${primaryCurrency}）`,
      fetchedAt: snapshot.fetchedAt,
      stale,
      badgesHtml: renderBadges(snapshot, stale),
      metric: {
        label: "可用余额",
        valueHtml: escapeHtml(formatMoney(primary.total, primaryCurrency)),
        low: !isAvailable,
        footnoteHtml: renderFootnote(
          `${isAvailable ? "账户余额可正常调用 DeepSeek API。" : "账户当前余额不足或不可用于 API 调用，请先充值。"} DeepSeek 按 Token 用量扣费，官方余额接口不返回累计消费。`,
        ),
      },
      insight: {
        ariaLabel: "DeepSeek 账户状态",
        label: "账户状态",
        html: `<div class="insight-empty ds-insight-body">
          <strong>${isAvailable ? "可正常调用" : "余额不足"}</strong>
          <span>${escapeHtml(primaryCurrency)} 账户 · 数据来自官方 <span class="ds-endpoint">GET /user/balance</span></span>
        </div>
        <p class="expiry-reason">查询时间 ${escapeHtml(formatDateTime(snapshot.fetchedAt))}</p>`,
      },
      sectionsHtml: breakdownHtml + otherBalanceHtml,
      footerHtml: renderSourceNote(
        snapshot,
        `<a class="ds-usage-link" href="${DEEPSEEK_USAGE_URL}" target="_blank" rel="noopener noreferrer">在 DeepSeek 官方页面查看详细用量 ↗</a>`,
      ),
    });
  },
};

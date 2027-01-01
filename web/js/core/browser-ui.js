import { ICONS, escapeHtml, formatDateTime } from "./utils.js";
import { renderButton } from "./ui.js";

function actionPrefix(config) {
  return config.actionPrefix || config.id;
}

export function pwBadge(tone, text) {
  return `<span class="pw-badge pw-badge--${tone}">${escapeHtml(text)}</span>`;
}

export function isBrowserWaiting(status) {
  if (!status) {
    return false;
  }
  return (
    status.loginActive === true ||
    status.loginState === "starting" ||
    status.loginState === "waiting_login"
  );
}

export function isBrowserInvalid(status) {
  if (!status || status.loggedIn === true) {
    return false;
  }
  return Boolean(
    status.error ||
      status.lastError ||
      status.loginState === "error" ||
      status.loginState === "expired",
  );
}

export function hasBrowserError(status) {
  return isBrowserInvalid(status);
}

export function renderBrowserWaitingPanel(config, state) {
  const browser = config.browser;
  const status = state.status;
  if (!browser || !status) {
    return "";
  }
  const starting = state.action === "login" || status.loginState === "starting";
  const hasShot =
    status.hasScreenshot === true &&
    status.screenshotVersion !== null &&
    status.screenshotVersion !== undefined;
  const modeLabel = status.headless ? "无头模式" : "有头模式";
  const badge = pwBadge(starting ? "info" : "warn", starting ? "正在启动" : "等待扫码");
  const disabledAttr = state.action ? " disabled" : "";
  const subtitle =
    typeof browser.waitingSubtitle === "function"
      ? browser.waitingSubtitle(status, starting)
      : starting
        ? browser.preparingTitle || "正在准备登录页…"
        : browser.waitingTitle;

  let bodyHtml = "";
  if (starting && !hasShot) {
    bodyHtml = `<div class="pw-loading-block">
      <span class="pw-spinner pw-spinner--lg" aria-hidden="true"></span>
      <div>
        <strong>${escapeHtml(browser.loadingTitle)}</strong>
        <p>${escapeHtml(browser.loadingDesc)}</p>
      </div>
    </div>`;
  } else {
    const message = status.message || browser.defaultMessage;
    const width = browser.qrWidth ?? 300;
    const height = browser.qrHeight ?? 300;
    const imageClass = browser.qrImageClass ? ` ${browser.qrImageClass}` : "";
    const qrBlock = hasShot
      ? `<div class="pw-qr-card">
          <img class="pw-qr-image${imageClass}" src="${config.endpoints.browserBase}/login/screenshot?v=${encodeURIComponent(String(status.screenshotVersion))}" alt="${escapeHtml(browser.qrAlt)}" width="${width}" height="${height}" />
          <span class="pw-qr-caption">${escapeHtml(status.headless ? browser.captionHeadless : browser.captionHeaded)}</span>
        </div>`
      : "";
    const tipsHtml = (browser.tips || [])
      .map((tip) => `<li>${tip}</li>`)
      .join("");
    bodyHtml = `<div class="pw-qr-layout${hasShot ? "" : " pw-qr-layout--empty"}">
      ${qrBlock}
      <div class="pw-qr-info">
        <h3 class="pw-subtitle">${escapeHtml(subtitle)}</h3>
        <p class="pw-text">${escapeHtml(message)}</p>
        <ul class="pw-tips">${tipsHtml}</ul>
        <div class="pw-actions">
          <button class="btn btn-primary btn-sm" type="button" data-action="${actionPrefix(config)}-refresh-qr"${disabledAttr}>${escapeHtml(browser.refreshLabel || "刷新二维码")}</button>
          <button class="btn btn-secondary btn-sm" type="button" data-action="${actionPrefix(config)}-cancel-login"${disabledAttr}>${escapeHtml(browser.cancelLabel || "取消登录")}</button>
        </div>
      </div>
    </div>`;
  }

  return `<section class="panel pw-panel browser-panel${browser.panelClass ? ` ${browser.panelClass}` : ""}" aria-label="${escapeHtml(browser.loginAriaLabel || `${config.name} 登录`)}">
    <div class="pw-head">
      <div class="pw-id">
        <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
        <div>
          <div class="pw-title-row"><h2 class="pw-title">${escapeHtml(browser.loginTitle)}</h2>${badge}</div>
          <p class="pw-desc">${browser.loginDesc}</p>
        </div>
      </div>
      <span class="pw-poll">${modeLabel}</span>
    </div>
    ${bodyHtml}
  </section>`;
}

export function renderBrowserActionPanel(config, state) {
  const browser = config.browser;
  const status = state.status;
  if (!browser || !status || state.browserUnavailable) {
    return "";
  }
  const loggedIn = status.loggedIn === true;
  const panelClass = browser.panelClass ? ` ${browser.panelClass}` : "";

  if (!loggedIn) {
    if (!isBrowserInvalid(status)) {
      return "";
    }
    const errorText =
      status.error || status.lastError || browser.expiredMessage;
    const busy = Boolean(state.action);
    return `<section class="panel pw-panel browser-panel browser-action-panel${panelClass}" aria-label="${escapeHtml(config.name)}登录状态">
      <div class="pw-head">
        <div class="pw-id">
          <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
          <div>
            <div class="pw-title-row"><h2 class="pw-title">${escapeHtml(browser.panelTitle)}</h2>${pwBadge("warn", "需要登录")}</div>
            <p class="pw-desc">${browser.expiredDesc}</p>
          </div>
        </div>
      </div>
      <div class="pw-state-layout">
        <div class="pw-state-info">
          <p class="pw-state-title">等待重新登录</p>
          <p class="pw-error">${escapeHtml(errorText)}</p>
        </div>
        <div class="pw-actions">
          ${renderButton({
            label: browser.reloginLabel || "重新登录",
            action: `${actionPrefix(config)}-login`,
            variant: "primary",
            disabled: busy,
          })}
          ${renderButton({
            label: browser.clearLabel || "清除凭据",
            action: `${actionPrefix(config)}-clear-credentials`,
            variant: "secondary",
            disabled: busy,
          })}
        </div>
      </div>
    </section>`;
  }

  const pollSeconds = Number.isFinite(status.pollSeconds) ? status.pollSeconds : 0;
  const pollLabel =
    pollSeconds > 0 ? `每 ${pollSeconds} 秒自动采集` : "自动采集已关闭";
  const busy =
    state.action !== null || status.syncing === true || state.loading === true;
  const errorText = status.lastError || status.error || "";
  const lastSyncText = status.lastSyncAt
    ? `上次采集：${formatDateTime(status.lastSyncAt)}`
    : "尚未记录采集时间";
  const profileDesc = browser.profileDesc
    ? browser.profileDesc(status)
    : `登录态保存在本机浏览器配置目录（${status.headless ? "无头模式" : "有头模式"}）${
        config.credential?.kind === "cookie" ? "或已保存的 Cookie" : ""
      }，不会上传 Cookie。`;

  return `<section class="panel pw-panel browser-panel browser-action-panel${panelClass}" aria-label="${escapeHtml(config.name)}浏览器采集状态">
    <div class="pw-head">
      <div class="pw-id">
        <span class="pw-icon" aria-hidden="true">${ICONS.monitor}</span>
        <div>
          <div class="pw-title-row">
            <h2 class="pw-title">${escapeHtml(browser.panelTitle)}</h2>
            ${pwBadge(status.lastError ? "warn" : "ok", status.lastError ? "已登录 · 采集异常" : busy ? "正在采集" : "已登录")}
          </div>
          <p class="pw-desc">${profileDesc}</p>
        </div>
      </div>
      <span class="pw-poll">${escapeHtml(pollLabel)} · ${status.headless ? "无头模式" : "有头模式"}</span>
    </div>
    <div class="pw-state-layout">
      <div class="pw-state-info">
        <p class="pw-state-title">${escapeHtml(browser.loggedInTitle || `已登录 ${config.name}`)}</p>
        <p class="pw-text">${escapeHtml(lastSyncText)} · ${
          pollSeconds > 0
            ? `后台每 ${pollSeconds} 秒自动采集一次`
            : "自动采集已关闭，可点击「立即采集」手动获取"
        }。</p>
        ${errorText ? `<p class="pw-error">${escapeHtml(errorText)}</p>` : ""}
      </div>
      <div class="pw-actions">
        ${renderButton({
          label: busy ? "采集中…" : browser.syncLabel || "立即采集",
          action: `${actionPrefix(config)}-sync`,
          variant: "primary",
          icon: "refresh",
          disabled: busy,
        })}
        ${renderButton({
          label: browser.reloginLabel || "重新登录",
          action: `${actionPrefix(config)}-relogin`,
          variant: "secondary",
          disabled: Boolean(state.action),
        })}
        ${renderButton({
          label: browser.clearLabel || "清除凭据",
          action: `${actionPrefix(config)}-clear-credentials`,
          variant: "secondary",
          disabled: Boolean(state.action),
        })}
      </div>
    </div>
  </section>`;
}

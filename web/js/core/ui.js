import {
  ICONS,
  SOURCE_LABELS,
  CONFIDENCE_LABELS,
  escapeHtml,
  formatDateTime,
  percentText,
} from "./utils.js";

export function renderBanner(tone, title, text) {
  const icon = tone === "info" ? ICONS.info : ICONS.alert;
  const role = tone === "danger" ? "alert" : "status";
  return `<div class="banner banner--${tone}" role="${role}"><span class="banner-icon">${icon}</span><div><p class="banner-title">${escapeHtml(title)}</p><p class="banner-text">${escapeHtml(text)}</p></div></div>`;
}

export function renderBanners(banners) {
  return banners.length > 0 ? `<div class="banners">${banners.join("")}</div>` : "";
}

export function renderLoading(label = "正在加载额度") {
  return `<section class="panel loading-panel" aria-label="${escapeHtml(label)}">
    <div class="skeleton skeleton-title"></div>
    <div class="skeleton-grid">
      <div class="skeleton skeleton-block"></div>
      <div class="skeleton skeleton-block skeleton-block-dark"></div>
    </div>
    <div class="skeleton skeleton-row"></div>
    <div class="skeleton skeleton-row"></div>
  </section>`;
}

export function renderButton({
  label,
  action,
  variant = "primary",
  icon = "",
  disabled = false,
}) {
  const iconHtml = icon && ICONS[icon] ? ICONS[icon] : "";
  const text = iconHtml ? `<span>${escapeHtml(label)}</span>` : escapeHtml(label);
  return `<button class="btn btn-${variant} btn-sm" type="button" data-action="${escapeHtml(action)}"${disabled ? " disabled" : ""}>${iconHtml}${text}</button>`;
}

export function renderPlatformTag(label, className = "") {
  return `<span class="platform-tag${className ? ` ${className}` : ""}">${escapeHtml(label)}</span>`;
}

export function renderStatePanel({
  ariaLabel,
  className = "",
  icon = ICONS.key,
  iconClass = "state-icon",
  title,
  descriptionHtml,
  steps = [],
  formHtml = "",
  noteHtml = "",
  extraHtml = "",
  actionsHtml = "",
}) {
  const stepsHtml =
    steps.length > 0
      ? `<ol class="steps">${steps
          .map(
            (step, index) =>
              `<li class="step"><span class="step-index">${index + 1}</span><div class="step-body">${step}</div></li>`,
          )
          .join("")}</ol>`
      : "";
  return `<section class="panel state-panel platform-state-panel${className ? ` ${className}` : ""}" aria-label="${escapeHtml(ariaLabel)}">
    <div class="state-head">
      <span class="${iconClass}" aria-hidden="true">${icon}</span>
      <div>
        <h2 class="state-title">${escapeHtml(title)}</h2>
        <p class="state-desc">${descriptionHtml}</p>
      </div>
    </div>
    ${stepsHtml}
    ${formHtml}
    ${noteHtml ? `<p class="state-note">${ICONS.info}<span>${noteHtml}</span></p>` : ""}
    ${extraHtml}
    ${actionsHtml ? `<div class="state-actions">${actionsHtml}</div>` : ""}
  </section>`;
}

export function renderErrorPanel({
  ariaLabel,
  title,
  message,
  actionLabel = "重新检测",
  action,
  disabled = false,
  noteHtml = "",
  className = "",
}) {
  return renderStatePanel({
    ariaLabel,
    className,
    icon: ICONS.alert,
    iconClass: "state-icon state-icon--danger",
    title,
    descriptionHtml: escapeHtml(message || "请稍后重试。"),
    noteHtml,
    actionsHtml: renderButton({
      label: actionLabel,
      action,
      variant: "primary",
      icon: "refresh",
      disabled,
    }),
  });
}

export function renderCredentialForm({
  id,
  inputId,
  kind = "cookie",
  platformLabel,
  label,
  placeholder,
  note,
  formError = null,
  saveLabel = "保存并采集",
  clearLabel = "清除凭据",
  busy = false,
}) {
  const isKey = kind === "apiKey";
  const fieldLabel =
    label ||
    `或者直接粘贴 Cookie（后端会写入本机 .secrets/ 文件，不需要手动编辑）`;
  const controlClass = isKey ? "cookie-form-input" : "cookie-form-input cookie-form-textarea";
  const control = isKey
    ? `<input id="${escapeHtml(inputId)}" class="${controlClass}" type="password" placeholder="${escapeHtml(placeholder)}" spellcheck="false" autocomplete="off">`
    : `<textarea id="${escapeHtml(inputId)}" class="${controlClass}" rows="3" placeholder="${escapeHtml(placeholder)}" spellcheck="false" autocomplete="off"></textarea>`;
  const disabled = busy ? " disabled" : "";
  return `<div class="cookie-form" aria-label="粘贴 ${escapeHtml(platformLabel)} ${isKey ? "API Key" : "Cookie"}">
    <label class="cookie-form-label" for="${escapeHtml(inputId)}">${escapeHtml(fieldLabel)}</label>
    ${control}
    <div class="pw-actions">
      <button class="btn btn-primary btn-sm" type="button" data-action="${escapeHtml(id)}-save-credential"${disabled}>${escapeHtml(saveLabel)}</button>
      <button class="btn btn-secondary btn-sm" type="button" data-action="${escapeHtml(id)}-clear-credentials"${disabled}>${escapeHtml(clearLabel)}</button>
    </div>
    ${formError ? `<p class="cookie-form-error">${escapeHtml(formError)}</p>` : ""}
    <p class="cookie-form-note">${note}</p>
  </div>`;
}

export function renderCredentialActions({
  id,
  description,
  busy = false,
  label = "清除凭据",
}) {
  return `<div class="credential-bar">
    <p class="credential-bar-text">${escapeHtml(description)}</p>
    <button class="btn btn-secondary btn-sm" type="button" data-action="${escapeHtml(id)}-clear-credentials"${busy ? " disabled" : ""}>${escapeHtml(label)}</button>
  </div>`;
}

export function renderMeter({
  ariaLabel,
  percent,
  low = false,
  leftText,
  rightText,
}) {
  if (percent === null) {
    return "";
  }
  return `<div class="meter" role="progressbar" aria-label="${escapeHtml(ariaLabel)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${escapeHtml(percentText(percent))}"><span class="meter-fill${low ? " is-low" : ""}" style="width:${percent.toFixed(2)}%"></span></div>
    <div class="meter-legend"><span>${escapeHtml(leftText)}</span><span>${escapeHtml(rightText)}</span></div>`;
}

export function renderSection({
  ariaLabel,
  title,
  description = "",
  chip = "",
  bodyHtml,
  className = "",
}) {
  return `<section class="breakdown${className ? ` ${className}` : ""}" aria-label="${escapeHtml(ariaLabel)}">
    <div class="section-head">
      <div>
        <h3 class="section-title">${escapeHtml(title)}</h3>
        ${description ? `<p class="section-desc">${description}</p>` : ""}
      </div>
      ${chip ? `<span class="chip">${escapeHtml(chip)}</span>` : ""}
    </div>
    ${bodyHtml}
  </section>`;
}

export function renderBadges(snapshot, stale, { sourceLabel } = {}) {
  const bucket = snapshot.bucket ?? {};
  const resolvedSource = sourceLabel ?? SOURCE_LABELS[bucket.source] ?? "其他来源";
  const confidenceLabel =
    CONFIDENCE_LABELS[bucket.confidence] ?? bucket.confidence ?? "";
  const badges = [
    `<span class="badge badge--blue">${escapeHtml(resolvedSource)}</span>`,
    `<span class="badge ${bucket.confidence === "exact" ? "badge--violet" : "badge--neutral"}">${escapeHtml(confidenceLabel)}</span>`,
  ];
  if (stale) {
    badges.push('<span class="badge badge--stale">上次成功数据</span>');
  }
  return badges.join("");
}

export function renderWarnings(snapshot) {
  const warnings = Array.isArray(snapshot.warnings) ? snapshot.warnings : [];
  if (warnings.length === 0) {
    return "";
  }
  return `<div class="inline-warnings">${warnings.map((warning) => `<p>${escapeHtml(warning)}</p>`).join("")}</div>`;
}

export function renderQuotaCardShell({
  id,
  ariaLabel,
  cardClass = "",
  gridClass = "",
  logoClass = "",
  logoHtml,
  title,
  tagsHtml = "",
  subtitle,
  fetchedAt,
  stale = false,
  badgesHtml = "",
  metric,
  insight,
  sectionsHtml = "",
  warningsHtml = "",
  footerHtml = "",
}) {
  const valueClass = `balance-value${metric.low ? " is-low" : ""}`;
  const unitHtml = metric.unit ? `<span class="balance-unit">${escapeHtml(metric.unit)}</span>` : "";
  return `<section class="panel quota-card platform-card${cardClass ? ` ${cardClass}` : ""}${stale ? " is-stale" : ""}" data-platform-card="${escapeHtml(id)}" aria-label="${escapeHtml(ariaLabel)}">
    <div class="platform-head">
      <div class="platform-id">
        <span class="platform-logo${logoClass ? ` ${logoClass}` : ""}" aria-hidden="true">${logoHtml}</span>
        <div>
          <div class="platform-title-row">
            <h2 class="platform-title">${escapeHtml(title)}</h2>
            ${tagsHtml}
          </div>
          <p class="platform-sub">${escapeHtml(subtitle)}</p>
        </div>
      </div>
      <div class="platform-status">
        <span class="status-dot${stale ? " is-stale" : ""}" aria-hidden="true"></span>
        <span>${stale ? "上次同步" : "已同步"}</span>
        <span aria-hidden="true">·</span>
        <span title="${escapeHtml(formatDateTime(fetchedAt))}">${escapeHtml(formatDateTime(fetchedAt))}</span>
      </div>
    </div>

    <div class="metric-grid${gridClass ? ` ${gridClass}` : ""}">
      <div class="balance-card">
        <div class="metric-label-row">
          <p class="metric-label">${escapeHtml(metric.label)}</p>
          <div class="badge-row">${badgesHtml}</div>
        </div>
        <div class="balance-line">
          <span class="${valueClass}">${metric.valueHtml}</span>
          ${unitHtml}
        </div>
        ${metric.meterHtml || ""}
        ${metric.extraHtml || ""}
        ${metric.footnoteHtml || ""}
      </div>
      <aside class="insight-card" aria-label="${escapeHtml(insight.ariaLabel)}">
        <p class="insight-label">${escapeHtml(insight.label)}</p>
        ${insight.html}
      </aside>
    </div>

    ${sectionsHtml}
    ${warningsHtml}
    ${footerHtml}
  </section>`;
}

export function renderSourceNote(snapshot, linkHtml = "") {
  const note = escapeHtml(snapshot.sourceNote || "");
  return `<p class="source-note">${note}${note ? "。" : ""}${linkHtml}</p>`;
}

export function renderFootnote(text) {
  return `<p class="balance-footnote">${escapeHtml(text)}</p>`;
}

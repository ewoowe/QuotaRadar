const numberFormatter = new Intl.NumberFormat("zh-CN", {
  maximumFractionDigits: 2,
});

const fullDateFormatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const shortDateFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export const REFRESH_INTERVAL_MS = 60_000;
export const COLLAPSED_BATCH_COUNT = 6;
export const DEFAULT_PACK_PAGE_SIZE = 6;

export const ICONS = {
  refresh:
    '<svg class="btn-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 11a8.1 8.1 0 0 0-15.5-2M4 4v5h5M4 13a8.1 8.1 0 0 0 15.5 2M20 20v-5h-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  alert:
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3.5 21.5 20h-19L12 3.5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 9.5v5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="17" r="1.1" fill="currentColor"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="7.6" r="1.1" fill="currentColor"/></svg>',
  calendar:
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 9.5h17M8 3.5v3M16 3.5v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  key: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="8" cy="15" r="4.2" stroke="currentColor" stroke-width="1.8"/><path d="m11.2 11.8 8.3-8.3M16.5 6.5l3 3M13.8 9.2l2.2 2.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  shield:
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3 19.5 6v5.6c0 4.3-3 7.6-7.5 9.4-4.5-1.8-7.5-5.1-7.5-9.4V6L12 3Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 8.2v4.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="15.7" r="1.1" fill="currentColor"/></svg>',
  monitor:
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4.5" width="18" height="13" rx="2.8" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 20.5h7M12 17.5v3M8 10.2l2.2 1.8L8 13.8M12.8 13.8H16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  power:
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3.5v8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7.2 6.7a8 8 0 1 0 9.6 0" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  clock:
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.2v5l3.2 1.9" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  layers:
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m12 3.5 8.5 4.6L12 12.7 3.5 8.1 12 3.5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="m4.2 12.2 7.8 4.2 7.8-4.2M4.2 16.1l7.8 4.2 7.8-4.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  dashboard:
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.6" y="3.6" width="7.2" height="7.2" rx="2" stroke="currentColor" stroke-width="1.8"/><rect x="13.2" y="3.6" width="7.2" height="7.2" rx="2" stroke="currentColor" stroke-width="1.8"/><rect x="3.6" y="13.2" width="7.2" height="7.2" rx="2" stroke="currentColor" stroke-width="1.8"/><rect x="13.2" y="13.2" width="7.2" height="7.2" rx="2" stroke="currentColor" stroke-width="1.8"/></svg>',
};

const ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export const SOURCE_LABELS = {
  playwright: "Playwright 浏览器",
  web_session: "网页会话 · 手动 Cookie",
  official_api: "官方 API",
  oauth: "OAuth 授权",
  local_agent: "本地 Agent",
  manual: "手动录入",
  estimated: "估算",
};

export const CONFIDENCE_LABELS = {
  exact: "接口原值",
  derived: "部分推算",
  estimated: "估算",
  stale: "已过期",
};

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ESCAPE_MAP[character]);
}

export function numberOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function formatNumber(value) {
  const number = numberOrNull(value);
  return number === null ? "—" : numberFormatter.format(number);
}

export function parseTime(value) {
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

export function formatDateTime(value) {
  const time = parseTime(value);
  return time === null ? "—" : fullDateFormatter.format(new Date(time));
}

export function formatBatchDate(value) {
  const time = parseTime(value);
  if (time === null) {
    return "—";
  }
  const date = new Date(time);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return (sameYear ? shortDateFormatter : fullDateFormatter).format(date);
}

export function formatRelative(value) {
  const time = parseTime(value);
  if (time === null) {
    return "到期时间未知";
  }

  const diff = time - Date.now();
  if (diff <= 0) {
    return "已到期";
  }

  const minutes = Math.ceil(diff / 60_000);
  if (minutes < 60) {
    return `${minutes} 分钟后`;
  }

  const hours = Math.floor(diff / 3_600_000);
  if (hours < 24) {
    return `${Math.max(1, hours)} 小时后`;
  }

  const days = Math.floor(diff / 86_400_000);
  const remainingHours = Math.floor((diff % 86_400_000) / 3_600_000);
  if (days <= 7 && remainingHours > 0) {
    return `${days} 天 ${remainingHours} 小时后`;
  }
  return `${days} 天后`;
}

export function urgencyClass(value) {
  const time = parseTime(value);
  if (time === null) {
    return "";
  }
  const diff = time - Date.now();
  if (diff <= 86_400_000) {
    return "is-urgent";
  }
  if (diff <= 3 * 86_400_000) {
    return "is-warning";
  }
  return "";
}

export function computePercent(used, total) {
  if (used === null || total === null || total <= 0) {
    return null;
  }
  return Math.min(100, Math.max(0, (used / total) * 100));
}

export function percentText(percent) {
  const rounded = Math.round(percent * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

const renderedHtml = new WeakMap();

export function setHtmlIfChanged(element, html) {
  if (!element) {
    return;
  }
  if (renderedHtml.get(element) === html && element.innerHTML !== "") {
    return;
  }
  renderedHtml.set(element, html);
  element.innerHTML = html;
}

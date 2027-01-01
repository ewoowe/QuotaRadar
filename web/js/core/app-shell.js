import { REFRESH_INTERVAL_MS, escapeHtml, formatDateTime } from "./utils.js";
import { isBrowserWaiting } from "./browser-ui.js";
import { createRuntime } from "./runtime.js";

const PLATFORM_STORAGE_KEY = "quota-radar:active-platform";
const THEME_STORAGE_KEY = "quota-radar:theme";
const THEME_LABELS = {
  system: "跟随系统",
  light: "浅色",
  dark: "深色",
};

function normalizeThemePreference(value) {
  return value === "light" || value === "dark" || value === "system"
    ? value
    : "system";
}

function resolveThemePreference(preference, darkModeQuery) {
  if (preference === "light" || preference === "dark") {
    return preference;
  }
  return darkModeQuery && darkModeQuery.matches ? "dark" : "light";
}

function getInitialThemePreference() {
  const fromScript = document.documentElement.dataset.themePreference;
  if (fromScript) {
    return normalizeThemePreference(fromScript);
  }
  try {
    return normalizeThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

async function readPlatformSettings() {
  try {
    const response = await fetch("/api/platforms", {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) {
      return {};
    }
    const payload = await response.json();
    return payload && typeof payload.platforms === "object" && payload.platforms
      ? payload.platforms
      : {};
  } catch {
    return {};
  }
}

async function writePlatformEnabled(id, enabled) {
  try {
    const response = await fetch(`/api/platforms/${encodeURIComponent(id)}`, {
      method: "PUT",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ enabled }),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok) {
      return {
        ok: false,
        message:
          payload?.error?.message || `保存平台开关失败（HTTP ${response.status}）。`,
      };
    }
    return {
      ok: true,
      platforms:
        payload && typeof payload.platforms === "object" && payload.platforms
          ? payload.platforms
          : null,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error && error.message
          ? error.message
          : "无法连接 QuotaRadar 本地服务。",
    };
  }
}

function setSingleStatusClass(element, target) {
  if (!element) {
    return;
  }
  const allowed = ["is-ok", "is-warn", "is-error", "is-syncing"];
  if (target && element.classList.contains(target)) {
    return;
  }
  element.classList.remove(...allowed);
  if (target) {
    element.classList.add(target);
  }
}

function buildTabsHtml(platforms) {
  return platforms
    .map(
      (config, index) => `<button
        class="platform-tab"
        type="button"
        role="tab"
        id="tab-${escapeHtml(config.id)}"
        aria-selected="false"
        aria-controls="platform-panel-${escapeHtml(config.id)}"
        data-platform-tab="${escapeHtml(config.id)}"
        tabindex="-1"
      >
        <span class="platform-tab-icon ${escapeHtml(config.meta.tabIconClass || "")}" aria-hidden="true">${config.meta.tabIconSvg || ""}</span>
        <span class="platform-tab-copy">
          <strong>${escapeHtml(config.meta.tabLabel || config.name)}</strong>
          <span>${escapeHtml(config.meta.tabSubtitle || "")}</span>
        </span>
        <span class="platform-tab-status" id="platform-status-${escapeHtml(config.id)}" aria-hidden="true"></span>
      </button>`,
    )
    .join("");
}

function buildPanelsHtml(platforms) {
  return platforms
    .map((config) => {
      const id = escapeHtml(config.id);
      const name = escapeHtml(config.name);
      return `<section
        class="platform-panel"
        id="platform-panel-${id}"
        data-platform-panel="${id}"
        role="tabpanel"
        aria-labelledby="tab-${id}"
        hidden
      >
        <div class="platform-panel-toolbar" data-platform-toolbar="${id}">
          <div class="platform-panel-toolbar-copy">
            <span class="platform-panel-toolbar-title">${name} 平台开关</span>
            <span class="platform-panel-toolbar-hint">关闭后前台不再请求该平台，后台停止定时更新，但凭据与登录态会保留。</span>
          </div>
          <div class="platform-switch-wrap">
            <span class="platform-switch-error" id="platform-toggle-error-${id}" role="alert"></span>
            <span class="platform-switch-state" id="platform-toggle-state-${id}">已启用</span>
            <label class="platform-switch" title="开启或关闭 ${name}">
              <input type="checkbox" id="platform-toggle-${id}" data-platform-toggle="${id}" role="switch" aria-checked="true" aria-label="启用 ${name}" checked>
              <span class="platform-switch-track" aria-hidden="true"></span>
            </label>
          </div>
        </div>
        <div id="platform-root-${id}" class="platform-root${config.meta.gridClass ? ` ${escapeHtml(config.meta.gridClass)}` : ""}" aria-live="polite"></div>
      </section>`;
    })
    .join("");
}

export async function startApp(platforms) {
  const tabsRoot = document.getElementById("platform-tabs");
  const panelsRoot = document.getElementById("platform-panels");
  if (!tabsRoot || !panelsRoot) {
    return;
  }
  tabsRoot.innerHTML = buildTabsHtml(platforms);
  panelsRoot.innerHTML = buildPanelsHtml(platforms);

  const refreshButton = document.getElementById("refresh-button");
  const refreshLabel = document.getElementById("refresh-label");
  const lastChecked = document.getElementById("last-checked");
  const themePicker = document.getElementById("theme-picker");
  const themeButton = document.getElementById("theme-picker-button");
  const themeLabel = document.getElementById("theme-picker-label");
  const themeMenu = document.getElementById("theme-menu");
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  const darkModeQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;

  let activePlatform = "workbuddy";
  try {
    const saved = window.localStorage.getItem(PLATFORM_STORAGE_KEY);
    if (platforms.some((config) => config.id === saved)) {
      activePlatform = saved;
    }
  } catch {
    // Storage unavailable: keep default platform.
  }

  let lastLoadFinishedAt = 0;

  const applyThemePreference = (value, options = {}) => {
    const preference = normalizeThemePreference(value);
    const resolved = resolveThemePreference(preference, darkModeQuery);
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themePreference = preference;
    if (themeColorMeta) {
      themeColorMeta.setAttribute(
        "content",
        resolved === "dark" ? "#070c17" : "#f4f6fb",
      );
    }
    if (themeLabel) {
      themeLabel.textContent = THEME_LABELS[preference];
    }
    if (themeButton) {
      themeButton.setAttribute("aria-label", `主题模式：${THEME_LABELS[preference]}`);
    }
    if (themeMenu) {
      for (const option of themeMenu.querySelectorAll("[data-theme-option]")) {
        const selected = option.getAttribute("data-theme-option") === preference;
        option.setAttribute("aria-selected", selected ? "true" : "false");
        option.classList.toggle("is-selected", selected);
      }
    }
    if (options.persist) {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, preference);
      } catch {
        // Private mode / disabled storage: theme still applies in memory.
      }
    }
  };

  const setThemeMenuOpen = (open, options = {}) => {
    if (!themeMenu || !themeButton) {
      return;
    }
    themeMenu.hidden = !open;
    themeButton.setAttribute("aria-expanded", open ? "true" : "false");
    themePicker?.classList.toggle("is-open", open);
    if (open && options.focusOption) {
      const selected =
        themeMenu.querySelector('[data-theme-option][aria-selected="true"]') ??
        themeMenu.querySelector("[data-theme-option]");
      if (selected instanceof HTMLElement) {
        selected.focus();
      }
    }
  };

  let runtimeMap = new Map();
  let settingsReady = false;

  const activeRuntime = () => runtimeMap.get(activePlatform) || platforms[0];

  const updateHeader = () => {
    const runtime = runtimeMap.get(activePlatform);
    const enabled = Boolean(runtime && runtime.isEnabled());
    const busy = Boolean(
      runtime &&
        (runtime.state.loading ||
          runtime.state.busy ||
          runtime.state.action === "sync" ||
          runtime.state.action === "login" ||
          runtime.state.action === "save" ||
          runtime.state.action === "clear"),
    );
    if (refreshButton) {
      refreshButton.disabled = !settingsReady || !enabled || busy;
      refreshButton.classList.toggle("is-loading", settingsReady && enabled && busy);
    }
    if (refreshLabel) {
      refreshLabel.textContent = !enabled
        ? "平台已关闭"
        : busy
          ? "同步中…"
          : "刷新额度";
    }
  };

  const updateTabs = () => {
    for (const config of platforms) {
      const runtime = runtimeMap.get(config.id);
      const dot = document.getElementById(`platform-status-${config.id}`);
      if (!runtime || !dot) {
        continue;
      }
      const state = runtime.state;
      const tab = document.getElementById(`tab-${config.id}`);
      const enabled = state.enabled !== false;
      tab?.classList.toggle("is-disabled", !enabled);
      if (!enabled) {
        setSingleStatusClass(dot, "");
        continue;
      }
      const status = state.status;
      const waiting = isBrowserWaiting(status);
      let target = "";
      if (
        state.busy ||
        state.loading ||
        state.action === "sync" ||
        state.action === "login" ||
        waiting
      ) {
        target = "is-syncing";
      } else if (state.requestError) {
        target = "is-error";
      } else if (state.envelope) {
        if (state.envelope.status === "ok" && !state.envelope.stale) {
          const statusExpired =
            status &&
            status.loggedIn !== true &&
            (status.loginState === "expired" ||
              Boolean(status.error) ||
              Boolean(status.lastError));
          target = statusExpired ? "is-warn" : "is-ok";
        } else if (
          state.envelope.status === "ok" ||
          state.envelope.status === "not_configured"
        ) {
          target = "is-warn";
        } else {
          target = "is-error";
        }
      }
      setSingleStatusClass(dot, target);
    }
  };

  const updateLastChecked = () => {
    updateTabs();
    if (!lastChecked) {
      return;
    }
    const runtime = runtimeMap.get(activePlatform);
    if (!runtime) {
      return;
    }
    const config = runtime.config;
    const state = runtime.state;
    const status = state.status;
    const envelope = state.envelope;
    const name = config.name;

    if (state.enabled === false) {
      lastChecked.textContent = `${name} 已关闭 · 前台请求与后台定时更新已暂停`;
      return;
    }

    if (state.loading || state.busy || state.action === "sync" || state.action === "login") {
      lastChecked.textContent = `正在同步 ${name} 额度…`;
      return;
    }
    if (isBrowserWaiting(status)) {
      lastChecked.textContent = `${name} 等待扫码登录`;
      return;
    }
    if (!envelope) {
      lastChecked.textContent = state.requestError ? "无法连接服务" : "等待首次同步";
      return;
    }
    if (state.requestError) {
      lastChecked.textContent = `刷新失败 · 上次成功 ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
      return;
    }
    if (envelope.status === "ok") {
      lastChecked.textContent = `${config.labels.lastCheckedOk || `${name} 网页会话`} · ${formatDateTime(envelope.snapshot?.fetchedAt)}`;
    } else if (envelope.status === "not_configured") {
      lastChecked.textContent = `等待登录 ${name}`;
    } else if (envelope.status === "auth_required") {
      lastChecked.textContent = `${name} 登录失效 · ${formatDateTime(envelope.checkedAt)}`;
    } else {
      lastChecked.textContent = `检查失败 · ${formatDateTime(envelope.checkedAt)}`;
    }
  };

  const updatePlatformToggle = (id, options = {}) => {
    const runtime = runtimeMap.get(id);
    const enabled =
      typeof options.enabled === "boolean"
        ? options.enabled
        : runtime
          ? runtime.isEnabled()
          : true;
    const pending = Boolean(options.pending);
    const error = typeof options.error === "string" ? options.error : "";
    const checkbox = document.getElementById(`platform-toggle-${id}`);
    if (checkbox instanceof HTMLInputElement) {
      checkbox.checked = enabled;
      checkbox.disabled = pending;
      checkbox.setAttribute("aria-checked", enabled ? "true" : "false");
    }
    const stateLabel = document.getElementById(`platform-toggle-state-${id}`);
    if (stateLabel) {
      stateLabel.textContent = pending ? "保存中…" : enabled ? "已启用" : "已关闭";
    }
    const errorLabel = document.getElementById(`platform-toggle-error-${id}`);
    if (errorLabel) {
      errorLabel.textContent = error;
    }
    document
      .getElementById(`platform-panel-${id}`)
      ?.classList.toggle("is-platform-disabled", !enabled);
    updateTabs();
    updateHeader();
    updateLastChecked();
  };

  const startRuntimeRequests = (runtime) => {
    if (!runtime || !runtime.isEnabled()) {
      return;
    }
    if (runtime.config.capabilities.browser) {
      void runtime.refreshStatus();
    }
    void runtime.load(false);
  };

  const handlePlatformToggle = async (id, enabled) => {
    const runtime = runtimeMap.get(id);
    if (!runtime) {
      return;
    }
    if (runtime.isEnabled() === enabled) {
      updatePlatformToggle(id, { enabled });
      return;
    }
    if (!enabled) {
      // Stop frontend timers and abort in-flight requests immediately.
      runtime.setEnabled(false);
      updatePlatformToggle(id, { enabled: false, pending: true });
      const result = await writePlatformEnabled(id, false);
      if (!result.ok) {
        runtime.setEnabled(true);
        updatePlatformToggle(id, { enabled: true, error: result.message });
        startRuntimeRequests(runtime);
        return;
      }
      updatePlatformToggle(id, { enabled: false });
      return;
    }
    updatePlatformToggle(id, { enabled: true, pending: true });
    const result = await writePlatformEnabled(id, true);
    if (!result.ok) {
      updatePlatformToggle(id, { enabled: false, error: result.message });
      return;
    }
    runtime.setEnabled(true);
    updatePlatformToggle(id, { enabled: true });
    startRuntimeRequests(runtime);
  };

  const helpers = {
    updateHeader,
    updateTabs,
    updateLastChecked,
    markLoadFinished() {
      lastLoadFinishedAt = Date.now();
    },
  };

  for (const config of platforms) {
    runtimeMap.set(config.id, createRuntime(config, helpers));
  }

  const applyPlatformUi = () => {
    for (const tab of tabsRoot.querySelectorAll("[data-platform-tab]")) {
      const isActive = tab.getAttribute("data-platform-tab") === activePlatform;
      tab.classList.toggle("is-active", isActive);
      tab.setAttribute("aria-selected", isActive ? "true" : "false");
      tab.tabIndex = isActive ? 0 : -1;
    }
    for (const panel of panelsRoot.querySelectorAll("[data-platform-panel]")) {
      const isActive = panel.getAttribute("data-platform-panel") === activePlatform;
      panel.hidden = !isActive;
      panel.classList.toggle("is-active", isActive);
    }
    updateHeader();
    updateLastChecked();
  };

  const switchPlatform = (platform) => {
    const next = platforms.some((config) => config.id === platform)
      ? platform
      : "workbuddy";
    if (next === activePlatform) {
      return;
    }
    activePlatform = next;
    try {
      window.localStorage.setItem(PLATFORM_STORAGE_KEY, next);
    } catch {
      // Private mode / disabled storage: tab switching still works in memory.
    }
    applyPlatformUi();
  };

  const shouldAutoRefresh = (runtime) => {
    if (!runtime.isEnabled()) {
      return false;
    }
    const state = runtime.state;
    const status = state.status;
    if (
      state.loading ||
      state.busy ||
      state.action ||
      isBrowserWaiting(status)
    ) {
      return false;
    }
    return state.envelope?.status !== "auth_required";
  };

  const autoRefreshAll = () => {
    if (!settingsReady || document.visibilityState !== "visible") {
      return;
    }
    for (const runtime of runtimeMap.values()) {
      if (shouldAutoRefresh(runtime)) {
        void runtime.load(false);
      }
    }
  };

  themeButton?.addEventListener("click", () => {
    if (!themeMenu) {
      return;
    }
    setThemeMenuOpen(themeMenu.hidden, { focusOption: true });
  });
  themeButton?.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setThemeMenuOpen(true, { focusOption: true });
    }
  });
  themeMenu?.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    const option = event.target.closest("[data-theme-option]");
    if (!option) {
      return;
    }
    applyThemePreference(option.getAttribute("data-theme-option"), { persist: true });
    setThemeMenuOpen(false);
    themeButton?.focus();
  });
  themeMenu?.addEventListener("keydown", (event) => {
    if (!themeMenu) {
      return;
    }
    const options = [...themeMenu.querySelectorAll("[data-theme-option]")];
    const currentIndex = options.indexOf(document.activeElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const nextIndex =
        (Math.max(0, currentIndex) + delta + options.length) % options.length;
      options[nextIndex]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      options[event.key === "Home" ? 0 : options.length - 1]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setThemeMenuOpen(false);
      themeButton?.focus();
    }
  });
  document.addEventListener("click", (event) => {
    if (event.target instanceof Element && !event.target.closest("#theme-picker")) {
      setThemeMenuOpen(false);
    }
  });

  if (darkModeQuery) {
    const handleSystemThemeChange = () => {
      if (document.documentElement.dataset.themePreference === "system") {
        applyThemePreference("system");
      }
    };
    if (typeof darkModeQuery.addEventListener === "function") {
      darkModeQuery.addEventListener("change", handleSystemThemeChange);
    } else if (typeof darkModeQuery.addListener === "function") {
      darkModeQuery.addListener(handleSystemThemeChange);
    }
  }

  refreshButton?.addEventListener("click", () => {
    if (!settingsReady) {
      return;
    }
    const runtime = activeRuntime();
    if (runtime) {
      void runtime.load(true);
    }
  });

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    const platformTab = event.target.closest("[data-platform-tab]");
    if (platformTab) {
      switchPlatform(platformTab.getAttribute("data-platform-tab"));
      return;
    }
    if (!settingsReady) {
      return;
    }
    const target = event.target.closest("[data-action]");
    if (!target) {
      return;
    }
    const action = target.getAttribute("data-action");
    for (const runtime of runtimeMap.values()) {
      if (runtime.handleAction(action)) {
        break;
      }
    }
  });

  panelsRoot.addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }
    const id = event.target.getAttribute("data-platform-toggle");
    if (!id) {
      return;
    }
    if (!settingsReady) {
      event.target.checked = runtimeMap.get(id)?.isEnabled() ?? true;
      return;
    }
    void handlePlatformToggle(id, event.target.checked);
  });

  document.addEventListener("keydown", (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    const tab = event.target.closest("[data-platform-tab]");
    if (!tab) {
      return;
    }
    const keys = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"];
    if (!keys.includes(event.key)) {
      return;
    }
    event.preventDefault();
    const tabs = Array.from(tabsRoot.querySelectorAll("[data-platform-tab]"));
    const index = tabs.indexOf(tab);
    if (index < 0) {
      return;
    }
    let nextIndex = index;
    if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    } else {
      const delta =
        event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
      nextIndex = (index + delta + tabs.length) % tabs.length;
    }
    const nextTab = tabs[nextIndex];
    if (!nextTab) {
      return;
    }
    switchPlatform(nextTab.getAttribute("data-platform-tab"));
    nextTab.focus();
  });

  setInterval(autoRefreshAll, REFRESH_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (
      document.visibilityState === "visible" &&
      Date.now() - lastLoadFinishedAt > REFRESH_INTERVAL_MS
    ) {
      autoRefreshAll();
    }
  });

  applyThemePreference(getInitialThemePreference());
  applyPlatformUi();

  const platformSettings = await readPlatformSettings();
  for (const config of platforms) {
    const runtime = runtimeMap.get(config.id);
    const enabled = platformSettings[config.id] !== false;
    if (!enabled) {
      runtime.setEnabled(false, { silent: true });
      runtime.render();
    }
    updatePlatformToggle(config.id, { enabled });
  }
  settingsReady = true;
  applyPlatformUi();
  for (const runtime of runtimeMap.values()) {
    startRuntimeRequests(runtime);
  }
}

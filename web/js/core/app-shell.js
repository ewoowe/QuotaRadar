import { REFRESH_INTERVAL_MS, escapeHtml, formatDateTime } from "./utils.js";
import { isBrowserWaiting } from "./browser-ui.js";
import { createRuntime } from "./runtime.js";
import {
  PLATFORM_ORDER_STORAGE_KEY,
  clonePlatformOrder,
  movePlatformToGroup,
  reconcilePlatformOrder,
  reorderPlatformInGroup,
} from "./platform-order.js";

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

function readStoredPlatformOrder() {
  try {
    const raw = window.localStorage.getItem(PLATFORM_ORDER_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredPlatformOrder(order) {
  try {
    window.localStorage.setItem(PLATFORM_ORDER_STORAGE_KEY, JSON.stringify(order));
  } catch {
    // Private mode / disabled storage: order still applies in memory.
  }
}

const DRAG_HANDLE_SVG =
  '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="5.2" cy="4" r="1.1"/><circle cx="10.8" cy="4" r="1.1"/><circle cx="5.2" cy="8" r="1.1"/><circle cx="10.8" cy="8" r="1.1"/><circle cx="5.2" cy="12" r="1.1"/><circle cx="10.8" cy="12" r="1.1"/></svg>';

const PLATFORM_GROUPS = [
  { key: "enabled", title: "已启动", empty: "暂无已启动平台" },
  { key: "disabled", title: "未启动", empty: "暂无未启动平台" },
];

function buildTabsHtml(platforms, platformOrder, platformEnabled, pendingToggles) {
  const platformById = new Map(platforms.map((config) => [config.id, config]));
  return PLATFORM_GROUPS.map((group) => {
    const ids = Array.isArray(platformOrder?.[group.key])
      ? platformOrder[group.key]
      : [];
    const rows = ids
      .map((id) => {
        const config = platformById.get(id);
        if (!config) {
          return "";
        }
        const enabled = platformEnabled.get(id) !== false;
        const pending = pendingToggles.get(id);
        const checked = pending ? pending.enabled : enabled;
        const label = config.meta.tabLabel || config.name;
        const subtitle = config.meta.tabSubtitle || "";
        const error = pending?.error || "";
        const switchTitle = pending
          ? "正在保存平台开关…"
          : checked
            ? `关闭 ${config.name}`
            : `开启 ${config.name}`;
        return `<div
          class="platform-row${enabled ? "" : " is-disabled"}${pending ? " is-toggle-pending" : ""}"
          data-platform-row="${escapeHtml(id)}"
          data-platform-group="${group.key}"
          role="presentation"
        >
          <button
            class="platform-tab"
            type="button"
            role="tab"
            id="tab-${escapeHtml(id)}"
            aria-selected="false"
            aria-controls="platform-panel-${escapeHtml(id)}"
            data-platform-tab="${escapeHtml(id)}"
            tabindex="-1"
          >
            <span class="platform-tab-icon ${escapeHtml(config.meta.tabIconClass || "")}" aria-hidden="true">${config.meta.tabIconSvg || ""}</span>
            <span class="platform-tab-copy">
              <strong>${escapeHtml(label)}</strong>
              <span>${escapeHtml(subtitle)}</span>
            </span>
            <span class="platform-tab-status" id="platform-status-${escapeHtml(id)}" aria-hidden="true"></span>
          </button>
          <label class="platform-switch platform-switch-sidebar" title="${escapeHtml(switchTitle)}">
            <input
              type="checkbox"
              id="platform-toggle-${escapeHtml(id)}"
              data-platform-toggle="${escapeHtml(id)}"
              role="switch"
              aria-checked="${checked ? "true" : "false"}"
              aria-label="${checked ? `关闭 ${escapeHtml(label)}` : `开启 ${escapeHtml(label)}`}"
              ${checked ? "checked" : ""}
              ${pending ? "disabled" : ""}
            >
            <span class="platform-switch-track" aria-hidden="true"></span>
          </label>
          <span
            class="platform-row-drag"
            draggable="true"
            data-platform-drag="${escapeHtml(id)}"
            role="button"
            tabindex="0"
            aria-label="拖拽调整 ${escapeHtml(label)} 的顺序"
            title="拖拽调整顺序，或聚焦后按上下方向键移动"
          >${DRAG_HANDLE_SVG}</span>
          <span class="platform-row-error" id="platform-toggle-error-${escapeHtml(id)}" role="alert">${escapeHtml(error)}</span>
        </div>`;
      })
      .join("");
    return `<section class="platform-group" data-platform-group-section="${group.key}" aria-label="${group.title}平台">
      <div class="platform-group-header">
        <span class="platform-group-title">${group.title}</span>
        <span class="platform-group-count" data-platform-group-count="${group.key}">${ids.length}</span>
      </div>
      <div class="platform-group-list" data-platform-list="${group.key}" role="tablist" aria-label="${group.title}平台">
        ${rows || `<p class="platform-group-empty">${group.empty}</p>`}
      </div>
    </section>`;
  }).join("");
}

function buildPanelsHtml(platforms) {
  return platforms
    .map((config) => {
      const id = escapeHtml(config.id);
      return `<section
        class="platform-panel"
        id="platform-panel-${id}"
        data-platform-panel="${id}"
        role="tabpanel"
        aria-labelledby="tab-${id}"
        hidden
      >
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
  const platformIds = platforms.map((config) => config.id);
  const initialPlatformSettings = await readPlatformSettings();
  const platformEnabled = new Map(
    platformIds.map((id) => [id, initialPlatformSettings[id] !== false]),
  );
  const pendingToggles = new Map();
  let platformOrder = reconcilePlatformOrder(
    readStoredPlatformOrder(),
    platformIds,
    (id) => platformEnabled.get(id) !== false,
  );
  tabsRoot.innerHTML = buildTabsHtml(
    platforms,
    platformOrder,
    platformEnabled,
    pendingToggles,
  );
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

  const findPlatformRow = (id) => {
    for (const row of tabsRoot.querySelectorAll("[data-platform-row]")) {
      if (row.getAttribute("data-platform-row") === id) {
        return row;
      }
    }
    return null;
  };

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
      const row = findPlatformRow(config.id);
      const enabled = state.enabled !== false;
      tab?.classList.toggle("is-disabled", !enabled);
      row?.classList.toggle("is-disabled", !enabled);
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
    const displayedEnabled =
      typeof options.displayEnabled === "boolean"
        ? options.displayEnabled
        : enabled;
    const error = typeof options.error === "string" ? options.error : "";
    const checkbox = document.getElementById(`platform-toggle-${id}`);
    const row = findPlatformRow(id);
    const platformName = runtime?.config?.name ?? id;
    if (checkbox instanceof HTMLInputElement) {
      checkbox.checked = pending ? displayedEnabled : enabled;
      checkbox.disabled = pending;
      checkbox.setAttribute("aria-checked", checkbox.checked ? "true" : "false");
      checkbox.setAttribute(
        "aria-label",
        `${checkbox.checked ? "关闭" : "开启"} ${platformName}`,
      );
      const switchLabel = checkbox.closest(".platform-switch");
      if (switchLabel instanceof HTMLElement) {
        switchLabel.title = pending
          ? "正在保存平台开关…"
          : `${checkbox.checked ? "关闭" : "开启"} ${platformName}`;
      }
    }
    row?.classList.toggle("is-toggle-pending", pending);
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
    if (!runtime || pendingToggles.has(id)) {
      return;
    }
    if (runtime.isEnabled() === enabled) {
      updatePlatformToggle(id, { enabled });
      return;
    }

    if (!enabled) {
      const enabledIds = platformOrder.enabled;
      const currentIndex = enabledIds.indexOf(id);
      const nextEnabledId =
        currentIndex >= 0 ? enabledIds[currentIndex + 1] ?? null : null;

      // Stop frontend timers and abort in-flight requests immediately, then
      // move the row into the disabled group while the backend save runs.
      runtime.setEnabled(false);
      platformEnabled.set(id, false);
      platformOrder = movePlatformToGroup(platformOrder, id, "disabled");
      writeStoredPlatformOrder(platformOrder);
      pendingToggles.set(id, { enabled: false, error: "" });
      renderSidebar();
      updatePlatformToggle(id, {
        enabled: false,
        pending: true,
        displayEnabled: false,
      });

      const result = await writePlatformEnabled(id, false);
      if (!result.ok) {
        runtime.setEnabled(true);
        platformEnabled.set(id, true);
        platformOrder = movePlatformToGroup(
          platformOrder,
          id,
          "enabled",
          nextEnabledId,
        );
        writeStoredPlatformOrder(platformOrder);
        pendingToggles.delete(id);
        renderSidebar();
        updatePlatformToggle(id, { enabled: true, error: result.message });
        startRuntimeRequests(runtime);
        return;
      }

      pendingToggles.delete(id);
      updatePlatformToggle(id, { enabled: false });
      return;
    }

    pendingToggles.set(id, { enabled: true, error: "" });
    renderSidebar();
    updatePlatformToggle(id, {
      enabled: false,
      pending: true,
      displayEnabled: true,
    });

    const result = await writePlatformEnabled(id, true);
    if (!result.ok) {
      pendingToggles.delete(id);
      renderSidebar();
      updatePlatformToggle(id, { enabled: false, error: result.message });
      return;
    }

    pendingToggles.delete(id);
    runtime.setEnabled(true);
    platformEnabled.set(id, true);
    platformOrder = movePlatformToGroup(platformOrder, id, "enabled");
    writeStoredPlatformOrder(platformOrder);
    renderSidebar();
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
    for (const row of tabsRoot.querySelectorAll("[data-platform-row]")) {
      row.classList.toggle(
        "is-active",
        row.getAttribute("data-platform-row") === activePlatform,
      );
    }
    for (const panel of panelsRoot.querySelectorAll("[data-platform-panel]")) {
      const isActive = panel.getAttribute("data-platform-panel") === activePlatform;
      panel.hidden = !isActive;
      panel.classList.toggle("is-active", isActive);
    }
    updateHeader();
    updateLastChecked();
  };

  const renderSidebar = () => {
    const activeElement = document.activeElement;
    const focusToggleId =
      activeElement instanceof HTMLElement
        ? activeElement.getAttribute("data-platform-toggle")
        : null;
    const focusDragId =
      activeElement instanceof HTMLElement
        ? activeElement.getAttribute("data-platform-drag")
        : null;
    tabsRoot.innerHTML = buildTabsHtml(
      platforms,
      platformOrder,
      platformEnabled,
      pendingToggles,
    );
    applyPlatformUi();
    if (focusToggleId) {
      document.getElementById(`platform-toggle-${focusToggleId}`)?.focus();
    } else if (focusDragId) {
      tabsRoot.querySelector(`[data-platform-drag="${focusDragId}"]`)?.focus();
    }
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

  let draggedPlatform = null;

  const clearPlatformDropIndicators = () => {
    for (const element of tabsRoot.querySelectorAll(
      ".is-drop-before, .is-drop-after, .is-drop-empty",
    )) {
      element.classList.remove("is-drop-before", "is-drop-after", "is-drop-empty");
    }
  };

  const cleanupPlatformDrag = () => {
    for (const row of tabsRoot.querySelectorAll(".platform-row.is-dragging")) {
      row.classList.remove("is-dragging");
    }
    clearPlatformDropIndicators();
    tabsRoot.classList.remove("is-dragging-platform");
    draggedPlatform = null;
  };

  tabsRoot.addEventListener("dragstart", (event) => {
    const handle =
      event.target instanceof Element
        ? event.target.closest("[data-platform-drag]")
        : null;
    if (!handle) {
      return;
    }
    const row = handle.closest("[data-platform-row]");
    const id = handle.getAttribute("data-platform-drag");
    const group = row?.getAttribute("data-platform-group");
    if (!id || !row || (group !== "enabled" && group !== "disabled")) {
      event.preventDefault();
      return;
    }
    draggedPlatform = { id, group, beforeId: null };
    row.classList.add("is-dragging");
    tabsRoot.classList.add("is-dragging-platform");
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", id);
      try {
        event.dataTransfer.setDragImage(row, 24, 18);
      } catch {
        // Some browsers reject custom drag images; the default ghost still works.
      }
    }
  });

  tabsRoot.addEventListener("dragover", (event) => {
    if (!draggedPlatform) {
      return;
    }
    const section =
      event.target instanceof Element
        ? event.target.closest("[data-platform-group-section]")
        : null;
    if (
      !section ||
      section.getAttribute("data-platform-group-section") !== draggedPlatform.group
    ) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }
    const list = section.querySelector("[data-platform-list]");
    if (!(list instanceof HTMLElement)) {
      return;
    }
    const rows = Array.from(list.querySelectorAll("[data-platform-row]")).filter(
      (row) => row.getAttribute("data-platform-row") !== draggedPlatform.id,
    );
    let targetRow = null;
    let placement = null;
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (event.clientY < rect.top + rect.height / 2) {
        targetRow = row;
        placement = "before";
        break;
      }
    }
    if (!targetRow && rows.length > 0) {
      targetRow = rows[rows.length - 1];
      placement = "after";
    }

    clearPlatformDropIndicators();
    if (targetRow) {
      targetRow.classList.add(
        placement === "before" ? "is-drop-before" : "is-drop-after",
      );
      draggedPlatform.beforeId =
        placement === "before"
          ? targetRow.getAttribute("data-platform-row")
          : null;
    } else {
      list.classList.add("is-drop-empty");
      draggedPlatform.beforeId = null;
    }
  });

  tabsRoot.addEventListener("drop", (event) => {
    if (!draggedPlatform) {
      return;
    }
    const section =
      event.target instanceof Element
        ? event.target.closest("[data-platform-group-section]")
        : null;
    if (
      !section ||
      section.getAttribute("data-platform-group-section") !== draggedPlatform.group
    ) {
      return;
    }
    event.preventDefault();
    const { id, group, beforeId } = draggedPlatform;
    cleanupPlatformDrag();
    const nextOrder = reorderPlatformInGroup(platformOrder, id, group, beforeId);
    const changed =
      nextOrder.enabled.join("|") !== platformOrder.enabled.join("|") ||
      nextOrder.disabled.join("|") !== platformOrder.disabled.join("|");
    if (!changed) {
      return;
    }
    platformOrder = nextOrder;
    writeStoredPlatformOrder(platformOrder);
    renderSidebar();
  });

  tabsRoot.addEventListener("dragend", () => {
    cleanupPlatformDrag();
  });

  tabsRoot.addEventListener("dragleave", (event) => {
    if (!draggedPlatform) {
      return;
    }
    const related = event.relatedTarget;
    if (related instanceof Node && tabsRoot.contains(related)) {
      return;
    }
    clearPlatformDropIndicators();
    draggedPlatform.beforeId = null;
  });

  tabsRoot.addEventListener("keydown", (event) => {
    const handle =
      event.target instanceof Element
        ? event.target.closest("[data-platform-drag]")
        : null;
    if (!handle) {
      return;
    }
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
      return;
    }
    const id = handle.getAttribute("data-platform-drag");
    const row = handle.closest("[data-platform-row]");
    const group = row?.getAttribute("data-platform-group");
    if (!id || !group || (group !== "enabled" && group !== "disabled")) {
      return;
    }
    const list = platformOrder[group];
    const index = list.indexOf(id);
    if (index < 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    let nextIndex = index;
    if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = list.length - 1;
    } else {
      const delta = event.key === "ArrowUp" ? -1 : 1;
      nextIndex = Math.min(Math.max(index + delta, 0), list.length - 1);
    }
    if (nextIndex === index) {
      return;
    }
    const nextList = [...list];
    nextList.splice(index, 1);
    nextList.splice(nextIndex, 0, id);
    platformOrder = { ...platformOrder, [group]: nextList };
    writeStoredPlatformOrder(platformOrder);
    renderSidebar();
    tabsRoot.querySelector(`[data-platform-drag="${id}"]`)?.focus();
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

  tabsRoot.addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }
    const id = event.target.getAttribute("data-platform-toggle");
    if (!id) {
      return;
    }
    if (!settingsReady) {
      event.target.checked = platformEnabled.get(id) !== false;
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

  for (const config of platforms) {
    const runtime = runtimeMap.get(config.id);
    if (platformEnabled.get(config.id) === false) {
      runtime.setEnabled(false, { silent: true });
      runtime.render();
    }
  }

  settingsReady = true;
  applyPlatformUi();
  for (const config of platforms) {
    updatePlatformToggle(config.id, {
      enabled: platformEnabled.get(config.id) !== false,
    });
  }
  applyPlatformUi();
  for (const runtime of runtimeMap.values()) {
    startRuntimeRequests(runtime);
  }
}

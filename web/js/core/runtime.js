import { DEFAULT_PACK_PAGE_SIZE } from "./utils.js";
import { isBrowserInvalid, isBrowserWaiting } from "./browser-ui.js";
import { renderPlatformView } from "./view.js";

function friendlyErrorMessage(error) {
  const isNetworkError =
    error instanceof TypeError ||
    (error instanceof Error &&
      /Failed to fetch|NetworkError|Load failed|fetch resource/i.test(error.message));
  if (isNetworkError) {
    return "无法连接 QuotaRadar 本地服务，请确认服务已启动，并通过 http://127.0.0.1:3000 打开本页面。";
  }
  return error instanceof Error ? error.message : "无法连接 QuotaRadar 服务";
}

async function requestJson(url, options = {}) {
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  if (options.body) {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(url, {
    ...options,
    headers,
    cache: "no-store",
  });
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  return { response, payload };
}

function makeIdleStatus(previous = null) {
  return {
    loggedIn: false,
    loginState: "idle",
    loginActive: false,
    hasScreenshot: false,
    screenshotVersion: null,
    error: null,
    lastError: null,
    message: null,
    headless: previous?.headless ?? true,
    pollSeconds: previous?.pollSeconds ?? 300,
    syncing: false,
    lastSyncAt: null,
  };
}

export class PlatformRuntime {
  constructor(config, helpers) {
    this.config = config;
    this.helpers = helpers;
    this.id = config.id;
    this.actionPrefix = config.actionPrefix || config.id;
    this.domId = `platform-root-${this.id}`;
    this.statusPollTimer = null;
    this.statusPollInFlight = false;
    this.statusPollToken = 0;
    this.requestEpoch = 0;
    this.abortController = new AbortController();
    this.state = {
      enabled: true,
      envelope: null,
      loading: false,
      busy: false,
      requestError: null,
      status: null,
      browserUnavailable: false,
      action: null,
      formError: null,
      visibleCount: config.pageSize ?? DEFAULT_PACK_PAGE_SIZE,
      extra:
        typeof config.initialExtraState === "function"
          ? config.initialExtraState()
          : { ...(config.initialExtraState || {}) },
    };
  }

  isEnabled() {
    return this.state.enabled !== false;
  }

  isRequestActive(epoch) {
    return this.isEnabled() && epoch === this.requestEpoch;
  }

  requestJson(url, options = {}) {
    return requestJson(url, {
      ...options,
      signal: this.abortController.signal,
    });
  }

  /**
   * Enables or disables this platform on the frontend. Disabling cancels
   * timers and in-flight requests immediately; credentials stay on the server.
   */
  setEnabled(enabled, options = {}) {
    const next = Boolean(enabled);
    if (this.isEnabled() === next) {
      return;
    }
    this.state.enabled = next;
    this.requestEpoch += 1;
    this.statusPollToken += 1;
    this.statusPollInFlight = false;
    clearTimeout(this.statusPollTimer);
    this.statusPollTimer = null;
    this.abortController.abort();
    this.abortController = new AbortController();
    this.state.loading = false;
    this.state.busy = false;
    this.state.action = null;
    this.state.requestError = null;
    this.state.formError = null;
    if (!next) {
      this.state.envelope = null;
      this.state.status = null;
      this.state.browserUnavailable = false;
      this.state.visibleCount = this.config.pageSize ?? DEFAULT_PACK_PAGE_SIZE;
      this.state.extra =
        typeof this.config.initialExtraState === "function"
          ? this.config.initialExtraState()
          : { ...(this.config.initialExtraState || {}) };
    }
    if (!options.silent) {
      this.notifyUi();
    }
  }

  getSnapshot() {
    const snapshot = this.state.envelope?.snapshot;
    if (!snapshot) {
      return null;
    }
    return snapshot.provider === this.id ? snapshot : null;
  }

  render() {
    renderPlatformView(this);
  }

  notifyUi() {
    this.render();
    this.helpers.updateHeader?.();
    this.helpers.updateTabs?.();
    this.helpers.updateLastChecked?.();
    this.helpers.updateOverview?.();
  }

  resetSnapshotViewState() {
    this.state.visibleCount = this.config.pageSize ?? DEFAULT_PACK_PAGE_SIZE;
    this.config.onSnapshotRefresh?.(this);
  }

  shouldUseBrowserSync(force, mode) {
    if (!this.config.capabilities.browser) {
      return false;
    }
    if (mode === "sync") {
      return true;
    }
    if (!force) {
      return false;
    }
    if (typeof this.config.shouldSyncOnForce === "function") {
      return this.config.shouldSyncOnForce(this);
    }
    return this.state.status?.loggedIn === true;
  }

  async load(force = false, mode = "auto") {
    if (!this.isEnabled() || this.state.loading) {
      return;
    }
    const config = this.config;
    const state = this.state;
    const epoch = this.requestEpoch;
    const useSync = this.shouldUseBrowserSync(force, mode);
    let url = config.endpoints.quota;
    let method = "GET";
    if (useSync) {
      url = config.endpoints.sync;
      method = "POST";
    } else if (force && config.endpoints.refresh) {
      url = config.endpoints.refresh;
      method = "POST";
    }
    const showBusy = force || mode === "sync" || !state.envelope;
    state.loading = true;
    state.busy = showBusy;
    this.notifyUi();

    try {
      const { response, payload } = await this.requestJson(url, { method });
      if (!this.isRequestActive(epoch)) {
        return;
      }
      if (!response.ok || !payload || typeof payload.status !== "string") {
        const message =
          payload?.error && typeof payload.error.message === "string"
            ? payload.error.message
            : `额度接口响应异常（HTTP ${response.status}）。请确认通过 http://127.0.0.1:3000 打开页面，而不是静态文件预览。`;
        throw new Error(message);
      }
      state.envelope = payload;
      state.requestError = null;
      state.formError = null;
      if (force || mode === "sync" || useSync) {
        this.resetSnapshotViewState();
      }
    } catch (error) {
      if (!this.isRequestActive(epoch)) {
        return;
      }
      state.requestError = friendlyErrorMessage(error);
    } finally {
      if (this.isRequestActive(epoch)) {
        state.loading = false;
        state.busy = false;
        this.notifyUi();
        this.helpers.markLoadFinished?.();
        if (useSync) {
          void this.refreshStatus();
        }
      }
    }
  }

  scheduleStatusPoll() {
    if (!this.isEnabled() || !this.config.capabilities.browser) {
      return;
    }
    clearTimeout(this.statusPollTimer);
    const status = this.state.status;
    const fast =
      this.state.action === "login" ||
      !status ||
      isBrowserWaiting(status) ||
      status.syncing === true;
    const delay = fast
      ? this.config.browser.fastPollMs ?? 1500
      : this.config.browser.pollIntervalMs ?? 15000;
    const epoch = this.requestEpoch;
    this.statusPollTimer = setTimeout(() => {
      this.statusPollTimer = null;
      if (!this.isRequestActive(epoch)) {
        return;
      }
      void this.refreshStatus();
    }, delay);
  }

  async refreshStatus() {
    if (!this.isEnabled() || !this.config.capabilities.browser || this.statusPollInFlight) {
      return;
    }
    const epoch = this.requestEpoch;
    const token = ++this.statusPollToken;
    this.statusPollInFlight = true;
    clearTimeout(this.statusPollTimer);
    this.statusPollTimer = null;
    try {
      const { response, payload } = await this.requestJson(
        `${this.config.endpoints.browserBase}/status`,
      );
      if (!this.isRequestActive(epoch) || token !== this.statusPollToken) {
        return;
      }
      if (response.status === 404) {
        this.state.browserUnavailable = true;
        this.render();
        return;
      }
      if (!response.ok || !payload || typeof payload.loginState !== "string") {
        return;
      }
      const previous = this.state.status;
      this.state.status = payload;
      this.state.browserUnavailable = false;
      this.render();
      this.helpers.updateTabs?.();
      this.helpers.updateHeader?.();
      this.helpers.updateLastChecked?.();
      this.helpers.updateOverview?.();

      const loginJustCompleted =
        Boolean(previous) && previous.loggedIn !== true && payload.loggedIn === true;
      if (loginJustCompleted) {
        this.resetSnapshotViewState();
        this.config.onLoginCompleted?.(this);
        if (this.state.loading) {
          setTimeout(() => {
            if (this.isRequestActive(epoch) && !this.state.loading) {
              void this.load(false);
            }
          }, 600);
        } else {
          await this.load(false);
        }
      } else if (this.state.loading) {
        // Wait for the in-flight load to finish before reacting to status changes.
      } else if (
        payload.loggedIn === true &&
        this.state.envelope?.status === "not_configured"
      ) {
        await this.load(false);
      } else if (
        isBrowserInvalid(payload) &&
        this.state.envelope &&
        this.state.envelope.status !== "not_configured" &&
        this.state.envelope.status !== "auth_required"
      ) {
        await this.load(false);
      }
    } catch {
      // Keep the previous status if the local service is temporarily unavailable.
    } finally {
      if (token === this.statusPollToken) {
        this.statusPollInFlight = false;
        if (this.isRequestActive(epoch)) {
          this.scheduleStatusPoll();
        }
      }
    }
  }

  setLocalBrowserError(message) {
    this.state.status = {
      loggedIn: false,
      loginState: "error",
      loginActive: false,
      hasScreenshot: false,
      screenshotVersion: null,
      error: message,
      lastError: null,
      message: null,
      headless: true,
      pollSeconds: this.config.browser?.pollSeconds ?? 300,
      syncing: false,
      lastSyncAt: null,
    };
    this.state.browserUnavailable = false;
  }

  async startLogin(reset = false) {
    if (!this.isEnabled() || this.state.action || this.state.loading) {
      return;
    }
    const epoch = this.requestEpoch;
    this.state.action = "login";
    this.state.formError = null;
    this.state.requestError = null;
    this.notifyUi();
    try {
      const { response, payload } = await this.requestJson(
        `${this.config.endpoints.browserBase}/login/start`,
        {
          method: "POST",
          body: JSON.stringify({ reset: Boolean(reset) }),
        },
      );
      if (!this.isRequestActive(epoch)) {
        return;
      }
      if (!response.ok || !payload || typeof payload.loggedIn !== "boolean") {
        const message =
          payload?.error?.message ||
          `启动 ${this.config.name} 扫码登录失败（HTTP ${response.status}）。`;
        throw new Error(message);
      }
      this.state.status = payload;
      this.state.browserUnavailable = false;
      if (payload.loggedIn === true && payload.loginActive !== true) {
        await this.load(false);
      }
    } catch (error) {
      if (!this.isRequestActive(epoch)) {
        return;
      }
      this.setLocalBrowserError(
        error instanceof Error
          ? error.message
          : `启动 ${this.config.name} 扫码登录失败。`,
      );
    } finally {
      if (this.isRequestActive(epoch)) {
        this.state.action = null;
        this.notifyUi();
        void this.refreshStatus();
      }
    }
  }

  async cancelLogin() {
    if (!this.isEnabled() || this.state.action) {
      return;
    }
    const epoch = this.requestEpoch;
    this.state.action = "cancel";
    this.notifyUi();
    try {
      const { response, payload } = await this.requestJson(
        `${this.config.endpoints.browserBase}/login/cancel`,
        { method: "POST" },
      );
      if (!this.isRequestActive(epoch)) {
        return;
      }
      if (response.ok && payload && typeof payload.loggedIn === "boolean") {
        this.state.status = payload;
      }
    } catch {
      // Ignore cancel failures and refresh the real status below.
    } finally {
      if (this.isRequestActive(epoch)) {
        this.state.action = null;
        this.notifyUi();
        void this.refreshStatus();
      }
    }
  }

  async syncNow() {
    if (!this.isEnabled() || this.state.action || this.state.loading) {
      return;
    }
    const epoch = this.requestEpoch;
    this.state.action = "sync";
    this.state.requestError = null;
    this.notifyUi();
    try {
      await this.load(false, "sync");
    } finally {
      if (this.isRequestActive(epoch)) {
        this.state.action = null;
        this.notifyUi();
        void this.refreshStatus();
      }
    }
  }

  async saveCredential() {
    const credential = this.config.credential;
    if (!this.isEnabled() || !credential || this.state.action || this.state.loading) {
      return;
    }
    const input = document.getElementById(credential.inputId);
    const raw = input && typeof input.value === "string" ? input.value : "";
    if (!raw.trim()) {
      this.state.formError =
        credential.emptyMessage || `请先粘贴 ${this.config.labels.platformLabel} 的凭据。`;
      this.notifyUi();
      return;
    }
    const epoch = this.requestEpoch;
    this.state.action = "save";
    this.state.formError = null;
    this.notifyUi();
    try {
      const { response, payload } = await this.requestJson(
        this.config.endpoints.credential,
        {
          method: "POST",
          body: JSON.stringify({ [credential.payloadKey]: raw }),
        },
      );
      if (!this.isRequestActive(epoch)) {
        return;
      }
      if (!response.ok || !payload || payload.ok !== true) {
        const message =
          payload?.error?.message ||
          `保存 ${this.config.name} ${credential.kind === "apiKey" ? "API Key" : "Cookie"} 失败（HTTP ${response.status}）。`;
        throw new Error(message);
      }
      this.state.requestError = null;
      this.state.formError = null;
      if (payload.quota && typeof payload.quota.status === "string") {
        this.state.envelope = payload.quota;
        this.resetSnapshotViewState();
      } else {
        await this.load(false);
      }
    } catch (error) {
      if (!this.isRequestActive(epoch)) {
        return;
      }
      this.state.formError =
        error instanceof Error
          ? error.message
          : `保存 ${this.config.name} 凭据失败。`;
    } finally {
      if (this.isRequestActive(epoch)) {
        this.state.action = null;
        this.notifyUi();
        if (this.config.capabilities.browser) {
          void this.refreshStatus();
        }
      }
    }
  }

  async clearCredentials() {
    const endpoints = this.config.endpoints;
    if (!this.isEnabled() || this.state.action || this.state.loading) {
      return;
    }
    const confirmMessage =
      this.config.labels.clearConfirm ||
      `确定清除本机保存的 ${this.config.name} 凭据吗？清除后会返回接入页，需要重新登录或粘贴凭据。`;
    if (!window.confirm(confirmMessage)) {
      return;
    }
    const epoch = this.requestEpoch;
    this.state.action = "clear";
    this.state.formError = null;
    this.notifyUi();
    try {
      const { response, payload } = await this.requestJson(
        endpoints.clearCredentials || endpoints.credential,
        { method: "DELETE" },
      );
      if (!this.isRequestActive(epoch)) {
        return;
      }
      if (!response.ok || (payload && payload.ok === false)) {
        const message =
          payload?.error?.message ||
          `清除 ${this.config.name} 凭据失败（HTTP ${response.status}）。`;
        throw new Error(message);
      }
      this.state.requestError = null;
      this.state.formError = null;
      this.state.envelope = {
        status: "not_configured",
        snapshot: null,
        stale: false,
        cached: false,
        checkedAt: new Date().toISOString(),
        error: {
          code: this.config.labels.notConfiguredCode || "NOT_CONFIGURED",
          message:
            this.config.labels.notConfiguredMessage ||
            `尚未配置 ${this.config.name} 凭据。`,
        },
      };
      this.state.extra =
        typeof this.config.initialExtraState === "function"
          ? this.config.initialExtraState()
          : {};
      this.state.visibleCount = this.config.pageSize ?? DEFAULT_PACK_PAGE_SIZE;
      if (this.config.capabilities.browser) {
        this.state.status = makeIdleStatus(this.state.status);
      }
      this.config.onCleared?.(this);
    } catch (error) {
      if (!this.isRequestActive(epoch)) {
        return;
      }
      this.state.requestError =
        error instanceof Error
          ? error.message
          : `清除 ${this.config.name} 凭据失败。`;
    } finally {
      if (this.isRequestActive(epoch)) {
        this.state.action = null;
        this.notifyUi();
        if (this.config.capabilities.browser) {
          void this.refreshStatus();
        }
      }
    }
  }

  handleAction(action) {
    const prefix = `${this.actionPrefix}-`;
    if (!action || !action.startsWith(prefix)) {
      return false;
    }
    if (!this.isEnabled()) {
      return true;
    }
    const suffix = action.slice(prefix.length);
    if (suffix === "refresh") {
      void this.load(true);
    } else if (suffix === "login") {
      void this.startLogin(false);
    } else if (suffix === "refresh-qr") {
      void this.startLogin(Boolean(this.config.browser?.refreshQrReset));
    } else if (suffix === "relogin") {
      if (window.confirm(this.config.browser?.reloginConfirm)) {
        void this.startLogin(true);
      }
    } else if (suffix === "cancel-login") {
      void this.cancelLogin();
    } else if (suffix === "sync") {
      void this.syncNow();
    } else if (suffix === "save-credential") {
      void this.saveCredential();
    } else if (suffix === "clear-credentials") {
      void this.clearCredentials();
    } else if (suffix === "load-more") {
      const snapshot = this.getSnapshot();
      const total = this.config.countLoadMoreItems
        ? this.config.countLoadMoreItems(snapshot, this)
        : 0;
      const page = this.config.pageSize ?? DEFAULT_PACK_PAGE_SIZE;
      const current = Math.max(page, this.state.visibleCount ?? page);
      this.state.visibleCount = current >= total ? page : current + page;
      this.render();
    } else {
      this.config.handleAction?.(suffix, this);
    }
    return true;
  }
}

export function createRuntime(config, helpers) {
  return new PlatformRuntime(config, helpers);
}

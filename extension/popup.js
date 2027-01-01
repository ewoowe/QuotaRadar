const extensionApi = globalThis.browser ?? globalThis.chrome;

const DEFAULT_SERVER_URL = "http://127.0.0.1:3000";
const WORKBUDDY_URL_PREFIX = "https://www.workbuddy.cn/";
const WORKBUDDY_PROFILE_URL = "https://www.workbuddy.cn/profile/plans-usage";

// Credit package codes come from summary.data.Packages. Do not add resource
// point codes (050/051/052) here: they are 资源点, not 积分.
const FALLBACK_PACKAGE_CODES = [];

const numberFormatter = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const elements = {
  pageState: document.getElementById("page-state"),
  serverUrl: document.getElementById("server-url"),
  syncButton: document.getElementById("sync-button"),
  syncLabel: document.getElementById("sync-label"),
  openWorkbuddy: document.getElementById("open-workbuddy"),
  result: document.getElementById("result"),
};

let syncing = false;
let workbuddyTab = null;
let currentServerUrl = DEFAULT_SERVER_URL;

/**
 * Runs in the WorkBuddy page's MAIN world (via scripting.executeScript).
 * It must be fully self-contained: only its arguments and browser globals are
 * available. It returns plain JSON-serialisable data and never reads cookie
 * values itself.
 */
async function collectWorkBuddyData(fallbackCodes) {
  const post = async (path, body) => {
    let response;
    try {
      response = await fetch(path, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Client-Platform": "wb_web",
        },
        body: JSON.stringify(body),
      });
    } catch {
      return { networkError: true, status: 0, json: null };
    }

    let json = null;
    try {
      json = await response.json();
    } catch {
      json = null;
    }
    return { networkError: false, status: response.status, json };
  };

  const isSuccess = (result) => {
    if (result.networkError || result.status < 200 || result.status >= 300) {
      return false;
    }
    const body = result.json;
    if (!body || typeof body !== "object") {
      return false;
    }
    if (typeof body.error === "string" && body.error !== "") {
      return false;
    }
    return body.code === undefined || body.code === 0 || body.code === 200;
  };

  const summary = await post("/billing/meter/get-user-resource-summary", {});

  if (
    summary.status === 401 ||
    summary.status === 403 ||
    summary.json?.error === "invalid_token" ||
    summary.json?.error === "invalid_grant"
  ) {
    return {
      ok: false,
      code: "AUTH_REQUIRED",
      message:
        "WorkBuddy 返回 401（登录态无效）。请在该页面确认能看到「套餐与用量」，必要时退出后重新登录再试。",
    };
  }

  if (!isSuccess(summary)) {
    if (summary.networkError) {
      return {
        ok: false,
        code: "NETWORK_ERROR",
        message: "无法在当前页面内连接 WorkBuddy，请检查网络后刷新页面重试。",
      };
    }
    const detail =
      summary.json && typeof summary.json.msg === "string" && summary.json.msg
        ? `（${summary.json.msg.slice(0, 80)}）`
        : "";
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: `WorkBuddy 汇总接口返回异常（HTTP ${summary.status}）${detail}。`,
    };
  }

  const packages = Array.isArray(summary.json?.data?.Packages) ? summary.json.data.Packages : [];
  const codes = Array.from(
    new Set([
      ...packages
        .map((item) => (item && typeof item.PackageCode === "string" ? item.PackageCode.trim() : ""))
        .filter(Boolean),
      ...(Array.isArray(fallbackCodes) ? fallbackCodes : []),
    ]),
  );

  const packageBody = {
    PackageCodes: codes,
    Status: [0, 3],
    PageNumber: 1,
    PageSize: 100,
  };

  const [freeResult, paidResult] = await Promise.all([
    post("/billing/meter/get-user-resource-free-packages", packageBody),
    post("/billing/meter/get-user-resource-paid-packages", packageBody),
  ]);

  return {
    ok: true,
    payload: {
      summary: summary.json,
      freePackages: isSuccess(freeResult) ? freeResult.json : null,
      paidPackages: isSuccess(paidResult) ? paidResult.json : null,
    },
  };
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => {
    const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return map[character];
  });
}

function numberOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function formatNumber(value) {
  const number = numberOrNull(value);
  return number === null ? "—" : numberFormatter.format(number);
}

function parseTime(value) {
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

function formatDateTime(value) {
  const time = parseTime(value);
  return time === null ? "—" : dateFormatter.format(new Date(time));
}

function formatRelative(value) {
  const time = parseTime(value);
  if (time === null) {
    return "";
  }
  const diff = time - Date.now();
  if (diff <= 0) {
    return "已到期";
  }
  const days = Math.floor(diff / 86_400_000);
  if (days >= 1) {
    return `${days} 天后`;
  }
  const hours = Math.floor(diff / 3_600_000);
  if (hours >= 1) {
    return `${hours} 小时后`;
  }
  return `${Math.max(1, Math.ceil(diff / 60_000))} 分钟后`;
}

function normalizeServerUrl(value) {
  let result = String(value ?? "").trim() || DEFAULT_SERVER_URL;
  if (!/^https?:\/\//i.test(result)) {
    result = `http://${result}`;
  }
  return result.replace(/\/+$/, "");
}

function hasWorkbuddyTab() {
  return typeof workbuddyTab?.id === "number";
}

function updateButtons() {
  elements.syncButton.disabled = syncing || !hasWorkbuddyTab();
  elements.openWorkbuddy.disabled = syncing;
}

async function findWorkbuddyTab() {
  try {
    const [active] = await extensionApi.tabs.query({ active: true, currentWindow: true });
    if (active && typeof active.url === "string" && active.url.startsWith(WORKBUDDY_URL_PREFIX)) {
      return active;
    }
  } catch {
    // Fall through to the host-permission query below.
  }

  try {
    const tabs = await extensionApi.tabs.query({ url: "https://www.workbuddy.cn/*" });
    return tabs[0] ?? null;
  } catch {
    return null;
  }
}

async function refreshPageState() {
  workbuddyTab = await findWorkbuddyTab();

  if (hasWorkbuddyTab()) {
    elements.pageState.className = "notice notice-ok";
    elements.pageState.textContent = "已找到 WorkBuddy 页面，将直接在该页面内读取额度。";
    elements.openWorkbuddy.hidden = true;
  } else {
    elements.pageState.className = "notice notice-warn";
    elements.pageState.textContent =
      "没有找到可用的 WorkBuddy 页面。请先打开并登录 workbuddy.cn，保持该标签页为当前标签页，再点击扩展图标。";
    elements.openWorkbuddy.hidden = false;
  }

  updateButtons();
}

async function persistServerUrl() {
  currentServerUrl = normalizeServerUrl(elements.serverUrl.value);
  elements.serverUrl.value = currentServerUrl;
  await extensionApi.storage.local.set({ serverUrl: currentServerUrl });
}

function showProgress(text) {
  elements.result.hidden = false;
  elements.result.className = "result result-loading";
  elements.result.textContent = text;
}

function showError(title, message, hint) {
  elements.result.hidden = false;
  elements.result.className = "result result-error";
  elements.result.innerHTML = `
    <p class="result-title is-error">${escapeHtml(title)}</p>
    <p class="result-message">${escapeHtml(message)}</p>
    ${hint ? `<p class="result-message">${escapeHtml(hint)}</p>` : ""}
  `;
}

function showSuccess(snapshot, serverUrl) {
  const bucket = snapshot.bucket ?? {};
  const expiry = snapshot.expiry ?? {};
  const remaining = numberOrNull(bucket.remaining);
  const limit = numberOrNull(bucket.limit);
  const nextRemaining = numberOrNull(expiry.nextRemaining);
  const batchCount = numberOrNull(expiry.activeBatchCount) ?? 0;
  const warnings = Array.isArray(snapshot.warnings) ? snapshot.warnings : [];

  const limitNote =
    limit !== null
      ? `总额度 ${formatNumber(limit)}`
      : "接口未返回总额度，仅显示剩余";
  const expiryNote = expiry.nextExpiresAt
    ? `${formatDateTime(expiry.nextExpiresAt)} · ${formatRelative(expiry.nextExpiresAt)}`
    : "暂无即将到期的积分批次";

  elements.result.hidden = false;
  elements.result.className = "result result-success";
  elements.result.innerHTML = `
    <p class="result-title">已同步到 QuotaRadar</p>
    <p class="result-message">本机看板已更新，打开看板或刷新页面即可看到最新额度。</p>
    <div class="result-metrics">
      <div class="metric">
        <span class="metric-label">剩余积分</span>
        <span class="metric-value">${escapeHtml(formatNumber(remaining))}<small>积分</small></span>
        <span class="metric-note">${escapeHtml(limitNote)}</span>
      </div>
      <div class="metric">
        <span class="metric-label">最近到期</span>
        <span class="metric-value">${escapeHtml(formatNumber(nextRemaining))}<small>积分</small></span>
        <span class="metric-note">${escapeHtml(expiryNote)}</span>
      </div>
    </div>
    <p class="result-message">可用批次 ${escapeHtml(formatNumber(batchCount))} 个 · 数据时间 ${escapeHtml(formatDateTime(snapshot.fetchedAt))}</p>
    ${
      warnings.length > 0
        ? `<div class="result-warnings">${warnings
            .map((warning) => `<p>${escapeHtml(warning)}</p>`)
            .join("")}</div>`
        : ""
    }
    <div class="result-action">
      <button class="btn btn-secondary" type="button" id="open-dashboard">打开 QuotaRadar 看板</button>
    </div>
  `;

  elements.result.querySelector("#open-dashboard")?.addEventListener("click", () => {
    extensionApi.tabs.create({ url: serverUrl });
  });
}

async function sync() {
  if (syncing) {
    return;
  }

  if (!hasWorkbuddyTab()) {
    await refreshPageState();
    if (!hasWorkbuddyTab()) {
      showError(
        "未找到 WorkBuddy 页面",
        "请先打开并登录 WorkBuddy 个人中心，然后再点击同步。",
      );
      return;
    }
  }

  await persistServerUrl();

  syncing = true;
  updateButtons();
  elements.syncLabel.textContent = "同步中…";
  elements.syncButton.classList.add("is-loading");
  showProgress("正在你的浏览器中读取 WorkBuddy 额度…");

  try {
    let injection;
    try {
      injection = await extensionApi.scripting.executeScript({
        target: { tabId: workbuddyTab.id },
        world: "MAIN",
        func: collectWorkBuddyData,
        args: [Array.from(FALLBACK_PACKAGE_CODES)],
      });
    } catch {
      throw new Error(
        "无法在当前标签页执行取数。请切到已登录的 workbuddy.cn 页面，刷新后再点一次同步。",
      );
    }

    const data = injection?.[0]?.result;
    if (!data || typeof data !== "object") {
      throw new Error("WorkBuddy 页面没有返回数据，请刷新页面后重试。");
    }

    if (!data.ok) {
      if (data.code === "AUTH_REQUIRED") {
        showError(
          "WorkBuddy 登录态不可用",
          data.message || "请确认当前页面已登录 WorkBuddy。",
          "先在 WorkBuddy 页面确认能看到「套餐与用量」，必要时退出后重新登录。",
        );
      } else {
        showError("读取 WorkBuddy 额度失败", data.message || "请刷新 WorkBuddy 页面后重试。");
      }
      return;
    }

    showProgress("正在把额度结果发送到本机 QuotaRadar…");

    let response;
    try {
      response = await fetch(`${currentServerUrl}/api/ingest/workbuddy`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data.payload),
      });
    } catch {
      throw new Error(
        `无法连接本机 QuotaRadar（${currentServerUrl}）。请确认服务已启动并正在运行 npm run dev，且地址与浏览器访问看板的地址一致。`,
      );
    }

    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }

    if (!response.ok || !body || body.status !== "ok" || !body.snapshot) {
      const message =
        body?.error?.message ?? `QuotaRadar 返回异常（HTTP ${response.status}）。`;
      throw new Error(message);
    }

    showSuccess(body.snapshot, currentServerUrl);
    await extensionApi.storage.local.set({
      lastSyncAt: body.checkedAt || new Date().toISOString(),
    });
  } catch (error) {
    showError("同步失败", error instanceof Error ? error.message : "未知错误，请稍后重试。");
  } finally {
    syncing = false;
    updateButtons();
    elements.syncLabel.textContent = "同步到 QuotaRadar";
    elements.syncButton.classList.remove("is-loading");
  }
}

async function init() {
  const stored = await extensionApi.storage.local.get({ serverUrl: DEFAULT_SERVER_URL });
  currentServerUrl = normalizeServerUrl(stored.serverUrl);
  elements.serverUrl.value = currentServerUrl;

  elements.serverUrl.addEventListener("change", () => {
    void persistServerUrl();
  });

  elements.syncButton.addEventListener("click", () => {
    void sync();
  });

  elements.openWorkbuddy.addEventListener("click", () => {
    void extensionApi.tabs.create({ url: WORKBUDDY_PROFILE_URL });
    window.close();
  });

  await refreshPageState();
}

void init();

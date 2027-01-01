import {
  ICONS,
  escapeHtml,
  formatDateTime,
  setHtmlIfChanged,
} from "./utils.js";
import {
  renderBanner,
  renderBanners,
  renderButton,
  renderCredentialActions,
  renderCredentialForm,
  renderErrorPanel,
  renderLoading,
  renderStatePanel,
} from "./ui.js";
import {
  isBrowserInvalid,
  isBrowserWaiting,
  renderBrowserActionPanel,
  renderBrowserWaitingPanel,
} from "./browser-ui.js";

function actionPrefix(config) {
  return config.actionPrefix || config.id;
}

function prefixedAction(config, action) {
  if (typeof action !== "string") {
    return action;
  }
  const prefix = `${actionPrefix(config)}-`;
  return action.startsWith(prefix) ? action : `${prefix}${action}`;
}

function renderSetupActions(config, runtime, tone) {
  const rawActions = config.setup?.actions;
  const actions =
    typeof rawActions === "function" ? rawActions(tone, runtime) : rawActions || [];
  return actions
    .map((item) =>
      renderButton({
        label: typeof item.label === "function" ? item.label(runtime) : item.label,
        action: prefixedAction(config, item.action),
        variant: item.variant || "secondary",
        icon: item.icon || "",
        disabled:
          Boolean(item.disabled) ||
          (item.disableWhenBusy !== false && Boolean(runtime.state.action)),
      }),
    )
    .join("");
}

function renderSetupPanel(config, runtime, message, tone) {
  const setup = config.setup;
  const isAuth = tone === "auth";
  const state = runtime.state;
  const descriptionHtml = isAuth
    ? setup.authDescription(message || "")
    : setup.description(message || "");
  const iconClass = isAuth
    ? "state-icon state-icon--warm"
    : `state-icon ${config.meta.stateIconClass || ""}`.trim();
  const steps = typeof setup.steps === "function" ? setup.steps(runtime) : setup.steps || [];
  const noteHtml =
    typeof setup.noteHtml === "function" ? setup.noteHtml(runtime) : setup.noteHtml || "";
  let formHtml = "";
  if (config.credential) {
    formHtml = renderCredentialForm({
      ...config.credential,
      id: actionPrefix(config),
      platformLabel: config.labels.platformLabel,
      formError: state.formError,
      busy: Boolean(state.action),
    });
  }
  return renderStatePanel({
    ariaLabel: isAuth ? setup.authAriaLabel || setup.ariaLabel : setup.ariaLabel,
    icon: isAuth ? ICONS.shield : ICONS.key,
    iconClass,
    title: isAuth ? setup.authTitle : setup.title,
    descriptionHtml,
    steps,
    formHtml,
    noteHtml,
    actionsHtml: renderSetupActions(config, runtime, tone),
  });
}

function renderLoggedInWaitingPanel(config, runtime, message) {
  return renderStatePanel({
    ariaLabel: `${config.name} 已登录`,
    icon: ICONS.monitor,
    iconClass: `state-icon ${config.meta.stateIconClass || ""}`.trim(),
    title: `已登录 ${config.name}`,
    descriptionHtml: `${escapeHtml(message || "浏览器会话已登录，正在等待首次采集。")} 后台会自动采集最新数据，也可以点击下方「立即采集」手动获取。`,
    steps: [],
  });
}

function renderSecondaryPanel(config, runtime, includeCredentialBar = true) {
  const state = runtime.state;
  if (config.capabilities.browser && !state.browserUnavailable) {
    const panelHtml = renderBrowserActionPanel(config, state);
    if (panelHtml) {
      return panelHtml;
    }
  }
  if (!includeCredentialBar || !config.credential) {
    return "";
  }
  const description =
    typeof config.credential.barDescription === "function"
      ? config.credential.barDescription(runtime.getSnapshot())
      : config.credential.barDescription || config.labels.credentialBar;
  return renderCredentialActions({
    id: actionPrefix(config),
    description,
    busy: Boolean(state.action),
    label: "清除凭据",
  });
}

function renderPlatformDisabledPanel(config) {
  return renderStatePanel({
    ariaLabel: `${config.name} 已关闭`,
    className: "platform-disabled-panel",
    icon: ICONS.power,
    iconClass: "state-icon state-icon--off",
    title: `${config.name} 已关闭`,
    descriptionHtml: `该平台当前已关闭：前台不会再请求 ${escapeHtml(config.name)} 后端，后台也已暂停定时更新；<strong>已保存的凭据和浏览器登录态会保留</strong>，打开左侧平台列表中的开关即可恢复。`,
  });
}

export function renderPlatformView(runtime) {
  const root = document.getElementById(runtime.domId);
  if (!root) {
    return;
  }
  const config = runtime.config;
  const state = runtime.state;
  if (state.enabled === false) {
    setHtmlIfChanged(root, renderPlatformDisabledPanel(config));
    return;
  }
  const browserAvailable = config.capabilities.browser && !state.browserUnavailable;

  if (browserAvailable && isBrowserWaiting(state.status)) {
    setHtmlIfChanged(root, renderBrowserWaitingPanel(config, state));
    return;
  }

  const banners = [];
  let content = "";
  const envelope = state.envelope;
  const snapshot = runtime.getSnapshot();
  const status = state.status;
  const statusInvalid = browserAvailable && isBrowserInvalid(status);
  const statusLoggedIn = browserAvailable && status?.loggedIn === true;

  if (state.requestError && snapshot) {
    banners.push(
      renderBanner(
        "danger",
        `${config.name} 刷新失败`,
        `${state.requestError} 下面展示的是上次成功同步的数据。`,
      ),
    );
  }

  if (!envelope) {
    if (state.requestError) {
      banners.push(
        renderBanner("danger", "无法连接 QuotaRadar 服务", state.requestError),
      );
      content =
        renderErrorPanel({
          ariaLabel: `${config.name} 查询失败`,
          title: config.labels.errorTitle || `暂时无法获取 ${config.name} 额度`,
          message: state.requestError,
          actionLabel: config.labels.errorActionLabel || "重新检测",
          action: `${actionPrefix(config)}-refresh`,
        }) + renderSecondaryPanel(config, runtime, false);
    } else if (state.loading) {
      content = renderLoading(`正在加载 ${config.name} 额度`);
    } else {
      content = renderSetupPanel(config, runtime, "", "setup");
    }
  } else {
    const errorMessage = envelope.error?.message ?? "";

    if (envelope.status === "ok" && snapshot) {
      const stale = Boolean(envelope.stale);
      if (stale) {
        banners.push(
          renderBanner(
            "warning",
            `${config.name} 数据已过期`,
            `${statusLoggedIn ? "登录态正常，但" : ""}请点击右上角「刷新额度」重新采集；下面展示的是 ${formatDateTime(snapshot.fetchedAt)} 的数据。`,
          ),
        );
      }
      if (statusInvalid) {
        banners.push(
          renderBanner(
            "warning",
            `${config.name} 登录态需要更新`,
            `${status.error || status.lastError || "登录态已失效或过期。"} 请重新登录或粘贴新的凭据。`,
          ),
        );
      }
      content =
        config.renderCard(snapshot, stale, runtime) +
        renderSecondaryPanel(config, runtime, true);
    } else if (envelope.status === "not_configured") {
      if (statusLoggedIn) {
        content =
          renderLoggedInWaitingPanel(config, runtime, errorMessage) +
          renderSecondaryPanel(config, runtime, false);
      } else {
        const tone = statusInvalid ? "auth" : "setup";
        const message = statusInvalid
          ? status.error || status.lastError || errorMessage
          : errorMessage;
        content =
          renderSetupPanel(config, runtime, message, tone) +
          renderSecondaryPanel(config, runtime, false);
      }
    } else if (envelope.status === "auth_required") {
      content =
        renderSetupPanel(config, runtime, errorMessage, "auth") +
        renderSecondaryPanel(config, runtime, false);
    } else if (envelope.status === "error" && snapshot) {
      banners.push(
        renderBanner(
          "warning",
          `${config.name} 刷新失败，正在显示上次成功数据`,
          `${errorMessage || "请稍后重试。"} 数据时间为 ${formatDateTime(snapshot.fetchedAt)}。`,
        ),
      );
      if (statusInvalid) {
        banners.push(
          renderBanner(
            "warning",
            `${config.name} 登录态需要更新`,
            `${status.error || status.lastError || "登录态已失效或过期。"} 请重新登录或粘贴新的凭据。`,
          ),
        );
      }
      content =
        config.renderCard(snapshot, true, runtime) +
        renderSecondaryPanel(config, runtime, true);
    } else if (statusInvalid) {
      content =
        renderSetupPanel(
          config,
          runtime,
          errorMessage || status.error || status.lastError,
          "auth",
        ) + renderSecondaryPanel(config, runtime, false);
    } else {
      content =
        renderErrorPanel({
          ariaLabel: `${config.name} 查询失败`,
          title: config.labels.errorTitle || `暂时无法获取 ${config.name} 额度`,
          message: errorMessage,
          actionLabel: config.labels.errorActionLabel || "重新检测",
          action: `${actionPrefix(config)}-refresh`,
          disabled: Boolean(state.action),
        }) + renderSecondaryPanel(config, runtime, false);
    }
  }

  setHtmlIfChanged(root, `${renderBanners(banners)}${content}`);
}

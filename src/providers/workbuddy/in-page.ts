export interface InPageCollectSuccess {
  ok: true;
  payload: {
    summary: unknown;
    freePackages: unknown;
    paidPackages: unknown;
  };
}

export interface InPageCollectFailure {
  ok: false;
  code: "AUTH_REQUIRED" | "NETWORK_ERROR" | "UPSTREAM_ERROR";
  message: string;
}

export type InPageCollectResult = InPageCollectSuccess | InPageCollectFailure;

/**
 * This is injected into the WorkBuddy page as a *plain JavaScript string*
 * (via Playwright page.evaluate(string)).
 *
 * Do NOT turn it back into a normal TS function passed to page.evaluate:
 * tsx/esbuild injects a `__name(...)` helper around inner functions when
 * running in dev mode, and that helper does not exist inside the web page.
 * Keeping it as a string guarantees identical bytecode in dev and dist.
 *
 * It must stay fully self-contained: no imports, no outer closures, no
 * backticks/template literals. The browser attaches cookies to same-origin
 * relative fetches automatically; this code never reads cookie values.
 */
export const IN_PAGE_COLLECT_FUNCTION = String.raw`async function (fallbackCodes) {
  const post = async function (path, body) {
    let response;
    try {
      response = await fetch(path, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Client-Platform": "wb_web"
        },
        body: JSON.stringify(body)
      });
    } catch (error) {
      return { networkError: true, status: 0, json: null };
    }

    let json = null;
    try {
      json = await response.json();
    } catch (error) {
      json = null;
    }
    return { networkError: false, status: response.status, json: json };
  };

  const isSuccess = function (result) {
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
  const summaryJson = summary.json;

  if (
    summary.status === 401 ||
    summary.status === 403 ||
    (summaryJson && (summaryJson.error === "invalid_token" || summaryJson.error === "invalid_grant"))
  ) {
    return {
      ok: false,
      code: "AUTH_REQUIRED",
      message: "WorkBuddy 返回 401（登录态无效），请重新登录后再试。"
    };
  }

  if (!isSuccess(summary)) {
    if (summary.networkError) {
      return {
        ok: false,
        code: "NETWORK_ERROR",
        message: "无法在当前页面内连接 WorkBuddy，请检查网络后重试。"
      };
    }
    const suffix =
      summaryJson && typeof summaryJson.msg === "string" && summaryJson.msg
        ? "（" + summaryJson.msg.slice(0, 80) + "）"
        : "";
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: "WorkBuddy 汇总接口返回异常（HTTP " + summary.status + "）" + suffix + "。"
    };
  }

  const summaryData =
    summaryJson && typeof summaryJson === "object" && summaryJson.data && typeof summaryJson.data === "object"
      ? summaryJson.data
      : null;
  const packages = summaryData && Array.isArray(summaryData.Packages) ? summaryData.Packages : [];
  const rawCodes = [];
  for (const item of packages) {
    if (item && typeof item.PackageCode === "string" && item.PackageCode.trim() !== "") {
      rawCodes.push(item.PackageCode.trim());
    }
  }
  if (Array.isArray(fallbackCodes)) {
    for (const code of fallbackCodes) {
      if (typeof code === "string" && code.trim() !== "") {
        rawCodes.push(code.trim());
      }
    }
  }
  const codes = Array.from(new Set(rawCodes));

  const packageBody = {
    PackageCodes: codes,
    Status: [0, 3],
    PageNumber: 1,
    PageSize: 100
  };

  const results = await Promise.all([
    post("/billing/meter/get-user-resource-free-packages", packageBody),
    post("/billing/meter/get-user-resource-paid-packages", packageBody)
  ]);
  const freeResult = results[0];
  const paidResult = results[1];

  return {
    ok: true,
    payload: {
      summary: summary.json,
      freePackages: isSuccess(freeResult) ? freeResult.json : null,
      paidPackages: isSuccess(paidResult) ? paidResult.json : null
    }
  };
}`;

export function buildInPageCollectExpression(fallbackCodes: readonly string[]): string {
  return `(${IN_PAGE_COLLECT_FUNCTION})(${JSON.stringify(Array.from(fallbackCodes))})`;
}

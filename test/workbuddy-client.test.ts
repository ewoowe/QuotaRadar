import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import {
  WorkBuddyClient,
} from "../src/providers/workbuddy/client.js";
import {
  WORKBUDDY_BASE_URL,
  WORKBUDDY_ENDPOINTS,
  WORKBUDDY_FALLBACK_PACKAGE_CODES,
} from "../src/providers/workbuddy/constants.js";
import {
  createFreeAccounts,
  createPaidAccounts,
  createSummaryData,
  jsonResponse,
} from "./fixtures/workbuddy.js";

interface CapturedRequest {
  url: string;
  init: RequestInit;
}

function collectRequests(
  handler: (path: string) => Response | Promise<Response>,
): { requests: CapturedRequest[]; fetchImpl: typeof fetch } {
  const requests: CapturedRequest[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const requestInit = init ?? {};
    requests.push({ url, init: requestInit });
    return handler(new URL(url).pathname);
  }) as typeof fetch;

  return { requests, fetchImpl };
}

function headerValue(init: RequestInit, name: string): string | undefined {
  const headers = init.headers as Record<string, string> | undefined;
  return headers?.[name];
}

describe("WorkBuddyClient", () => {
  it("calls summary and package endpoints with the web session cookie", async () => {
    const { requests, fetchImpl } = collectRequests((path) => {
      if (path === WORKBUDDY_ENDPOINTS.summary) {
        return jsonResponse({ code: 0, data: createSummaryData() });
      }
      if (path === WORKBUDDY_ENDPOINTS.freePackages) {
        return jsonResponse({ code: 0, data: { Accounts: createFreeAccounts() } });
      }
      if (path === WORKBUDDY_ENDPOINTS.paidPackages) {
        return jsonResponse({ code: 0, data: { Accounts: createPaidAccounts() } });
      }
      throw new Error(`unexpected path: ${path}`);
    });

    const client = new WorkBuddyClient({ fetchImpl, timeoutMs: 2_000 });
    const snapshot = await client.fetchQuota("session=test-session; session_2=second");

    expect(requests).toHaveLength(3);
    expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
      WORKBUDDY_ENDPOINTS.summary,
      WORKBUDDY_ENDPOINTS.freePackages,
      WORKBUDDY_ENDPOINTS.paidPackages,
    ]);

    for (const request of requests) {
      expect(request.url.startsWith(WORKBUDDY_BASE_URL)).toBe(true);
      expect(request.init.method).toBe("POST");
      expect(request.init.redirect).toBe("error");
      expect(headerValue(request.init, "Cookie")).toBe(
        "session=test-session; session_2=second",
      );
      expect(headerValue(request.init, "Origin")).toBe(WORKBUDDY_BASE_URL);
      expect(headerValue(request.init, "Referer")).toBe(
        `${WORKBUDDY_BASE_URL}/profile/plans-usage`,
      );
    }

    expect(JSON.parse(String(requests[0]?.init.body))).toEqual({});

    const packageBody = JSON.parse(String(requests[1]?.init.body)) as {
      PackageCodes: string[];
      Status: number[];
      PageNumber: number;
      PageSize: number;
    };
    expect(packageBody.Status).toEqual([0, 3]);
    expect(packageBody.PageNumber).toBe(1);
    expect(packageBody.PageSize).toBe(100);
    expect(packageBody.PackageCodes).toEqual(
      expect.arrayContaining([
        "TCACA_code_050_6t7VYZvW4S",
        "TCACA_code_052_HmVLg9MxG1",
        ...WORKBUDDY_FALLBACK_PACKAGE_CODES,
      ]),
    );
    expect(JSON.parse(String(requests[2]?.init.body))).toEqual(packageBody);

    expect(snapshot.bucket).toMatchObject({
      limit: 4500,
      remaining: 2860,
      used: 1640,
      confidence: "exact",
    });
    expect(snapshot.expiry.activeBatchCount).toBe(3);
    expect(snapshot.expiry.nextLabel).toBe("每日签到");
    expect(snapshot.warnings).toEqual([]);
  });

  it("rejects analytics-only cookies before making any upstream request", async () => {
    const fetchImpl = vi.fn();
    const client = new WorkBuddyClient({ fetchImpl: fetchImpl as unknown as typeof fetch });

    const error = await client
      .fetchQuota("qcloud_from=abc; tgw_l7_route=abc; i18next=zh; sensorsdata2015jssdkcross=x")
      .catch((reason) => reason);

    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ code: "AUTH_REQUIRED", retryable: false });
    expect(error.message).toContain("session");
    expect(error.message).toContain("session_2");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("maps an HTTP 401 response to AUTH_REQUIRED without calling package endpoints", async () => {
    const { requests, fetchImpl } = collectRequests(() =>
      jsonResponse(
        {
          error: "invalid_token",
          error_description: "session expired or invalid",
          data: { msg: "登录态已失效，请重新登录" },
        },
        401,
      ),
    );

    const client = new WorkBuddyClient({ fetchImpl });
    const error = await client.fetchQuota("session=expired").catch((reason) => reason);

    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ code: "AUTH_REQUIRED", httpStatus: 401 });
    expect(requests).toHaveLength(1);
  });

  it("maps a 200 response carrying invalid_token to AUTH_REQUIRED", async () => {
    const { fetchImpl } = collectRequests(() =>
      jsonResponse({ error: "invalid_token" }),
    );
    const client = new WorkBuddyClient({ fetchImpl });

    await expect(client.fetchQuota("session=expired")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
    });
  });

  it("keeps summary totals when the free package endpoint fails", async () => {
    const { fetchImpl } = collectRequests((path) => {
      if (path === WORKBUDDY_ENDPOINTS.summary) {
        return jsonResponse({ code: 0, data: createSummaryData() });
      }
      if (path === WORKBUDDY_ENDPOINTS.freePackages) {
        return jsonResponse({ code: 50_001, msg: "free endpoint unavailable" });
      }
      return jsonResponse({ code: 0, data: { Accounts: createPaidAccounts() } });
    });

    const client = new WorkBuddyClient({ fetchImpl });
    const snapshot = await client.fetchQuota("session=test-session");

    expect(snapshot.bucket).toMatchObject({
      limit: 4500,
      remaining: 2860,
      confidence: "exact",
    });
    expect(snapshot.warnings).toEqual([
      "免费积分批次接口暂不可用，到期明细可能不完整。",
    ]);
    expect(snapshot.breakdown.free).toBeNull();
    expect(snapshot.breakdown.paid).toMatchObject({ remaining: 280 });
  });

  it("reports business errors without leaking the cookie", async () => {
    const { fetchImpl } = collectRequests(() =>
      jsonResponse({ code: 40_301, msg: "invalid request" }),
    );
    const client = new WorkBuddyClient({ fetchImpl });

    const error = await client.fetchQuota("session=super-secret").catch((reason) => reason);

    expect(error).toMatchObject({ code: "UPSTREAM_BUSINESS_ERROR" });
    expect(error.message).toContain("40301");
    expect(error.message).not.toContain("super-secret");
  });

  it("distinguishes invalid responses, upstream HTTP errors and network failures", async () => {
    const invalidClient = new WorkBuddyClient({
      fetchImpl: (async () => new Response("<html>not json</html>", { status: 200 })) as typeof fetch,
    });
    await expect(invalidClient.fetchQuota("session=x")).rejects.toMatchObject({
      code: "UPSTREAM_INVALID_RESPONSE",
    });

    const httpErrorClient = new WorkBuddyClient({
      fetchImpl: (async () => new Response("upstream down", { status: 502 })) as typeof fetch,
    });
    await expect(httpErrorClient.fetchQuota("session=x")).rejects.toMatchObject({
      code: "UPSTREAM_HTTP_ERROR",
      httpStatus: 502,
    });

    const networkClient = new WorkBuddyClient({
      fetchImpl: (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch,
    });
    await expect(networkClient.fetchQuota("session=x")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
  });
});

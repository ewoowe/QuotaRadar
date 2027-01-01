import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import { AntDigitalClient } from "../src/providers/antdigital/client.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const USER_INFO = {
  userId: "u1",
  tenantId: "tenant 1/2",
  name: "测试用户",
};
const OVERVIEW = {
  totalCredit: 328750,
  totalRemainingCredit: 73200,
  totalConsumedCredit: 243150,
  monthlyConsumedCredit: 61420,
  activePackages: [
    {
      packageCode: "coding_plan_free_20",
      packageDisplayName: "免费体验套餐",
      remainingCredit: 33200,
      totalCredit: 78125,
      expireDays: 42,
    },
  ],
  nearestExpireDays: 14,
  nearestExpirePackageName: "入门套餐",
};
const PACKAGES = {
  packages: [
    {
      instanceUniqueId: "pkg-1",
      packageCode: "coding_plan_free_20",
      packageDisplayName: "免费体验套餐",
      status: "ACTIVE",
      sourceType: "FREE_TRIAL",
      totalCredit: 328750,
      remainingCredit: 73200,
      usedCredit: 65550,
    },
  ],
};

function makeFetch(
  options: {
    userInfo?: Response | (() => Response);
    overview?: Response | (() => Response);
    packages?: Response | (() => Response);
  } = {},
) {
  return vi.fn(async (url: string | URL, init?: RequestInit) => {
    const text = String(url);
    if (text.includes("/onexapi/common/spi/userInfo")) {
      return typeof options.userInfo === "function"
        ? options.userInfo()
        : options.userInfo ??
            jsonResponse({ success: true, code: "OK", message: "ok", data: USER_INFO });
    }
    if (text.includes("/credit/plan/overview")) {
      return typeof options.overview === "function"
        ? options.overview()
        : options.overview ??
            jsonResponse({ success: true, code: "OK", message: "ok", data: OVERVIEW });
    }
    if (text.includes("/credit/plan/packages")) {
      return typeof options.packages === "function"
        ? options.packages()
        : options.packages ?? jsonResponse({ success: true, data: PACKAGES });
    }
    void init;
    return jsonResponse({ success: false, message: "not found" }, 404);
  });
}

describe("AntDigitalClient", () => {
  it("fetches user info, credit overview and packages with the saved cookie", async () => {
    const fetchImpl = makeFetch();
    const client = new AntDigitalClient({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const raw = await client.fetchQuota("session=abc; alid=1");
    expect(raw).toMatchObject({
      userInfo: USER_INFO,
      overview: OVERVIEW,
      packages: PACKAGES,
      packagesError: null,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    const calls = fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>;
    const [userUrl, userInit] = calls[0]!;
    expect(userUrl).toBe("https://maas.antdigital.com/onexapi/common/spi/userInfo");
    expect(userInit.method).toBe("GET");
    expect(userInit.redirect).toBe("manual");
    const headers = userInit.headers as Record<string, string>;
    expect(headers.Cookie).toBe("session=abc; alid=1");
    expect(headers.Referer).toBe("https://maas.antdigital.com/console/token-plan-agent");
    expect(headers.Accept).toBe("application/json, text/plain, */*");

    const urls = calls.map(([url]) => url);
    expect(urls[1]).toBe(
      "https://maas.antdigital.com/api/v1/tenants/tenant%201%2F2/credit/plan/overview",
    );
    expect(urls[2]).toBe(
      "https://maas.antdigital.com/api/v1/tenants/tenant%201%2F2/credit/plan/packages",
    );
  });

  it("falls back to userId when tenantId is absent", async () => {
    const fetchImpl = makeFetch({
      userInfo: jsonResponse({
        success: true,
        data: { id: "mock-user-1", name: "Mock User" },
      }),
    });
    const client = new AntDigitalClient({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await client.fetchQuota("session=ok");
    const calls = fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(calls[1]?.[0]).toContain("/api/v1/tenants/mock-user-1/credit/plan/overview");
  });

  it("maps 401/403, login redirects and login HTML to AUTH_REQUIRED", async () => {
    const forbidden = new AntDigitalClient({
      fetchImpl: makeFetch({
        userInfo: jsonResponse(
          {
            success: false,
            errorCode: "10002",
            errorDetail: "[AntCloudIamClientImpl] verifyUserSession failed",
          },
          403,
        ),
      }) as unknown as typeof fetch,
    });
    await expect(forbidden.fetchQuota("session=old")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      retryable: false,
    });

    const redirect = new AntDigitalClient({
      fetchImpl: (async () =>
        new Response(null, {
          status: 302,
          headers: {
            location: "https://cloudauth.cloud.alipay.com/?goto=https%3A%2F%2Fmaas.antdigital.com",
          },
        })) as typeof fetch,
    });
    await expect(redirect.fetchQuota("session=old")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
    });

    const htmlLogin = new AntDigitalClient({
      fetchImpl: (async () =>
        new Response("<!doctype html><title>数字科技统一登录</title>", {
          status: 200,
          headers: { "content-type": "text/html" },
        })) as typeof fetch,
    });
    await expect(htmlLogin.fetchQuota("session=old")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
    });

    const businessAuth = new AntDigitalClient({
      fetchImpl: makeFetch({
        overview: jsonResponse({
          success: false,
          errorCode: "10002",
          message: "verifyUserSession failed",
        }),
      }) as unknown as typeof fetch,
    });
    await expect(businessAuth.fetchQuota("session=old")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
    });
  });

  it("maps business errors, invalid responses and network failures", async () => {
    const business = new AntDigitalClient({
      fetchImpl: makeFetch({
        overview: jsonResponse({ success: false, message: "服务繁忙" }),
      }) as unknown as typeof fetch,
    });
    await expect(business.fetchQuota("session=ok")).rejects.toMatchObject({
      code: "UPSTREAM_BUSINESS_ERROR",
    });

    const invalidUser = new AntDigitalClient({
      fetchImpl: makeFetch({
        userInfo: jsonResponse({ success: true, data: {} }),
      }) as unknown as typeof fetch,
    });
    await expect(invalidUser.fetchQuota("session=ok")).rejects.toMatchObject({
      code: "UPSTREAM_INVALID_RESPONSE",
    });

    const network = new AntDigitalClient({
      fetchImpl: (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch,
    });
    await expect(network.fetchQuota("session=ok")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });

    const empty = new AntDigitalClient({
      fetchImpl: (async () => {
        throw new Error("should not be called");
      }) as typeof fetch,
    });
    await expect(empty.fetchQuota("   ")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
    });
  });

  it("keeps overview data and records a warning when packages fail", async () => {
    const fetchImpl = makeFetch({
      packages: jsonResponse({ success: false, message: "packages down" }, 503),
    });
    const client = new AntDigitalClient({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const raw = await client.fetchQuota("session=ok");
    expect(raw.overview).toEqual(OVERVIEW);
    expect(raw.packages).toBeNull();
    expect(raw.packagesError).toContain("503");
    expect(raw.packagesError).toContain("packages down");
  });

  it("returns auth required when packages discovers an expired session", async () => {
    const fetchImpl = makeFetch({
      packages: jsonResponse({ success: false, errorCode: "10002" }, 403),
    });
    const client = new AntDigitalClient({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const error = await client.fetchQuota("session=ok").catch((reason) => reason);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ code: "AUTH_REQUIRED" });
  });
});

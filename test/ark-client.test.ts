import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import { ArkClient } from "../src/providers/ark/client.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const COOKIE = "csrfToken=csrf-123; sessionid=session-abc; account_id=210000001";

function okPayload(items: unknown[], totalCount = items.length) {
  return {
    ResponseMetadata: {
      RequestId: "req-1",
      Action: "ListModelActivations",
      Version: "2024-01-01",
    },
    Result: { Items: items, TotalCount: totalCount },
  };
}

describe("ArkClient", () => {
  it("posts ListModelActivations with Cookie and X-Csrf-Token", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        okPayload([
          {
            FoundationModelName: "doubao-seed-2.0",
            DisplayName: "豆包 Seed 2.0",
            State: "Available",
          },
        ]),
      ),
    );
    const client = new ArkClient({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const raw = await client.fetchQuota(COOKIE);
    expect(raw.items).toHaveLength(1);
    expect(raw.totalCount).toBe(1);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "https://console.volcengine.com/api/top/ark/cn-beijing/2024-01-01/ListModelActivations",
    );
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("manual");
    const headers = init.headers as Record<string, string>;
    expect(headers.Cookie).toBe(COOKIE);
    expect(headers["X-Csrf-Token"]).toBe("csrf-123");
    expect(headers.Referer).toContain("console.volcengine.com/ark/region:cn-beijing/openManagement");
    expect(headers.Origin).toBe("https://console.volcengine.com");
    expect(JSON.parse(String(init.body))).toMatchObject({
      PageNumber: 1,
      PageSize: 100,
      WithFreeUsage: true,
      WithPrice: false,
      SortBy: "VendorName",
      SortOrder: "Asc",
    });
  });

  it("paginates until all reported models are collected", async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      FoundationModelName: `model-${index + 1}`,
    }));
    const secondPage = [{ FoundationModelName: "model-101" }];
    const fetchImpl = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (body.PageNumber === 1) {
        return jsonResponse(okPayload(firstPage, 101));
      }
      return jsonResponse(okPayload(secondPage, 101));
    });
    const client = new ArkClient({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const raw = await client.fetchQuota(COOKIE);
    expect(raw.items).toHaveLength(101);
    expect(raw.totalCount).toBe(101);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("requires Cookie and csrfToken without issuing a request", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("should not be called");
    });
    const client = new ArkClient({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await expect(client.fetchQuota("   ")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
    });
    await expect(
      client.fetchQuota("sessionid=session-abc; account_id=1"),
    ).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      message: expect.stringContaining("csrfToken"),
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("maps NotLogin, InvalidCSRFToken, 401/403, redirects and login HTML to AUTH_REQUIRED", async () => {
    const notLogin = new ArkClient({
      fetchImpl: (async () =>
        jsonResponse(
          {
            ResponseMetadata: {
              Error: { Code: "NotLogin", Message: "Not logged in" },
            },
          },
          401,
        )) as typeof fetch,
    });
    await expect(notLogin.fetchQuota(COOKIE)).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      retryable: false,
    });

    const invalidCsrf = new ArkClient({
      fetchImpl: (async () =>
        jsonResponse({
          ResponseMetadata: {
            Error: { Code: "InvalidCSRFToken", Message: "Invalid CSRF token." },
          },
        })) as typeof fetch,
    });
    await expect(invalidCsrf.fetchQuota(COOKIE)).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
    });

    const forbidden = new ArkClient({
      fetchImpl: (async () =>
        jsonResponse({ ResponseMetadata: { Error: { Code: "AccessDenied" } } }, 403)) as typeof fetch,
    });
    await expect(forbidden.fetchQuota(COOKIE)).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
    });

    const redirect = new ArkClient({
      fetchImpl: (async () =>
        new Response(null, {
          status: 302,
          headers: {
            location:
              "https://signin.volcengine.com/auth/login/oauth/Douyin/?redirect_uri=https%3A%2F%2Fconsole.volcengine.com%2Fark",
          },
        })) as typeof fetch,
    });
    await expect(redirect.fetchQuota(COOKIE)).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
    });

    const htmlLogin = new ArkClient({
      fetchImpl: (async () =>
        new Response("<!doctype html><html><title>火山引擎登录</title></html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        })) as typeof fetch,
    });
    await expect(htmlLogin.fetchQuota(COOKIE)).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
    });
  });

  it("maps business errors, HTTP failures, invalid responses and network failures", async () => {
    const business = new ArkClient({
      fetchImpl: (async () =>
        jsonResponse({
          ResponseMetadata: {
            Error: { Code: "InvalidParameter", Message: "PageSize is invalid" },
          },
        })) as typeof fetch,
    });
    await expect(business.fetchQuota(COOKIE)).rejects.toMatchObject({
      code: "UPSTREAM_BUSINESS_ERROR",
      message: expect.stringContaining("InvalidParameter"),
    });

    const server = new ArkClient({
      fetchImpl: (async () => new Response("upstream error", { status: 502 })) as typeof fetch,
    });
    await expect(server.fetchQuota(COOKIE)).rejects.toMatchObject({
      code: "UPSTREAM_HTTP_ERROR",
      httpStatus: 502,
    });

    const invalid = new ArkClient({
      fetchImpl: (async () => jsonResponse({ Result: {} })) as typeof fetch,
    });
    await expect(invalid.fetchQuota(COOKIE)).rejects.toMatchObject({
      code: "UPSTREAM_INVALID_RESPONSE",
    });

    const network = new ArkClient({
      fetchImpl: (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch,
    });
    await expect(network.fetchQuota(COOKIE)).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
  });

  it("returns auth required as a ProviderError", async () => {
    const client = new ArkClient({
      fetchImpl: (async () =>
        jsonResponse({ ResponseMetadata: { Error: { Code: "NotLogin" } } }, 401)) as typeof fetch,
    });
    const error = await client.fetchQuota(COOKIE).catch((reason) => reason);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ code: "AUTH_REQUIRED" });
  });
});

import { describe, expect, it, vi } from "vitest";
import { QoderDirectClient } from "../src/providers/qoder/client.js";
import {
  QoderCookieSource,
  hasQoderCookie,
  looksLikeSetCookieHeader,
  parseQoderCookies,
  qoderCsrfToken,
} from "../src/providers/qoder/cookie.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const VALID_USAGE = {
  total_quota: {
    quota_summary: { limit_value: 2000, used_value: 400, remaining_value: 1600, unit: "credits" },
  },
};

describe("qoder cookie helpers", () => {
  it("parses a pasted Cookie header into qoder.com.cn cookies", () => {
    const pairs = parseQoderCookies("Cookie: acw_tc=abc; qoder_csrf_token=tok; empty=; novalue");
    expect(pairs).toEqual([
      { name: "acw_tc", value: "abc", domain: ".qoder.com.cn", path: "/" },
      { name: "qoder_csrf_token", value: "tok", domain: ".qoder.com.cn", path: "/" },
    ]);
    expect(hasQoderCookie("acw_tc=abc")).toBe(true);
    expect(hasQoderCookie("expires=Wed, 01 Jan 2031 00:00:00 GMT")).toBe(false);
    expect(looksLikeSetCookieHeader("a=1; expires=Wed, 01 Jan 2031 00:00:00 GMT")).toBe(true);
    expect(qoderCsrfToken("acw_tc=abc; qoder_csrf_token=tok")).toBe("tok");
    expect(qoderCsrfToken("acw_tc=abc")).toBeNull();
  });

  it("re-reads the cookie file and prefers an environment cookie", async () => {
    const source = new QoderCookieSource({
      file: "/tmp/quota-radar-test-qoder.cookie",
      cookie: "env=1",
    });
    expect(await source.getCookie()).toContain("env=1");
    expect(source.describe()).toBe("environment:QODER_COOKIE");

    const fileSource = new QoderCookieSource({
      file: "/tmp/quota-radar-test-qoder.cookie",
    });
    expect(await fileSource.getCookie()).toBeNull();
    expect(fileSource.describe()).toBe("file:/tmp/quota-radar-test-qoder.cookie");
  });
});

describe("QoderDirectClient", () => {
  it("fetches usage and userplan directly with the saved Cookie and CSRF token", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      if (String(url).includes("big_model_credits")) {
        return jsonResponse(VALID_USAGE);
      }
      return jsonResponse({ plan_tier: "pro", next_refresh_date: 1_800_000_000_000 });
    });
    const client = new QoderDirectClient({
      getCookie: async () => "acw_tc=abc; qoder_csrf_token=tok",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const envelope = await client.fetchSnapshot();
    expect(envelope.status).toBe("ok");
    expect(envelope.snapshot).toMatchObject({
      provider: "qoder",
      planName: "Pro",
      bucket: { limit: 2000, used: 400, remaining: 1600, source: "web_session" },
    });

    expect(calls).toHaveLength(2);
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers.Cookie).toBe("acw_tc=abc; qoder_csrf_token=tok");
    expect(headers["X-CSRF-TOKEN"]).toBe("tok");
    expect(headers["x-requested-with"]).toBe("XMLHttpRequest");
  });

  it("returns not_configured without calling Qoder when no Cookie exists", async () => {
    const fetchImpl = vi.fn();
    const client = new QoderDirectClient({
      getCookie: async () => null,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const envelope = await client.fetchSnapshot();
    expect(envelope.status).toBe("not_configured");
    expect(envelope.error?.code).toBe("QODER_NOT_CONFIGURED");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("maps an expired Cookie to auth_required", async () => {
    const client = new QoderDirectClient({
      getCookie: async () => "acw_tc=old",
      fetchImpl: (async () =>
        jsonResponse({ errorCode: "Unauthorized", errorMessage: "User not authenticated" }, 401)) as typeof fetch,
    });
    const envelope = await client.fetchSnapshot();
    expect(envelope.status).toBe("auth_required");
    expect(envelope.error?.code).toBe("QODER_AUTH_REQUIRED");
  });

  it("keeps usage data and records a warning when the userplan call fails", async () => {
    const client = new QoderDirectClient({
      getCookie: async () => "acw_tc=abc",
      fetchImpl: (async (url: string | URL) => {
        if (String(url).includes("big_model_credits")) {
          return jsonResponse(VALID_USAGE);
        }
        return jsonResponse({ errorMessage: "plan down" }, 500);
      }) as typeof fetch,
    });
    const envelope = await client.fetchSnapshot();
    expect(envelope.status).toBe("ok");
    expect(envelope.snapshot?.provider).toBe("qoder");
    expect(envelope.snapshot?.planName).toBeNull();
    expect(envelope.snapshot?.warnings.length).toBeGreaterThan(0);
  });
});

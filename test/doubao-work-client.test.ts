import { describe, expect, it, vi } from "vitest";
import { DoubaoWorkDirectClient } from "../src/providers/doubao-work/client.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const VALID_OVERVIEW = {
  code: 0,
  msg: "",
  data: {
    current_subscription: {
      display: { product_name: "个人订阅", short_name: "免费体验" },
      end_time: 1_800_000_000_000,
      start_time: 1_799_000_000_000,
      is_gift: true,
    },
    quota_balance_overview: {
      total_remaining_amount: "800",
      summaries: [
        { category: 1, remaining_amount: "565", title: "套餐" },
        { category: 3, remaining_amount: "235", title: "赠送" },
      ],
    },
    package_entitlement_groups: [
      {
        entitlements: [
          {
            display: { title: "豆包工作体验套餐" },
            total_amount: "1000",
            used_amount: "200",
          },
        ],
      },
    ],
  },
};

describe("DoubaoWorkDirectClient", () => {
  it("fetches the overview endpoint directly with the saved Cookie", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(VALID_OVERVIEW));
    const client = new DoubaoWorkDirectClient({
      getCookie: async () => "sessionid=test-session; sid_tt=test-tt",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const envelope = await client.fetchSnapshot();
    expect(envelope.status).toBe("ok");
    expect(envelope.snapshot).toMatchObject({
      provider: "doubao-work",
      planName: "免费体验",
      bucket: { limit: 1000, used: 200, remaining: 800, source: "web_session" },
    });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/alice/commerce/sale/subscription/overview/");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Cookie).toBe("sessionid=test-session; sid_tt=test-tt");
  });

  it("returns not_configured when no Cookie is available", async () => {
    const fetchImpl = vi.fn();
    const client = new DoubaoWorkDirectClient({
      getCookie: async () => null,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const envelope = await client.fetchSnapshot();
    expect(envelope.status).toBe("not_configured");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("maps expired Cookie to auth_required", async () => {
    const client = new DoubaoWorkDirectClient({
      getCookie: async () => "sessionid=old",
      fetchImpl: (async () =>
        jsonResponse({ data: null, code: 710012001, msg: "登录已过期，请重新登录" })) as typeof fetch,
    });
    const envelope = await client.fetchSnapshot();
    expect(envelope.status).toBe("auth_required");
    expect(envelope.error?.code).toBe("DOUBAO_WORK_AUTH_REQUIRED");
  });

  it("reports upstream errors", async () => {
    const client = new DoubaoWorkDirectClient({
      getCookie: async () => "sessionid=x",
      fetchImpl: (async () =>
        jsonResponse({ data: null, code: 5000, msg: "服务繁忙" }, 200)) as typeof fetch,
    });
    const envelope = await client.fetchSnapshot();
    expect(envelope.status).toBe("error");
    expect(envelope.error?.code).toBe("DOUBAO_WORK_UPSTREAM_ERROR");
    expect(envelope.error?.message).toContain("服务繁忙");
  });
});

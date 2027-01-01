import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import { QiniuClient } from "../src/providers/qiniu/client.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const PACK_ONE = {
  unique_key: "pack-1",
  respack_name: "标准存储资源包",
  quantity: 1,
  total_amount: "100",
  used_amount: "40",
  respack_unit: "GB",
  status: "RESPACK_STATUS_IN_USE",
  expiration_start: 1767225600,
  expiration_end: 1768435200,
  policy: "CARRY_OVER_POLICY_BIND_TO_END",
  item_name: "标准存储",
  item_code: "storage_standard",
  zone_name: "华东-浙江",
  available_time: "全天",
  order_hash: "order-1",
};
const PACK_TWO = {
  unique_key: "pack-2",
  respack_name: "CDN 流量包",
  total_amount: 10,
  used_amount: 2,
  respack_unit: "GB",
  status: "RESPACK_STATUS_UNUSED",
  item_name: "CDN 流量",
};
const MONTH_ITEM = {
  unique_key: "month-1",
  item_name: "标准存储",
  zone_name: "华东-浙江",
  available_time: "全天",
  respack_unit: "GB",
  total_surplus: 110,
  month_used: 40,
  month_remain: 110,
};

function makeFetch() {
  return vi.fn(async (url: string | URL, init?: RequestInit) => {
    const text = String(url);
    if (text.endsWith("/respack/list") && init?.method === "POST") {
      const body = JSON.parse(String(init.body ?? "{}")) as { page?: number };
      if (body.page === 1) {
        return jsonResponse({
          code: 200,
          message: "ok",
          data: { records: [PACK_ONE], total: 2, page: 1, page_size: 100 },
        });
      }
      return jsonResponse({
        code: 200,
        message: "ok",
        data: { records: [PACK_TWO], total: 2, page: 2, page_size: 100 },
      });
    }
    if (text.includes("/respack/month-overview")) {
      return jsonResponse({
        code: 200,
        message: "ok",
        data: { records: [MONTH_ITEM], total: 1 },
      });
    }
    return jsonResponse({ code: 404, message: "not found" }, 404);
  });
}

describe("QiniuClient", () => {
  it("paginates respack list and fetches month overview with the saved cookie", async () => {
    const fetchImpl = makeFetch();
    const client = new QiniuClient({ fetchImpl: fetchImpl as unknown as typeof fetch });

    const raw = await client.fetchQuota("session=abc; qiniu_token=1");
    expect(raw).toMatchObject({
      respackList: {
        records: [PACK_ONE, PACK_TWO],
        total: 2,
        loaded: 2,
      },
      monthOverview: {
        records: [MONTH_ITEM],
        total: 1,
        loaded: 1,
      },
      monthOverviewError: null,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    const calls = fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>;
    const [listUrl, listInit] = calls[0]!;
    expect(listUrl).toBe(
      "https://portal.qiniu.com/api/proxy/finance/janus/api/proxy/respack/v1/respack/list",
    );
    expect(listInit.method).toBe("POST");
    expect(listInit.redirect).toBe("manual");
    const headers = listInit.headers as Record<string, string>;
    expect(headers.Cookie).toBe("session=abc; qiniu_token=1");
    expect(headers.Referer).toBe("https://portal.qiniu.com/financial/orders/respack-mgr/all");
    expect(headers.Accept).toBe("application/json, text/plain, */*");
    expect(JSON.parse(String(listInit.body))).toMatchObject({
      item_code: "",
      available_time: "",
      available_zone: "",
      status: [],
      order_hash: "",
      page: 1,
      page_size: 100,
    });

    const secondBody = JSON.parse(String(calls[1]?.[1].body)) as { page: number };
    expect(secondBody.page).toBe(2);
    const monthUrl = calls[2]?.[0] ?? "";
    expect(monthUrl).toContain("/respack/month-overview?page=1&page_size=100");
    expect(calls[2]?.[1].method).toBe("GET");
  });

  it("does not fail the whole snapshot when month overview errors", async () => {
    const fetchImpl = vi.fn(async (url: string | URL) => {
      if (String(url).endsWith("/respack/list")) {
        return jsonResponse({ code: 200, data: { records: [PACK_ONE], total: 1 } });
      }
      return jsonResponse({ code: 500, message: "overview unavailable" }, 503);
    });
    const client = new QiniuClient({ fetchImpl: fetchImpl as unknown as typeof fetch });
    const raw = await client.fetchQuota("session=ok");
    expect(raw.respackList).toMatchObject({ records: [PACK_ONE], total: 1 });
    expect(raw.monthOverview).toBeNull();
    expect(raw.monthOverviewError).toContain("HTTP 503");
  });

  it("maps HTTP 401/403, body code 401 and SSO redirects to AUTH_REQUIRED", async () => {
    const cases: Array<() => Promise<Response>> = [
      async () =>
        jsonResponse({ code: 401, portalProxyCode: 401, message: "unauthorized" }, 401),
      async () => jsonResponse({ code: 401, message: "unauthorized" }, 200),
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://sso.qiniu.com/?client_id=abc" },
        }),
      async () =>
        new Response("<!doctype html><title>七牛云登录</title>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
    ];
    for (const respond of cases) {
      const client = new QiniuClient({
        fetchImpl: (async () => respond()) as unknown as typeof fetch,
      });
      await expect(client.fetchQuota("session=old")).rejects.toMatchObject({
        code: "AUTH_REQUIRED",
        retryable: false,
      });
    }
  });

  it("maps business errors and network errors", async () => {
    const business = new QiniuClient({
      fetchImpl: (async () =>
        jsonResponse({ code: 500100, message: "finance service busy" }, 200)) as unknown as typeof fetch,
    });
    await expect(business.fetchQuota("session=ok")).rejects.toMatchObject({
      code: "UPSTREAM_BUSINESS_ERROR",
    });

    const network = new QiniuClient({
      fetchImpl: (async () => {
        throw new TypeError("fetch failed");
      }) as unknown as typeof fetch,
    });
    await expect(network.fetchQuota("session=ok")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });

    const empty = new QiniuClient({ fetchImpl: makeFetch() as unknown as typeof fetch });
    await expect(empty.fetchQuota("   ")).rejects.toBeInstanceOf(ProviderError);
  });

  it("aborts requests that exceed the timeout", async () => {
    const client = new QiniuClient({
      timeoutMs: 10,
      fetchImpl: ((_url: string | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        })) as unknown as typeof fetch,
    });
    await expect(client.fetchQuota("session=slow")).rejects.toMatchObject({
      code: "TIMEOUT",
    });
  });
});

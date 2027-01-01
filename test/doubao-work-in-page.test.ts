import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  DOUBAO_WORK_COLLECT_FUNCTION,
  buildDoubaoWorkCollectExpression,
} from "../src/providers/doubao-work/in-page.js";

function fakeResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe("Doubao Work in-page collector source", () => {
  it("contains no bundler helpers or template interpolation", () => {
    expect(DOUBAO_WORK_COLLECT_FUNCTION).not.toContain("__name");
    expect(DOUBAO_WORK_COLLECT_FUNCTION).not.toContain("${");
    const expression = buildDoubaoWorkCollectExpression();
    expect(expression).toContain("/alice/commerce/sale/subscription/overview/");
    expect(expression).toContain("version_code=20800");
  });

  it("calls the overview endpoint with browser cookies and returns the payload", async () => {
    const calls: Array<{ url: string; init: { method: string; credentials: string; body: string } }> = [];
    const overview = { code: 0, data: { quota_balance_overview: { total_remaining_amount: "983" } } };
    const result = await vm.runInNewContext(buildDoubaoWorkCollectExpression(), {
      fetch: async (
        url: string,
        init: { method: string; credentials: string; body: string },
      ) => {
        calls.push({ url, init });
        return fakeResponse(overview);
      },
    });

    expect(result).toEqual({ ok: true, payload: { overview } });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toContain("/alice/commerce/sale/subscription/overview/");
    expect(calls[0]?.url).toContain("version_code=20800");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.credentials).toBe("include");
    expect(JSON.parse(calls[0]?.init.body ?? "{}")).toEqual({});
  });

  it("detects expired login from the Doubao business error code", async () => {
    const result = await vm.runInNewContext(buildDoubaoWorkCollectExpression(), {
      fetch: async () =>
        fakeResponse({
          data: null,
          code: 710012001,
          msg: "登录已过期，请重新登录",
          message: "login invalid",
        }),
    });
    expect(result).toMatchObject({ ok: false, code: "AUTH_REQUIRED" });

    const http401 = await vm.runInNewContext(buildDoubaoWorkCollectExpression(), {
      fetch: async () => fakeResponse({}, 401),
    });
    expect(http401).toMatchObject({ ok: false, code: "AUTH_REQUIRED" });
  });

  it("reports network and upstream failures", async () => {
    const networkError = await vm.runInNewContext(buildDoubaoWorkCollectExpression(), {
      fetch: async () => {
        throw new Error("offline");
      },
    });
    expect(networkError).toMatchObject({ ok: false, code: "NETWORK_ERROR" });

    const httpError = await vm.runInNewContext(buildDoubaoWorkCollectExpression(), {
      fetch: async () => fakeResponse({ msg: "busy" }, 503),
    });
    expect(httpError).toMatchObject({ ok: false, code: "UPSTREAM_ERROR" });
    expect(httpError.message).toContain("HTTP 503");

    const businessError = await vm.runInNewContext(buildDoubaoWorkCollectExpression(), {
      fetch: async () => fakeResponse({ code: 123, msg: "参数错误" }),
    });
    expect(businessError).toMatchObject({ ok: false, code: "UPSTREAM_ERROR" });
    expect(businessError.message).toContain("参数错误");
  });
});

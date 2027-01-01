import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  IN_PAGE_COLLECT_FUNCTION,
  buildInPageCollectExpression,
} from "../src/providers/workbuddy/in-page.js";
import {
  createFreeAccounts,
  createPaidAccounts,
  createSummaryData,
} from "./fixtures/workbuddy.js";

function fakeResponse(body: unknown, status = 200) {
  return {
    status,
    json: async () => body,
  };
}

describe("in-page collector source", () => {
  it("contains no bundler helpers such as __name", () => {
    expect(IN_PAGE_COLLECT_FUNCTION).not.toContain("__name");
    expect(IN_PAGE_COLLECT_FUNCTION).not.toContain("${");
    const expression = buildInPageCollectExpression(["TCACA_code_test"]);
    expect(expression).not.toContain("__name");
    expect(expression).toContain('["TCACA_code_test"]');
  });

  it("collects summary and both package endpoints through injected fetch", async () => {
    const calls: Array<{ path: string; init: { method: string; credentials: string; headers: Record<string, string>; body: string } }> = [];
    const sandbox = {
      fetch: async (path: string, init: { method: string; credentials: string; headers: Record<string, string>; body: string }) => {
        calls.push({ path, init });
        if (path.includes("get-user-resource-summary")) {
          return fakeResponse({ code: 0, data: createSummaryData() });
        }
        if (path.includes("get-user-resource-free-packages")) {
          return fakeResponse({ code: 0, data: { Accounts: createFreeAccounts() } });
        }
        return fakeResponse({ code: 0, data: { Accounts: createPaidAccounts() } });
      },
    };

    const result = await vm.runInNewContext(
      buildInPageCollectExpression(["TCACA_code_test_fallback"]),
      sandbox,
    );

    expect(result.ok).toBe(true);
    expect(result.payload.summary.data.TotalCredits).toBe(2860);
    expect(result.payload.freePackages.data.Accounts).toHaveLength(4);
    expect(result.payload.paidPackages.data.Accounts).toHaveLength(1);
    expect(calls).toHaveLength(3);
    expect(calls[0]?.init).toMatchObject({ method: "POST", credentials: "include" });
    expect(calls[0]?.init.headers["X-Client-Platform"]).toBe("wb_web");

    const packageBody = JSON.parse(calls[1]?.init.body ?? "{}");
    expect(packageBody.Status).toEqual([0, 3]);
    expect(packageBody.PageNumber).toBe(1);
    expect(packageBody.PageSize).toBe(100);
    expect(packageBody.PackageCodes).toEqual(
      expect.arrayContaining([
        "TCACA_code_050_6t7VYZvW4S",
        "TCACA_code_052_HmVLg9MxG1",
        "TCACA_code_test_fallback",
      ]),
    );
  });

  it("returns AUTH_REQUIRED on 401 without requesting package endpoints", async () => {
    const calls: string[] = [];
    const sandbox = {
      fetch: async (path: string) => {
        calls.push(path);
        return fakeResponse(
          { error: "invalid_token", data: { msg: "登录态已失效，请重新登录" } },
          401,
        );
      },
    };

    const result = await vm.runInNewContext(
      buildInPageCollectExpression(["TCACA_code_test"]),
      sandbox,
    );

    expect(result).toMatchObject({ ok: false, code: "AUTH_REQUIRED" });
    expect(calls).toHaveLength(1);
  });

  it("returns NETWORK_ERROR when fetch rejects", async () => {
    const sandbox = {
      fetch: async () => {
        throw new TypeError("fetch failed");
      },
    };

    const result = await vm.runInNewContext(
      buildInPageCollectExpression(["TCACA_code_test"]),
      sandbox,
    );

    expect(result).toMatchObject({ ok: false, code: "NETWORK_ERROR" });
  });
});

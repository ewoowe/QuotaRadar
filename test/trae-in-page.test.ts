import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  buildTraeCheckLoginExpression,
  buildTraeCollectExpression,
  TRAE_CHECK_LOGIN_FUNCTION,
  TRAE_COLLECT_FUNCTION,
} from "../src/providers/trae/in-page.js";

function fakeResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe("Trae in-page collector source", () => {
  it("contains no bundler helpers or template interpolation", () => {
    for (const source of [TRAE_CHECK_LOGIN_FUNCTION, TRAE_COLLECT_FUNCTION]) {
      expect(source).not.toContain("__name");
      expect(source).not.toContain("${");
    }
    const expression = buildTraeCollectExpression("Cloud-IDE-JWT abc", "2026-12-01", "2026-12-31");
    expect(expression).toContain('"Cloud-IDE-JWT abc"');
    expect(expression).toContain('"2026-12-01"');
    expect(expression).toContain('"2026-12-31"');
  });

  it("checks login using cookie-auth CheckLogin", async () => {
    const calls: string[] = [];
    const okResult = await vm.runInNewContext(buildTraeCheckLoginExpression(), {
      fetch: async (url: string) => {
        calls.push(url);
        return fakeResponse({ Result: { IsLogin: true, UserID: "123" } });
      },
    });
    expect(okResult).toEqual({ ok: true });
    expect(calls[0]).toContain("/cloudide/api/v3/trae/CheckLogin");

    const notLoggedIn = await vm.runInNewContext(buildTraeCheckLoginExpression(), {
      fetch: async () => fakeResponse({ Result: { IsLogin: false } }),
    });
    expect(notLoggedIn).toMatchObject({ ok: false, code: "AUTH_REQUIRED" });
  });

  it("collects entitlement and usage window with the captured auth header", async () => {
    const calls: Array<{ url: string; init: { headers: Record<string, string>; body: string } }> = [];
    const result = await vm.runInNewContext(
      buildTraeCollectExpression("Cloud-IDE-JWT token-123", "2026-12-01", "2026-12-31"),
      {
        fetch: async (url: string, init: { headers: Record<string, string>; body: string }) => {
          calls.push({ url, init });
          if (url.includes("user_current_entitlement_list")) {
            return fakeResponse({ code: 0, user_entitlement_pack_list: [] });
          }
          return fakeResponse({ code: 0, total_usage_amount: 42 });
        },
      },
    );

    expect(result.ok).toBe(true);
    expect(result.payload.entitlement).toMatchObject({ code: 0 });
    expect(result.payload.usageWindow).toMatchObject({ total_usage_amount: 42 });
    expect(result.payload.usageWindowError).toBeNull();
    expect(calls).toHaveLength(2);
    expect(calls[0]?.init.headers.Authorization).toBe("Cloud-IDE-JWT token-123");
    expect(JSON.parse(calls[1]?.init.body ?? "{}")).toEqual({
      start_date: "2026-12-01",
      end_date: "2026-12-31",
    });
  });

  it("maps 401 to AUTH_REQUIRED and keeps balance when window call fails", async () => {
    const authExpired = await vm.runInNewContext(
      buildTraeCollectExpression("Cloud-IDE-JWT expired", "2026-12-01", "2026-12-31"),
      {
        fetch: async () => fakeResponse({ code: 401, msg: "unauthorized" }, 401),
      },
    );
    expect(authExpired).toMatchObject({ ok: false, code: "AUTH_REQUIRED" });

    const windowFailed = await vm.runInNewContext(
      buildTraeCollectExpression("Cloud-IDE-JWT ok", "2026-12-01", "2026-12-31"),
      {
        fetch: async (url: string) => {
          if (url.includes("user_current_entitlement_list")) {
            return fakeResponse({ user_entitlement_pack_list: [] });
          }
          return fakeResponse({ msg: "invalid param" }, 400);
        },
      },
    );
    expect(windowFailed.ok).toBe(true);
    expect(windowFailed.payload.usageWindow).toBeNull();
    expect(windowFailed.payload.usageWindowError).toContain("HTTP 400");
  });
});

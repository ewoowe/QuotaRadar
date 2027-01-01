import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../src/core/errors.js";
import { DeepSeekClient } from "../src/providers/deepseek/client.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("DeepSeekClient", () => {
  it("calls the official balance endpoint with the API key", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        is_available: true,
        balance_infos: [
          {
            currency: "CNY",
            total_balance: "110.00",
            granted_balance: "10.00",
            topped_up_balance: "100.00",
          },
        ],
      }),
    );
    const client = new DeepSeekClient({ fetchImpl: fetchImpl as unknown as typeof fetch });

    const result = await client.fetchBalance("sk-test-key");
    expect(result).toMatchObject({ is_available: true });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.deepseek.com/user/balance");
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("error");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-test-key");
    expect(headers.Accept).toBe("application/json");
  });

  it("maps 401 to AUTH_REQUIRED without leaking the key", async () => {
    const client = new DeepSeekClient({
      fetchImpl: (async () =>
        jsonResponse(
          { error: { message: "Authentication Fails (invalid api key)", type: "authentication_error" } },
          401,
        )) as typeof fetch,
    });

    const error = await client.fetchBalance("sk-super-secret").catch((reason) => reason);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ code: "AUTH_REQUIRED", httpStatus: 401 });
    expect(error.message).not.toContain("sk-super-secret");
  });

  it("surfaces upstream HTTP errors with the server message", async () => {
    const client = new DeepSeekClient({
      fetchImpl: (async () =>
        jsonResponse({ error: { message: "Service temporarily busy" } }, 503)) as typeof fetch,
    });

    await expect(client.fetchBalance("sk-test")).rejects.toMatchObject({
      code: "UPSTREAM_HTTP_ERROR",
      httpStatus: 503,
    });
  });

  it("distinguishes invalid responses and network failures", async () => {
    const invalidClient = new DeepSeekClient({
      fetchImpl: (async () => new Response("<html>not json</html>", { status: 200 })) as typeof fetch,
    });
    await expect(invalidClient.fetchBalance("sk-test")).rejects.toMatchObject({
      code: "UPSTREAM_INVALID_RESPONSE",
    });

    const networkClient = new DeepSeekClient({
      fetchImpl: (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch,
    });
    await expect(networkClient.fetchBalance("sk-test")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });

    const emptyKeyFetch = vi.fn();
    const emptyKeyClient = new DeepSeekClient({
      fetchImpl: emptyKeyFetch as unknown as typeof fetch,
    });
    await expect(emptyKeyClient.fetchBalance("   ")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
    });
    expect(emptyKeyFetch).not.toHaveBeenCalled();
  });
});

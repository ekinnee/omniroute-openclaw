// Origin scoping for OmniRoute transport settings: capability endpoints and redirects.
import { afterEach, describe, expect, it, vi } from "vitest";

const guardCalls = vi.hoisted(() => [] as Array<Record<string, unknown>>);

vi.mock("openclaw/plugin-sdk/ssrf-runtime", async (importOriginal) => {
  const actual = await importOriginal<typeof import("openclaw/plugin-sdk/ssrf-runtime")>();
  return {
    ...actual,
    fetchWithSsrFGuard: (options: Parameters<typeof actual.fetchWithSsrFGuard>[0]) => {
      guardCalls.push(options as Record<string, unknown>);
      return actual.fetchWithSsrFGuard(options);
    },
  };
});

const CLIENT_TLS = { cert: "client-cert", key: "client-key", ca: "private-ca" };

type HopResolver = (url: URL) => unknown;

function lastResolver(): HopResolver {
  const resolver = guardCalls.at(-1)?.resolveDispatcherPolicy;
  expect(resolver).toBeTypeOf("function");
  return resolver as HopResolver;
}

describe("OmniRoute transport origin scoping", () => {
  afterEach(() => {
    guardCalls.length = 0;
    vi.restoreAllMocks();
  });

  it("keeps explicit-proxy TLS with the provider origin", async () => {
    const { scopeOmniRouteRequestToOrigin } = await import("./http.js");
    const request = {
      headers: { "X-Provider": "value" },
      proxy: { mode: "explicit-proxy", url: "https://proxy.example:8443", tls: CLIENT_TLS },
    };

    expect(scopeOmniRouteRequestToOrigin({
      baseUrl: "https://speech.example/v1",
      providerBaseUrl: "https://gateway.example/v1",
      request,
    }).request).toEqual({
      allowPrivateNetwork: undefined,
      proxy: { mode: "explicit-proxy", url: "https://proxy.example:8443" },
    });
    expect(scopeOmniRouteRequestToOrigin({
      baseUrl: "https://gateway.example/speech/v1",
      providerBaseUrl: "https://gateway.example/v1",
      request,
    }).request).toBe(request);
  });

  it("keeps env-proxy TLS, which applies to the proxy connection", async () => {
    const { scopeOmniRouteRequestToOrigin } = await import("./http.js");
    const proxy = { mode: "env-proxy", tls: CLIENT_TLS };

    expect(scopeOmniRouteRequestToOrigin({
      baseUrl: "https://speech.example/v1",
      providerBaseUrl: "https://gateway.example/v1",
      request: { proxy, tls: CLIENT_TLS },
    }).request).toEqual({ allowPrivateNetwork: undefined, proxy });
  });

  it.each([
    [
      "direct",
      { mode: "direct", connect: CLIENT_TLS },
      { mode: "direct" },
    ],
    [
      "env-proxy",
      { mode: "env-proxy", connect: CLIENT_TLS, proxyTls: { ca: "proxy-ca" } },
      { mode: "env-proxy", proxyTls: { ca: "proxy-ca" } },
    ],
    [
      "explicit-proxy",
      { mode: "explicit-proxy", proxyUrl: "https://proxy.example:8443", proxyTls: CLIENT_TLS },
      { mode: "explicit-proxy", proxyUrl: "https://proxy.example:8443" },
    ],
  ])("drops target TLS on a redirect to another origin (%s)", async (_mode, policy, crossOrigin) => {
    const { withRedirectScopedDispatcher } = await import("./http.js");
    const options = withRedirectScopedDispatcher({
      url: "https://gateway.example/v1/models",
      dispatcherPolicy: policy as never,
    }) as { resolveDispatcherPolicy?: HopResolver };

    expect(options.resolveDispatcherPolicy?.(new URL("https://gateway.example/v2/models")))
      .toBe(policy);
    expect(options.resolveDispatcherPolicy?.(new URL("https://other.example/v1/models")))
      .toEqual(crossOrigin);
    expect(options.resolveDispatcherPolicy?.(new URL("http://gateway.example/v1/models")))
      .toEqual(crossOrigin);
  });

  it("leaves requests without a dispatcher policy unchanged", async () => {
    const { withRedirectScopedDispatcher } = await import("./http.js");
    const options = { url: "https://gateway.example/v1/models" };

    expect(withRedirectScopedDispatcher(options)).toBe(options);
  });

  it("scopes redirects for both JSON helpers", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 200 }));
    const { getOmniRouteJson, postOmniRouteJson } = await import("./http.js");
    const { ssrfPolicyFromPrivateNetworkOptIn } = await import("openclaw/plugin-sdk/ssrf-runtime");
    const dispatcherPolicy = { mode: "direct" as const, connect: CLIENT_TLS };
    const ssrfPolicy = ssrfPolicyFromPrivateNetworkOptIn(true);

    await (await getOmniRouteJson({
      url: "http://127.0.0.1:20128/v1/models",
      ssrfPolicy,
      dispatcherPolicy,
    })).release();
    expect(lastResolver()(new URL("http://127.0.0.1:20129/v1/models"))).toEqual({ mode: "direct" });

    await (await postOmniRouteJson({
      url: "http://127.0.0.1:20128/v1/embeddings",
      headers: new Headers(),
      body: {},
      ssrfPolicy,
      dispatcherPolicy,
    })).release();
    expect(lastResolver()(new URL("http://127.0.0.1:20128/v1/other"))).toBe(dispatcherPolicy);
    expect(lastResolver()(new URL("http://127.0.0.1:20129/v1/other"))).toEqual({ mode: "direct" });
  });

  it("is honored by the host guarded fetch for each redirect hop", async () => {
    // Contract check against the installed OpenClaw runtime (the 2026.7.1 floor in
    // development): the guard consults the per-hop hook with the redirect target.
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, {
        status: 302,
        headers: { location: "http://127.0.0.1:20129/v1/models" },
      }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    const { fetchWithSsrFGuard, ssrfPolicyFromPrivateNetworkOptIn } =
      await import("openclaw/plugin-sdk/ssrf-runtime");
    const { withRedirectScopedDispatcher } = await import("./http.js");
    const hops: string[] = [];
    const options = withRedirectScopedDispatcher({
      url: "http://127.0.0.1:20128/v1/models",
      init: { method: "GET" },
      policy: ssrfPolicyFromPrivateNetworkOptIn(true),
      dispatcherPolicy: { mode: "direct", connect: CLIENT_TLS } as never,
    }) as Parameters<typeof fetchWithSsrFGuard>[0] & { resolveDispatcherPolicy: HopResolver };
    const resolve = options.resolveDispatcherPolicy;
    const resolved: unknown[] = [];
    options.resolveDispatcherPolicy = (url) => {
      hops.push(url.origin);
      const policy = resolve(url);
      resolved.push(policy);
      return policy;
    };

    const result = await fetchWithSsrFGuard(options);
    await result.release();

    expect(hops).toEqual(["http://127.0.0.1:20128", "http://127.0.0.1:20129"]);
    expect(resolved).toEqual([{ mode: "direct", connect: CLIENT_TLS }, { mode: "direct" }]);
  });
});

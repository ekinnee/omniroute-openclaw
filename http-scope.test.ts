// Origin scoping for OmniRoute transport settings: capability endpoints and redirects.
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scopeOmniRouteRequestToOrigin } from "./http.js";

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

const servers: Server[] = [];

// Real loopback servers keep these checks independent of how a given OpenClaw
// release performs the guarded request.
async function serve(handler: RequestListener): Promise<string> {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const json: RequestListener = (_req, res) => {
  res.writeHead(200, { "content-type": "application/json" });
  res.end("{}");
};

function lastResolver(): HopResolver {
  const resolver = guardCalls.at(-1)?.resolveDispatcherPolicy;
  expect(resolver).toBeTypeOf("function");
  return resolver as HopResolver;
}

describe("OmniRoute transport origin scoping", () => {
  afterEach(async () => {
    guardCalls.length = 0;
    vi.restoreAllMocks();
    await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
  });

  it("keeps explicit-proxy TLS with the provider origin", () => {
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

  it("keeps env-proxy TLS, which applies to the proxy connection", () => {
    const proxy = { mode: "env-proxy", tls: CLIENT_TLS };

    expect(scopeOmniRouteRequestToOrigin({
      baseUrl: "https://speech.example/v1",
      providerBaseUrl: "https://gateway.example/v1",
      request: { proxy, tls: CLIENT_TLS },
    }).request).toEqual({ allowPrivateNetwork: undefined, proxy });
  });

  it.each([
    ["direct", { mode: "direct", connect: CLIENT_TLS }, { mode: "direct" }],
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
    });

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
    const origin = await serve(json);
    const { getOmniRouteJson, postOmniRouteJson } = await import("./http.js");
    const { ssrfPolicyFromPrivateNetworkOptIn } = await import("openclaw/plugin-sdk/ssrf-runtime");
    const dispatcherPolicy = { mode: "direct" as const, connect: CLIENT_TLS };
    const ssrfPolicy = ssrfPolicyFromPrivateNetworkOptIn(true);
    const elsewhere = new URL("/v1/models", "http://127.0.0.1:1");

    await (await getOmniRouteJson({ url: `${origin}/v1/models`, ssrfPolicy, dispatcherPolicy })).release();
    expect(lastResolver()(new URL(`${origin}/v2/models`))).toBe(dispatcherPolicy);
    expect(lastResolver()(elsewhere)).toEqual({ mode: "direct" });

    await (await postOmniRouteJson({
      url: `${origin}/v1/embeddings`,
      headers: new Headers(),
      body: {},
      ssrfPolicy,
      dispatcherPolicy,
    })).release();
    expect(lastResolver()(new URL(`${origin}/v1/other`))).toBe(dispatcherPolicy);
    expect(lastResolver()(elsewhere)).toEqual({ mode: "direct" });
  });

  it("is honored by the host guarded fetch for each redirect hop", async () => {
    // Contract check against the installed OpenClaw runtime: the guard consults
    // the per-hop hook with each request and redirect target.
    const target = await serve(json);
    const origin = await serve((_req, res) => {
      res.writeHead(302, { location: `${target}/v1/models` });
      res.end();
    });
    const { fetchWithSsrFGuard, ssrfPolicyFromPrivateNetworkOptIn } =
      await import("openclaw/plugin-sdk/ssrf-runtime");
    const { withRedirectScopedDispatcher } = await import("./http.js");
    const options = withRedirectScopedDispatcher({
      url: `${origin}/v1/models`,
      init: { method: "GET" },
      policy: ssrfPolicyFromPrivateNetworkOptIn(true),
      dispatcherPolicy: { mode: "direct", connect: CLIENT_TLS },
    });
    const resolve = options.resolveDispatcherPolicy!;
    const hops: string[] = [];
    const resolved: unknown[] = [];
    const result = await fetchWithSsrFGuard({
      ...options,
      resolveDispatcherPolicy: (url) => {
        hops.push(url.origin);
        const policy = resolve(url);
        resolved.push(policy);
        return policy;
      },
    });
    await result.release();

    expect(result.response.status).toBe(200);
    expect(hops).toEqual([origin, target]);
    expect(resolved).toEqual([{ mode: "direct", connect: CLIENT_TLS }, { mode: "direct" }]);
  });
});

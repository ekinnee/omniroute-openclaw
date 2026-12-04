// Origin scoping for provider transport settings sent to capability endpoints.
import { describe, expect, it } from "vitest";
import { scopeOmniRouteRequestToOrigin } from "./http.js";

const CLIENT_TLS = { cert: "client-cert", key: "client-key", ca: "private-ca" };

describe("OmniRoute transport origin scoping", () => {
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
});

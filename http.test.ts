import { afterEach, describe, expect, it, vi } from "vitest";
import { postOmniRouteJson, resolveOmniRouteHttpRequestConfig } from "./http.js";

describe("OmniRoute JSON POST transport", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("adds an application/json content type when callers omit one", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("{}", { status: 200 }),
    );

    const request = await postOmniRouteJson({
      url: "https://gateway.example/v1/test",
      headers: new Headers({ Accept: "application/json" }),
      body: { model: "test-model", prompt: "hello" },
    });

    const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(requestInit.headers).get("Content-Type")).toBe("application/json");
    expect(requestInit.body).toBe(JSON.stringify({ model: "test-model", prompt: "hello" }));
    await request.release();
  });

  it("preserves an explicitly supplied content type", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("{}", { status: 200 }),
    );

    const request = await postOmniRouteJson({
      url: "https://gateway.example/v1/test",
      headers: new Headers({ "Content-Type": "application/vnd.api+json" }),
      body: { model: "test-model" },
    });

    const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(requestInit.headers).get("Content-Type")).toBe("application/vnd.api+json");
    await request.release();
  });
});

describe("OmniRoute request auth overrides", () => {
  const resolve = (auth: Record<string, unknown>) => resolveOmniRouteHttpRequestConfig({
    baseUrl: "https://gateway.example/v1",
    defaultBaseUrl: "http://localhost:20128/v1",
    request: { auth },
    defaultHeaders: { Authorization: "Bearer provider-key" },
  });

  it("replaces the provider key with a selected override", () => {
    expect(resolve({ mode: "authorization-bearer", token: "override" }).headers.get("Authorization"))
      .toBe("Bearer override");
    const headers = resolve({
      mode: "header",
      headerName: "X-Token",
      prefix: "Token ",
      value: "override",
    }).headers;
    expect(headers.get("Authorization")).toBeNull();
    expect(headers.get("X-Token")).toBe("Token override");
  });

  it("keeps the provider key under provider-default auth", () => {
    expect(resolve({ mode: "provider-default" }).headers.get("Authorization"))
      .toBe("Bearer provider-key");
  });

  it.each([
    [{ mode: "authorization-bearer", token: "" }, "request.auth.token"],
    [{ mode: "authorization-bearer", token: "   " }, "request.auth.token"],
    [{ mode: "header", headerName: "X-Token", value: "" }, "request.auth.value"],
    [{ mode: "header", headerName: "X-Token", value: "   " }, "request.auth.value"],
    [{ mode: "header", headerName: "   ", value: "override" }, "request.auth.headerName"],
  ])("rejects a selected override that resolves to no credential: %j", (auth, path) => {
    expect(() => resolve(auth)).toThrow(path);
  });
});

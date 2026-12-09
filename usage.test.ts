import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchOmniRouteUsage,
  omniRouteUsageUrl,
  resolveOmniRouteUsageAuth,
} from "./usage.js";

describe("OmniRoute usage reporting", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("uses the key-scoped usage endpoint beside the configured OpenAI API root", () => {
    expect(omniRouteUsageUrl("https://omniroute.example/v1/")).toBe(
      "https://omniroute.example/api/usage/om-usage",
    );
    expect(omniRouteUsageUrl("http://localhost:20128/v1")).toBe(
      "http://localhost:20128/api/usage/om-usage",
    );
  });

  it("uses OMNIROUTE_BASE_URL when provider config only has the public default", async () => {
    const fetchFn = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("Provider quota", { status: 200 }),
    );

    await fetchOmniRouteUsage({
      config: {
        models: { providers: { omniroute: { baseUrl: "http://localhost:20128/v1" } } },
      },
      env: { OMNIROUTE_BASE_URL: "https://environment.example/v1/" },
      token: "usage-key",
      timeoutMs: 5_000,
      fetchFn,
    } as never);

    expect(fetchFn).toHaveBeenCalledWith(
      "https://environment.example/api/usage/om-usage?format=json",
      expect.objectContaining({ method: "GET" }),
    );
    const headers = new Headers(fetchFn.mock.calls[0]?.[1]?.headers);
    expect(headers.get("Accept")).toBe("application/json");
    expect(headers.get("Authorization")).toBe("Bearer usage-key");
  });

  it("applies replacement authentication to usage without disclosing the provider key", async () => {
    const fetchFn = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ allowed: true, provider: { quotas: { session: { usedPercentage: 25 } } } }),
    );

    const snapshot = await fetchOmniRouteUsage({
      config: {
        models: {
          providers: {
            omniroute: {
              baseUrl: "https://gateway.example/v1",
              request: {
                headers: { "X-Trace": "usage-trace" },
                auth: {
                  mode: "header",
                  headerName: "X-Gateway-Token",
                  prefix: "Token ",
                  value: "gateway-secret",
                },
              },
            },
          },
        },
      },
      env: {},
      token: "provider-secret",
      timeoutMs: 5_000,
      fetchFn,
    } as never);

    const request = fetchFn.mock.calls[0]?.[1];
    const headers = new Headers(request?.headers);
    expect(request).toMatchObject({ method: "GET", redirect: "manual" });
    expect(headers.get("X-Trace")).toBe("usage-trace");
    expect(headers.get("X-Gateway-Token")).toBe("Token gateway-secret");
    expect(headers.get("Authorization")).toBeNull();
    expect([...headers.values()]).not.toContain("provider-secret");
    expect(snapshot.windows).toEqual([{ label: "session", usedPercent: 25 }]);
  });

  it("sends no usage request when a selected auth override resolves to no credential", async () => {
    const fetchFn = vi.spyOn(globalThis, "fetch");

    const snapshot = await fetchOmniRouteUsage({
      config: {
        models: {
          providers: {
            omniroute: {
              baseUrl: "https://gateway.example/v1",
              request: { auth: { mode: "header", headerName: "X-Gateway-Token", value: "   " } },
            },
          },
        },
      },
      env: {},
      token: "provider-secret",
      timeoutMs: 5_000,
      fetchFn,
    } as never);

    expect(fetchFn).not.toHaveBeenCalled();
    expect(snapshot).toEqual({
      provider: "omniroute",
      displayName: "OmniRoute",
      windows: [],
      error: "OmniRoute usage request configuration is invalid; " +
        "check models.providers.omniroute.request",
    });
  });

  it("does not echo a rejected request header value into the usage snapshot", async () => {
    const fetchFn = vi.spyOn(globalThis, "fetch");

    const snapshot = await fetchOmniRouteUsage({
      config: {
        models: {
          providers: {
            omniroute: {
              baseUrl: "https://gateway.example/v1",
              request: { headers: { "X-Gateway-Token": "sk-fixture-secret\nx" } },
            },
          },
        },
      },
      env: {},
      token: "provider-secret",
      timeoutMs: 5_000,
      fetchFn,
    } as never);

    expect(fetchFn).not.toHaveBeenCalled();
    expect(snapshot.error).toBe(
      "OmniRoute usage request configuration is invalid; check models.providers.omniroute.request",
    );
    expect(JSON.stringify(snapshot)).not.toContain("sk-fixture-secret");
  });

  it("cancels the usage request when the host signal aborts", async () => {
    const controller = new AbortController();
    const fetchFn = vi.spyOn(globalThis, "fetch").mockImplementation((_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
      }));

    const pending = fetchOmniRouteUsage({
      config: {},
      env: {},
      token: "usage-key",
      timeoutMs: 60_000,
      signal: controller.signal,
      fetchFn,
    } as never);
    await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledOnce());
    controller.abort();

    await expect(pending).resolves.toMatchObject({
      windows: [],
      error: "OmniRoute usage endpoint is unavailable",
    });
  });

  it("resolves the first OmniRoute API-key candidate for usage", async () => {
    const resolveApiKeyCandidatesFromConfigAndStore = vi.fn(async () => ["omniroute-key", "profile-key"]);
    const resolveApiKeyFromConfigAndStore = vi.fn(() => "deprecated-key");

    await expect(
      resolveOmniRouteUsageAuth({
        env: { OMNIROUTE_API_KEY: "env-key" },
        resolveApiKeyCandidatesFromConfigAndStore,
        resolveApiKeyFromConfigAndStore,
      } as never),
    ).resolves.toEqual({ token: "omniroute-key" });
    expect(resolveApiKeyCandidatesFromConfigAndStore).toHaveBeenCalledWith({
      providerIds: ["omniroute"],
      envDirect: ["env-key"],
    });
    // OpenClaw deprecates the synchronous resolver; it must not be called.
    expect(resolveApiKeyFromConfigAndStore).not.toHaveBeenCalled();
  });

  it.each([
    ["no candidates", vi.fn(async () => [])],
    ["no candidate resolver", undefined],
  ])("reports no usage auth with %s", async (_case, resolveApiKeyCandidatesFromConfigAndStore) => {
    const resolveApiKeyFromConfigAndStore = vi.fn(() => "deprecated-key");

    await expect(
      resolveOmniRouteUsageAuth({
        env: {},
        resolveApiKeyCandidatesFromConfigAndStore,
        resolveApiKeyFromConfigAndStore,
      } as never),
    ).resolves.toBeNull();
    expect(resolveApiKeyFromConfigAndStore).not.toHaveBeenCalled();
  });

  it("normalizes only provider-scoped cached Session and Weekly quota windows", async () => {
    const fetchFn = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        [
          "Personal quota",
          "Daily",
          "90% left",
          "",
          "Provider quota",
          "Session",
          "26% left",
          "⏱ reset in 2h 0m",
          "",
          "Weekly",
          "75% left",
          "⏱ reset in 6d 0h 0m",
        ].join("\n"),
      ),
    );

    const snapshot = await fetchOmniRouteUsage({
      config: {
        models: { providers: { omniroute: { baseUrl: "https://omniroute.example/v1" } } },
      },
      env: {},
      token: "usage-key",
      timeoutMs: 5_000,
      fetchFn,
    } as never);

    expect(fetchFn).toHaveBeenCalledWith(
      "https://omniroute.example/api/usage/om-usage?format=json",
      expect.objectContaining({ method: "GET" }),
    );
    const headers = new Headers(fetchFn.mock.calls[0]?.[1]?.headers);
    expect(headers.get("Accept")).toBe("application/json");
    expect(headers.get("Authorization")).toBe("Bearer usage-key");
    expect(snapshot).toMatchObject({
      provider: "omniroute",
      displayName: "OmniRoute",
      windows: [
        { label: "Session", usedPercent: 74 },
        { label: "Weekly", usedPercent: 25 },
      ],
    });
    expect(snapshot.summary).toContain("Provider quota");
  });

  it("visibly escapes terminal controls while preserving summary line feeds", async () => {
    const text = [
      "Provider quota",
      "Session",
      "20% left",
      "通常\u001b]0;spoofed\u0007",
      "controls:\u0000\u0009\u000d\u007f\u0085\u009b\u009d\u009c\u202e\u2066",
      // Interior separators: trim() removes trailing ones before display.
      "separators:\u2028\u2029 end",
    ].join("\n");
    const fetchFn = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(text));

    const snapshot = await fetchOmniRouteUsage({
      config: {},
      env: {},
      token: "usage-key",
      timeoutMs: 5_000,
      fetchFn,
    } as never);

    expect(snapshot.windows).toEqual([{ label: "Session", usedPercent: 80 }]);
    expect(snapshot.summary).toBe([
      "Provider quota",
      "Session",
      "20% left",
      "通常\\u001b]0;spoofed\\u0007",
      "controls:\\u0000\\u0009\\u000d\\u007f\\u0085\\u009b\\u009d\\u009c\\u202e\\u2066",
      "separators:\\u2028\\u2029 end",
    ].join("\n"));
  });


  it.each([301, 302, 303, 307, 308])("refuses gateway redirects and reports HTTP %i", async (status) => {
    const fetchFn = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status, headers: { Location: "http://127.0.0.1/internal" } }),
    );

    const snapshot = await fetchOmniRouteUsage({
      config: {
        models: { providers: { omniroute: { baseUrl: "https://omniroute.example/v1" } } },
      },
      env: {},
      token: "usage-key",
      timeoutMs: 5_000,
      fetchFn,
    } as never);

    expect(fetchFn).toHaveBeenCalledOnce();
    expect(fetchFn.mock.calls[0]?.[0]).toBe("https://omniroute.example/api/usage/om-usage?format=json");
    expect(snapshot).toEqual({
      provider: "omniroute",
      displayName: "OmniRoute",
      windows: [],
      error: `OmniRoute usage endpoint returned HTTP ${status}`,
    });
  });

  it("reports disabled key usage as an explicit provider error", async () => {
    const snapshot = await fetchOmniRouteUsage({
      config: {},
      env: {},
      token: "usage-key",
      timeoutMs: 5_000,
      fetchFn: vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("denied", { status: 403 }),
      ),
    } as never);

    expect(snapshot).toEqual({
      provider: "omniroute",
      displayName: "OmniRoute",
      windows: [],
      error: "Usage visibility is disabled for this OmniRoute API key",
    });
  });

  it("cancels an oversized usage body instead of buffering it first", async () => {
    let cancelled = false;
    let pulls = 0;
    const chunk = new TextEncoder().encode("x".repeat(16_384));
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(chunk);
        if (pulls === 8) controller.close();
      },
      cancel() {
        cancelled = true;
      },
    });

    const snapshot = await fetchOmniRouteUsage({
      config: {},
      env: {},
      token: "usage-key",
      timeoutMs: 5_000,
      fetchFn: vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(body, { status: 200 }),
      ),
    } as never);

    expect(snapshot).toEqual({
      provider: "omniroute",
      displayName: "OmniRoute",
      windows: [],
      error: "OmniRoute usage response is too large",
    });
    expect(cancelled).toBe(true);
    expect(pulls).toBeLessThan(8);
  });

  it("cancels a stalled usage body and returns the unavailable snapshot", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    const snapshotPromise = fetchOmniRouteUsage({
      config: {},
      env: {},
      token: "usage-key",
      timeoutMs: 50,
      fetchFn: vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(body)),
    } as never);

    await vi.advanceTimersByTimeAsync(50);

    expect(await snapshotPromise).toEqual({
      provider: "omniroute",
      displayName: "OmniRoute",
      windows: [],
      error: "OmniRoute usage endpoint is unavailable",
    });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each([
    { suffix: "", oversized: false },
    { suffix: "x", oversized: true },
  ])("enforces the UTF-8 byte limit (oversized: $oversized)", async ({ suffix, oversized }) => {
    const text = "Provider quota\n" + "é".repeat(16_376) + "x" + suffix;
    const snapshot = await fetchOmniRouteUsage({
      config: {},
      env: {},
      token: "usage-key",
      timeoutMs: 5_000,
      fetchFn: vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(text)),
    } as never);

    expect(snapshot).toEqual({
      provider: "omniroute",
      displayName: "OmniRoute",
      windows: [],
      ...(oversized
        ? { error: "OmniRoute usage response is too large" }
        : { summary: text }),
    });
  });

  it("converts usage body-read failures into the unavailable snapshot", async () => {
    const body = new ReadableStream<Uint8Array>({
      pull() {
        return Promise.reject(new Error("body read failed"));
      },
    });

    const snapshot = await fetchOmniRouteUsage({
      config: {},
      env: {},
      token: "usage-key",
      timeoutMs: 5_000,
      fetchFn: vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(body, { status: 200 }),
      ),
    } as never);

    expect(snapshot).toEqual({
      provider: "omniroute",
      displayName: "OmniRoute",
      windows: [],
      error: "OmniRoute usage endpoint is unavailable",
    });
  });
});

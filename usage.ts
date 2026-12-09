// OmniRoute usage reporting through the credential-scoped usage endpoint.
import type {
  ProviderFetchUsageSnapshotContext,
  ProviderResolveUsageAuthContext,
} from "openclaw/plugin-sdk/plugin-entry";
import type { ProviderUsageSnapshot } from "openclaw/plugin-sdk/core";
import { GuardedFetchRedirectError } from "openclaw/plugin-sdk/ssrf-runtime";
import {
  OMNIROUTE_API_KEY_ENV_VAR,
  OMNIROUTE_DEFAULT_BASE_URL,
  OMNIROUTE_LABEL,
  OMNIROUTE_PROVIDER_ID,
} from "./models.js";
import {
  normalizeOmniRouteBaseUrl,
  resolveOmniRouteBaseUrl,
} from "./base-url.js";
import {
  getOmniRouteJson,
  readOmniRouteText,
  resolveOmniRouteHttpRequestConfig,
} from "./http.js";

const MAX_USAGE_RESPONSE_CHARS = 32_768;
const UNSAFE_USAGE_DISPLAY_CHARACTER =
  /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/gu;

function escapeUsageDisplayControls(value: string, allowLineFeeds = false): string {
  return value.replace(UNSAFE_USAGE_DISPLAY_CHARACTER, character =>
    allowLineFeeds && character === "\n"
      ? character
      : `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

function resolveUsageBaseUrl(ctx: {
  config: ProviderFetchUsageSnapshotContext["config"];
  env: NodeJS.ProcessEnv;
}): string {
  return resolveOmniRouteBaseUrl({ config: ctx.config, env: ctx.env });
}

function resolveUsageRequest(config: unknown): unknown {
  return (config as {
    models?: { providers?: Record<string, { request?: unknown } | undefined> };
  } | undefined)?.models?.providers?.[OMNIROUTE_PROVIDER_ID]?.request;
}

export function omniRouteUsageUrl(baseUrl: string): string {
  const url = new URL(normalizeOmniRouteBaseUrl(baseUrl));
  url.pathname = `${url.pathname.replace(/\/v1$/, "").replace(/\/$/, "")}/api/usage/om-usage`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

function errorSnapshot(message: string): ProviderUsageSnapshot {
  return {
    provider: OMNIROUTE_PROVIDER_ID,
    displayName: OMNIROUTE_LABEL,
    windows: [],
    error: message,
  };
}

function parseUsageWindows(text: string): ProviderUsageSnapshot["windows"] {
  const providerQuota = text.match(/(?:^|\n)Provider quota\n([\s\S]*)$/u)?.[1] ?? "";
  const windows: ProviderUsageSnapshot["windows"] = [];
  const windowPattern = /(?:^|\n)(Session|Weekly)\n(\d{1,3})% left(?:\n|$)/gu;
  for (const match of providerQuota.matchAll(windowPattern)) {
    const remaining = Number(match[2]);
    if (!Number.isFinite(remaining)) continue;
    windows.push({
      label: match[1],
      usedPercent: Math.max(0, Math.min(100, 100 - remaining)),
    });
  }
  return windows;
}

function normalizeUsageSummary(text: string): string | undefined {
  const summary = escapeUsageDisplayControls(
    text.trim().replace(/\n{3,}/gu, "\n\n"),
    true,
  );
  return summary && summary.length <= MAX_USAGE_RESPONSE_CHARS ? summary : undefined;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function quotaNumber(value: unknown): number | undefined {
  if (typeof value !== "number" && !(typeof value === "string" && value.trim())) return undefined;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

function rawUsedPercent(quota: Record<string, unknown>): number | undefined {
  const used = quotaNumber(quota.used);
  const total = quotaNumber(quota.total);
  const remaining = quotaNumber(quota.remainingPercentage) ?? quotaNumber(quota.remaining);
  const percent = quotaNumber(quota.usedPercentage) ??
    (used !== undefined && total !== undefined && total > 0 ? used / total * 100 : undefined) ??
    (quota.total === undefined && used !== undefined && used <= 100 ? used : undefined) ??
    (remaining !== undefined && remaining <= 100 ? 100 - remaining : undefined);
  return percent !== undefined && Number.isFinite(percent) ? Math.min(100, percent) : undefined;
}

function parseJsonUsage(value: unknown): ProviderUsageSnapshot {
  const payload = record(value);
  if (payload?.allowed === false) return errorSnapshot("OmniRoute usage request was refused");
  if (payload?.allowed !== true) return errorSnapshot("OmniRoute returned invalid usage data");
  // The gateway selects the applicable connection. Never fill gaps from providers[].
  const quotas = record(record(payload.provider)?.quotas);
  const windows: ProviderUsageSnapshot["windows"] = [];
  for (const [label, value] of Object.entries(quotas ?? {})) {
    const quota = record(value);
    if (!label.trim() || !quota || quota.unlimited === true) continue;
    const usedPercent = rawUsedPercent(quota);
    if (usedPercent === undefined) continue;
    const resetAt = typeof quota.resetAt === "string" ? Date.parse(quota.resetAt) : NaN;
    windows.push({
      label: escapeUsageDisplayControls(label),
      usedPercent,
      ...(Number.isFinite(resetAt) ? { resetAt } : {}),
    });
  }
  return windows.length ? {
    provider: OMNIROUTE_PROVIDER_ID,
    displayName: OMNIROUTE_LABEL,
    windows,
    summary: "Raw provider quota consumption",
  } : errorSnapshot("OmniRoute returned no usage data");
}

export async function fetchOmniRouteUsage(
  ctx: ProviderFetchUsageSnapshotContext,
): Promise<ProviderUsageSnapshot> {
  let http: ReturnType<typeof resolveOmniRouteHttpRequestConfig>;
  try {
    http = resolveOmniRouteHttpRequestConfig({
      baseUrl: resolveUsageBaseUrl(ctx),
      defaultBaseUrl: OMNIROUTE_DEFAULT_BASE_URL,
      request: resolveUsageRequest(ctx.config),
      defaultHeaders: {
        Accept: "application/json",
        Authorization: `Bearer ${ctx.token}`,
      },
    });
  } catch {
    // Header validation errors can quote the rejected value, which may be a
    // credential, and OpenClaw prints snapshot errors verbatim.
    return errorSnapshot(
      "OmniRoute usage request configuration is invalid; check models.providers.omniroute.request",
    );
  }

  let release: (() => Promise<void>) | undefined;
  try {
    let response: Response;
    try {
      const url = new URL(omniRouteUsageUrl(http.baseUrl));
      url.searchParams.set("format", "json");
      // The guarded transport replaces ctx.fetchFn so the provider's request
      // auth, proxy, TLS, and SSRF policy apply; OpenClaw requires such a
      // custom transport to preserve the host's cancellation signal.
      const result = await getOmniRouteJson({
        url: url.toString(),
        headers: http.headers,
        signal: ctx.signal,
        timeoutMs: ctx.timeoutMs,
        maxRedirects: 0,
        ssrfPolicy: http.ssrfPolicy,
        dispatcherPolicy: http.dispatcherPolicy,
      });
      response = result.response;
      release = result.release;
    } catch (error) {
      if (error instanceof GuardedFetchRedirectError) {
        return errorSnapshot(`OmniRoute usage endpoint returned HTTP ${error.status}`);
      }
      return errorSnapshot("OmniRoute usage endpoint is unavailable");
    }

    if (!response.ok) {
      if (response.status === 401) return errorSnapshot("OmniRoute usage authentication failed");
      if (response.status === 403) {
        return errorSnapshot("Usage visibility is disabled for this OmniRoute API key");
      }
      return errorSnapshot(`OmniRoute usage endpoint returned HTTP ${response.status}`);
    }

    let text: string;
    try {
      text = await readOmniRouteText(response, "OmniRoute usage", {
        maxBytes: MAX_USAGE_RESPONSE_CHARS,
        chunkTimeoutMs: ctx.timeoutMs,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("response exceeded")) {
        return errorSnapshot("OmniRoute usage response is too large");
      }
      return errorSnapshot("OmniRoute usage endpoint is unavailable");
    }

    const mediaType = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
    const legacy = (!mediaType || mediaType === "text/plain") &&
      !["{", "["].includes(text.trimStart()[0]) && /(?:^|\n)Provider quota(?:\r?\n|$)/u.test(text);
    if (!legacy) {
      if (!text.trim()) return errorSnapshot("OmniRoute returned no usage data");
      try {
        return parseJsonUsage(JSON.parse(text));
      } catch {
        return errorSnapshot("OmniRoute returned invalid usage data");
      }
    }
    const summary = normalizeUsageSummary(text);
    return {
      provider: OMNIROUTE_PROVIDER_ID,
      displayName: OMNIROUTE_LABEL,
      windows: parseUsageWindows(text),
      ...(summary ? { summary } : { error: "OmniRoute returned no usage data" }),
    };
  } finally {
    if (release) {
      try {
        await release();
      } catch {
        // Usage hooks return snapshots rather than surfacing transport cleanup failures.
      }
    }
  }
}

export async function resolveOmniRouteUsageAuth(
  ctx: ProviderResolveUsageAuthContext,
): Promise<{ token: string } | null> {
  // OpenClaw deprecates the synchronous resolveApiKeyFromConfigAndStore. The
  // candidate list keeps its order, so the first entry is the same key, and it
  // also resolves SecretRef-backed auth profiles.
  const candidates = await ctx.resolveApiKeyCandidatesFromConfigAndStore?.({
    providerIds: [OMNIROUTE_PROVIDER_ID],
    envDirect: [ctx.env[OMNIROUTE_API_KEY_ENV_VAR]],
  });
  const apiKey = candidates?.[0];
  return apiKey ? { token: apiKey } : null;
}

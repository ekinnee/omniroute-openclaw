// Narrow guarded HTTP helpers for OmniRoute's OpenAI-compatible endpoints.
import {
  fetchWithSsrFGuard,
  mergeSsrFPolicies,
  ssrfPolicyFromHttpBaseUrlAllowedHostname,
  ssrfPolicyFromPrivateNetworkOptIn,
  type SsrFPolicy,
} from "openclaw/plugin-sdk/ssrf-runtime";
import { normalizeResolvedSecretInputString } from "openclaw/plugin-sdk/secret-input-runtime";

type ProviderRequest = {
  headers?: Record<string, unknown>;
  allowPrivateNetwork?: unknown;
  auth?: Record<string, unknown>;
  proxy?: Record<string, unknown>;
  tls?: Record<string, unknown>;
};

type DispatcherPolicy =
  | { mode: "direct"; connect?: Record<string, unknown> }
  | {
      mode: "env-proxy";
      connect?: Record<string, unknown>;
      proxyTls?: Record<string, unknown>;
    }
  | {
      mode: "explicit-proxy";
      proxyUrl: string;
      proxyTls?: Record<string, unknown>;
    };

function readRequest(value: unknown): ProviderRequest | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return value as ProviderRequest;
}

function normalizeBaseUrl(value: string, fallback: string): string {
  const candidate = value.trim() || fallback.trim();
  return candidate.replace(/\/+$/, "");
}

function resolveSecretInput(value: unknown, path: string): string | undefined {
  return normalizeResolvedSecretInputString({ value, path });
}

function readRequestHeaders(request: ProviderRequest | undefined): Record<string, string> {
  if (!request?.headers || typeof request.headers !== "object") {
    return {};
  }
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(request.headers)) {
    const normalizedKey = key.trim();
    const normalizedValue = resolveSecretInput(value, `models.providers.omniroute.request.headers.${key}`);
    if (normalizedKey && normalizedValue) {
      headers[normalizedKey] = normalizedValue;
    }
  }
  return headers;
}

function readTls(value: unknown, path: string): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const raw = value as Record<string, unknown>;
  const tls: Record<string, unknown> = {};
  for (const key of ["ca", "cert", "key", "passphrase"] as const) {
    const resolved = resolveSecretInput(raw[key], `${path}.${key}`);
    if (resolved) {
      tls[key] = resolved;
    }
  }
  if (typeof raw.serverName === "string" && raw.serverName.trim()) {
    tls.servername = raw.serverName.trim();
  }
  if (raw.insecureSkipVerify === true) {
    throw new Error("Provider transport overrides do not allow insecureSkipVerify");
  } else if (raw.insecureSkipVerify === false) {
    tls.rejectUnauthorized = true;
  }
  return Object.keys(tls).length > 0 ? tls : undefined;
}

function readDispatcherPolicy(request: ProviderRequest | undefined): DispatcherPolicy | undefined {
  const targetTls = readTls(request?.tls, "models.providers.omniroute.request.tls");
  const proxy = request?.proxy;
  if (!proxy || typeof proxy !== "object" || Array.isArray(proxy)) {
    return targetTls ? { mode: "direct", connect: targetTls } : undefined;
  }

  const proxyTls = readTls(
    proxy.tls,
    "models.providers.omniroute.request.proxy.tls",
  );
  if (proxy.mode === "env-proxy") {
    return {
      mode: "env-proxy",
      ...(targetTls ? { connect: targetTls } : {}),
      ...(proxyTls ? { proxyTls } : {}),
    };
  }
  if (proxy.mode === "explicit-proxy" && typeof proxy.url === "string" && proxy.url.trim()) {
    if (targetTls) {
      throw new Error(
        "models.providers.omniroute.request.tls is not supported with request.proxy.mode=explicit-proxy; " +
        "the guarded transport cannot represent independent target TLS settings for an explicit proxy",
      );
    }
    return {
      mode: "explicit-proxy",
      proxyUrl: proxy.url.trim(),
      ...(proxyTls ? { proxyTls } : {}),
    };
  }
  return targetTls ? { mode: "direct", connect: targetTls } : undefined;
}

/**
 * Keep routing but drop client TLS for a connection to another origin. OpenClaw
 * applies an explicit proxy's `proxyTls` to the destination connection, so it
 * is target TLS and is dropped too; an environment proxy's `proxyTls` applies
 * to the proxy connection and is kept.
 */
function withoutTargetTls(policy: DispatcherPolicy): DispatcherPolicy {
  if (policy.mode === "direct") {
    return { mode: "direct" };
  }
  if (policy.mode === "env-proxy") {
    return { mode: "env-proxy", ...(policy.proxyTls ? { proxyTls: policy.proxyTls } : {}) };
  }
  return { mode: "explicit-proxy", proxyUrl: policy.proxyUrl };
}

type GuardedFetchOptions = Parameters<typeof fetchWithSsrFGuard>[0];

/**
 * Add a per-hop dispatcher so a redirect to another origin does not reuse the
 * request's TLS settings. OpenClaw strips sensitive headers on such a redirect
 * but otherwise keeps the dispatcher policy. The hook returns an explicit
 * policy for every hop, because the guard falls back to `dispatcherPolicy`
 * when it returns nothing.
 */
export function withRedirectScopedDispatcher(options: GuardedFetchOptions): GuardedFetchOptions {
  const policy = options.dispatcherPolicy;
  if (!policy) {
    return options;
  }
  const origin = new URL(options.url).origin;
  const crossOriginPolicy = withoutTargetTls(policy);
  return {
    ...options,
    resolveDispatcherPolicy: (url) => (url.origin === origin ? policy : crossOriginPolicy),
  };
}

/**
 * Apply an explicitly selected auth override. An override that resolves to no
 * credential is an error: falling back would send the provider API key the
 * override replaces. OpenClaw 2026.11.5 and later apply the same rule to their
 * own provider requests; the 2026.10.10 floor still drops such an override.
 */
function applyRequestAuth(headers: Headers, request: ProviderRequest | undefined): void {
  const auth = request?.auth;
  if (!auth || typeof auth !== "object" || Array.isArray(auth)) {
    return;
  }
  if (auth.mode === "authorization-bearer") {
    const token = resolveSecretInput(auth.token, "models.providers.omniroute.request.auth.token");
    if (!token) {
      throw new Error("models.providers.omniroute.request.auth.token must resolve to a non-empty credential");
    }
    headers.set("Authorization", `Bearer ${token}`);
    return;
  }
  if (auth.mode === "header") {
    const name = typeof auth.headerName === "string" ? auth.headerName.trim() : "";
    const value = resolveSecretInput(auth.value, "models.providers.omniroute.request.auth.value");
    const prefix = typeof auth.prefix === "string" ? auth.prefix : "";
    if (!name) {
      throw new Error("models.providers.omniroute.request.auth.headerName must be a non-empty header name");
    }
    if (!value) {
      throw new Error("models.providers.omniroute.request.auth.value must resolve to a non-empty credential");
    }
    headers.delete("Authorization");
    headers.set(name, `${prefix}${value}`);
  }
}

/**
 * Scope provider-wide request settings to a capability-specific endpoint.
 * Only an endpoint on the provider's origin inherits provider credentials,
 * headers, auth, and target TLS; another origin keeps proxy routing and
 * private-network policy only.
 */
export function scopeOmniRouteRequestToOrigin(params: {
  baseUrl: string;
  providerBaseUrl: string;
  request?: unknown;
}): { sharesProviderOrigin: boolean; request?: unknown } {
  const targetUrl = URL.parse(params.baseUrl);
  if (targetUrl?.protocol !== "http:" && targetUrl?.protocol !== "https:") {
    throw new Error("Invalid URL: must be http or https");
  }
  const providerUrl = URL.parse(params.providerBaseUrl);
  const sharesProviderOrigin = providerUrl?.protocol === targetUrl.protocol &&
    providerUrl.origin === targetUrl.origin;
  if (sharesProviderOrigin) {
    return { sharesProviderOrigin, request: params.request };
  }
  const request = readRequest(params.request);
  let proxy = request?.proxy;
  if (proxy?.mode === "explicit-proxy") {
    // OpenClaw applies an explicit proxy's TLS settings to the destination,
    // so they belong to the provider origin like `request.tls`.
    const { tls: _targetTls, ...routing } = proxy;
    proxy = routing;
  }
  return {
    sharesProviderOrigin,
    request: {
      allowPrivateNetwork: request?.allowPrivateNetwork,
      proxy,
    },
  };
}

export function resolveOmniRouteHttpRequestConfig(params: {
  baseUrl: string;
  defaultBaseUrl: string;
  request?: unknown;
  defaultHeaders?: Record<string, string>;
  ssrfPolicy?: SsrFPolicy;
}): {
  baseUrl: string;
  headers: Headers;
  ssrfPolicy?: SsrFPolicy;
  dispatcherPolicy?: DispatcherPolicy;
} {
  const baseUrl = normalizeBaseUrl(params.baseUrl, params.defaultBaseUrl);
  const request = readRequest(params.request);
  const headers = new Headers(params.defaultHeaders);
  for (const [key, value] of Object.entries(readRequestHeaders(request))) {
    headers.set(key, value);
  }
  applyRequestAuth(headers, request);

  return {
    baseUrl,
    headers,
    ssrfPolicy: mergeSsrFPolicies(
      request?.allowPrivateNetwork === false
        ? undefined
        : ssrfPolicyFromHttpBaseUrlAllowedHostname(baseUrl),
      ssrfPolicyFromPrivateNetworkOptIn(
        request?.allowPrivateNetwork === true ? true : undefined,
      ),
      params.ssrfPolicy,
    ),
    dispatcherPolicy: readDispatcherPolicy(request),
  };
}

export async function postOmniRouteJson(params: {
  url: string;
  headers: Headers;
  body: unknown;
  timeoutMs?: number;
  signal?: AbortSignal;
  ssrfPolicy?: SsrFPolicy;
  dispatcherPolicy?: DispatcherPolicy;
}): Promise<{ response: Response; release: () => Promise<void> }> {
  const headers = new Headers(params.headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const { response, release } = await fetchWithSsrFGuard(withRedirectScopedDispatcher({
    url: params.url,
    init: {
      method: "POST",
      headers,
      body: JSON.stringify(params.body),
    },
    timeoutMs: params.timeoutMs,
    signal: params.signal,
    policy: params.ssrfPolicy,
    dispatcherPolicy: params.dispatcherPolicy,
    auditContext: "omniroute.provider",
  }));
  return { response, release };
}

export async function getOmniRouteJson(params: {
  url: string;
  headers?: HeadersInit;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxRedirects?: number;
  ssrfPolicy?: SsrFPolicy;
  dispatcherPolicy?: DispatcherPolicy;
}): Promise<{ response: Response; release: () => Promise<void> }> {
  const { response, release } = await fetchWithSsrFGuard(withRedirectScopedDispatcher({
    url: params.url,
    init: {
      method: "GET",
      headers: params.headers,
    },
    ...(params.maxRedirects !== undefined ? { maxRedirects: params.maxRedirects } : {}),
    timeoutMs: params.timeoutMs,
    signal: params.signal,
    policy: params.ssrfPolicy,
    dispatcherPolicy: params.dispatcherPolicy,
    auditContext: "omniroute.catalog",
  }));
  return { response, release };
}

export type OmniRouteJsonReadOptions = {
  maxBytes?: number;
  chunkTimeoutMs?: number;
  maxDataArrayItems?: number;
  maxJsonStructureItems?: number;
};

type OmniRouteJsonEndpointReadOptions = Required<
  Pick<OmniRouteJsonReadOptions, "maxBytes" | "chunkTimeoutMs">
> & Pick<OmniRouteJsonReadOptions, "maxJsonStructureItems">;

const MEBIBYTE = 1024 * 1024;
const DEFAULT_OMNIROUTE_JSON_READ_OPTIONS = {
  maxBytes: 8 * MEBIBYTE,
  chunkTimeoutMs: 30_000,
} as const;

export const OMNIROUTE_JSON_READ_OPTIONS = {
  catalog: {
    maxBytes: 4 * MEBIBYTE,
    chunkTimeoutMs: 5_000,
  },
  catalogAudit: {
    maxBytes: 4 * MEBIBYTE,
    chunkTimeoutMs: 5_000,
  },
  embeddings: {
    maxBytes: 16 * MEBIBYTE,
    chunkTimeoutMs: 30_000,
  },
  imageGeneration: {
    maxBytes: 32 * MEBIBYTE,
    chunkTimeoutMs: 30_000,
    maxJsonStructureItems: 256,
  },
  videoGeneration: {
    // A default 16 MiB video expands to about 21.4 MiB in base64, plus JSON.
    maxBytes: 24 * MEBIBYTE,
    chunkTimeoutMs: 30_000,
    maxJsonStructureItems: 256,
  },
  musicGeneration: {
    // A default 16 MiB audio track expands to about 21.4 MiB in base64, plus JSON.
    maxBytes: 24 * MEBIBYTE,
    chunkTimeoutMs: 30_000,
  },
  speech: {
    maxBytes: 16 * MEBIBYTE,
    chunkTimeoutMs: 30_000,
  },
  webSearch: {
    maxBytes: 4 * MEBIBYTE,
    chunkTimeoutMs: 30_000,
  },
  webFetch: {
    maxBytes: 8 * MEBIBYTE,
    chunkTimeoutMs: 30_000,
  },
  webFetchError: {
    maxBytes: 64 * 1024,
    chunkTimeoutMs: 5_000,
  },
} as const satisfies Record<string, OmniRouteJsonEndpointReadOptions>;

async function readOmniRouteJsonBytes(
  response: Response,
  operation: string,
  maxBytes: number,
  chunkTimeoutMs: number | undefined,
): Promise<Uint8Array> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError(`OmniRoute JSON maxBytes must be a non-negative safe integer: ${maxBytes}`);
  }
  const reader = response.body?.getReader();
  if (!reader) {
    return new Uint8Array();
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const readChunk = () => {
    if (chunkTimeoutMs === undefined) {
      return reader.read();
    }
    return new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
      const timeout = setTimeout(() => {
        const error = new Error(`${operation} response stalled: no data received for ${chunkTimeoutMs}ms`);
        void reader.cancel(error).catch(() => undefined);
        reject(error);
      }, chunkTimeoutMs);
      void reader.read().then(
        (result) => {
          clearTimeout(timeout);
          resolve(result);
        },
        (error) => {
          clearTimeout(timeout);
          reject(error);
        },
      );
    });
  };
  try {
    for (;;) {
      const { done, value } = await readChunk();
      if (done) {
        break;
      }
      size += value?.byteLength ?? 0;
      if (size > maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw new Error(`${operation} response exceeded ${maxBytes} bytes (${size} bytes received)`);
      }
      if (value?.byteLength) {
        chunks.push(value);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function readOmniRouteBytes(
  response: Response,
  operation: string,
  options: OmniRouteJsonReadOptions = DEFAULT_OMNIROUTE_JSON_READ_OPTIONS,
): Promise<Uint8Array> {
  return readOmniRouteJsonBytes(
    response,
    operation,
    options.maxBytes ?? DEFAULT_OMNIROUTE_JSON_READ_OPTIONS.maxBytes,
    options.chunkTimeoutMs ?? DEFAULT_OMNIROUTE_JSON_READ_OPTIONS.chunkTimeoutMs,
  );
}

export async function readOmniRouteText(
  response: Response,
  operation: string,
  options: OmniRouteJsonReadOptions = DEFAULT_OMNIROUTE_JSON_READ_OPTIONS,
): Promise<string> {
  const bytes = await readOmniRouteBytes(response, operation, options);
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

function findJsonStringEnd(source: string, start: number): number {
  for (let index = start + 1; index < source.length; index += 1) {
    if (source[index] === "\\") {
      index += 1;
    } else if (source[index] === '"') {
      return index;
    }
  }
  return source.length;
}

function jsonStringEquals(
  source: string,
  start: number,
  end: number,
  expected: string,
): boolean {
  try {
    return JSON.parse(source.slice(start, end + 1)) === expected;
  } catch {
    return false;
  }
}

function skipJsonWhitespace(source: string, start: number): number {
  let index = start;
  while (
    source[index] === " " ||
    source[index] === "\t" ||
    source[index] === "\n" ||
    source[index] === "\r"
  ) {
    index += 1;
  }
  return index;
}

function assertJsonStructureItemLimit(
  source: string,
  maxItems: number,
  operation: string,
): void {
  if (!Number.isSafeInteger(maxItems) || maxItems < 0) {
    throw new RangeError(
      `OmniRoute JSON maxJsonStructureItems must be a non-negative safe integer: ${maxItems}`,
    );
  }
  let itemCount = 0;
  for (let index = 0; index < source.length; index += 1) {
    const token = source[index];
    if (token === '"') {
      index = findJsonStringEnd(source, index);
    } else if (token === "{" || token === "[" || token === ",") {
      // Each container opening or separator represents another object, array,
      // member, or element without allocating the parsed structure first.
      itemCount += 1;
      if (itemCount > maxItems) {
        throw new Error(`${operation} response exceeded JSON structure item limit of ${maxItems}`);
      }
    }
  }
}

function assertJsonArrayItemLimit(
  source: string,
  start: number,
  maxItems: number,
  operation: string,
): number {
  let index = skipJsonWhitespace(source, start + 1);
  if (source[index] === "]") {
    return index;
  }
  let itemCount = 1;
  if (itemCount > maxItems) {
    throw new Error(`${operation} response exceeded data item limit of ${maxItems}`);
  }
  let nestedDepth = 0;
  for (; index < source.length; index += 1) {
    const token = source[index];
    if (token === '"') {
      index = findJsonStringEnd(source, index);
    } else if (token === "[" || token === "{") {
      nestedDepth += 1;
    } else if (token === "]") {
      if (nestedDepth === 0) {
        return index;
      }
      nestedDepth -= 1;
    } else if (token === "}") {
      if (nestedDepth > 0) {
        nestedDepth -= 1;
      }
    } else if (token === "," && nestedDepth === 0) {
      itemCount += 1;
      if (itemCount > maxItems) {
        throw new Error(`${operation} response exceeded data item limit of ${maxItems}`);
      }
    }
  }
  return index;
}

function assertTopLevelDataArrayItemLimit(
  source: string,
  maxItems: number,
  operation: string,
): void {
  if (!Number.isSafeInteger(maxItems) || maxItems < 0) {
    throw new RangeError(
      `OmniRoute JSON maxDataArrayItems must be a non-negative safe integer: ${maxItems}`,
    );
  }
  let depth = 0;
  let previousSignificantToken = "";
  for (let index = 0; index < source.length; index += 1) {
    const token = source[index];
    if (token === " " || token === "\t" || token === "\n" || token === "\r") {
      continue;
    }
    if (token === '"') {
      const end = findJsonStringEnd(source, index);
      if (depth === 1 && (previousSignificantToken === "{" || previousSignificantToken === ",")) {
        let valueStart = skipJsonWhitespace(source, end + 1);
        if (source[valueStart] === ":") {
          valueStart = skipJsonWhitespace(source, valueStart + 1);
          if (
            source[valueStart] === "[" &&
            jsonStringEquals(source, index, end, "data")
          ) {
            index = assertJsonArrayItemLimit(source, valueStart, maxItems, operation);
            previousSignificantToken = "]";
            continue;
          }
        }
      }
      index = end;
      previousSignificantToken = '"';
      continue;
    }
    if (token === "{" || token === "[") {
      depth += 1;
    } else if (token === "}" || token === "]") {
      depth -= 1;
    }
    previousSignificantToken = token;
  }
}

export async function readOmniRouteJson(
  response: Response,
  operation: string,
  options: OmniRouteJsonReadOptions = DEFAULT_OMNIROUTE_JSON_READ_OPTIONS,
): Promise<unknown> {
  // All provider responses must stay bounded. Endpoint-specific callers can
  // raise the default for known larger payloads, but never opt out of a limit.
  const bytes = await readOmniRouteBytes(response, operation, options);
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${operation} returned invalid JSON`);
  }
  if (options.maxJsonStructureItems !== undefined) {
    assertJsonStructureItemLimit(source, options.maxJsonStructureItems, operation);
  }
  if (options.maxDataArrayItems !== undefined) {
    assertTopLevelDataArrayItemLimit(source, options.maxDataArrayItems, operation);
  }
  try {
    return JSON.parse(source);
  } catch {
    throw new Error(`${operation} returned invalid JSON`);
  }
}

export async function assertOmniRouteOk(response: Response, operation: string): Promise<void> {
  if (!response.ok) {
    throw new Error(`${operation}: HTTP ${response.status}`);
  }
}

const MAX_GENERATED_MUSIC_DOWNLOAD_BYTES = 16 * MEBIBYTE;

function normalizeAudioMimeType(value: string | null | undefined): string | undefined {
  const normalized = value?.split(";", 1)[0]?.trim().toLowerCase();
  if (!normalized || normalized === "application/octet-stream" || normalized === "binary/octet-stream") {
    return undefined;
  }
  if (!normalized.startsWith("audio/")) {
    throw new Error(`OmniRoute generated music download returned a non-audio MIME type: ${normalized}`);
  }
  return normalized;
}

export async function downloadOmniRouteMusicAsset(params: {
  url: string;
  timeoutMs?: number;
  mimeType?: string;
  maxBytes?: number;
  chunkTimeoutMs?: number;
}): Promise<{ buffer: Buffer; mimeType: string }> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(params.url);
  } catch {
    throw new Error("OmniRoute generated music URL is invalid");
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new Error("OmniRoute generated music URL must use http or https");
  }

  const { response, release } = await fetchWithSsrFGuard({
    url: parsedUrl.toString(),
    init: { method: "GET" },
    timeoutMs: params.timeoutMs,
    mode: "strict",
    auditContext: "omniroute.music-generation.download",
  });
  try {
    await assertOmniRouteOk(response, "OmniRoute generated music download failed");
    const responseMimeType = normalizeAudioMimeType(response.headers.get("content-type"));
    const declaredMimeType = normalizeAudioMimeType(params.mimeType);
    const mimeType = responseMimeType ?? declaredMimeType;
    if (!mimeType) {
      throw new Error("OmniRoute generated music download did not identify an audio MIME type");
    }
    const bytes = await readOmniRouteBytes(response, "OmniRoute generated music download", {
      maxBytes: params.maxBytes ?? MAX_GENERATED_MUSIC_DOWNLOAD_BYTES,
      chunkTimeoutMs: params.chunkTimeoutMs ?? OMNIROUTE_JSON_READ_OPTIONS.musicGeneration.chunkTimeoutMs,
    });
    return { buffer: Buffer.from(bytes), mimeType };
  } finally {
    await release();
  }
}

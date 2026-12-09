import { fetchWithSsrFGuard, type SsrFPolicy } from "openclaw/plugin-sdk/ssrf-runtime";
type DispatcherPolicy = {
    mode: "direct";
    connect?: Record<string, unknown>;
} | {
    mode: "env-proxy";
    connect?: Record<string, unknown>;
    proxyTls?: Record<string, unknown>;
} | {
    mode: "explicit-proxy";
    proxyUrl: string;
    proxyTls?: Record<string, unknown>;
};
type GuardedFetchOptions = Parameters<typeof fetchWithSsrFGuard>[0];
/**
 * Add a per-hop dispatcher so a redirect to another origin does not reuse the
 * request's TLS settings. OpenClaw strips sensitive headers on such a redirect
 * but otherwise keeps the dispatcher policy. The hook returns an explicit
 * policy for every hop, because the guard falls back to `dispatcherPolicy`
 * when it returns nothing.
 */
export declare function withRedirectScopedDispatcher(options: GuardedFetchOptions): GuardedFetchOptions;
/**
 * Scope provider-wide request settings to a capability-specific endpoint.
 * Only an endpoint on the provider's origin inherits provider credentials,
 * headers, auth, and target TLS; another origin keeps proxy routing and
 * private-network policy only.
 */
export declare function scopeOmniRouteRequestToOrigin(params: {
    baseUrl: string;
    providerBaseUrl: string;
    request?: unknown;
}): {
    sharesProviderOrigin: boolean;
    request?: unknown;
};
export declare function resolveOmniRouteHttpRequestConfig(params: {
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
};
export declare function postOmniRouteJson(params: {
    url: string;
    headers: Headers;
    body: unknown;
    timeoutMs?: number;
    signal?: AbortSignal;
    ssrfPolicy?: SsrFPolicy;
    dispatcherPolicy?: DispatcherPolicy;
}): Promise<{
    response: Response;
    release: () => Promise<void>;
}>;
export declare function getOmniRouteJson(params: {
    url: string;
    headers?: HeadersInit;
    signal?: AbortSignal;
    timeoutMs?: number;
    maxRedirects?: number;
    ssrfPolicy?: SsrFPolicy;
    dispatcherPolicy?: DispatcherPolicy;
}): Promise<{
    response: Response;
    release: () => Promise<void>;
}>;
export type OmniRouteJsonReadOptions = {
    maxBytes?: number;
    chunkTimeoutMs?: number;
    maxDataArrayItems?: number;
    maxJsonStructureItems?: number;
};
export declare const OMNIROUTE_JSON_READ_OPTIONS: {
    readonly catalog: {
        readonly maxBytes: number;
        readonly chunkTimeoutMs: 5000;
    };
    readonly catalogAudit: {
        readonly maxBytes: number;
        readonly chunkTimeoutMs: 5000;
    };
    readonly embeddings: {
        readonly maxBytes: number;
        readonly chunkTimeoutMs: 30000;
    };
    readonly imageGeneration: {
        readonly maxBytes: number;
        readonly chunkTimeoutMs: 30000;
        readonly maxJsonStructureItems: 256;
    };
    readonly videoGeneration: {
        readonly maxBytes: number;
        readonly chunkTimeoutMs: 30000;
        readonly maxJsonStructureItems: 256;
    };
    readonly musicGeneration: {
        readonly maxBytes: number;
        readonly chunkTimeoutMs: 30000;
    };
    readonly speech: {
        readonly maxBytes: number;
        readonly chunkTimeoutMs: 30000;
    };
    readonly webSearch: {
        readonly maxBytes: number;
        readonly chunkTimeoutMs: 30000;
    };
    readonly webFetch: {
        readonly maxBytes: number;
        readonly chunkTimeoutMs: 30000;
    };
    readonly webFetchError: {
        readonly maxBytes: number;
        readonly chunkTimeoutMs: 5000;
    };
};
export declare function readOmniRouteBytes(response: Response, operation: string, options?: OmniRouteJsonReadOptions): Promise<Uint8Array>;
export declare function readOmniRouteText(response: Response, operation: string, options?: OmniRouteJsonReadOptions): Promise<string>;
export declare function readOmniRouteJson(response: Response, operation: string, options?: OmniRouteJsonReadOptions): Promise<unknown>;
export declare function assertOmniRouteOk(response: Response, operation: string): Promise<void>;
export declare function downloadOmniRouteMusicAsset(params: {
    url: string;
    timeoutMs?: number;
    mimeType?: string;
    maxBytes?: number;
    chunkTimeoutMs?: number;
}): Promise<{
    buffer: Buffer;
    mimeType: string;
}>;
export {};
//# sourceMappingURL=http.d.ts.map
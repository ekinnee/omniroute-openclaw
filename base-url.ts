// Shared OmniRoute endpoint precedence for every plugin-owned capability.
import {
  OMNIROUTE_BASE_URL_ENV_VAR,
  OMNIROUTE_DEFAULT_BASE_URL,
  OMNIROUTE_INSECURE_LOCAL_BASE_URL,
  OMNIROUTE_PROVIDER_ID,
} from "./models.js";

type OmniRouteEndpointConfig = {
  baseUrl?: unknown;
  request?: { allowInsecureHttp?: unknown };
};

function readConfiguredEndpoint(config: unknown): OmniRouteEndpointConfig | undefined {
  return (config as {
    models?: { providers?: Record<string, OmniRouteEndpointConfig | undefined> };
  } | undefined)?.models?.providers?.[OMNIROUTE_PROVIDER_ID];
}

export function normalizeOmniRouteBaseUrl(value: unknown): string {
  return typeof value === "string" && value.trim()
    ? value.trim().replace(/\/+$/, "")
    : OMNIROUTE_DEFAULT_BASE_URL;
}

/** Removes credentials, query strings, and fragments before an endpoint is rendered. */
export function redactOmniRouteBaseUrl(value: string): string {
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "[invalid base URL]";
  }
}

export function resolveOmniRouteBaseUrl(params: {
  config?: unknown;
  env?: Record<string, string | undefined>;
  overrideBaseUrl?: unknown;
}): string {
  // Memory search's remote endpoint is deliberately more specific than the
  // provider-wide endpoint. Preserve its current override semantics first.
  if (params.overrideBaseUrl !== undefined && params.overrideBaseUrl !== null) {
    return normalizeOmniRouteBaseUrl(params.overrideBaseUrl);
  }

  const configuredEndpoint = readConfiguredEndpoint(params.config);
  const configuredBaseUrl = normalizeOmniRouteBaseUrl(configuredEndpoint?.baseUrl);
  const allowInsecureHttp = configuredEndpoint?.request?.allowInsecureHttp === true;
  // Older onboarding persisted the former cleartext default. Do not mistake
  // that generated value for a deliberate endpoint choice after upgrading.
  if (
    configuredBaseUrl !== OMNIROUTE_DEFAULT_BASE_URL &&
    configuredBaseUrl !== OMNIROUTE_INSECURE_LOCAL_BASE_URL
  ) {
    return configuredBaseUrl;
  }
  if (
    configuredBaseUrl === OMNIROUTE_INSECURE_LOCAL_BASE_URL &&
    allowInsecureHttp
  ) {
    return configuredBaseUrl;
  }

  const resolvedBaseUrl = normalizeOmniRouteBaseUrl(
    (params.env ?? process.env)[OMNIROUTE_BASE_URL_ENV_VAR] ?? OMNIROUTE_DEFAULT_BASE_URL,
  );
  // The exact legacy environment value needs the same explicit opt-in.
  return resolvedBaseUrl === OMNIROUTE_INSECURE_LOCAL_BASE_URL && !allowInsecureHttp
    ? OMNIROUTE_DEFAULT_BASE_URL
    : resolvedBaseUrl;
}

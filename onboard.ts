// OmniRoute setup helpers for API-key onboarding.
import type { OpenClawConfig } from "openclaw/plugin-sdk/plugin-entry";
import {
  OMNIROUTE_DEFAULT_BASE_URL,
  OMNIROUTE_INSECURE_LOCAL_BASE_URL,
  OMNIROUTE_PROVIDER_ID,
} from "./models.js";

export function applyOmniRouteProviderConfig(cfg: OpenClawConfig): OpenClawConfig {
  const existingProvider = cfg.models?.providers?.[OMNIROUTE_PROVIDER_ID];
  const existingRequest = existingProvider?.request as
    | { allowInsecureHttp?: unknown }
    | undefined;
  const configuredBaseUrl = existingProvider?.baseUrl;
  // Upgrade the exact value written by older onboarding unless the operator
  // has explicitly accepted cleartext local transport.
  const baseUrl =
    configuredBaseUrl === OMNIROUTE_INSECURE_LOCAL_BASE_URL &&
    existingRequest?.allowInsecureHttp !== true
      ? OMNIROUTE_DEFAULT_BASE_URL
      : configuredBaseUrl ?? OMNIROUTE_DEFAULT_BASE_URL;

  return {
    ...cfg,
    models: {
      ...cfg.models,
      mode: cfg.models?.mode ?? "merge",
      providers: {
        ...cfg.models?.providers,
        [OMNIROUTE_PROVIDER_ID]: {
          ...existingProvider,
          api: existingProvider?.api ?? "openai-completions",
          baseUrl,
          models: existingProvider?.models ?? [],
        },
      },
    },
  };
}

export function applyOmniRouteConfig(cfg: OpenClawConfig): OpenClawConfig {
  return applyOmniRouteProviderConfig(cfg);
}

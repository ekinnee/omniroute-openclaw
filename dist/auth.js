// Public-SDK-compatible OmniRoute credential resolution.
import { resolveApiKeyForProvider, } from "openclaw/plugin-sdk/agent-runtime";
import * as providerAuth from "openclaw/plugin-sdk/provider-auth";
import { OMNIROUTE_API_KEY_ENV_VAR, OMNIROUTE_PROVIDER_ID, } from "./models.js";
function readConfiguredProviderCredential(cfg) {
    const provider = cfg
        ?.models?.providers?.[OMNIROUTE_PROVIDER_ID];
    return provider?.apiKey;
}
function hasDirectCredential(cfg) {
    return Boolean(providerAuth.hasConfiguredSecretInput(readConfiguredProviderCredential(cfg)) ||
        providerAuth.resolveEnvApiKey(OMNIROUTE_PROVIDER_ID)?.apiKey ||
        process.env[OMNIROUTE_API_KEY_ENV_VAR]);
}
// OpenClaw still calls synchronous readiness hooks through its deprecated
// synchronous helpers, and requires one for speech, until its January 2027
// release removes them. Async readiness below is the supported path.
export function isOmniRouteConfigured(params) {
    return hasDirectCredential(params.cfg) ||
        providerAuth.isProviderAuthProfileConfigured({
            provider: OMNIROUTE_PROVIDER_ID,
            agentDir: params.agentDir,
        });
}
export async function isOmniRouteConfiguredAsync(params) {
    if (hasDirectCredential(params.cfg))
        return true;
    return await providerAuth.isProviderAuthProfileConfiguredAsync({
        provider: OMNIROUTE_PROVIDER_ID,
        agentDir: params.agentDir,
    });
}
export async function resolveOmniRouteApiKey(params) {
    const resolved = await resolveApiKeyForProvider({
        provider: OMNIROUTE_PROVIDER_ID,
        cfg: params.cfg,
        agentDir: params.agentDir,
        workspaceDir: params.workspaceDir,
        store: params.store,
    });
    return resolved.apiKey;
}
//# sourceMappingURL=auth.js.map
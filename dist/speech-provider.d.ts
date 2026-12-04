import type { SpeechProviderPlugin } from "openclaw/plugin-sdk/core";
type SpeechProvider = SpeechProviderPlugin;
type AsyncSpeechProvider = SpeechProvider & {
    isConfiguredAsync: (ctx: Parameters<SpeechProvider["isConfigured"]>[0]) => Promise<boolean>;
};
export declare function buildOmniRouteSpeechProvider(): AsyncSpeechProvider;
export {};
//# sourceMappingURL=speech-provider.d.ts.map
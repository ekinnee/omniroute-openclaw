import type { OpenClawPluginApi } from "openclaw/plugin-sdk/plugin-entry";
/** Removes Markdown decoration for OpenClaw's plain-text extract mode. */
export declare function markdownToText(markdown: string): string;
type WebFetchProviderPlugin = Parameters<OpenClawPluginApi["registerWebFetchProvider"]>[0];
export declare function createOmniRouteWebFetchProvider(): WebFetchProviderPlugin;
export {};
//# sourceMappingURL=web-fetch-provider.d.ts.map
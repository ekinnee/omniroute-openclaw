# OmniRoute Support Roadmap

This plugin should eventually expose every OmniRoute capability that has a stable OpenClaw plugin integration point. OmniRoute publishes one OpenAI-compatible gateway at `http://localhost:20128/v1`, plus additional compatibility endpoints for Anthropic, Gemini, Ollama, search, media, files, batches, and provider-specific routes.

OpenClaw's provider plugin guidance says provider plugins own model catalogs, auth, dynamic model resolution, transport/config normalization, tool-schema cleanup, usage reporting, and related provider behavior. The SDK also exposes registration points for modality-specific model catalogs, embeddings, speech, media understanding, realtime transcription, image generation, music generation, video generation, web fetch, and web search.

## Current Scope

- Provider id: `omniroute`
- Default base URL: `https://localhost:20128/v1`; the former `http://localhost:20128/v1` endpoint also requires `request.allowInsecureHttp: true` and is intended only for trusted single-user hosts
- Base URL precedence: an embedding `remote.baseUrl` override wins for that memory integration; otherwise an explicit non-default `models.providers.omniroute.baseUrl` wins, followed by `OMNIROUTE_BASE_URL`, then the localhost default. The same provider-wide rule applies to discovery, chat, image/video/music generation, speech, batch transcription, web fetch, web search, usage, and the catalog audit.
- Auth: API key through `OMNIROUTE_API_KEY`
- Text model API: `openai-completions`
- Live chat model discovery: `GET /v1/models`
- Read-only catalog metadata audit: `omniroute-catalog-audit`
- Bundled agent skill: `omniroute-diagnostics`, for troubleshooting and sanitized bug reports
- Provider quota usage: `GET /api/usage/om-usage?format=json`, scoped to the configured API key and gateway-selected connection; raw quota consumption, with bounded same-response legacy text compatibility
- Embedding provider: `omniroute`, backed by `POST /v1/embeddings`
- Image generation and editing provider: `omniroute`, backed by `POST /v1/images/generations` and `POST /v1/images/edits`
- Video generation provider: `omniroute`, backed by `POST /v1/videos/generations`
- Music generation provider: `omniroute`, backed by `POST /v1/music/generations` for prompt-only generation with inline or hosted audio materialization
- Speech provider: `omniroute`, backed by `POST /v1/audio/speech`
- Web fetch provider: `omniroute`, backed by `POST /v1/web/fetch` with markdown extraction and bounded response handling
- Batch audio transcription provider: `omniroute`, backed by multipart `POST /v1/audio/transcriptions`; batch REST only, not realtime
- Web search provider: `omniroute`, backed by `POST /v1/search`
- Current plugin version: `4.0.2`
- Current catalog capability: authenticated image, video, and music model rows

The text provider uses OmniRoute's authenticated live model catalog and filters the response to chat-capable rows. The same authenticated response now publishes image, video, and music rows through `registerModelCatalogProvider`. `GET /v1/models` is authoritative: preserve its IDs and advertised capability objects exactly, do not hardcode `auto` or any other combo/default, and do not synthesize a static fallback when discovery is unavailable. Classification uses explicit type, endpoint, and output-modality metadata rather than model names. Chat rows lacking positive context and output limits are excluded from discovery until OmniRoute advertises both. No guessed windows such as 128k/16k are substituted. The catalog can differ by gateway upstream-provider configuration and API-key permissions. Audio/voice rows remain deferred until metadata supports reliable classification and an owning OpenClaw audio provider contract exists.

Reasoning controls are projected only from returned capability metadata. A thinking selector requires explicit `effort_tiers`; `supportsThinking` alone does not invent canonical effort levels. OpenClaw's off state maps to `reasoning_effort: "none"`; supported non-off levels pass through using the returned effort metadata. OpenClaw continues to own the configured/session default when no level is explicitly selected. Temperature suppression and arbitrary provider-specific flags remain future transport-level work, rather than catalog metadata passed through by this plugin.

The packaged catalog audit reads the same OpenClaw config, agent-scoped credentials, base URL, and request transport overrides as the plugin. It reports relevant metadata omissions without inventing replacements and never mutates configuration. The audit retains incomplete rows and their missing-field diagnostics even when discovery excludes them. This provides a plugin-owned way to distinguish an OmniRoute catalog gap from a downstream OpenClaw projection gap.

## Target Capability Map

| OmniRoute endpoint | OpenClaw capability | Status |
| --- | --- | --- |
| `GET /v1/models` | Live chat model/combo catalog | ✅ Initial support |
| `GET /v1/models` | Authenticated image/video/music catalog rows (`registerModelCatalogProvider`) | ✅ Initial support — audio/voice catalog rows deferred |
| `POST /v1/chat/completions` | OpenAI-compatible chat provider | ✅ Initial support |
| `POST /v1/embeddings` | Embedding provider | ✅ Initial support |
| `/v1/files`, `/v1/batches` | Async embedding batch runtime (`EmbeddingProviderBatchRuntime`) | ⏳ Public in the OpenClaw SDK from the `2026.10.10` floor ([OpenClaw #129625](https://github.com/openclaw/openclaw/pull/129625)); not implemented yet ([tracking issue #58](https://github.com/ekinnee/omniroute-openclaw/issues/58)) |
| `POST /v1/images/generations` | Image generation provider | ✅ Initial support |
| `GET /api/usage/om-usage` | Provider usage snapshot (`usageProviders`) | ✅ Initial support when API-key usage visibility is enabled |
| `POST /v1/images/edits` | Image editing | ✅ Supported with OmniRoute v3.8.11+ — one reference image with an edit-capable model; no masks or multiple references |
| `POST /v1/search` | Web search provider (`registerWebSearchProvider`) | ✅ Initial support |
| `POST /v1/audio/speech` | Speech provider (`registerSpeechProvider`) | ✅ Initial support — explicit model, supported voice, and bounded standard output formats |
| `POST /v1/web/fetch` | Web fetch provider (`registerWebFetchProvider`) | ✅ Initial support — public URL/extract-mode/max-character contract; provider selection, depth, selector wait, links, descriptions, and screenshots remain outside the current OpenClaw surface |
| `POST /v1/audio/transcriptions` | Batch audio transcription (`registerMediaUnderstandingProvider`) | ✅ Initial support — explicit model, multipart upload, and bounded transcript validation; not realtime |
| `POST /v1/videos/generations` | Video generation provider (`registerVideoGenerationProvider`) | ✅ Initial support |
| `POST /v1/music/generations` | Music generation provider (`registerMusicGenerationProvider`) | ✅ Initial support — prompt-only generation; edits and image-conditioned modes deferred |
| `POST /v1/responses` | No OpenClaw plugin surface — needs SDK PR | ⏳ Needs upstream PR |
| `POST /v1/completions` | No OpenClaw plugin surface — needs SDK PR | ⏳ Needs upstream PR |
| `POST /v1/messages` | No OpenClaw plugin surface — needs SDK PR | ⏳ Needs upstream PR |
| `POST /v1/rerank` | No OpenClaw plugin surface — needs SDK PR | ⏳ Needs upstream PR |
| `POST /v1/moderations` | No OpenClaw plugin surface — needs SDK PR | ⏳ Needs upstream PR |
| `/v1/providers/{provider}/...` | Provider-specific routing | Consider after live catalog |

## Implementation Order

### Plugin-side (OpenClaw SDK surface exists)

1. Keep live catalog handling aligned with OmniRoute's authenticated `GET /v1/models` response: preserve IDs exactly, include untyped chat/combo/provider rows, honor `supported_endpoints`, avoid synthesizing models, and scope cached discovery to the effective credential and auth profile.
2. Keep the packaged catalog audit aligned with discovery semantics so it exposes advertised fields, invalid rows, duplicate IDs, and relevant metadata gaps without defaults or credentials.
3. Project reasoning controls only from returned capability metadata. Normalize supported effort tiers conservatively; map an explicit off selection to `reasoning_effort: "none"`; do not infer temperature support or arbitrary provider-specific flags.
4. ~~Add authenticated modality-specific catalog rows through `registerModelCatalogProvider`~~ ✅ Done for image/video/music: reuse one authenticated raw catalog fetch across chat and media projections, preserve model IDs and provider-reported capability data, and do not create fallback media models. Audio/voice remains a future owner-bounded addition.
5. Keep embedding model handling explicit: filter `GET /v1/models` to embedding-capable rows, preserve ids exactly, include dimensionality in runtime/cache identity when OpenClaw provides it, and fail clearly when no embedding model is configured.
6. Add provider-owned `runtime.batchEmbed` handling for OmniRoute's `/v1/files` and `/v1/batches`. Preserve input order, honor host polling and timeout controls, and return `null` only when the host should use its existing inline fallback. Treat this as embedding-specific support, not a generic file/batch API. The public contract is available from the `2026.10.10` floor; the work is tracked in [#58](https://github.com/ekinnee/omniroute-openclaw/issues/58).
7. Keep image generation explicit: filter `GET /v1/models` to image-capable rows, preserve ids exactly, and pass size/count through to `/v1/images/generations`.
8. ~~Add image edits~~ ✅ Done for OmniRoute v3.8.11 and newer: send one reference image as a JSON data URL to `/v1/images/edits`. Require an explicitly selected edit-capable OmniRoute model; masks and multiple reference images remain unsupported.
9. ~~Add web search support~~ ✅ Done: map OpenClaw's `registerWebSearchProvider` contract to OmniRoute's `POST /v1/search`, preserve auth/base URL behavior, and keep response projection inside this plugin.
10. ~~Add batch transcription (STT)~~ ✅ Done: register via `registerMediaUnderstandingProvider`, map explicitly selected models to OmniRoute's multipart `POST /v1/audio/transcriptions`, preserve upload metadata through OpenClaw's public helper, and validate bounded transcript/error responses. This remains batch REST transcription, not realtime.
11. ~~Add speech (TTS): register via `registerSpeechProvider`, mapping to OmniRoute's `POST /v1/audio/speech`.~~ ✅ Done: explicit model selection, supported OpenAI-compatible voices/formats, guarded transport, and bounded response validation.
12. ~~Add web fetch~~ ✅ Done: register via `registerWebFetchProvider`, request OmniRoute markdown with metadata, project text mode through a plugin-local Markdown-to-text conversion adapted from OpenClaw 2026.7.1's that keeps code verbatim, preserve standard result fields, and reject blocked target hostnames before forwarding. Provider selection, depth, selector wait, links, descriptions, and screenshots remain deferred until the host contract exposes them.
13. ~~Add video generation~~ ✅ Done: register via `registerVideoGenerationProvider`, mapping to OmniRoute's `POST /v1/videos/generations`. Prefer decoded inline bytes when both inline data and a URL are returned; URL-only materialization remains tracked in [#50](https://github.com/ekinnee/omniroute-openclaw/issues/50).
14. ~~Add music generation~~ ✅ Done: register via `registerMusicGenerationProvider`, mapping prompt-only requests to OmniRoute's `POST /v1/music/generations`; materialize inline base64 and hosted URL results with bounded, SSRF-guarded transport. Edits and image-conditioned modes remain disabled until OmniRoute exposes a uniform contract.

### Upstream OpenClaw PRs needed (no plugin surface yet)

1. Propose `registerRerankProvider` SDK surface for `/v1/rerank`.
2. Propose `registerModerationProvider` SDK surface for `/v1/moderations`.
3. Propose generic file/batch provider surfaces for non-embedding uses of `/v1/files` and `/v1/batches`; asynchronous embedding batches are covered by the merged embedding runtime contract.
4. Propose Responses API, completions, and messages provider surfaces for `/v1/responses`, `/v1/completions`, `/v1/messages`.

## Compatibility Notes

- A direct-route HTTP 401 with exact structured code `provider_not_configured`
  is a terminal request/configuration failure, not a shared-key auth failure.
  The selected route still fails; healthy sibling routes remain usable. Other
  codes/statuses retain normal OpenClaw auth/failover handling.
  Verified host policies: 2026.10.10, 2026.11.1 and 2026.11.5-beta.1.

- Responses-backed text rows are discovered from OmniRoute's advertised
  `responses` endpoint token and keep their actual limits and capabilities.
  Requests still use OmniRoute's translating `/v1/chat/completions` endpoint;
  this does not add native Responses or Decisions transport.
- Live chat models declare `compat.supportsPromptCacheKey: true`, enabling
  OpenClaw's per-session cache key and eligibility for `cache-ttl` tool-result
  pruning. OpenClaw can send a lifetime field with `cacheRetention: "long"`.
  Set the model's `params.cacheRetention` to `"none"` to omit both request fields.
- Failed chat discovery returns an `unavailable` outcome for OpenClaw to retain
  and retry through its existing catalog owner, and no fabricated provider.
  Missing auth and successful empty listings remain distinct from failures.

- Image, video, music, and speech providers implement async readiness
  (`isConfiguredAsync`), which OpenClaw prefers, and the catalog audit prepares
  runtime config with `captureRuntimeConfigAsyncReader`. A failed async check is
  reported, never retried through a synchronous API. The providers keep their
  synchronous `isConfigured` hooks only for OpenClaw's deprecated synchronous
  helpers, which still call them, and speech's hook is still required on
  `2026.10.10`. OpenClaw's published retirement schedule removes those helpers
  and hooks in its first January 2027 stable release.
- Plugin-owned guarded requests reject target `request.tls` overrides combined with `request.proxy.mode: "explicit-proxy"`. The guarded explicit-proxy policy in OpenClaw 2026.10.10 through 2026.12.2 has no independent target TLS field. Full support needs a public SDK contract. This limitation applies to discovery, catalog audit, same-origin embeddings, image/video/music generation, same-origin speech, web fetch, and web search; a different-origin endpoint receives no target TLS, so the check does not apply to it. Batch transcription goes through OpenClaw's transcription helper and transport, which the plugin's check does not cover. Direct and environment-proxy transports support target TLS overrides on those paths.
- Web fetch is bounded by the plugin's guarded transport and rejects private, loopback, and other special-use target hostnames before forwarding. OpenClaw owns `maxChars` normalization and preserves only the standard text, final URL, content type, status, title, extractor, and truncation fields; OmniRoute's provider, depth, selector-wait, link, description, and screenshot fields therefore remain intentionally unprojected.
- OmniRoute accepts standard bearer API keys and also URL token compatibility modes, but this plugin should prefer bearer auth through OpenClaw's provider credential handling.
- `auto` is not special to this plugin. It is available only when the authenticated OmniRoute catalog advertises it, just like every other model or combo.
- Embeddings deliberately do not default to `auto`. The selected model and requested dimensionality are part of vector index identity; routing an embedding request to a model with different dimensions can invalidate existing indexes or fail at query time.
- An embedding `remote.baseUrl` on a different origin requires a dedicated `remote.apiKey` (`memory.search.remote.apiKey`). Embeddings inherit provider credentials, request headers, and target TLS settings only for a configured URL on the provider origin. Proxy routing and private-network policy also apply to alternate embedding endpoints.
- A speech `baseUrl` (`tts.providers.omniroute.baseUrl`) on a different origin requires a dedicated speech `apiKey`, under the same origin rule as embeddings. Speech readiness applies the same rule, so OpenClaw does not select OmniRoute for an endpoint that synthesis would reject.
- OpenClaw merges per-agent memory-search overrides and speech personas field by field, so a key or headers set for the default endpoint follow an override that changes only the URL. The plugin receives only the merged values and cannot detect this; the fix belongs in OpenClaw's configuration merge. Configure a dedicated key with every different-origin override. A memory-search override must also set its own `remote.headers`, using an empty map (`{}`) when none are needed, because a dedicated key alone does not clear inherited headers.
- With an explicit proxy, OpenClaw applies `request.proxy.tls` to the destination connection. The plugin sends it only to the provider origin, like `request.tls`.
- A redirect to another origin does not receive the request's target TLS settings. OpenClaw's guarded fetch strips sensitive headers on such a redirect but otherwise keeps the request's dispatcher policy, so the plugin supplies a per-hop `resolveDispatcherPolicy` (public from OpenClaw 2026.9.2). Same-origin hops keep the full policy. Other origins keep proxy routing and an environment proxy's `proxyTls`, but lose `request.tls` and an explicit proxy's `request.proxy.tls`, which OpenClaw applies to the destination.
- Image generation and editing deliberately do not default to `auto`. The selected model must support the requested operation. Editing requires OmniRoute v3.8.11 or newer, accepts exactly one reference image, sends it as a JSON data URL to `/v1/images/edits`, and does not currently support masks or multiple references. This version requirement applies to image editing, not to the plugin's other capabilities.
- Image `quality`, `background`, and `outputFormat` remain undeclared, so OpenClaw reports them as ignored overrides. OmniRoute's `/v1/models` response does not advertise per-model support for them, and OmniRoute forwards them only on some routes: its generic image handler drops `quality` except for DigitalOcean and forwards `background` only alongside an `output_format`. Live checks against OmniRoute v3.8.54 (2026-12-04) found that Codex GPT Image 2.5 Flare and Sunburst honor `background: "transparent"` and `quality: "high"` for generation; `low`, `medium`, and `auto` were indistinguishable. The v3.8.54 edit route drops both controls before dispatch, so edit behavior is untested until OmniRoute PR #20696 lands. Codex image routes return PNG only. Declaring these controls requires per-model, per-operation support metadata from OmniRoute (issue #102).
- OmniRoute's `/v1/models` includes chat, embedding, image, rerank, audio, moderation, video, music, and combo rows. The current text provider filters that source to chat-capable rows, the embedding provider filters it to embedding-capable rows, and the image generation provider filters it to image-capable rows; future catalog capability providers must filter the same source by their own endpoint capability. Speech synthesis and batch transcription currently require explicitly configured models rather than a synthetic audio catalog projection.
- Base URL precedence should remain consistent for local, remote, Docker, and cloud-hosted OmniRoute instances.
- Live discovery should be auth-gated and cached by normalized base URL, auth profile, and a non-reversible fingerprint of the effective discovery credential. There is no static model fallback for offline picker surfaces.
- The plugin composes its companion capability providers (embeddings, image generation, speech, batch transcription, web search, web fetch, video generation, and music generation) through the `register` hook of `definePluginEntry`; future capabilities with existing SDK registration points can register the same way, and a different entry helper is only worth revisiting if a future capability requires custom registration flow.

## Decision models: preparation only

An internal System One codec and deterministic tests are prepared for Jev-style
decisions. No decision provider or model catalog is registered. Activation awaits
upstream protocol/discovery agreement and a compatible host transport contract;
see [the preparation record](https://github.com/ekinnee/omniroute-openclaw/blob/main/docs/development/decision-provider-preparation.md).

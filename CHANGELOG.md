# Changelog

All notable changes to `@ekinnee/omniroute-provider` are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [4.1.0] - 2026-12-09

### Added

- OpenClaw sends its per-session `prompt_cache_key` for discovered OmniRoute
  chat models. The key stays the same from turn to turn until a session
  boundary such as compaction. These models are eligible for cache-TTL tool-result
  pruning when enabled. Set the model's `params.cacheRetention` to `"none"`
  to omit the key and lifetime fields
  ([PR #127](https://github.com/ekinnee/omniroute-openclaw/pull/127)).

### Changed

- The release workflow pins its actions to commit SHAs, drops the build job's
  `actions: write` permission, and shows and checks the packed tarball's
  SHA-256 at approval
  ([PR #131](https://github.com/ekinnee/omniroute-openclaw/pull/131)).
- The README explains the risk of the default plain-HTTP localhost endpoint on
  a shared host, and how to serve OmniRoute over HTTPS instead
  ([PR #133](https://github.com/ekinnee/omniroute-openclaw/pull/133)).

### Fixed

- Web search rejects a gateway response that returns more results than it
  requested, instead of converting every entry
  ([PR #129](https://github.com/ekinnee/omniroute-openclaw/pull/129)).
- Usage labels and summaries from the gateway show terminal control,
  bidirectional, and line-separator characters as visible `\uXXXX` escapes
  instead of passing them to the terminal
  ([PR #132](https://github.com/ekinnee/omniroute-openclaw/pull/132)).
- Usage reporting uses the provider's `request` headers, auth, proxy, TLS, and
  private-network settings, so a configured replacement credential is sent
  instead of the OmniRoute API key. It no longer uses OpenClaw's
  environment-proxy fetch: a host that reaches OmniRoute only through
  `HTTPS_PROXY` sets `models.providers.omniroute.request.proxy.mode` to
  `"env-proxy"`, as plugin discovery already requires. As with discovery, the
  Gateway must still resolve the OmniRoute hostname itself
  ([PR #128](https://github.com/ekinnee/omniroute-openclaw/pull/128)).
- Usage reporting no longer follows redirects from the gateway, so a gateway
  cannot send the usage request to another address
  ([PR #128](https://github.com/ekinnee/omniroute-openclaw/pull/128)).
- An explicitly selected `request.auth` override that resolves to an empty
  credential is an error for every plugin-owned request that carries the
  provider's auth settings, instead of falling back to the OmniRoute API key.
  Embedding and speech endpoints on a different origin don't receive those
  settings. OpenClaw 2026.11.5 and later do the same for
  chat; on older hosts, OpenClaw's own chat transport still drops the
  override and sends the API key
  ([PR #128](https://github.com/ekinnee/omniroute-openclaw/pull/128)).

## [4.0.2] - 2026-12-05

### Fixed

- Web fetch `text` extraction runs in linear time on pages with many code
  fences on one line, or with long runs of carriage returns or Unicode line
  separators. Such a page could block the Gateway's event loop for seconds. The
  extracted text is unchanged
  ([PR #121](https://github.com/ekinnee/omniroute-openclaw/pull/121)).
- The README's image generation example sets `agents.defaults.mediaModels.image`.
  It showed `agents.defaults.imageGenerationModel`, which OpenClaw `2026.10.10`
  rejects ([PR #124](https://github.com/ekinnee/omniroute-openclaw/pull/124)).
- The README and support roadmap no longer say the plugin rejects an
  explicit-proxy target TLS override for batch transcription, which goes through
  OpenClaw's transport. They now name web fetch among the requests the plugin
  does reject ([PR #124](https://github.com/ekinnee/omniroute-openclaw/pull/124)).
- Smaller documentation corrections: web search uses `POST /v1/search` only and
  always sends `model: "auto"`; `OMNIROUTE_API_KEY` is not required when
  OpenClaw already holds the key; the async embedding-batch contract is public
  from the `2026.10.10` floor; and the OmniRoute link names its current
  repository ([PR #124](https://github.com/ekinnee/omniroute-openclaw/pull/124)).

### Changed

- Type workarounds and repeated checks left over from the `2026.10.10` floor
  raise are removed. Runtime behavior is unchanged
  ([PR #122](https://github.com/ekinnee/omniroute-openclaw/pull/122)).

## [4.0.1] - 2026-12-04

### Fixed

- Usage authentication awaits OpenClaw's
  `resolveApiKeyCandidatesFromConfigAndStore` instead of the deprecated
  synchronous `resolveApiKeyFromConfigAndStore`, which made OpenClaw log a
  deprecation warning against the plugin. It returns the same first key and also
  resolves SecretRef-backed auth profiles. The replacement is available on the
  `2026.10.10` floor
  ([PR #118](https://github.com/ekinnee/omniroute-openclaw/pull/118)).

## [4.0.0] - 2026-12-04

### Fixed

- A redirect to another origin no longer receives the request's target TLS
  settings, such as a private CA or client certificate from `request.tls` or
  an explicit proxy's `request.proxy.tls`. Same-origin redirects keep them, and
  proxy routing is unchanged. This uses OpenClaw's public per-hop
  `resolveDispatcherPolicy`, which the `2026.10.10` floor provides
  ([PR #116](https://github.com/ekinnee/omniroute-openclaw/pull/116)).

### Changed

- **Breaking:** the minimum OpenClaw version is now `2026.10.10`, with peer and
  plugin API ranges `>=2026.10.10-0`. OpenClaw no longer maintains the `2026.7`
  line. Hosts on an older OpenClaw can stay on `3.1.0`
  ([PR #115](https://github.com/ekinnee/omniroute-openclaw/pull/115)).
- Provider readiness and the standalone catalog audit call OpenClaw's async
  auth and runtime-config APIs directly. The fallbacks for hosts without them
  are removed
  ([#88](https://github.com/ekinnee/omniroute-openclaw/issues/88),
  [PR #115](https://github.com/ekinnee/omniroute-openclaw/pull/115)).
- Errors and documentation name only the current configuration paths
  (`memory.search`, `tts.providers.omniroute`)
  ([PR #115](https://github.com/ekinnee/omniroute-openclaw/pull/115)).
- Stop importing `provider-web-fetch`, `music-generation`, and `provider-usage`,
  which OpenClaw made private, JavaScript-only SDK subpaths after July 2026.
  A future OpenClaw release could remove their exports, and a missing export
  stops the whole plugin from loading. Music generation now builds its asset
  directly, and usage takes its type from the public `core` subpath
  ([PR #115](https://github.com/ekinnee/omniroute-openclaw/pull/115)).
- Web fetch's `text` mode uses a plugin-local Markdown-to-text conversion
  adapted from OpenClaw 2026.7.1's. It keeps fenced and inline code verbatim
  and runs in linear time, so a hostile page cannot stall the Gateway. Two
  kinds of content were still quadratic until 4.0.2.
  Uncommon Markdown, such as tilde fences or escaped punctuation, is
  converted more coarsely than by newer OpenClaw releases
  ([PR #115](https://github.com/ekinnee/omniroute-openclaw/pull/115)).

## [3.1.0] - 2026-12-04

### Added

- Bundle an `omniroute-diagnostics` agent skill. It walks an OpenClaw agent
  through collecting versions and configuration without exposing credentials,
  running the catalog audit, summarizing Gateway logs, matching common symptoms,
  deciding whether OmniRoute, OpenClaw, or this plugin owns a problem, and
  drafting a sanitized bug report for the user to review. It is read-only by
  default, and bundled filters keep raw auth status and log message text out
  of the conversation. OpenClaw loads it
  from the plugin's `skills` manifest entry, available on the `2026.7.1` floor
  ([PR #111](https://github.com/ekinnee/omniroute-openclaw/pull/111)).

### Fixed

- Speech readiness applies the same origin rule as synthesis. A speech
  `baseUrl` on a different origin with only the shared OmniRoute key no longer
  reports ready, so OpenClaw does not select a provider that would fail
  ([PR #112](https://github.com/ekinnee/omniroute-openclaw/pull/112)).
- An embedding or speech endpoint on a different origin no longer receives
  explicit-proxy `request.proxy.tls`, which OpenClaw applies to the destination
  connection ([PR #112](https://github.com/ekinnee/omniroute-openclaw/pull/112)).
- The different-origin key errors name the configuration path for current
  OpenClaw (`memory.search.remote.apiKey`, `tts.providers.omniroute.apiKey`)
  and for older releases, including `2026.7.1`
  ([PR #112](https://github.com/ekinnee/omniroute-openclaw/pull/112)).
- The missing-model errors for embeddings and speech, and the unresolved
  SecretRef messages for their keys, name the current configuration paths
  (`memory.search.model`, `tts.providers.omniroute.model`) as well as the
  older ones ([PR #113](https://github.com/ekinnee/omniroute-openclaw/pull/113)).

### Changed

- Document current and older OpenClaw configuration paths for embeddings and
  speech, that different-origin endpoints no longer receive provider headers,
  authentication, or target TLS, and that OpenClaw's per-agent and persona
  merges carry a default key to an override that changes only the URL
  ([PR #112](https://github.com/ekinnee/omniroute-openclaw/pull/112)).

## [3.0.0] - 2026-12-04

### Fixed

- Scope speech credentials to the configured origin. A speech `baseUrl` on a
  different origin now requires a dedicated speech `apiKey` and no longer
  receives the shared OmniRoute key, provider request headers, provider
  authentication, or target TLS settings. Same-origin speech URLs keep using the
  provider credential. This applies the rule embeddings adopted in
  [PR #103](https://github.com/ekinnee/omniroute-openclaw/pull/103) ([PR #107](https://github.com/ekinnee/omniroute-openclaw/pull/107)).
- Scope embedding credentials to the configured origin. A
  `memorySearch.remote.baseUrl` on a different origin now requires a dedicated
  `memorySearch.remote.apiKey` and no longer receives the shared OmniRoute key,
  provider request headers, provider authentication, or target TLS settings.
  Same-origin embedding URLs keep using the provider credential; proxy routing
  and private-network policy still apply
  ([PR #103](https://github.com/ekinnee/omniroute-openclaw/pull/103)).
- Stop declaring `OMNIROUTE_BASE_URL` as a provider and web-search credential
  env var. OpenClaw treats those declarations as API-key candidates, so setting
  only the base URL sent it as the bearer token, even ahead of a configured
  `models.providers.omniroute.apiKey`. `OMNIROUTE_BASE_URL` still selects the
  gateway endpoint as documented
  ([PR #104](https://github.com/ekinnee/omniroute-openclaw/pull/104)).

### Changed

- Document why image `quality`, `background`, and `outputFormat` remain
  undeclared, with live OmniRoute v3.8.54 results for Codex GPT Image 2.5
  Flare and Sunburst
  ([#102](https://github.com/ekinnee/omniroute-openclaw/issues/102),
  [PR #108](https://github.com/ekinnee/omniroute-openclaw/pull/108)).

### Compatibility

- **Breaking:** an embedding `memorySearch.remote.baseUrl` or speech
  `baseUrl` on a different origin from the OmniRoute gateway now needs its own
  API key (`memorySearch.remote.apiKey` or the speech `apiKey`). Until one is
  set, those requests fail before dispatch instead of using the shared key.
  Same-origin and default configurations need no change.
- Minimum OpenClaw version remains `2026.7.1`.

## [2.5.0] - 2026-11-06

### Fixed

- Discover Responses-backed text models without losing their advertised context
  and output limits ([#94](https://github.com/ekinnee/omniroute-openclaw/issues/94),
  [PR #97](https://github.com/ekinnee/omniroute-openclaw/pull/97)).
- Keep a missing upstream provider's structured `provider_not_configured` 401
  from cooling down an otherwise healthy shared OmniRoute credential on hosts
  that invoke the provider classification hook. Genuine authentication failures
  retain normal handling ([#95](https://github.com/ekinnee/omniroute-openclaw/issues/95),
  [PR #98](https://github.com/ekinnee/omniroute-openclaw/pull/98)).
  Both user reports came from [Aaron Echols](https://github.com/dasunsrule32).
- Report failed chat discovery so newer hosts can retain and retry the last good
  listing; valid empty results and missing credentials remain distinct
  ([#96](https://github.com/ekinnee/omniroute-openclaw/issues/96), PR #97).
- Prefer nonempty decoded inline video bytes when a response also contains a
  URL. URL-only materialization and cleanup remain open in
  [#50](https://github.com/ekinnee/omniroute-openclaw/issues/50)
  ([PR #100](https://github.com/ekinnee/omniroute-openclaw/pull/100)).

### Added

- Prefer structured JSON usage from the gateway-selected provider's quotas,
  preserving raw consumption and reset times. Recognizable legacy text is
  supported on the same successful response; malformed JSON or HTTP failures
  cause no fallback request. JSON percentages can differ from cutoff-adjusted
  legacy percentages ([#79](https://github.com/ekinnee/omniroute-openclaw/issues/79),
  [PR #99](https://github.com/ekinnee/omniroute-openclaw/pull/99)).

### Internal preparation

- Include the pure, unregistered System One codec from
  [PR #92](https://github.com/ekinnee/omniroute-openclaw/pull/92).
  This does not enable Jev or native OpenAI Decisions; activation remains open
  in [#93](https://github.com/ekinnee/omniroute-openclaw/issues/93).

### Compatibility

- Minimum OpenClaw version remains `2026.7.1`. Its pre-existing provider-hook
  loader limitation prevents the #95 behavioral fix on that host; newer verified
  hosts are covered. This release does not add native Responses transport.

## [2.4.0] - 2026-10-22

### Added

- Honor `tools.web.search.maxResults` when a web-search call omits `count`,
  and show the effective default in the tool parameter description. Explicit
  counts retain their existing behavior; the unset default remains `5`
  ([PR #90](https://github.com/ekinnee/omniroute-openclaw/pull/90), requested by
  [sprintberlin](https://github.com/sprintberlin)).

### Fixed

- Prefer async public SDK auth checks for image, video, music, and speech
  readiness on newer OpenClaw hosts, avoiding the legacy speech-readiness
  deprecation warning on that path. Prepare standalone catalog-audit config
  asynchronously when the SDK supports it. Older hosts retain their supported
  synchronous paths without retrying failed async operations
  ([PR #89](https://github.com/ekinnee/omniroute-openclaw/pull/89)).

## [2.3.2] - 2026-10-05

### Fixed

- Updated catalog audit to use the public
  `openclaw/plugin-sdk/runtime-config-snapshot` SDK's `getRuntimeConfig`,
  restoring catalog-audit CLI loading on OpenClaw beta ([PR #83](https://github.com/ekinnee/omniroute-openclaw/pull/83)).
- Added regression coverage and a compatibility fixture verifying actual
  runtime configuration and default/named agent selection.

## [2.3.1] - 2026-09-30

### Fixed

- Declared `models` as the single ClawHub taxonomy category required for plugin
  publication while retaining media and web discovery terms in package
  keywords.
- Superseded the v2.3.0 registry publication, which ClawHub rejected before
  mutation because its manifest declared multiple categories.

## [2.3.0] - 2026-09-30

### Added

- Added authenticated image, video, and music model catalogs derived from one
  credential- and request-policy-scoped `GET /v1/models` response.
- Added prompt-only music generation through `POST /v1/music/generations`.
- Added text-to-speech through `POST /v1/audio/speech` with explicit model
  selection and MP3, Opus, and WAV response validation.
- Added web fetch through `POST /v1/web/fetch` using OpenClaw's public
  web-fetch contract and host-owned result normalization.
- Added batch audio transcription through `POST /v1/audio/transcriptions`.
- Added a packaged changelog covering the plugin's published history.

### Changed

- Replaced the unsupported top-level manifest `tags` field with package
  keywords and controlled ClawHub categories (`models`, `media`, and `web`).
- Centralized JSON request content-type defaults in the shared transport owner.

### Fixed

- Aligned catalog-audit classification with runtime discovery for canonical
  chat endpoint aliases and unknown model types.

## [2.2.0] - 2026-09-17

### Added

- Added image editing through OmniRoute `POST /v1/images/edits` for OmniRoute
  v3.8.11 and newer.

### Fixed

- Excluded chat catalog rows that omit required context or output limits.
- Preserved an explicit `capabilities.tool_calling: false` declaration.
- Bounded provider-usage response bodies to 32 KiB and normalized read failures.
- Rejected target TLS overrides combined with explicit-proxy mode before sending
  a plugin-owned request.

### Changed

- Hardened release publication, test gating, and pull-request labeling.
- Updated Vitest to 4.1.11.

## [2.1.4] - 2026-08-28

### Fixed

- Preserved OmniRoute web-search freshness and result content.
- Rejected malformed embedding responses with invalid vector indices.
- Bounded upstream JSON response bodies.
- Accepted inline OmniRoute video artifacts as valid generation results.
- Marked OmniRoute as an external provider in registration metadata.

## [2.1.3] - 2026-08-26

### Fixed

- Hardened base URL resolution and live model-discovery transport.
- Reused host-owned authentication and cancellation for web search.
- Corrected the remote-provider quickstart documentation.
- Made the OpenClaw build identity and prerelease-aware peer/API contract
  explicit and continuously verified.

### Added

- Added floor, latest, and beta packed-artifact compatibility coverage.

## [2.1.2] - 2026-08-24

### Fixed

- Preserved each discovered model's advertised reasoning-effort subset.
- Kept unsupported thinking levels disabled when `effort_tiers` is present.
- Normalized and deduplicated valid effort tiers while ignoring malformed or
  unknown values.

## [2.1.1] - 2026-08-20

### Added

- Added OmniRoute provider usage reporting.
- Added the provider capability roadmap and GitHub issue/PR intake automation.

### Fixed

- Used the configured API key for catalog discovery.
- Hardened the plugin test workflow and corrected plugin entrypoint guidance.

## [2.1.0] - 2026-08-18

### Added

- Added the read-only `omniroute-catalog-audit` executable.
- Added catalog diagnostics for invalid rows, duplicate IDs, and metadata gaps.
- Added redaction for sensitive connection details in audit output.
- Added packed-artifact compatibility checks against `openclaw@beta`.

### Fixed

- Made profile-backed discovery and runtime credential resolution honor the
  configured authentication profile order.

## [2.0.0] - 2026-08-18

### Changed

- Made the authenticated OmniRoute `GET /v1/models` response the sole source of
  truth for model and combo discovery.
- Preserved advertised IDs and thinking capabilities without synthesizing
  defaults or fallback catalog entries.
- Scoped discovery caching to the gateway URL, authentication profile, and a
  non-reversible credential fingerprint.

### Removed

- Removed the synthetic `omniroute/auto` catalog entry and automatic default
  model selection. Users must select a model advertised by their gateway.

## [1.0.2] - 2026-08-03

### Fixed

- Preserved configured onboarding model primaries.
- Rejected insecure TLS overrides and honored explicit private-network denial.
- Avoided caching empty live catalogs.
- Preserved resolved embedding credentials over remote authorization headers.

## [1.0.1] - 2026-07-22

### Fixed

- Corrected the provider count and restored video generation details in the
  ClawHub README.

## [1.0.0] - 2026-07-18

### Added

- Added OmniRoute web search with freshness, country, and language controls.
- Added text-to-video generation through `POST /v1/videos/generations`.
- Switched release publication to a built ClawPack artifact.

### Changed

- Logged live discovery failures through OpenClaw's subsystem logger.
- Consolidated model discovery in a shared `fetchOmniRouteModels` helper.

## [0.1.5] - 2026-07-18

### Changed

- Added logged live-discovery failures and shared model-fetching infrastructure.
- Switched the publisher from a legacy ZIP to a built ClawPack artifact.
- Tightened `auto` reasoning detection and preserved configured content types.

### Fixed

- Corrected the publisher's artifact-upload permission.

## [0.1.4] - 2026-07-18

### Added

- Added image generation through `POST /v1/images/generations`.
- Added live image-model filtering helpers and tests.

### Changed

- Raised the OpenClaw compatibility floor to 2026.5.22.

## [0.1.2] - 2026-07-18

### Fixed

- Removed a false-positive secret scan from a test assertion.

## [0.1.1] - 2026-07-17

### Added

- Added live chat-model discovery through `GET /v1/models`.
- Added compiled TypeScript output for ClawHub packaging.
- Added `OMNIROUTE_BASE_URL` support for custom gateways.

### Changed

- Retained `omniroute/auto` as the static fallback.
- Refreshed the README, ClawHub listing copy, and support roadmap.

## [0.1.0] - 2026-07-17

### Added

- Initial OpenClaw provider plugin for OmniRoute text inference.
- Added environment and onboarding-based API-key configuration.
- Added custom gateway configuration and the initial `omniroute/auto` model.

[Unreleased]: https://github.com/ekinnee/omniroute-openclaw/compare/v4.1.0...HEAD
[4.1.0]: https://github.com/ekinnee/omniroute-openclaw/compare/v4.0.2...v4.1.0
[4.0.2]: https://github.com/ekinnee/omniroute-openclaw/compare/v4.0.1...v4.0.2
[4.0.1]: https://github.com/ekinnee/omniroute-openclaw/compare/v4.0.0...v4.0.1
[4.0.0]: https://github.com/ekinnee/omniroute-openclaw/compare/v3.1.0...v4.0.0
[3.1.0]: https://github.com/ekinnee/omniroute-openclaw/compare/v3.0.0...v3.1.0
[3.0.0]: https://github.com/ekinnee/omniroute-openclaw/compare/v2.5.0...v3.0.0
[2.5.0]: https://github.com/ekinnee/omniroute-openclaw/compare/v2.4.0...v2.5.0
[2.4.0]: https://github.com/ekinnee/omniroute-openclaw/compare/v2.3.2...v2.4.0
[2.3.2]: https://github.com/ekinnee/omniroute-openclaw/compare/v2.3.1...v2.3.2
[2.3.1]: https://github.com/ekinnee/omniroute-openclaw/compare/v2.3.0...v2.3.1
[2.3.0]: https://github.com/ekinnee/omniroute-openclaw/compare/v2.2.0...v2.3.0
[2.2.0]: https://github.com/ekinnee/omniroute-openclaw/compare/v2.1.4...v2.2.0
[2.1.4]: https://github.com/ekinnee/omniroute-openclaw/compare/v2.1.3...v2.1.4
[2.1.3]: https://github.com/ekinnee/omniroute-openclaw/compare/v2.1.2...v2.1.3
[2.1.2]: https://github.com/ekinnee/omniroute-openclaw/compare/v2.1.1...v2.1.2
[2.1.1]: https://github.com/ekinnee/omniroute-openclaw/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/ekinnee/omniroute-openclaw/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/ekinnee/omniroute-openclaw/compare/v1.0.2...v2.0.0
[1.0.2]: https://github.com/ekinnee/omniroute-openclaw/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/ekinnee/omniroute-openclaw/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/ekinnee/omniroute-openclaw/compare/v0.1.5...v1.0.0
[0.1.5]: https://github.com/ekinnee/omniroute-openclaw/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/ekinnee/omniroute-openclaw/compare/v0.1.2...v0.1.4
[0.1.2]: https://github.com/ekinnee/omniroute-openclaw/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/ekinnee/omniroute-openclaw/releases/tag/v0.1.1
[0.1.0]: https://github.com/ekinnee/omniroute-openclaw/commit/10f3cafb7f906ddd8c4fb1a217967b094349a46e

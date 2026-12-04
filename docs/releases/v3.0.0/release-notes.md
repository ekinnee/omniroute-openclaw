# OmniRoute OpenClaw v3.0.0

This release fixes three ways OmniRoute credentials could be sent where they
were not intended. It is a major version because two of the fixes can break
existing configurations; see **Breaking change** below. Upgrading is
recommended for anyone who sets `OMNIROUTE_BASE_URL` or points embeddings or
speech at a separate endpoint.

## Credential fixes

- **`OMNIROUTE_BASE_URL` is no longer treated as an API key**
  ([PR #104](https://github.com/ekinnee/omniroute-openclaw/pull/104)).
  v2.5.0 listed `OMNIROUTE_BASE_URL` among the provider's and web search's
  credential environment variables, and OpenClaw tries every variable in those
  lists as an API key. When `OMNIROUTE_BASE_URL` was set and
  `OMNIROUTE_API_KEY` was not, OpenClaw sent the gateway URL as the bearer token.
  That URL took precedence over a configured
  `models.providers.omniroute.apiKey`, including a SecretRef. This affected
  discovery, chat, embeddings, image, video, and music generation, speech, and
  web search. Hosts that also set `OMNIROUTE_API_KEY` used the real key. The
  credential lists now contain only `OMNIROUTE_API_KEY`. `OMNIROUTE_BASE_URL`
  still selects the gateway endpoint with the same precedence.
- **Embedding credentials are scoped to the gateway origin**
  ([PR #103](https://github.com/ekinnee/omniroute-openclaw/pull/103)). A
  `memorySearch.remote.baseUrl` with a different scheme, host, or port from the
  gateway now requires its own `memorySearch.remote.apiKey`. That endpoint
  receives only that key and the embedding-specific headers. It no longer
  receives the shared OmniRoute key, provider request headers, provider
  authentication, or target TLS settings.
- **Speech credentials are scoped the same way**
  ([PR #107](https://github.com/ekinnee/omniroute-openclaw/pull/107)). A speech
  `baseUrl` (`messages.tts.providers.omniroute.baseUrl`) on a different origin
  now requires its own speech `apiKey`. Before this change, the shared key was
  sent when no speech key was set, and provider request headers and
  authentication were sent even when one was. Embeddings and speech now use one
  shared origin check.

In both scoping fixes, an endpoint on a different origin still uses the
configured proxy and private-network policy.

## Breaking change

If an embedding `memorySearch.remote.baseUrl` or a speech `baseUrl` points at a
different origin (scheme, host, or port) from the OmniRoute gateway and relied on
the shared OmniRoute key, set a dedicated `memorySearch.remote.apiKey` or speech
`apiKey` before upgrading. Until you do, those requests fail with an explicit
error and send nothing. Default and same-origin configurations are unaffected.

## Upgrade and compatibility

- The minimum OpenClaw version remains `2026.7.1`, with peer and plugin API
  ranges `>=2026.7.1-0`. Default and same-origin configurations need no changes.

## Documentation

- Image `quality`, `background`, and `outputFormat` remain undeclared, so
  OpenClaw reports them as ignored overrides. The README and support roadmap
  now explain why. They also record live OmniRoute v3.8.54 results for Codex
  GPT Image 2.5 Flare and Sunburst: generation honored `background` and
  `quality: "high"`. Edits could not be tested because the gateway's edit route
  drops both controls. Codex routes return PNG only. Support depends on
  upstream changes tracked in
  [#102](https://github.com/ekinnee/omniroute-openclaw/issues/102)
  ([PR #108](https://github.com/ekinnee/omniroute-openclaw/pull/108)).

## Verification scope

- The merged runtime tree passes 294 tests across 20 files, with a clean build
  and no stale generated output.
- The compatibility jobs passed on the OpenClaw `2026.7.1` floor, latest, and
  beta for the merged fixes.
- PR #104 was reproduced before and after the fix by installing the plugin
  manifest into an isolated OpenClaw state directory. On OpenClaw `2026.11.12`
  with the v2.5.0 manifest, `OMNIROUTE_BASE_URL` alone took precedence over a
  configured key.
- The origin-scoping fixes are covered by regression tests that fail before the
  change.

This release packet changes version metadata and documentation only. Its
runtime matches the merged, reviewed fixes.

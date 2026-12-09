# OmniRoute OpenClaw v4.1.0

This release fixes four security findings in the plugin, documents a fifth,
hardens the release workflow, and lets OmniRoute chat models use OpenClaw's
prompt cache key. The minimum OpenClaw version stays `2026.10.10`. Most setups
need no changes. Check **Behavior changes** below if you set
`request.auth`, or if the Gateway reaches OmniRoute only through
`HTTPS_PROXY`.

## Security fixes

**Usage reporting uses the provider's request settings**
([PR #128](https://github.com/ekinnee/omniroute-openclaw/pull/128)). The usage
check sent the OmniRoute API key as a bearer token even when
`models.providers.omniroute.request.auth` set a replacement credential. It also
ignored the provider's request headers, proxy, TLS, and private-network
settings. It now goes through the same guarded transport as the plugin's other
requests. It also:

- refuses gateway redirects, and reports a 3xx as
  `OmniRoute usage endpoint returned HTTP <status>`
- passes OpenClaw's cancellation signal through
- reports a configuration error as a fixed message, because header validation
  errors quote the rejected value, which can be a credential

**Empty auth overrides fail closed**
([PR #128](https://github.com/ekinnee/omniroute-openclaw/pull/128)). An
explicitly selected `request.auth` override, `authorization-bearer` or `header`,
that resolves to an empty value is now an error for every plugin-owned request
that carries the provider's auth settings. Before, the request silently kept
the OmniRoute API key. Embedding and speech endpoints on a different origin
don't receive those settings, so they are unaffected. OpenClaw `2026.11.5`
and later apply the same rule to chat. On older hosts, OpenClaw's own chat
transport still drops such an override and sends the API key.

**Usage text can't drive the terminal**
([PR #132](https://github.com/ekinnee/omniroute-openclaw/pull/132)). Quota
labels and summaries from the gateway show C0 and C1 control characters, DEL,
bidirectional marks and isolates, and line and paragraph separators as visible
`\uXXXX` escapes. Summaries keep their line feeds.

**Web search bounds gateway results**
([PR #129](https://github.com/ekinnee/omniroute-openclaw/pull/129)). The plugin
rejects a response with more results than the request's `max_results` before
converting the entries. The 4 MiB response cap still bounds parsing.

## Feature

**Prompt cache key for OmniRoute chat models**
([PR #127](https://github.com/ekinnee/omniroute-openclaw/pull/127)). Discovered
chat models declare `compat.supportsPromptCacheKey`, so OpenClaw sends its
per-session `prompt_cache_key` to OmniRoute. OpenClaw's default key changes at
a session boundary such as compaction; the Control UI supplies its own key for
each session. On OmniRoute 3.8.55, its
Codex routes reported no cached input tokens across turns without the key, and
cached from the second turn with it. These models also become eligible for
cache-TTL tool-result pruning when that is enabled. To omit the key for one
model, set its `params.cacheRetention` to `"none"`.

## Behavior changes

- **Hosts that reach OmniRoute only through `HTTPS_PROXY`.** Usage no longer
  goes through OpenClaw's environment-proxy fetch. Set
  `models.providers.omniroute.request.proxy.mode` to `"env-proxy"`. Plugin
  discovery already needed this setting, so a working setup should have it. The
  Gateway must still resolve the OmniRoute hostname itself.
- **Empty `request.auth` values.** An override with an empty token, header
  name, or header value now stops those requests with an error that names the
  setting, instead of sending the API key. Usage reports a general
  configuration error instead, because it never echoes configuration values.
- **Usage with an explicit proxy and target TLS.** Usage now applies the
  provider's request settings, so it shares the existing
  [transport TLS limitation](https://github.com/ekinnee/omniroute-openclaw/blob/v4.1.0/README.md#transport-tls-limitation):
  `request.tls` combined with `request.proxy.mode: "explicit-proxy"` is
  rejected, and usage reports a configuration error. Discovery and the other
  plugin requests already rejected this combination.

## Documentation

**Plain-HTTP localhost on a shared host**
([PR #133](https://github.com/ekinnee/omniroute-openclaw/pull/133)). The default
`http://localhost:20128/v1` is fine on a single-user machine. On a shared host,
another local process can listen on the port while OmniRoute is stopped and
capture the API key. The README explains this and recommends serving OmniRoute
itself over HTTPS: `omniroute serve` accepts `--tls-cert` and `--tls-key` from
OmniRoute 3.8.41. The default is unchanged.

## Release workflow

**Pinned actions and an approval-time digest**
([PR #131](https://github.com/ekinnee/omniroute-openclaw/pull/131)). The
publish workflow pins each action to a commit SHA and drops the build job's
`actions: write` permission. It stops persisting checkout credentials, and it
shows the packed tarball's SHA-256 in the approval step and checks it there.
ClawHub's reusable publish workflow downloads the package again and still
references some GitHub actions by tag, so the check covers approval time, not
the publish step.

The repository also gained Claude Code review workflows
([PR #126](https://github.com/ekinnee/omniroute-openclaw/pull/126)). They do not
change the package.

## Verification scope

- The merged tree passes 362 tests across 22 files, with a clean build and no
  stale generated output. The compatibility jobs passed on the OpenClaw
  `2026.10.10` floor, latest, and beta.
- A Claude-family and a GPT-family reviewer each reviewed every security change
  independently. Each new regression test fails with its fix removed.
- Codex Security prepared the original security patches without building or
  testing them. Each was rebuilt, tested, and corrected before merging. One
  action pin pointed at a commit that does not exist. One test failed when run.
  The proposed HTTPS default would have broken default OmniRoute installs, so
  that finding landed as documentation.

This release packet changes version metadata and documentation only. Its
runtime matches the merged, reviewed changes.

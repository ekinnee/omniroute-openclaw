# OmniRoute OpenClaw v4.0.0

This release requires OpenClaw `2026.10.10` or newer. It fixes how redirects
handle TLS settings and stops depending on OpenClaw SDK modules that are no
longer public. It is a major version because of the new minimum; see
**Breaking change** below.

## Breaking change: OpenClaw 2026.10.10 or newer

The minimum OpenClaw version moves from `2026.7.1` to `2026.10.10`, with peer
and plugin API ranges `>=2026.10.10-0`
([PR #115](https://github.com/ekinnee/omniroute-openclaw/pull/115)). OpenClaw
maintains only its newest completed monthly line, and the `2026.7` line has had
no releases since `2026.7.35` in September.

- **On an older OpenClaw:** the ClawHub installer rejects 4.0.0 with a
  compatibility error. To stay on the last release for those hosts, install
  `3.1.0` explicitly:
  `openclaw plugins install clawhub:@ekinnee/omniroute-provider@3.1.0`.
- **To upgrade:** update OpenClaw to `2026.10.10` or newer first. If your
  configuration was written for OpenClaw before `2026.8.1`, run
  `openclaw doctor --fix` to move `agents.defaults.memorySearch` to
  `memory.search` and `messages.tts` to `tts`. Then update the plugin.

## Redirect TLS fix

A redirect to another origin no longer receives the request's target TLS
settings, such as a private CA or client certificate from `request.tls`, or
an explicit proxy's `request.proxy.tls`
([PR #116](https://github.com/ekinnee/omniroute-openclaw/pull/116)).
OpenClaw's guarded fetch strips sensitive headers on a cross-origin redirect,
but it kept the request's TLS settings for the redirect target. The plugin now
supplies a per-hop policy:
- same-origin redirects keep the full settings;
- other origins keep proxy routing and an environment proxy's `proxyTls`, but
  lose target TLS.

This uses OpenClaw's public `resolveDispatcherPolicy`, available on the new
minimum. It completes the origin scoping from 3.0.0 and 3.1.0, which covered
embedding and speech endpoints configured on another origin.

## Other changes

All in [PR #115](https://github.com/ekinnee/omniroute-openclaw/pull/115).

- **Async OpenClaw APIs only.** Provider readiness and the standalone catalog
  audit call OpenClaw's async auth and runtime-config APIs directly. The
  fallbacks for hosts without them are removed
  ([#88](https://github.com/ekinnee/omniroute-openclaw/issues/88)). The
  synchronous readiness hooks remain, because `2026.10.10`'s deprecated
  synchronous helpers still call them. OpenClaw removes those helpers in its
  first January 2027 stable release.
- **No private SDK modules.** OpenClaw made `provider-web-fetch`,
  `music-generation`, and `provider-usage` private, JavaScript-only modules
  after July 2026. A future OpenClaw release could remove their exports, and a
  missing export stops the whole plugin from loading. The plugin no longer
  imports them, and a test now rejects any OpenClaw SDK import without type
  declarations.
- **Web fetch text mode.** `text` mode uses a plugin-local Markdown-to-text
  conversion adapted from OpenClaw `2026.7.1`'s. It keeps fenced and inline
  code verbatim and runs in linear time, so a hostile page cannot stall the
  Gateway. Uncommon Markdown, such as tilde fences or escaped punctuation, is
  converted more coarsely than by newer OpenClaw releases. `markdown` mode is
  unchanged.
- **Current configuration paths.** Errors and documentation name only
  `memory.search` and `tts.providers.omniroute`.

## Behavior you may notice on OpenClaw 2026.10.10

These come from OpenClaw itself, not from this plugin:
- With several agents configured, the catalog audit needs `--agent <id>`.
  OpenClaw no longer picks a default agent in that case.
- A transcription that returns only whitespace is treated as silence and
  produces an empty transcript instead of an error.

## Verification scope

- The merged tree passes 336 tests across 22 files, with a clean build and no
  stale generated output. The tests run against `openclaw@2026.10.10`.
- The compatibility jobs passed on the OpenClaw `2026.10.10` floor, latest
  (`2026.12.2`), and beta for both merged PRs.
- During review, the packed plugin was installed next to OpenClaw `2026.10.10`
  and `2026.12.2` with strict peer resolution. On both, every capability
  registered once, and the catalog-audit config fixture passed.
- The redirect fix was checked with a real 302 between two loopback servers on
  both hosts: OpenClaw consulted the per-hop policy for the start and redirect
  hops, and the redirect hop received no target TLS.
- The text conversion matches OpenClaw `2026.7.1`'s output on its reference
  cases, keeps code verbatim, and converted 8 MiB worst-case inputs in under
  a second.
- CodeRabbit's two findings on #115 were fixed before merge. Codex reviewed
  #116 with no findings.

This release packet changes version metadata and documentation only. Its
runtime matches the merged, reviewed changes.

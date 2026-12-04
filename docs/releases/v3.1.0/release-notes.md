# OmniRoute OpenClaw v3.1.0

This release adds a diagnostics skill for OpenClaw agents and finishes the
credential-scoping work from 3.0.0. It needs no configuration changes.

## Diagnostics skill

The plugin now bundles an `omniroute-diagnostics` agent skill
([PR #111](https://github.com/ekinnee/omniroute-openclaw/pull/111)). OpenClaw
makes it available to agents once the plugin is enabled; check with
`openclaw skills list`. Ask your agent to diagnose an OmniRoute problem or to
draft a bug report.

The skill collects versions and non-secret configuration and runs the catalog
audit for the affected agent. It summarizes recent Gateway logs, matches common
errors, and decides whether OmniRoute, OpenClaw, or this plugin owns the
problem. It then drafts a sanitized report for you to review.

- **Read-only by default.** It starts from the failure that already happened.
  Unless you ask, it sends no inference request, does not refresh the model
  catalog, and posts nothing.
- **Filtered output.** It reads `openclaw models status` and `openclaw logs`
  only through two bundled scripts. These pass on the credential source label
  and, for failures OpenClaw attributes to OmniRoute, the timestamp, status,
  failure reason, error code, and request ID. Log message text is never passed
  on. Your gateway's base URL does appear in the conversation, and the skill
  redacts it from the report.
- **One agent throughout.** Status, audit, and model-list checks name the
  affected agent. On OpenClaw `2026.7.1`, where `models list` has no `--agent`
  option, the skill marks a comparison for a non-default agent as inconclusive.

## Fixes

- **Speech readiness follows the origin rule**
  ([PR #112](https://github.com/ekinnee/omniroute-openclaw/pull/112)). Since
  3.0.0, a speech `baseUrl` on a different origin needs its own `apiKey`, but
  OmniRoute speech still reported itself ready with only the shared key.
  OpenClaw could then select it and fail. Readiness now applies the same
  rule, so OpenClaw does not select OmniRoute for an endpoint that synthesis
  would reject.
- **Explicit-proxy TLS stays with the provider origin**
  ([PR #112](https://github.com/ekinnee/omniroute-openclaw/pull/112)). OpenClaw
  applies an explicit proxy's `tls` settings to the destination connection. An
  embedding or speech endpoint on a different origin no longer receives them,
  matching how 3.0.0 already handled `request.tls`. Proxy routing still applies.
- **Errors name the right configuration path**
  ([PR #112](https://github.com/ekinnee/omniroute-openclaw/pull/112),
  [PR #113](https://github.com/ekinnee/omniroute-openclaw/pull/113)). OpenClaw
  `2026.8.1` moved `agents.defaults.memorySearch` to `memory.search` and
  `messages.tts` to `tts`. The different-origin key errors, missing-model
  errors, and unresolved SecretRef messages for embeddings and speech now name
  the current path first and the older one for hosts such as `2026.7.1`.

## Documentation

The README and support roadmap now document:
- both configuration paths for embeddings and speech;
- that different-origin endpoints no longer receive provider headers,
  authentication, or target TLS;
- an OpenClaw behavior to watch for. OpenClaw merges per-agent memory-search
  overrides field by field, so an override that changes only the URL keeps the
  default `remote.apiKey` and `remote.headers`. When an override points at a
  different origin, set its own `remote.apiKey` and replace `remote.headers` in
  the same override, using `{}` when no headers are needed. Speech personas
  merge over the default speech settings the same way, so give a persona that
  points at a different origin its own key.

## Upgrade and compatibility

- The minimum OpenClaw version remains `2026.7.1`, with peer and plugin API
  ranges `>=2026.7.1-0`. No configuration changes are needed.
- OpenClaw no longer maintains the `2026.7` line. The next major release is
  planned to raise the minimum to a maintained OpenClaw line. Hosts that stay
  on an older OpenClaw can pin `3.1.0`.

## Verification scope

- The merged tree passes the full test suite with a clean build and no stale
  generated output. The compatibility jobs passed on the OpenClaw `2026.7.1`
  floor, latest, and beta for each merged change.
- The diagnostics skill's filters are tested with synthetic fixtures that plant
  secrets in the input, including in the fields the filters read, and with
  unparseable and empty input. An independent review tried to make them leak;
  its findings were fixed before merge.
- During review, the packed plugin was installed on OpenClaw `2026.7.1` and
  `2026.12.2`, and the skill was listed as available on both.

This release packet changes version metadata and documentation only. Its
runtime matches the merged, reviewed changes.

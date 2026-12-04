# OmniRoute OpenClaw v4.0.1

This patch removes a deprecation warning that OpenClaw logged against the
plugin after the 4.0.0 update. It needs no configuration changes, and the
minimum OpenClaw version stays `2026.10.10`.

## Fix

- **Usage authentication uses OpenClaw's current API**
  ([PR #118](https://github.com/ekinnee/omniroute-openclaw/pull/118)). The
  usage hook called `resolveApiKeyFromConfigAndStore`, which OpenClaw
  deprecates, so the Gateway logged:
  `[DEP_PLUGIN_SDK] DeprecationWarning: Plugin omniroute:
  resolveApiKeyFromConfigAndStore is deprecated; use
  resolveApiKeyCandidatesFromConfigAndStore instead.`
  The hook now awaits `resolveApiKeyCandidatesFromConfigAndStore`. It uses the
  same key as before, the first candidate in OpenClaw's order, and it also
  resolves SecretRef-backed auth profiles, which the old method skipped. Usage
  reporting otherwise behaves the same.

## Verification scope

- The merged tree passes 338 tests across 22 files, with a clean build and no
  stale generated output. The compatibility jobs passed on the OpenClaw
  `2026.10.10` floor, latest, and beta.
- Before and after on OpenClaw `2026.10.10`: with each plugin installed into an
  isolated state directory, `openclaw status --usage` logged the deprecation
  warning once with 4.0.0 and not at all with the fix. Both resolved the
  configured key, and with no key configured OpenClaw skipped OmniRoute.
- The plugin's runtime code was checked against every `@deprecated` member in
  OpenClaw `2026.10.10` and `2026.12.2`. Only intentional, already-tracked uses
  remain: the synchronous readiness hooks, kept until OpenClaw's January 2027
  release ([#88](https://github.com/ekinnee/omniroute-openclaw/issues/88)), and
  the provider `catalog` hook, which OpenClaw still uses for text models.

This release packet changes version metadata and documentation only. Its
runtime matches the merged, reviewed change.

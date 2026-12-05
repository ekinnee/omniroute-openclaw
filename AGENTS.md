# OmniRoute OpenClaw Plugin Contributor Guide

This repository ships `@ekinnee/omniroute-provider`, an OpenClaw provider plugin for OmniRoute chat, embeddings, image generation, video generation, music generation, speech, batch audio transcription, web fetch, web search, usage, and catalog auditing.

Use [README.md](README.md) for installation and user-facing configuration. This file explains how to make safe, reviewable repository changes.

## Fast setup

- Use Node.js 24.x. CI pins 24.16.0 in the test workflow and 24.22.1 in the compatibility workflow.
- Use the package-manager version declared in `package.json` (currently pnpm 9.15.4).
- Install dependencies with:

  ```bash
  pnpm install --frozen-lockfile
  ```

- Ordinary unit work should not require a running OmniRoute gateway or OpenClaw instance. Keep tests deterministic and fixture-based.
- Never commit API keys, private endpoints, request captures, or production data. `.env` is not ignored by this repository; keep secrets in your environment or normal secret mechanism instead.

## Repository map

- `index.ts` is the plugin entrypoint. It registers the provider and modality integrations.
- `models.ts` owns provider identity and shared model metadata constants.
- `auth.ts`, `base-url.ts`, and `http.ts` resolve credentials, configuration, and transport behavior.
- `provider-catalog.ts` owns live model discovery and catalog conversion.
- `embedding-provider.ts`, `image-generation-provider.ts`, `video-generation-provider.ts`, `music-generation-provider.ts`, `speech-provider.ts`, `audio-transcription-provider.ts`, `web-fetch-provider.ts`, `web-search-provider.ts`, and `usage.ts` implement their respective capabilities.
- `onboard.ts` holds the API-key onboarding helpers, `provider-compat.ts` the provider-local compatibility hooks, and `catalog-vocabulary.ts` the catalog row vocabulary that discovery and the audit share.
- `system-one-codec.ts` is a decision codec kept for preparation only; nothing registers it. See `docs/development/decision-provider-preparation.md`.
- `catalog-audit*.ts` implements the read-only catalog-audit command.
- `skills/` holds agent skills that OpenClaw loads through the manifest's
  `skills` entry; `package.json` `files` must keep shipping it.
- `openclaw.plugin.json` declares public plugin metadata and supported contracts.
- `dist/` is tracked generated output.
- `README.md` is user documentation; `OMNIROUTE_SUPPORT.md` is the public capability roadmap.

## Engineering constraints

- Make the smallest change in the owner module. Reuse existing configuration, authentication, and HTTP helpers instead of bypassing them.
- Preserve the provider identifier `omniroute`.
- The authenticated OmniRoute `GET /v1/models` response is authoritative. Preserve advertised model IDs and capabilities; do not synthesize `auto`, defaults, fallback models, or inferred capabilities.
- Use public `openclaw/plugin-sdk/*` APIs for OpenClaw integration; do not couple the plugin to OpenClaw internals.
  A subpath without a `types` export condition is a private, JavaScript-only facade
  whose exports can disappear in any release, and a missing export stops the whole
  plugin from loading; `index.test.ts` rejects such imports against the installed
  floor. When no typed subpath exports a helper, keep a small, attributed
  plugin-local copy.
- Keep processing of gateway responses and fetched content linear in input size; it
  runs on the Gateway's event loop. Check copied code for regex backtracking and
  test a large worst case.
- Add or adjust focused Vitest coverage for behavior changes. Update the manifest, package metadata, README, and support roadmap when public ownership, contracts, or compatibility changes.
- Avoid broad refactors mixed with a behavior fix. Keep capability-specific changes scoped to the affected adapter unless shared ownership is genuinely required.

## Source, generated output, and validation

TypeScript source files at the repository root are authoritative. After changing TypeScript, build and commit the resulting `dist/` changes; do not hand-edit emitted files.

Run the checks relevant to the change before opening a pull request:

```bash
pnpm test
pnpm build
git diff --exit-code -- dist/
git diff --check
```

The repository has no `pnpm lint` script. CI installs with a frozen lockfile, builds the project, rejects stale `dist/`, and runs the test suite.

When running the suite from an OpenClaw/agent environment, inherited runtime
selectors (`OMNIROUTE_API_KEY`, `OMNIROUTE_BASE_URL`, `OPENCLAW_CONFIG_PATH`,
`OPENCLAW_STATE_DIR`) can leak into tests and produce unrelated auth, base-URL, or
`beforeAll` hook-timeout failures. OpenClaw's SDK also reads installed plugins from
the default state directory (`~/.openclaw`), so an installed `omniroute` release can
supply its own manifest to credential resolution in place of this checkout's. Validate
deterministically by clearing the selectors, pointing `HOME` and
`OPENCLAW_STATE_DIR` at empty temporary directories, and serializing workers:

```bash
env -u OMNIROUTE_API_KEY -u OMNIROUTE_BASE_URL -u OPENCLAW_CONFIG_PATH \
  HOME="$(mktemp -d)" OPENCLAW_STATE_DIR="$(mktemp -d)" \
  corepack pnpm exec vitest run --maxWorkers=1
```

`corepack pnpm test --maxWorkers=1` is not a substitute: pnpm forwards the unknown
flag to the script and fails. Report results from the isolated run. A failure that
appears only outside isolation is not a regression in this change, but it can expose
a defect in the installed release: before dismissing it, reproduce it with this
checkout's manifest installed under the temporary state directory.

For documentation-only changes, still run `git diff --check`. For this pair of instruction files, also verify the link rather than copying content:

```bash
test -f AGENTS.md
test -L CLAUDE.md
test "$(readlink CLAUDE.md)" = "AGENTS.md"
```

### Raising the OpenClaw floor or adopting a new host release

- Change the floor everywhere at once: `package.json` (peer range,
  `openclaw.compat`, `openclaw.build`), `pnpm-lock.yaml`, the floor row in
  `.github/workflows/upstream-compatibility.yml`, and
  `EXPECTED_COMPATIBILITY_FLOOR` in `.github/scripts/upstream-compatibility-probe.mjs`.
- With a `>=X-0` peer range, pnpm's lowest-version resolution picks a prerelease of
  `X`. Pin the exact version, run `pnpm install --lockfile-only`, then restore the
  range and run it again, so the build compiles against the stable floor.
- Build against the new floor and fix type errors instead of shimming them.
- Check every `@deprecated` member in the floor's and the current host's type
  definitions against the runtime source. Include methods OpenClaw passes into hook
  contexts, such as usage auth's `resolveApiKeyFromConfigAndStore`, not only imports.
  At runtime these appear as `DEP_PLUGIN_SDK` warnings; in an isolated state
  directory, `openclaw status --usage --json` runs the usage hook.

## Pull requests and releases

Follow the pull-request template. State the user-visible effect, list the checks actually run, and explain any manifest or capability ownership change. Do not include credentials, private endpoints, or production-only data.

Version changes, tags, GitHub Releases, and ClawHub publication are maintainer work. The normal publication path is a published GitHub release whose tag is `v<package version>`; contributors should not manually publish. Publishing a GitHub Release triggers the ClawHub workflow, which finishes at a protected `clawhub-production` environment that requires owner approval; approval alone does not guarantee a runner.

A release updates every release-owned file together: `package.json` (version),
`README.md` (current-release line and GitHub Release link), `CHANGELOG.md` (dated
section and compare links), `OMNIROUTE_SUPPORT.md` (current plugin version), and a
versioned record at `docs/releases/v<version>/release-notes.md`. Do not land a
release without the versioned release note; add it in a follow-up if it was missed.

Verify a publication on ClawHub, not only in the workflow. A new version can take
10–15 minutes to appear.

- `clawhub package inspect @ekinnee/omniroute-provider --version <version> --json`
  should show the version as latest, clean scans, and the expected compatibility.
- `clawhub package download @ekinnee/omniroute-provider --version <version>` checks
  the published digests. Compare the packaged files with the release commit;
  ClawHub's packing drops `package.json`'s `packageManager` field.
- To check installation, install into an isolated state directory with `HOME`,
  `OPENCLAW_STATE_DIR`, and a private `TMPDIR` under `/tmp`. OpenClaw refuses temp
  roots under group-writable ancestors such as `/mnt/projects`, and OpenClaw
  `2026.10.10` and later need `--accept-capabilities` for this community plugin.

## Instruction-file convention

`AGENTS.md` is the canonical contributor guide. `CLAUDE.md` is a relative symlink to it so both agent conventions read the same instructions. Update `AGENTS.md`, not a copied `CLAUDE.md`, and preserve the symlink.
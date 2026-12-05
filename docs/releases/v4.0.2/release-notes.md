# OmniRoute OpenClaw v4.0.2

This patch fixes a stall in web fetch `text` extraction and corrects the
documentation. On 4.0.0 and 4.0.1, a fetched page with certain content could
block the Gateway for seconds. It needs no configuration changes, and the
minimum OpenClaw version stays `2026.10.10`.

## Fix

**Web fetch `text` extraction runs in linear time**
([PR #121](https://github.com/ekinnee/omniroute-openclaw/pull/121)). In `text`
mode the plugin converts the fetched Markdown to plain text on the Gateway's
event loop, and the Gateway does nothing else until the conversion returns. Two
kinds of content made the conversion's time grow with the square of the page's
size:

- many code fences on one line
- a long run of carriage returns, or of the Unicode separators U+2028 and
  U+2029

Both now take time proportional to the page's size. The extracted text is
unchanged. `markdown` mode never ran this conversion and was not affected.

| Page content | 4.0.1 | 4.0.2 |
| --- | --- | --- |
| 200,000 fence pairs on one line (1.4 MB) | 1,600 ms | 65 ms |
| 40,000 carriage returns | 1,700 ms | under 1 ms |
| 40,000 U+2028 line separators | 3,000 ms | under 1 ms |
| 40,000 U+2029 paragraph separators | 2,900 ms | under 1 ms |

The 4.0.0 release notes said this conversion ran in linear time. That held for
the content its tests covered and was wrong for these two kinds.

## Documentation

All in [PR #124](https://github.com/ekinnee/omniroute-openclaw/pull/124). The
README, the support roadmap, and the contributor guide were checked against the
code and against OpenClaw `2026.10.10`.

- **Image model configuration.** The README's example set
  `agents.defaults.imageGenerationModel`, which OpenClaw `2026.10.10` rejects.
  Set `agents.defaults.mediaModels.image` instead. `openclaw doctor --fix`
  migrates an older configuration.
- **Explicit-proxy TLS limitation.** The plugin rejects a target TLS override
  combined with an explicit proxy. That check covers web fetch, which the
  README did not list. It does not cover batch transcription, which the README
  and roadmap did list; transcription goes through OpenClaw's transport.
- **Web search.** Search requests use `POST /v1/search` only and always send
  `model: "auto"`. The README said the plugin never hardcodes `auto`; that is
  true of the catalogs it publishes.
- **Credentials.** `OMNIROUTE_API_KEY` is not required when OpenClaw already
  holds the key. `tools.web.search.apiKey` and `tools.web.fetch.apiKey`, when
  set, replace the shared credential for those tools.
- **Statements left over from before the floor raise.** Discovery outcomes and
  the async embedding-batch contract are part of OpenClaw `2026.10.10`, so the
  wording about older hosts and about OpenClaw `main` is gone. Embedding
  batches are still not implemented
  ([#58](https://github.com/ekinnee/omniroute-openclaw/issues/58)).

## Other changes

- **Leftovers from the floor raise are removed**
  ([PR #122](https://github.com/ekinnee/omniroute-openclaw/pull/122)). 4.0.0
  raised the minimum OpenClaw version to `2026.10.10`. Type workarounds and
  repeated checks that only the older minimum needed are gone. Runtime behavior
  is unchanged: apart from the fix above, the published JavaScript differs from
  4.0.1 by one removed temporary variable in `dist/provider-catalog.js`.

## Verification scope

- The merged tree passes 341 tests across 22 files, with a clean build and no
  stale generated output. The compatibility jobs passed on the OpenClaw
  `2026.10.10` floor, latest, and beta.
- The timings above are rounded medians from three passes of five runs each.
  They time the conversion function taken from the `v4.0.1` build and from
  this release's build, on Node 26.13.1. A megabyte of ordinary prose took
  about 5 ms on both.
- The two builds returned identical text for 400,038 generated inputs. The
  inputs mix fences, list markers, digits, and every whitespace and
  line-terminator character the conversion treats specially. A separate review
  repeated the comparison on 2.5 million inputs of its own and found no
  difference. It also measured the new conversion's time doubling as the input
  doubled, from 50,000 to 400,000 characters, on 20 adversarial shapes.
- The worst-case tests gained cases for fence pairs, carriage returns, and
  U+2028: 400,000 repetitions of each must convert in under 2 seconds.
- Each documentation correction was checked against the source and the
  `openclaw@2026.10.10` package, and a second pass checked the final wording.

This release packet changes version metadata and documentation only. Its
runtime matches the merged, reviewed changes.

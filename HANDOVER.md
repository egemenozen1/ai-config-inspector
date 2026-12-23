# Handover — AI Config Inspector

_Last updated: 2026-12-23 · version 0.1.1 on GitHub; npm publish pending, check with `npm view ai-config-inspector version`_

**2026-12-23, v0.1.1:** 125 documented settings keys and the `Interrupt` hook event were reported as unknown; the list now matches the settings reference of 2026-12-23 (198 keys, new ones by name only, no type check). Sentences such as "Tokens: keep them short" are no longer reported as credentials.

**Status: Maintenance / frozen.** Reason: complete for this batch; no new features, only security and correctness fixes. 2026-12-07: added `CHANGELOG.md`; CI actions bumped to `checkout@v7` and `setup-node@v7` (both run on Node 24; checkout v4 targets deprecated Node 20). Pushed as `695fc21`; CI run 47902479258 green on all jobs. npm `latest` stays 0.1.0 (no code change, no release).

## State
- CLI (`bin/aci.js`, including `aci demo`), analysis engine (92 rules), text/JSON/Markdown/HTML renderers, synthetic examples, tests and docs.
- **Report UI: "Plan Check"** (third iteration, replaces "Signal"). The report is drawn as an engineering drawing set under review: numbered sheets, a title block on every sheet, a section-cut logo, Cyanotype (dark) and Vellum (light) themes, basis shown as drafting line types, red reserved for redlines. Signature views:
  - **Elevation** on the overview: each agent is a building. Floors are the files it loads (height ∝ size); settings and MCP sit below ground. The Codex podium carries chain columns with a `project_doc_max_bytes` height limit, and cross-agent findings are drawn as bridges.
  - **Redline schedule** with an evidence sheet.
  - **Section A–A** permission strata with a probe that drops to the deciding rule.
  - **Plan-view map**, hook riser and MCP schedule.

  Rationale: `docs/design/README.md`.
- Embedded font: Archivo (SIL OFL 1.1), vendored in `src/render/fonts/` with its licence. It is embedded as a data URI and allowed by CSP `font-src data:` only. No runtime dependencies were added.
- Every finding has a `basis`: documented / fact / inferred / heuristic (`src/catalog.js`).
- Zero runtime dependencies; Node >= 22. Dev-only browser checks use a local Chrome/Edge through `scripts/lib/cdp.js`.
- **Released v0.1.0 (2026-11-30):**
  - GitHub (public): https://github.com/egemenozen1/ai-config-inspector
  - npm: https://www.npmjs.com/package/ai-config-inspector (registry shasum `370490b1…0e0c`)
  - Release: https://github.com/egemenozen1/ai-config-inspector/releases/tag/v0.1.0 (tag `v0.1.0` → `85b7279`)
- Private vulnerability reporting is enabled. Repository topics and description are set. The repo-local identity is the GitHub noreply address.

## Verification (2026-11-30, Plan Check)
- `npm test`: 43/43. Covers the earlier suites plus WCAG contrast of the new theme tokens, the ink button in both themes, and font embedding with its CSP and licence.
- `npm run ui-check`: 41/41. The 32 earlier checks, kept, plus:
  - elevation floors and Codex limit;
  - 3 cross-agent bridges that span the gap and open the cross-agent findings;
  - embedded font loaded;
  - title block naming the current sheet;
  - probe aligned to the deciding rule;
  - theme toggle;
  - mobile elevation stacking with the links list;
  - the mobile sheet now verified to cover the viewport.
- Fixes found by rendered review:
  - a class collision (`.dim`) that broke the instruction tree;
  - bridges measured mid-animation;
  - inline SVG styles blocked by CSP;
  - the fixed mobile sheet trapped by the view animation's transform;
  - mobile overflow in filter chips and plate tags.
- `scripts/lib/cdp.js` brings each headless page to front; background targets get no animation frames.
- Self-inspection: 0 findings. Browser-pane review of the demo report.

## Doc-verified corrections in this round
- Added `autoCompactWindow` and `skipWebFetchPreflight` (documented settings that were previously flagged as unknown).
- `includeCoAuthoredBy` → new `settings-deprecated-key` (documented deprecated; use `attribution`).
- Non-string env values: moved from a verified error to the heuristic `settings-env-not-string` (the docs do not state the type).
- Codex `approval_policy = "untrusted"`: now a warning, because the reference says it is no longer supported.
- New rules: `hook-if-ignored`, `hook-once-ignored`, `context-large-import`, `mcp-cross-agent-drift`.

## Release verification (2026-11-30)
- **CI** (`.github/workflows/ci.yml`), 11/11 green on `85b7279`:
  - unit tests on ubuntu, windows and macos × Node 22/24, each also running the self-inspection and demo;
  - headless browser checks on ubuntu and windows;
  - a pack → install → run job.
  - The macOS jobs were first cancelled by GitHub runner capacity (not acquired) and passed on rerun.
- **npm:** published without a 2FA prompt. Installing `ai-config-inspector@0.1.0` into a clean folder works: `aci --version` prints 0.1.0. `aci demo` writes the report (13 errors · 40 warnings · 22 info). `npx ai-config-inspector@0.1.0 demo --format json` returns schema `ai-config-inspector/report@1`. The installed demo HTML renders 22 floors and 3 bridges with the embedded font, 0 console errors and 0 network requests.
- **Audit:** history, identities and the 63-file package are clean (no personal email, credentials, private paths or internal references). The only bundled third-party asset is the Archivo font, under SIL OFL 1.1 with its licence file.

## Open items / limitations
- CI actions were bumped from v4 (deprecated Node 20 runtime) to v7 on 2026-12-07; CI green (run 47902479258).
- macOS runners can queue or be cancelled under GitHub capacity limits; rerun if needed.
- npm provenance is not enabled: v0.1.0 was published from a local machine. Consider trusted publishing from CI for later versions.
- Product candidates (not in scope for 0.1.0): SKILL.md and subagent frontmatter checks, Codex hooks and profiles, SARIF export.

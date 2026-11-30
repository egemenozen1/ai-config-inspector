# Handover — AI Config Inspector

_Last updated: 2026-11-30 · version 0.1.0 (unreleased)_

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
- Local git only. No remote, nothing pushed or published. The repo-local identity is set to the GitHub noreply address.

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

## Release blockers / open items
- Done (owner approved): both commits were rewritten to the repo-local GitHub noreply identity for author and committer. Reflog and global Git config were left untouched. The history and package audit is clean: no personal email, credentials, private paths or internal references.
- Waiting: owner approval of the Plan Check visual result before any remote, push or npm publish.
- Copyright holder stays "AI Config Inspector contributors" (owner decision). add `repository`/`homepage`/`bugs` to `package.json` once the GitHub repo exists.
- `ai-config-inspector` is free on npm (checked 2026-11-30); the `aci` bin name does not collide with a package publish.
- Create the GitHub repo, enable private vulnerability reporting, publish to npm. All of these need owner approval.
- Candidates: SKILL.md and subagent frontmatter checks, Codex hooks and profiles, SARIF export.

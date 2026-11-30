# Handover — AI Config Inspector

_Last updated: 2026-11-30 · version 0.1.0 (unreleased)_

## State
- CLI (`bin/aci.js`, including `aci demo`), analysis engine (92 rules), text/JSON/Markdown/HTML renderers, synthetic examples, tests and docs.
- **Report UI redesigned ("Signal")**: sidebar shell, overview (verdict, fix-first list, signal strip by area, context budget, Claude ⇄ Codex comparison), master–detail findings, interactive instruction trees, permission precedence lanes with a tool-call tester, configuration map, hook lifecycle timeline, MCP matrix, command palette, light/dark themes, mobile layout. Design rationale: `docs/design/README.md`.
- Every finding has a `basis`: documented / fact / inferred / heuristic (`src/catalog.js`).
- Zero runtime dependencies; Node >= 22. Dev-only browser checks use a local Chrome/Edge through `scripts/lib/cdp.js`.
- Local git only. No remote, nothing pushed or published. The repo-local identity is set to the GitHub noreply address.

## Verification (2026-11-30)
- `npm test`: 41/41 (parsers, rule accuracy on fixtures, precedence, permission simulator, privacy across all formats, read-only hashing, CLI and demo, CSP hashes, HTML injection, WCAG contrast of theme tokens).
- `npm run ui-check`: 32/32 (all views on desktop and mobile, search/filter/URL state, keyboard, permission tester, map focus, palette, **JSON and Markdown downloads into a temp directory**, no network requests, no console/CSP errors, light theme, empty and all-clear states, reduced motion).
- Self-inspection: 0 findings. Browser-pane review of the demo report.

## Doc-verified corrections in this round
- Added `autoCompactWindow` and `skipWebFetchPreflight` (documented settings that were previously flagged as unknown).
- `includeCoAuthoredBy` → new `settings-deprecated-key` (documented deprecated; use `attribution`).
- Non-string env values: moved from a verified error to the heuristic `settings-env-not-string` (the docs do not state the type).
- Codex `approval_policy = "untrusted"`: now a warning, because the reference says it is no longer supported.
- New rules: `hook-if-ignored`, `hook-once-ignored`, `context-large-import`, `mcp-cross-agent-drift`.

## Release blockers / open items
- **First commit author email** is a personal address; rewriting it needs owner approval (prepared, not executed).
- Choose the copyright holder in `LICENSE`; add `repository`/`homepage`/`bugs` to `package.json` once the GitHub repo exists.
- `ai-config-inspector` is free on npm (checked 2026-11-30); the `aci` bin name does not collide with a package publish.
- Create the GitHub repo, enable private vulnerability reporting, publish to npm. All of these need owner approval.
- Candidates: SKILL.md and subagent frontmatter checks, Codex hooks and profiles, SARIF export.

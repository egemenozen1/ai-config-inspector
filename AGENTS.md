# AI Config Inspector — agent instructions

Canonical instructions for all coding agents (Claude Code imports this file from CLAUDE.md).

## Project
- Zero-dependency Node.js (>= 22, ESM) CLI that inspects Claude Code and Codex configuration read-only and renders text, JSON, Markdown and a self-contained HTML report.
- Current state, verification results and open work: `HANDOVER.md`.

## Rules
- Do not add runtime or dev dependencies; use Node built-ins only.
- The inspector must stay read-only: checks may read and stat files, never write, execute or fetch.
- Every value that can reach a report must pass through `src/util/redact.js`; extend `test/privacy.test.js` when adding new output fields.
- Mark a rule `verified` only when it checks documented behaviour or file facts deterministically; otherwise `heuristic`. Cite docs in `src/catalog.js`.
- Unknown configuration keys are `info`, not errors.
- Fixtures are synthetic only; regenerate them with `node scripts/generate-examples.js`. `examples/clean-project` must produce zero findings.
- After changing the catalog run `node scripts/rules-doc.js`.

## Verify
- `npm test` for every change.
- UI changes: `npm run ui-check` (headless Chrome/Edge: all views, interactions, downloads, a11y probes, CSP, mobile) also refreshes README screenshots; then review the report in a browser.
- Material claims about agent behaviour must cite official docs; mark the rule basis (documented / fact / inferred / heuristic) in `src/catalog.js`.

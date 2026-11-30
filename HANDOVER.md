# Handover — AI Config Inspector

_Last updated: 2026-11-30 · version 0.1.0 (MVP, unreleased)_

## State
- MVP complete: CLI (`bin/aci.js`), analysis engine (86 rules: 56 verified, 30 heuristic), text/JSON/Markdown/HTML renderers, synthetic examples, tests, docs.
- Zero dependencies; Node >= 22.
- Local git repository only. No remote, nothing pushed or published.

## Verification (2026-11-30)
- `npm test`: 30/30 pass (parsers, rule accuracy on fixtures, precedence, hierarchy, privacy across all formats, read-only file hashing, CLI exit codes, CSP hashes, HTML injection).
- Rendered report checked in a browser: desktop, mobile (375 px), dark/light, filters/search, deep links. No console errors on a fresh load; only the page request on the network.
- Self-inspection (`node bin/aci.js . --ignore examples --ignore test`): 0 findings.

## Sources used for rules (fetched 2026-11-30)
- Claude Code: code.claude.com/docs/en/{settings,permissions,hooks,memory,mcp}
- Codex: learn.chatgpt.com/docs/config-file/config-reference, learn.chatgpt.com/docs/agent-configuration/agents-md
- Parts of these pages were read through summaries (the hooks event schemas, the full settings index, Codex `approval_policy` deprecations). Rules derived from those parts are conservative: `on-failure` is reported as deprecated info, `untrusted` as an unlisted-value info.

## Open / next
- Before a public release: choose the copyright holder in `LICENSE`, add `repository`/`homepage` to `package.json`, create the GitHub repo, enable private vulnerability reporting, `npm publish`.
- Candidate features: SKILL.md and subagent frontmatter checks, Codex hooks/profiles, a SARIF export for GitHub code scanning, `--watch`.
- Re-check documented key lists when Claude Code or Codex ship new settings (`src/checks/claude-settings.js` `SETTINGS_KEYS`, `HOOK_EVENTS`; `src/checks/codex.js` `CODEX_KEYS`).

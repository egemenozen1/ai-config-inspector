# Changelog

## 0.1.1 (2026-12-23)

- Claude Code settings: 125 documented keys (for example `skillOverrides`, `autoCompactEnabled`, `enableWorkflows`) are no longer reported as unknown.
- The documented `Interrupt` hook event is recognized.
- Sentences such as "Tokens: keep them short" in CLAUDE.md or AGENTS.md are no longer reported as credentials.

## 0.1.0 (2026-11-30)

First public release.

- Read-only inspector for Claude Code and Codex configuration: syntax, Claude Code settings, permission rules, hooks, MCP servers, Codex configuration, instruction files, context budget and credential-like values.
- 92 rules across nine areas; every finding states its basis (documented, file fact, inferred or heuristic) and is shown with sanitized evidence. See `docs/rules.md`.
- CLI `aci` with text, JSON, Markdown and single-file HTML output, and `aci demo` for a synthetic example report.
- HTML report "Plan Check": elevation of loaded files per agent, redline schedule, permission strata with a rule probe, plan-view map, hook riser and MCP schedule; dark and light themes.
- Zero runtime dependencies; Node 22 or newer. Offline: nothing is sent anywhere.
- CI on Linux, Windows and macOS with Node 22 and 24, headless browser checks and a pack-install-run job.

<p align="center">
  <img src="docs/screenshots/overview.png" alt="AI Config Inspector report: verdict, fix-first list and an elevation drawing of what Claude Code and Codex load, with cross-agent bridges" width="100%">
</p>

<h1 align="center">AI Config Inspector</h1>

<p align="center"><b>See what your Claude Code and Codex configuration <i>actually</i> does.</b><br>
Broken imports, permission rules that never match, hooks that never fire, AGENTS.md content Codex cuts off, and instructions that tell your agents opposite things. Every finding comes with sanitized evidence, a fix and the reason it was flagged.</p>

<p align="center">
  <code>npx ai-config-inspector demo</code>
</p>

<p align="center">Local-first · read-only · zero dependencies · zero telemetry · MIT</p>

<p align="center">
  <a href="https://www.npmjs.com/package/ai-config-inspector"><img alt="npm" src="https://img.shields.io/npm/v/ai-config-inspector"></a>
  <a href="https://github.com/egemenozen1/ai-config-inspector/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/egemenozen1/ai-config-inspector/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

---

## Quick start

```bash
# Try it on a bundled synthetic project (opens an interactive report)
npx ai-config-inspector demo

# Inspect your project: terminal summary
npx ai-config-inspector

# Interactive report
npx ai-config-inspector --html --open
```

Requires Node.js ≥ 22. No account, API key or network access is needed (beyond `npx` downloading the package), and nothing in your project is modified.

## Why

Agent configuration fails silently. A `Write(src/**)` rule never matches, a `PreToolUSE` hook never fires, and a 40 KiB AGENTS.md is quietly truncated. Claude Code also ignores your AGENTS.md when a CLAUDE.md exists. Several linters exist; this one optimizes for **trust and clarity** rather than rule count:

- **Every finding states how it was determined.** *Documented* means checked against an official doc statement. *File fact* covers syntax, a missing path or a duplicate. *Inferred* means effective behaviour derived from documented semantics and your files. *Heuristic* means a pattern that may be intentional. Legitimate capabilities aren't flagged as security problems without evidence.
- **It shows what each agent really loads**, drawn as an elevation: each agent is a building whose floors are the files it loads (height ∝ size), with settings and MCP below ground. Claude Code's CLAUDE.md → `@import` tree (four-hop limit, conditional rules, on-demand subdirectories) and Codex's root-to-cwd AGENTS.md chains, with `project_doc_max_bytes` as a height limit.
- **It understands precedence.** Permission rules are shown in deny → ask → allow lanes, with shadowed, conflicting and ineffective rules explained. You can test any tool call against your rules.
- **It surfaces cross-agent drift.** Claude Code and Codex are compared side by side: conflicting instructions, duplicated guidance, MCP servers that differ, and AGENTS.md not being read.
- **It is a report you can share safely**: one offline HTML file whose Content-Security-Policy forbids all network access, plus sanitized JSON and Markdown exports.

## The report

The report is drawn like an engineering sheet under review: numbered sheets, a title block, line types for how a finding was determined, and a red pen for what is wrong. Rationale: [docs/design](docs/design/README.md).

| | |
|---|---|
| ![Findings with evidence and recommended fix](docs/screenshots/findings.png) | ![Instruction hierarchy for Claude Code and Codex](docs/screenshots/instructions.png) |
| **Redline schedule.** Every finding with an evidence sheet: observation, sanitized evidence with the offending line marked, next action, why it matters, certainty and related findings. Keyboard: <kbd>j</kbd>/<kbd>k</kbd>, <kbd>/</kbd> for the command palette. | **Load order.** Interactive import trees with load-order numbers, per-file token weight and status, plus Codex byte rulers per directory chain. |
| ![Permission precedence lanes and tool-call tester](docs/screenshots/permissions.png) | ![Configuration map](docs/screenshots/map.png) |
| **Section A–A.** Type `Bash(git push origin main)`: a probe drops through the deny, ask and allow layers to the rule that decides it. Shadowed and ineffective rules are marked. | **Plan view.** Files, imports, Codex chains, MCP servers and approvals as one plan. Select a node to trace its relationships. |

<p>
<img src="docs/screenshots/overview-light.png" alt="Vellum (light) theme" width="66%">
<img src="docs/screenshots/mobile-finding.png" alt="Mobile finding detail" width="31%">
</p>

Two themes, *Cyanotype* (dark) and *Vellum* (light), a layout that stacks down to phones, full keyboard operation, and reduced-motion support.

## What it checks

92 rules across nine areas. The full list, with the basis for each rule, is in [docs/rules.md](docs/rules.md).

| Area | Examples |
|---|---|
| **Syntax** | Strict JSON with exact line and column (comments and trailing commas are errors in settings files); a built-in TOML parser for Codex; duplicate keys |
| **Claude Code settings** | Unknown keys and likely typos, wrong value types, deprecated keys (`includeCoAuthoredBy`), invalid `defaultMode`, `bypassPermissions` in project settings (documented to have no effect) |
| **Permissions** | Malformed rules, `:*` mid-pattern, `Write`/`Glob`/`Grep` path rules that never match, allow rules shadowed by broader deny/ask rules, unrestricted `Bash`, `.env` without a `Read` deny rule |
| **Hooks** | Unknown events (`PreToolUSE`), a missing `hooks` wrapper, invalid types and timeouts, matchers and `if` filters on events that ignore them, `once` outside skills, missing scripts, `curl … \| bash` |
| **MCP** | `url` without `type`, invalid transports, deprecated SSE, plain-HTTP remotes, hard-coded tokens, missing local server files, unpinned `npx` packages, approval lists naming undefined servers, servers that differ between agents |
| **Codex config.toml** | Invalid or unsupported `approval_policy` / `sandbox_mode` values, keys ignored in project scope, `danger-full-access`, MCP servers with both or neither of command/url, inline `bearer_token` |
| **Instructions** | Broken `@imports`, cycles and depth, broken links and stale path references, conflicting guidance (package manager, indentation, quotes, semicolons), opposite "always"/"never" rules, duplicated lines |
| **Context budget** | Estimated tokens re-sent with every request, per agent and per file; CLAUDE.md over the documented 200-line guidance; large imported files; AGENTS.md chains over `project_doc_max_bytes` |
| **Security** | Credential-like values in instructions and config, always redacted in the output |

Unknown settings are reported as **info**, never as errors: the inspector says when it doesn't know a key rather than assuming it is wrong.

## Usage

```text
aci [dir] [options]
aci demo [--no-open]

Output
  --html [file]        Write the interactive HTML report (default: ai-config-report.html)
  --json <file>        Write the sanitized JSON report
  --md <file>          Write the sanitized Markdown report
  --format <fmt>       Print to stdout as text (default), json, md or html
  --out <file>         Write --format output to a file instead of stdout
  --open               Open the HTML report in your browser after writing it
  -v, --verbose        Show evidence lines in terminal output
  --no-color           Disable colors

Scope
  --include-user       Also inspect ~/.claude and ~/.codex (opt-in; still read-only)
  --ignore <glob>      Skip matching paths, e.g. --ignore "fixtures/**" (repeatable)

Exit codes
  --fail-on <level>    Exit 1 when findings at this level or above exist:
                       error (default), warning, info, none
  Exit 2 means a usage or runtime error.
```

**In CI:**

```yaml
- uses: actions/setup-node@v4
  with: { node-version: 22 }
- run: npx ai-config-inspector . --fail-on error --md aci-report.md
```

**Report deep links:** `report.html#/permissions`, `report.html#/findings?id=F005`, `report.html#/findings?sev=error&agent=codex`, `report.html?theme=light`. Filters are reflected in the URL, so a link reproduces the view.

## Privacy and safety

- **Read-only.** The inspector only reads files. It never edits configuration or changes permissions, and it writes only the report files you ask for. The test suite checks this by hashing every file before and after a run.
- **Scope.** Only the target directory is read by default. `~/.claude` and `~/.codex` are inspected only with `--include-user`. The walk never follows directory symlinks.
- **Redaction at ingest.** Values of `env`, `headers`, `http_headers` and `shell_environment_policy.set`, and of any sensitive-looking key, are masked in the evidence. A second pass redacts token formats (Anthropic, OpenAI, GitHub, GitLab, Slack, AWS, Google, Stripe, npm, JWT, private keys), bearer and basic credentials, URL credentials and query secrets, emails and home-directory paths. Environment-variable *references* such as `${GITHUB_TOKEN}` stay visible.
- **Offline report.** A hash-pinned CSP (`default-src 'none'`, `connect-src 'none'`) prevents any network request; the only font is embedded. Configuration content is rendered as text only, never as HTML.
- **No telemetry** of any kind.

Found a leak or a redaction bypass? Report it privately via [GitHub security advisories](https://github.com/egemenozen1/ai-config-inspector/security/advisories/new); see [SECURITY.md](SECURITY.md).

## How the hierarchy is modelled

This follows the official documentation as of November 2026:

- **Claude Code** ([memory](https://code.claude.com/docs/en/memory)): files are concatenated from broadest to most specific: managed policy, `~/.claude/CLAUDE.md`, project `CLAUDE.md` / `.claude/CLAUDE.md`, `.claude/rules/*.md`, then `CLAUDE.local.md`. `@path` imports resolve relative to the importing file, are skipped inside code, and are followed up to four hops. Subdirectory files load on demand. By default AGENTS.md is read only when no CLAUDE.md exists. HTML comments are excluded from estimates because Claude Code strips them.
- **Codex** ([AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md)): the global file comes first, then one file per directory from the project root to the working directory (`AGENTS.override.md` › `AGENTS.md` › `project_doc_fallback_filenames`). Empty files are skipped. Content stops being added once the combined size reaches `project_doc_max_bytes` (default 32 KiB).

Ancestor directories above the inspected folder and managed policy files are shown as *not inspected*.

## Limitations

- Token counts are estimates (~4 characters per token), not tokenizer-exact.
- Rules reflect the documentation at the time of writing. Both tools change quickly, so unknown keys are info, not errors.
- Conflict detection is heuristic: it covers a few high-signal dimensions and near-identical opposite-polarity sentences, and will miss semantic conflicts.
- The permission tester approximates the documented matching semantics. It is an explanation aid, not a security guarantee.
- Not covered yet: skills (`SKILL.md`), subagent and command frontmatter, plugin manifests, managed settings, `~/.claude.json`, Codex hooks and profiles, and Cursor/Copilot config.

## Development

```bash
npm test               # node:test suites, no dependencies
npm run ui-check       # headless Chrome/Edge: views, interactions, downloads, a11y probes, CSP; regenerates screenshots
npm run examples       # regenerate the synthetic example projects
npm run rules          # regenerate docs/rules.md from the catalog
```

The design rationale (three explored directions, palette, accessibility targets) is in [docs/design](docs/design/README.md), and the project layout in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Free to use, modify and distribute. The embedded Archivo font is licensed under the [SIL Open Font License 1.1](src/render/fonts/OFL-Archivo.txt).

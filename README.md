# AI Config Inspector

**Find what's broken, ignored or risky in your Claude Code and Codex project configuration. Every finding comes with evidence and is labelled verified or heuristic.**

AI Config Inspector reads `CLAUDE.md`, `AGENTS.md`, `.claude/settings.json`, `.mcp.json`, `.codex/config.toml` and related files. It reports configuration that doesn't do what you think it does: imports that never load, permission rules that can never match, hooks that silently never fire, AGENTS.md content that Codex cuts off, and instructions that tell Claude and Codex opposite things. The result is an offline, interactive HTML report.

- **Local-first and read-only.** It never modifies your files. It needs no account, no API key and no network, and it sends no telemetry.
- **Privacy by construction.** Credentials and private configuration values are redacted before they reach any report.
- **Zero dependencies.** Node.js ≥ 22 is all you need.

![Report overview](docs/screenshots/overview.png)

## Quick start

```bash
git clone <this repository> ai-config-inspector
cd your-project
node /path/to/ai-config-inspector/bin/aci.js            # terminal summary
node /path/to/ai-config-inspector/bin/aci.js --html --open   # interactive report
```

The package is not on npm yet. Once it is published, `npx ai-config-inspector --html --open` will do the same thing. You can also run `npm link` inside the clone to get an `aci` command.

Try it on the bundled synthetic examples:

```bash
node bin/aci.js examples/messy-project --html examples/report.html --open
```

## Why another config linter?

Several good linters already exist, some with hundreds of rules. AI Config Inspector deliberately optimizes for **trust and clarity** instead of rule count:

| | |
|---|---|
| **Verified vs heuristic, always** | Every finding states whether it is a deterministic fact (invalid enum, missing file, documented precedence) or a pattern that needs judgement. Legitimate capabilities such as `WebFetch`, `Edit` rules or authenticated MCP servers are not flagged as security problems without evidence. |
| **Effective-context model** | It shows what each agent actually loads: Claude Code's CLAUDE.md → `@import` tree (with the documented four-hop limit), conditional `.claude/rules`, and Codex's root-to-cwd AGENTS.md chain with the `project_doc_max_bytes` (32 KiB) cut-off, including in monorepo subdirectories. |
| **Cross-agent drift** | It detects instructions duplicated or contradicting each other between CLAUDE.md and AGENTS.md (package manager, indentation, quote style, opposite "always"/"never" rules). It also notices when Claude Code is not reading your AGENTS.md at all. |
| **Precedence-aware permissions** | Claude Code evaluates deny → ask → allow, first match wins, across all settings files. The report shows which allow rules are shadowed, conflicting or ignored, for example `Write(...)` path rules or `mcp__x(...)` rules. |
| **Evidence you can act on** | Every finding shows the sanitized source lines, why it matters, a concrete fix and a link to the official docs. |
| **A report you can share** | One self-contained HTML file whose Content-Security-Policy forbids all network access. JSON and Markdown exports are available from the CLI or the report. |

## What it checks

86 rules across nine categories. The full list is in [docs/rules.md](docs/rules.md).

| Area | Examples |
|---|---|
| **Syntax** | Strict JSON with exact line and column (comments and trailing commas are errors in settings files); a built-in TOML parser for Codex; duplicate keys |
| **Claude Code settings** | Unknown keys and likely typos (`enableAllProjectMcpServer`), wrong value types, invalid `defaultMode`, `bypassPermissions` set in project settings (documented to have no effect) |
| **Permissions** | Malformed rules, `:*` in the middle of a pattern, `Write`/`Glob`/`Grep` path rules that never match, allow rules shadowed by broader deny/ask rules, unrestricted `Bash`, missing `additionalDirectories`, `.env` present without a `Read` deny rule |
| **Hooks** | Unknown events (`PreToolUSE`), handlers missing the `hooks` wrapper, invalid types and timeouts, matchers on events that ignore them, invalid matcher regexes, missing hook scripts, `curl … \| bash` |
| **MCP** | `url` without `type`, invalid transports, missing command/url, deprecated SSE, plain-HTTP remotes, hard-coded tokens in env and headers, missing local server files, unpinned `npx` packages, approval lists naming undefined servers |
| **Codex config.toml** | Invalid `approval_policy` / `sandbox_mode` / `shell_environment_policy.inherit`, keys ignored in project scope, `danger-full-access`, MCP servers with both or neither of command/url, inline `bearer_token`, missing `writable_roots` |
| **Instructions** | Broken `@imports`, import cycles and depth, broken links and stale path references, CLAUDE.md over the documented 200-line guidance, AGENTS.md chains over `project_doc_max_bytes`, `AGENTS.override.md` shadowing, unparseable `.claude/rules` frontmatter, `paths` matching nothing |
| **Context budget** | Estimated tokens loaded at every session start, per agent and per file |
| **Security** | Credential-like values in instructions and config (always redacted in the output) |

Unknown settings are reported as **info**, not errors: the inspector says when it doesn't know a key rather than assuming it is wrong.

<p>
<img src="docs/screenshots/finding-detail.png" alt="Finding with sanitized evidence" width="49%">
<img src="docs/screenshots/instructions.png" alt="Instruction hierarchy for Claude Code and Codex" width="49%">
</p>

## Usage

```text
aci [dir] [options]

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

### In CI

```yaml
- uses: actions/setup-node@v4
  with: { node-version: 22 }
- run: node path/to/ai-config-inspector/bin/aci.js . --fail-on error --md aci-report.md
```

### Report tips

- Press `/` to search; filter by severity, confidence, agent and category; group by file, category or severity.
- Deep links: `report.html#permissions`, `report.html#findings:F005` (opens a finding), `report.html?theme=light&q=hook`.
- **Copy** on a finding puts a Markdown summary on your clipboard, ready to paste into an issue.

![Permissions in light theme](docs/screenshots/permissions-light.png)

## Privacy and safety

- **Read-only.** The inspector only reads files. It never edits configuration or changes permissions, and it writes only the report files you explicitly request. The test suite checks this by hashing every file before and after a run.
- **Scope.** By default only the target directory is read. `~/.claude` and `~/.codex` are inspected only with `--include-user`. The walk never follows directory symlinks.
- **Redaction at ingest.** Values of `env`, `headers`, `http_headers` and `shell_environment_policy.set`, and of any key that looks sensitive, are masked in the evidence. A second pass then redacts token formats (Anthropic, OpenAI, GitHub, GitLab, Slack, AWS, Google, Stripe, npm, JWT, private keys), bearer and basic credentials, URL credentials and query secrets, emails and home-directory paths. Environment-variable *references* such as `${GITHUB_TOKEN}` stay visible so you can see what a server needs.
- **Offline report.** The HTML report embeds everything. Its CSP (`default-src 'none'`, hash-pinned script and style, `connect-src 'none'`) prevents any network request, and configuration content is rendered as text only, never as HTML.
- **No telemetry.** There are none of any kind.

If you find a leak or a way to bypass redaction, see [SECURITY.md](SECURITY.md).

## How the hierarchy is modelled

These rules follow the official documentation as of November 2026:

- **Claude Code** ([memory docs](https://code.claude.com/docs/en/memory)): CLAUDE.md files are concatenated from broadest to most specific: managed policy, `~/.claude/CLAUDE.md`, project `CLAUDE.md` / `.claude/CLAUDE.md`, `.claude/rules/*.md`, then `CLAUDE.local.md`. `@path` imports resolve relative to the importing file, are skipped inside code, and are followed up to four hops. Subdirectory CLAUDE.md files load on demand. By default AGENTS.md is read only when no CLAUDE.md exists. HTML comments are excluded from token estimates because Claude Code strips them.
- **Codex** ([AGENTS.md docs](https://learn.chatgpt.com/docs/agent-configuration/agents-md)): the global file comes first, then one file per directory from the project root down to the working directory (`AGENTS.override.md` › `AGENTS.md` › `project_doc_fallback_filenames`). Empty files are skipped. Codex stops adding content once the combined size reaches `project_doc_max_bytes` (default 32 KiB).

Ancestor directories above the inspected folder and managed (organization) policy files are shown as *not inspected*.

## Limitations

- Token counts are estimates (~4 characters per token), not tokenizer-exact.
- Rules reflect the documentation at the time of writing. Both tools evolve quickly, so unknown keys are reported as info, never as errors.
- Contradiction detection is heuristic. It targets a few high-signal dimensions plus near-identical opposite-polarity sentences, and it will miss semantic conflicts.
- Out of scope for 0.1: skills (`SKILL.md`), subagent and command frontmatter, plugin manifests, managed and enterprise settings, `~/.claude.json`, Codex `hooks`/profiles validation, and IDE-specific config (Cursor, Copilot).
- Bash permission analysis implements the documented wildcard semantics only; it does not simulate shell parsing.

## Development

```bash
npm test                        # node:test, no dependencies
node scripts/generate-examples.js  # regenerate synthetic fixtures
node scripts/rules-doc.js       # regenerate docs/rules.md from the catalog
node scripts/screenshots.js     # regenerate README screenshots (needs local Chrome or Edge)
```

The project layout is described in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)

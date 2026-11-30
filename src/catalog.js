// Rule catalog. Every finding references one of these rules.
//
// confidence:
//   verified  – a deterministic check against documented behaviour or file facts
//               (invalid syntax, invalid enum value, missing file, documented precedence).
//   heuristic – a pattern-based signal that may be intentional; needs human judgement.

export const DOCS = {
  claudeSettings: 'https://code.claude.com/docs/en/settings',
  claudePermissions: 'https://code.claude.com/docs/en/permissions',
  claudeHooks: 'https://code.claude.com/docs/en/hooks',
  claudeMemory: 'https://code.claude.com/docs/en/memory',
  claudeMcp: 'https://code.claude.com/docs/en/mcp',
  codexConfig: 'https://learn.chatgpt.com/docs/config-file/config-reference',
  codexAgentsMd: 'https://learn.chatgpt.com/docs/agent-configuration/agents-md',
  toml: 'https://toml.io/en/v1.0.0',
};

export const CATEGORIES = {
  syntax: 'Syntax',
  schema: 'Schema',
  permissions: 'Permissions',
  hooks: 'Hooks',
  mcp: 'MCP servers',
  references: 'References',
  instructions: 'Instructions',
  context: 'Context budget',
  security: 'Security',
};

const R = (id, category, severity, confidence, title, why, docs) => ({ id, category, severity, confidence, title, why, docs });

const list = [
  // ── Syntax & files ────────────────────────────────────────────────
  R('invalid-json', 'syntax', 'error', 'verified', 'Invalid JSON', 'The file cannot be parsed, so the agent ignores it or fails to start with it. Settings files are strict JSON: no comments, no trailing commas.', DOCS.claudeSettings),
  R('invalid-toml', 'syntax', 'error', 'verified', 'Invalid TOML', 'The file cannot be parsed as TOML, so Codex cannot load this configuration.', DOCS.toml),
  R('duplicate-key', 'syntax', 'warning', 'verified', 'Duplicate JSON key', 'JSON parsers keep only the last occurrence of a duplicated key, so the earlier value is silently discarded.', DOCS.claudeSettings),
  R('unreadable-file', 'syntax', 'error', 'verified', 'File could not be read', 'The file exists but could not be read as UTF-8 text.', null),
  R('file-too-large', 'context', 'error', 'verified', 'Instruction file exceeds 4 MiB', 'Claude Code skips instruction files larger than 4 MiB entirely.', DOCS.claudeMemory),

  // ── Claude Code settings ──────────────────────────────────────────
  R('settings-not-object', 'schema', 'error', 'verified', 'Settings root is not an object', 'A settings file must contain a single JSON object.', DOCS.claudeSettings),
  R('settings-type-mismatch', 'schema', 'error', 'verified', 'Setting has the wrong type', 'The value does not match the documented type for this setting.', DOCS.claudeSettings),
  R('settings-key-typo', 'schema', 'warning', 'heuristic', 'Possible misspelled setting', 'This key is not a known setting but is very close to one. Misspelled keys are ignored silently.', DOCS.claudeSettings),
  R('settings-deprecated-key', 'schema', 'info', 'verified', 'Deprecated setting', 'The settings reference marks this key as deprecated in favour of a newer one.', DOCS.claudeSettings),
  R('settings-env-not-string', 'schema', 'warning', 'heuristic', 'Environment value is not a string', 'Environment variables are strings. Non-string JSON values may be rejected or converted unexpectedly; quoting them makes the intent explicit.', DOCS.claudeSettings),
  R('settings-unknown-key', 'schema', 'info', 'heuristic', 'Unrecognized setting', 'This key is not in the inspector’s list of documented settings. It may be newer than this inspector, or unused.', DOCS.claudeSettings),
  R('settings-inline-secret', 'security', 'warning', 'heuristic', 'Credential-like value stored in settings', 'A value that looks like a credential is stored in plain text in a settings file. The value is redacted in this report.', DOCS.claudeSettings),

  // ── Permissions ───────────────────────────────────────────────────
  R('perm-invalid-default-mode', 'permissions', 'error', 'verified', 'Invalid permissions.defaultMode', 'defaultMode must be one of the documented permission modes; other values are not applied.', DOCS.claudePermissions),
  R('perm-mode-ignored-in-project', 'permissions', 'warning', 'verified', 'Permission mode has no effect in project settings', 'Claude Code documents that "auto" and "bypassPermissions" do not take effect from project or local settings files.', DOCS.claudeSettings),
  R('perm-bypass-mode', 'security', 'warning', 'heuristic', 'Permission prompts bypassed by default', 'bypassPermissions skips permission prompts for every tool call. Usually intended only for isolated sandboxes.', DOCS.claudePermissions),
  R('perm-malformed-rule', 'permissions', 'error', 'verified', 'Malformed permission rule', 'The rule does not follow the documented Tool or Tool(specifier) syntax and will not match as intended.', DOCS.claudePermissions),
  R('perm-unknown-tool', 'permissions', 'info', 'heuristic', 'Unrecognized tool name in rule', 'The tool name is not one the inspector recognizes. Tool names are case-sensitive; check for typos.', DOCS.claudePermissions),
  R('perm-colon-star-position', 'permissions', 'warning', 'verified', '":*" used in the middle of a Bash pattern', 'The ":*" suffix is recognized only at the end of a pattern. Elsewhere it is matched literally.', DOCS.claudePermissions),
  R('perm-path-rule-no-effect', 'permissions', 'warning', 'verified', 'Path rule on a tool that ignores path rules', 'Claude Code documents that Write(...), Glob(...) and Grep(...) path rules do not match. Use Edit(...) or Read(...) rules instead.', DOCS.claudePermissions),
  R('perm-mcp-rule-parentheses', 'permissions', 'warning', 'verified', 'MCP rule with parentheses is skipped', 'mcp__ rules with a parenthesized specifier are skipped when settings load.', DOCS.claudePermissions),
  R('perm-conflict', 'permissions', 'warning', 'verified', 'Rule listed in both allow and deny/ask', 'Rules are evaluated deny → ask → allow and the first match wins, so the allow entry never takes effect.', DOCS.claudePermissions),
  R('perm-shadowed-allow', 'permissions', 'warning', 'verified', 'Allow rule shadowed by a broader deny/ask rule', 'A broader deny or ask rule matches everything this allow rule matches. Specificity does not change the deny → ask → allow order, so the allow rule is never reached.', DOCS.claudePermissions),
  R('perm-duplicate-rule', 'permissions', 'info', 'verified', 'Duplicate permission rule', 'The same rule appears more than once in the same list.', DOCS.claudePermissions),
  R('perm-broad-shell-allow', 'security', 'warning', 'heuristic', 'Unrestricted shell access allowed', 'Allowing Bash without a specifier lets the agent run any shell command without a prompt.', DOCS.claudePermissions),
  R('perm-risky-allow', 'security', 'info', 'heuristic', 'Allow rule grants broad execution', 'This allow rule permits a command family that can run arbitrary code or destructive operations without a prompt. It may be intentional.', DOCS.claudePermissions),
  R('perm-bash-deny-not-boundary', 'permissions', 'info', 'verified', 'Bash deny rule is not a security boundary', 'Claude Code documents that Bash deny/ask patterns can be bypassed (e.g. absolute paths, sh -c, git -C). Use the sandbox or a PreToolUse hook for enforcement.', DOCS.claudePermissions),
  R('perm-env-file-readable', 'security', 'info', 'heuristic', '.env file present without a Read deny rule', 'The project contains an .env file and no Read deny rule covers it. Claude Code’s docs suggest deny rules such as Read(./.env) to keep secrets out of context.', DOCS.claudePermissions),
  R('perm-missing-directory', 'references', 'warning', 'verified', 'additionalDirectories entry does not exist', 'The directory listed in permissions.additionalDirectories was not found.', DOCS.claudePermissions),
  R('perm-unknown-mcp-server', 'permissions', 'info', 'heuristic', 'Permission rule references an undefined MCP server', 'No server with this name is defined in the inspected MCP configuration. It may come from user scope or a plugin.', DOCS.claudePermissions),

  // ── Hooks ─────────────────────────────────────────────────────────
  R('hook-unknown-event', 'hooks', 'warning', 'heuristic', 'Unknown hook event', 'Hook events are matched by exact name. An unrecognized event name never fires.', DOCS.claudeHooks),
  R('hook-invalid-structure', 'hooks', 'error', 'verified', 'Invalid hooks structure', 'Hooks must be configured as { "<Event>": [ { "matcher": "...", "hooks": [ { "type": "command", ... } ] } ] }.', DOCS.claudeHooks),
  R('hook-invalid-type', 'hooks', 'error', 'verified', 'Invalid hook handler type', 'Handler type must be one of: command, http, mcp_tool, prompt, agent.', DOCS.claudeHooks),
  R('hook-missing-field', 'hooks', 'error', 'verified', 'Hook handler is missing a required field', 'Each handler type has required fields (command, url, prompt, or server + tool).', DOCS.claudeHooks),
  R('hook-matcher-ignored', 'hooks', 'warning', 'verified', 'Matcher is ignored for this event', 'This event does not support matchers. The hook always fires and the matcher is silently ignored.', DOCS.claudeHooks),
  R('hook-invalid-matcher', 'hooks', 'error', 'verified', 'Hook matcher is not a valid regular expression', 'Matchers with characters beyond letters, digits, _, -, space, comma and | are treated as JavaScript regular expressions. This one does not compile.', DOCS.claudeHooks),
  R('hook-invalid-timeout', 'hooks', 'error', 'verified', 'Invalid hook timeout', 'timeout must be a positive number of seconds.', DOCS.claudeHooks),
  R('hook-missing-script', 'references', 'error', 'verified', 'Hook script not found', 'The hook command points at a file inside the project that does not exist, so the hook fails every time it fires.', DOCS.claudeHooks),
  R('hook-remote-code', 'security', 'warning', 'heuristic', 'Hook downloads and executes remote code', 'The hook pipes downloaded content into a shell or interpreter. It runs with your user privileges each time the event fires.', DOCS.claudeHooks),
  R('hook-insecure-url', 'security', 'warning', 'heuristic', 'HTTP hook uses an unencrypted URL', 'Hook payloads can contain prompts, file paths and tool input. Plain http:// sends them unencrypted.', DOCS.claudeHooks),
  R('hook-if-ignored', 'hooks', 'warning', 'verified', 'Hook "if" filter is ignored for this event', 'The handler-level "if" condition is evaluated only on PreToolUse, PostToolUse, PostToolUseFailure, PermissionRequest, PermissionDenied and PreSkillShellCommand. On other events the hook runs unconditionally.', DOCS.claudeHooks),
  R('hook-once-ignored', 'hooks', 'info', 'verified', 'Hook "once" is ignored in settings files', '"once" is honoured only in skill frontmatter; in settings files the hook runs every time.', DOCS.claudeHooks),
  R('hooks-disabled', 'hooks', 'info', 'verified', 'Hooks are configured but disabled', 'disableAllHooks is true, so none of the hooks in this file run.', DOCS.claudeSettings),

  // ── MCP ───────────────────────────────────────────────────────────
  R('mcp-invalid-structure', 'mcp', 'error', 'verified', 'Invalid MCP configuration structure', '.mcp.json must contain an "mcpServers" object keyed by server name.', DOCS.claudeMcp),
  R('mcp-url-without-type', 'mcp', 'error', 'verified', 'MCP server has a url but no type', 'Claude Code reads an entry with url and no type as stdio, which is an error. Add "type": "http" (or "sse"/"ws").', DOCS.claudeMcp),
  R('mcp-invalid-type', 'mcp', 'error', 'verified', 'Invalid MCP transport type', 'Supported types in .mcp.json: stdio, http (alias streamable-http), sse, ws.', DOCS.claudeMcp),
  R('mcp-missing-field', 'mcp', 'error', 'verified', 'MCP server is missing a required field', 'stdio servers need "command"; http/sse/ws servers need "url".', DOCS.claudeMcp),
  R('mcp-invalid-url', 'mcp', 'error', 'verified', 'MCP server URL is invalid', 'The url could not be parsed as an absolute URL.', DOCS.claudeMcp),
  R('mcp-deprecated-sse', 'mcp', 'info', 'verified', 'SSE transport is deprecated', 'The SSE transport is documented as deprecated; prefer http (streamable HTTP) where the server supports it.', DOCS.claudeMcp),
  R('mcp-insecure-url', 'security', 'warning', 'heuristic', 'Remote MCP server over plain HTTP', 'Tool calls, results and auth headers travel unencrypted to a non-local host.', DOCS.claudeMcp),
  R('mcp-inline-secret', 'security', 'warning', 'heuristic', 'Credential-like value hard-coded in MCP config', 'A credential appears to be stored in plain text in a file that is usually committed. Use environment-variable expansion instead. The value is redacted in this report.', DOCS.claudeMcp),
  R('mcp-missing-local-path', 'references', 'warning', 'heuristic', 'MCP server references a missing local file', 'The server command or argument points at a project-relative file that does not exist, so the server will fail to start.', DOCS.claudeMcp),
  R('mcp-unpinned-package', 'security', 'info', 'heuristic', 'MCP server runs an unpinned package', 'npx/uvx without a version runs whatever version is latest at startup. Pinning makes behaviour reproducible.', DOCS.claudeMcp),
  R('mcp-unknown-field', 'mcp', 'info', 'heuristic', 'Unrecognized MCP server field', 'This field is not one the inspector recognizes for this transport. It may be ignored.', DOCS.claudeMcp),
  R('mcp-auto-approve-all', 'security', 'info', 'heuristic', 'All project MCP servers auto-approved', 'enableAllProjectMcpServers approves every server in .mcp.json without a prompt, including servers added later.', DOCS.claudeMcp),
  R('mcp-approval-unknown-server', 'references', 'warning', 'verified', 'Approval list names an undefined server', 'enabledMcpjsonServers / disabledMcpjsonServers lists a server that is not defined in .mcp.json.', DOCS.claudeSettings),
  R('mcp-cross-agent-drift', 'mcp', 'info', 'heuristic', 'MCP server differs between Claude Code and Codex', 'A server with the same name is configured for both agents but points at a different command or URL, so the agents may use different tools.', DOCS.claudeMcp),
  R('mcp-approval-conflict', 'mcp', 'warning', 'verified', 'Server is both enabled and disabled', 'disabledMcpjsonServers blocks a server in every mode, so the enabled entry has no effect.', DOCS.claudeMcp),

  // ── Codex config.toml ─────────────────────────────────────────────
  R('codex-invalid-enum', 'schema', 'error', 'verified', 'Invalid Codex setting value', 'The value is not one of the documented options for this key.', DOCS.codexConfig),
  R('codex-deprecated-value', 'schema', 'info', 'verified', 'Deprecated Codex setting value', 'This value is documented as deprecated.', DOCS.codexConfig),
  R('codex-unlisted-value', 'schema', 'warning', 'verified', 'Codex setting value is no longer supported', 'The current configuration reference says this value is no longer supported.', DOCS.codexConfig),
  R('codex-type-mismatch', 'schema', 'error', 'verified', 'Codex setting has the wrong type', 'The value does not match the documented type for this key.', DOCS.codexConfig),
  R('codex-key-typo', 'schema', 'warning', 'heuristic', 'Possible misspelled Codex key', 'This key is not a known Codex key but is very close to one. Unknown keys are not applied.', DOCS.codexConfig),
  R('codex-unknown-key', 'schema', 'info', 'heuristic', 'Unrecognized Codex key', 'This key is not in the inspector’s list of documented Codex keys. It may be newer than this inspector, or unused.', DOCS.codexConfig),
  R('codex-project-ignored-key', 'schema', 'warning', 'verified', 'Key is ignored in project-scoped config', 'Codex ignores this key when it appears in a project .codex/config.toml. Move it to ~/.codex/config.toml.', DOCS.codexConfig),
  R('codex-full-access', 'security', 'warning', 'heuristic', 'Codex sandbox disabled', 'sandbox_mode = "danger-full-access" removes filesystem and network sandboxing for all commands.', DOCS.codexConfig),
  R('codex-mode-conflict', 'schema', 'warning', 'verified', 'Conflicting Codex permission settings', 'The reference says not to combine default_permissions with sandbox_mode or [sandbox_workspace_write].', DOCS.codexConfig),
  R('codex-mcp-transport', 'mcp', 'error', 'verified', 'Codex MCP server transport is ambiguous or missing', 'Each [mcp_servers.<name>] needs either command (stdio) or url (streamable HTTP), not both.', DOCS.codexConfig),
  R('codex-missing-path', 'references', 'warning', 'verified', 'Configured path does not exist', 'A path configured for Codex was not found.', DOCS.codexConfig),

  // ── Instruction files ─────────────────────────────────────────────
  R('import-not-found', 'references', 'error', 'verified', 'Imported file not found', 'The @import target does not exist, so its instructions are never loaded.', DOCS.claudeMemory),
  R('import-maybe-unintended', 'references', 'warning', 'heuristic', '"@" reference is treated as an import', 'Claude Code treats @name outside code spans as an import, but no such file exists. Wrap it in backticks if it is not meant as an import.', DOCS.claudeMemory),
  R('import-depth-exceeded', 'references', 'warning', 'verified', 'Import chain deeper than four hops', 'Claude Code follows imports up to four hops deep. Deeper imports are not loaded.', DOCS.claudeMemory),
  R('import-cycle', 'references', 'warning', 'verified', 'Circular import', 'Files import each other in a cycle.', DOCS.claudeMemory),
  R('import-external', 'references', 'info', 'verified', 'Import outside the project', 'Imports that resolve outside the working directory require a one-time approval and are not shared with collaborators.', DOCS.claudeMemory),
  R('broken-link', 'references', 'warning', 'verified', 'Broken relative link', 'A Markdown link points at a project file that does not exist.', null),
  R('broken-path-reference', 'references', 'warning', 'heuristic', 'Referenced path not found', 'The instructions mention a project path that does not exist. The agent may look for it or follow outdated guidance.', null),
  R('instructions-too-long', 'context', 'warning', 'verified', 'CLAUDE.md is longer than recommended', 'Claude Code’s docs recommend keeping each CLAUDE.md under 200 lines; longer files reduce adherence and cost context on every session.', DOCS.claudeMemory),
  R('agents-limit-exceeded', 'context', 'error', 'verified', 'AGENTS.md chain exceeds Codex’s size limit', 'Codex stops adding instruction files once their combined size reaches project_doc_max_bytes (default 32 KiB). Content past the limit is not loaded.', DOCS.codexAgentsMd),
  R('agents-limit-near', 'context', 'info', 'heuristic', 'AGENTS.md chain is close to Codex’s size limit', 'Combined AGENTS.md content uses more than 80% of project_doc_max_bytes.', DOCS.codexAgentsMd),
  R('agents-md-not-read-by-claude', 'instructions', 'info', 'verified', 'AGENTS.md is not read by Claude Code here', 'By default Claude Code reads AGENTS.md only when no CLAUDE.md exists. This project has CLAUDE.md that does not import AGENTS.md, so Claude and Codex see different instructions.', DOCS.claudeMemory),
  R('agents-override-shadows', 'instructions', 'info', 'verified', 'AGENTS.override.md replaces AGENTS.md', 'In a directory that contains AGENTS.override.md, Codex ignores AGENTS.md.', DOCS.codexAgentsMd),
  R('empty-instructions', 'instructions', 'info', 'verified', 'Empty instruction file', 'The file has no content. Codex skips empty files.', DOCS.codexAgentsMd),
  R('duplicate-instructions', 'context', 'info', 'verified', 'Duplicated instructions', 'The same instruction is loaded more than once, costing context without adding guidance.', DOCS.claudeMemory),
  R('cross-agent-duplicates', 'instructions', 'info', 'verified', 'Instructions maintained twice (CLAUDE.md and AGENTS.md)', 'The same lines appear in separately maintained Claude and Codex instruction files, which tend to drift apart. Consider one canonical AGENTS.md imported from CLAUDE.md with @AGENTS.md.', DOCS.claudeMemory),
  R('conflicting-instructions', 'instructions', 'warning', 'heuristic', 'Conflicting instructions', 'Two instructions that are loaded together prescribe different choices for the same thing.', null),
  R('possible-contradiction', 'instructions', 'info', 'heuristic', 'Possibly contradictory instructions', 'Two instructions with nearly the same wording have opposite polarity (e.g. "always" vs "never").', null),
  R('context-large-import', 'context', 'info', 'heuristic', 'Large file imported into every session', 'Imported files are loaded in full at session start; imports do not reduce context cost. A large imported document is re-sent with every request.', DOCS.claudeMemory),
  R('context-overhead-high', 'context', 'info', 'heuristic', 'High fixed instruction overhead', 'Instructions loaded at every session start consume a large estimated share of context.', DOCS.claudeMemory),
  R('rule-frontmatter-invalid', 'instructions', 'warning', 'verified', 'Unparseable rule frontmatter', 'Claude Code ignores unparseable frontmatter in .claude/rules files and loads the rule unconditionally.', DOCS.claudeMemory),
  R('rule-frontmatter-ignored-key', 'instructions', 'info', 'verified', 'Rule frontmatter key is ignored', 'Only "paths" is read from .claude/rules frontmatter.', DOCS.claudeMemory),
  R('rule-paths-match-nothing', 'instructions', 'info', 'heuristic', 'Rule paths match no files', 'None of the rule’s path patterns match a file in the project, so the rule may never load.', DOCS.claudeMemory),
  R('instructions-inline-secret', 'security', 'warning', 'heuristic', 'Credential-like value in instructions', 'Instruction files are sent to the model on every session and are usually committed. The value is redacted in this report.', null),
  R('internal-error', 'syntax', 'info', 'verified', 'Inspector check failed', 'An internal check failed on this file. Other checks still ran. Please report this.', null),
];

// Basis of a verified finding: a documented rule, a plain file fact, or effective
// behaviour inferred by combining documented semantics with this project's files.
const FACT = new Set(['invalid-json', 'invalid-toml', 'duplicate-key', 'unreadable-file', 'settings-not-object', 'perm-missing-directory', 'hook-missing-script', 'hook-invalid-matcher', 'mcp-invalid-url', 'codex-missing-path', 'import-not-found', 'broken-link', 'empty-instructions', 'duplicate-instructions', 'cross-agent-duplicates', 'perm-duplicate-rule', 'mcp-approval-unknown-server', 'internal-error']);
const INFERRED = new Set(['perm-conflict', 'perm-shadowed-allow', 'agents-limit-exceeded', 'import-depth-exceeded', 'import-cycle', 'agents-md-not-read-by-claude', 'agents-override-shadows', 'mcp-approval-conflict', 'hooks-disabled']);
for (const r of list) r.basis = r.confidence === 'heuristic' ? 'heuristic' : FACT.has(r.id) ? 'fact' : INFERRED.has(r.id) ? 'inferred' : 'documented';

export const BASIS = {
  documented: 'Checked against a documented rule',
  fact: 'A fact about the files (syntax, missing path, duplicate)',
  inferred: 'Effective behaviour inferred from documented semantics and this project',
  heuristic: 'A pattern that may be intentional; needs your judgement',
};

export const RULES = Object.fromEntries(list.map((r) => [r.id, r]));

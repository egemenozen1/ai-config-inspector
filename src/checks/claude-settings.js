// Claude Code settings.json checks: schema, permissions and hooks.
import path from 'node:path';
import fs from 'node:fs';
import { lineOf } from '../parsers/index.js';
import { closest, levenshtein } from '../util/text.js';
import { looksLikeSecret, isEnvReference, safeCommand, safeUrl, isSensitiveKey } from '../util/redact.js';

// Documented top-level settings keys (code.claude.com/docs/en/settings). Types are
// only declared where the documentation is unambiguous; others are name-only.
const T = { obj: 'object', arr: 'array', str: 'string', bool: 'boolean', num: 'number', strArr: 'string[]' };
export const SETTINGS_KEYS = {
  $schema: T.str, model: T.str, effortLevel: null, modelSettings: T.obj, fallbackModel: null, availableModels: T.arr,
  deniedModels: T.arr, modelPicker: T.obj, modelOverrides: T.obj, advisorModel: null, alwaysThinkingEnabled: T.bool,
  fastMode: T.bool, language: T.str, outputStyle: T.str, promptCacheTtl: T.str, maxEffortLevel: null,
  permissions: T.obj, autoMode: T.obj, disableAutoMode: null, env: T.obj, apiKeyHelper: T.str, awsAuthRefresh: T.str,
  awsCredentialExport: T.str, gcpAuthRefresh: T.str, otelHeadersHelper: T.str, forceLoginMethod: T.str,
  forceLoginOrgUUID: null, allowedProviders: T.arr, allowedMcpServers: T.arr, deniedMcpServers: T.arr,
  enableAllProjectMcpServers: T.bool, enabledMcpjsonServers: T.strArr, disabledMcpjsonServers: T.strArr,
  managedMcpServers: null, allowManagedMcpServersOnly: T.bool, disableClaudeAiConnectors: null, allowAllClaudeAiMcps: null,
  disableDirectMcpSkills: null, hooks: T.obj, disableAllHooks: T.bool, allowManagedHooksOnly: T.bool,
  allowedHttpHookUrls: T.arr, httpHookAllowedEnvVars: T.arr, enabledPlugins: T.obj, extraKnownMarketplaces: T.obj,
  blockedMarketplaces: null, sandbox: T.obj, attribution: T.obj, includeCoAuthoredBy: T.bool, autoMemoryEnabled: T.bool,
  autoMemoryDirectory: T.str, cleanupPeriodDays: T.num, companyAnnouncements: T.arr, editorMode: T.str,
  plansDirectory: T.str, spinnerTipsEnabled: T.bool, statusLine: T.obj, theme: T.str, teammateMode: null, timeZone: T.str,
  viewMode: null, voice: null, worktree: null, respectGitignore: T.bool, showThinkingSummaries: T.bool,
  autoUpdatesChannel: T.str, minimumVersion: T.str, requiredMinimumVersion: T.str, requiredMaximumVersion: T.str,
  claudeMdExcludes: T.arr, pluginConfigs: T.obj, fileSuggestion: null, autoCompactWindow: null, skipWebFetchPreflight: T.bool,
  // Name-only: in the settings reference on 2026-12-23, types not checked here.
  agent: null, agentPushNotifEnabled: null, allowClaudeInChromeWithManagedMcp: null,
  allowedAdminConsoleOrgUUIDs: null, allowedChannelPlugins: null, allowManagedPermissionRulesOnly: null,
  allowMobileSimulatorToolsOutsideSandbox: null, allowNestedModelAccessUnderForceLogin: null,
  askUserQuestionTimeout: null, appendPlugins: null, attributionProject: null, attributionProjectPolicy: null,
  autoCompactEnabled: null, autoConnectIde: null, autoContinueAtUsageLimit: null, autoInstallIdeExtension: null,
  autoScrollEnabled: null, availableModelsMatch: null, awaySummaryEnabled: null, axScreenReader: null,
  bashEditDiffEnabled: null, bashOutputMaxChars: null, browserExternalPageTools: null, channelsEnabled: null,
  claudeInChromeDefaultEnabled: null, claudeMd: null, copyFullResponse: null, copyOnSelect: null,
  crossSessionInbound: null, customHeadersHelper: null, defaultShell: null, defaultToAgentsView: null,
  desktopMcpServersListScope: null, desktopSessionCleanupPeriodDays: null, dialogExpiry: null, diffTool: null,
  disableAgentView: null, disableArtifact: null, disableBrowserExternalNavigation: null, disableBundledSkills: null,
  disableCommandPluginSources: null, disableDeepLinkRegistration: null, disableDesktopLocalSessions: null,
  disableMobileSimulatorTools: null, disableRemoteControl: null, disableRemotePreviewScripts: null,
  disableSideloadFlags: null, disableSkillShellExecution: null, disableWindowsBashCommandSplit: null,
  disableWorkflows: null, emojiCompletionEnabled: null, enableArtifact: null, enableWorkflows: null,
  enforceAnthropicSignIn: null, enforceAvailableModels: null, externalEditorContext: null,
  fastModePerSessionOptIn: null, feedbackDrafts: null, feedbackSurveyRate: null, fileCheckpointingEnabled: null,
  footerLinksRegexes: null, forceLoginGatewayUrl: null, forceRemoteSettingsRefresh: null,
  gatewayInternalNetworks: null, idleCompaction: null, includeGitInstructions: null, inferenceIdpOidc: null,
  inputNeededNotifEnabled: null, isolatePeerMachines: null, keybindingFlavor: null, leftArrowOpensAgents: null,
  managedSourcesBehavior: null, maxProseWidth: null, modelPricing: null, parentSettingsBehavior: null,
  permissionExplainerEnabled: null, pluginSuggestionMarketplaces: null, pluginTrustMessage: null, policyHelper: null,
  precomputeCompactionEnabled: null, preferredNotifChannel: null, prefersReducedMotion: null, prependPlugins: null,
  processWrapper: null, promptSuggestionEnabled: null, prStatusFooterEnabled: null, prUrlTemplate: null,
  remoteControlAtStartup: null, respondToBashCommands: null, showClearContextOnPlanAccept: null,
  showNotificationPreviews: null, showTurnDuration: null, skillListingBudgetFraction: null,
  skillListingMaxDescChars: null, skillOverrides: null, skipAutoPermissionPrompt: null,
  skipDangerousModePermissionPrompt: null, spellcheck: null, spinnerTipsOverride: null, spinnerVerbs: null,
  sshConfigs: null, sshHostAllowlist: null, sshHostCommands: null, strictKnownMarketplaces: null,
  strictPluginOnlyCustomization: null, subagentPromptCacheTtl: null, switchModelsOnFlag: null,
  syncClaudeAiPlugins: null, syncClaudeAiSkills: null, syntaxHighlightingDisabled: null, taskOutputMaxChars: null,
  teammateDefaultModel: null, terminalProgressBarEnabled: null, terminalTitleFromRename: null, timeFormat: null,
  tui: null, ultracode: null, useAutoModeDuringPlan: null, verbose: null, vimInsertModeRemaps: null,
  voiceEnabled: null, wheelScrollAccelerationEnabled: null, workflowKeywordTriggerEnabled: null,
  workflowSizeGuideline: null, wslInheritsWindowsSettings: null,
};

// Documented as deprecated in the settings reference: key -> replacement.
const DEPRECATED_KEYS = { includeCoAuthoredBy: 'attribution' };

const PERMISSION_KEYS = {
  allow: T.strArr, ask: T.strArr, deny: T.strArr, additionalDirectories: T.strArr, defaultMode: T.str,
  disableBypassPermissionsMode: T.str, disableAutoMode: T.str, blockReadsOutsideWorkingDirectories: T.bool,
  blockWritesOutsideWorkingDirectories: T.bool, denyInsteadOfPrompting: T.bool,
};

export const DEFAULT_MODES = ['default', 'manual', 'acceptEdits', 'plan', 'auto', 'dontAsk', 'bypassPermissions'];

export const KNOWN_TOOLS = new Set([
  'Bash', 'PowerShell', 'Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'NotebookRead', 'Glob', 'Grep', 'LS',
  'WebFetch', 'WebSearch', 'Agent', 'Task', 'TodoWrite', 'TodoRead', 'Skill', 'SlashCommand', 'ExitPlanMode',
  'EnterPlanMode', 'BashOutput', 'KillShell', 'KillBash', 'Cd', 'LSP', 'AskUserQuestion', 'ToolSearch', 'Monitor',
  'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet', 'TaskOutput', 'TaskStop', 'ListMcpResourcesTool', 'ReadMcpResourceTool',
]);

export const HOOK_EVENTS = [
  'SessionStart', 'Setup', 'UserPromptSubmit', 'UserPromptExpansion', 'PreSkillShellCommand', 'PreToolUse',
  'PermissionRequest', 'PermissionDenied', 'PostToolUse', 'PostToolUseFailure', 'PostToolBatch', 'Notification',
  'MessageDisplay', 'SubagentStart', 'SubagentStop', 'TaskCreated', 'TaskCompleted', 'Stop', 'StopFailure', 'Interrupt',
  'TeammateIdle', 'InstructionsLoaded', 'ConfigChange', 'CwdChanged', 'DirectoryAdded', 'FileChanged',
  'WorktreeCreate', 'WorktreeRemove', 'PreCompact', 'PostCompact', 'PreModelSwitch', 'PostModelSwitch',
  'Elicitation', 'ElicitationResult', 'SessionEnd',
];
const NO_MATCHER_EVENTS = new Set([
  'UserPromptSubmit', 'PostToolBatch', 'Stop', 'TeammateIdle', 'TaskCreated', 'TaskCompleted', 'WorktreeCreate',
  'WorktreeRemove', 'MessageDisplay', 'CwdChanged',
]);
const IF_EVENTS = new Set(['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'PermissionDenied', 'PreSkillShellCommand']);
const HOOK_TYPES = { command: ['command', 'args'], http: ['url'], mcp_tool: ['server', 'tool'], prompt: ['prompt'], agent: ['prompt'] };

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
function matchesType(v, t) {
  if (!t) return true;
  if (t === 'string[]') return Array.isArray(v) && v.every((x) => typeof x === 'string');
  return typeOf(v) === t;
}
const describeType = (t) => (t === 'string[]' ? 'an array of strings' : t === 'array' ? 'an array' : t === 'object' ? 'an object' : `a ${t}`);

/** Parse "Tool" or "Tool(specifier)". */
export function parseRule(raw) {
  const s = String(raw).trim();
  const open = s.indexOf('(');
  if (open === -1) {
    if (s.includes(')')) return { raw, error: 'Unbalanced parenthesis' };
    return { raw, tool: s, spec: null };
  }
  if (!s.endsWith(')')) return { raw, error: 'Rule has "(" but does not end with ")"' };
  const tool = s.slice(0, open).trim();
  const spec = s.slice(open + 1, -1);
  let depth = 0;
  for (const ch of spec) {
    if (ch === '(') depth++;
    else if (ch === ')' && --depth < 0) return { raw, error: 'Unbalanced parenthesis' };
  }
  if (depth !== 0) return { raw, error: 'Unbalanced parenthesis' };
  return { raw, tool, spec };
}

/** Documented Bash wildcard semantics: `*` matches anything; trailing " *" or ":*" also matches the bare command. */
function bashPatternRegex(spec) {
  let p = spec;
  let optionalTail = false;
  if (p.endsWith(':*')) {
    p = p.slice(0, -2);
    optionalTail = true;
  } else if (p.endsWith(' *')) {
    p = p.slice(0, -2);
    optionalTail = true;
  }
  const body = p.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp('^' + body + (optionalTail ? '(?: .*)?' : '') + '$', 's');
}

/** Does `broad` (deny/ask) cover everything `narrow` (allow) matches? Conservative: only returns true when certain. */
export function ruleCovers(broad, narrow) {
  if (broad.error || narrow.error || broad.tool !== narrow.tool) {
    // mcp__server covers mcp__server__tool
    if (!broad.error && !narrow.error && broad.spec === null && narrow.spec === null && broad.tool.startsWith('mcp__')) {
      const b = broad.tool.replace(/__\*$/, '');
      return b.split('__').length === 2 && narrow.tool.startsWith(b + '__');
    }
    return false;
  }
  if (broad.spec === null || broad.spec === '*') return true;
  if (narrow.spec === null) return false;
  if (broad.spec === narrow.spec) return true;
  if (broad.tool === 'Bash' || broad.tool === 'PowerShell') {
    if (/\*/.test(narrow.spec)) {
      // Narrow is itself a pattern: covered if its literal prefix is matched by broad's prefix wildcard.
      const m = broad.spec.match(/^([^*]*?)(:\*| \*|\*)$/);
      if (!m) return false;
      const prefix = m[1];
      if (m[2] === '*') return narrow.spec.startsWith(prefix);
      const rest = narrow.spec.replace(/:\*$/, ' *');
      return rest === `${prefix} *` || rest.startsWith(`${prefix} `);
    }
    return bashPatternRegex(broad.spec).test(narrow.spec);
  }
  return false;
}

function line(file, p) {
  return lineOf(file.parsed, p);
}

export function checkClaudeSettings(ctx, file, mcpServerNames) {
  const v = file.parsed?.value;
  if (typeOf(v) !== 'object') {
    ctx.add('settings-not-object', { file, line: 1, message: `The settings root is ${typeOf(v)}, expected an object.`, suggestion: 'Wrap the settings in { ... }.' });
    return null;
  }
  for (const d of file.parsed.duplicates) {
    ctx.add('duplicate-key', {
      file,
      line: file.parsed.pos(d.offset).line,
      message: `Key "${d.path.join('.')}" is defined more than once; only the last value is used.`,
      suggestion: 'Merge the two entries into one.',
    });
  }
  const isProjectScope = file.scope === 'project';
  const known = Object.keys(SETTINGS_KEYS);
  for (const [key, val] of Object.entries(v)) {
    const expected = SETTINGS_KEYS[key];
    if (expected === undefined) {
      const near = closest(key, known, 2);
      if (near) ctx.add('settings-key-typo', { file, line: line(file, [key]), message: `"${key}" is not a known setting. Did you mean "${near}"?`, suggestion: `Rename "${key}" to "${near}".` });
      else ctx.add('settings-unknown-key', { file, line: line(file, [key]), message: `"${key}" is not a setting this inspector recognizes.`, suggestion: 'Check the key against the settings reference; remove it if unused.' });
      continue;
    }
    if (DEPRECATED_KEYS[key])
      ctx.add('settings-deprecated-key', { file, line: line(file, [key]), message: `"${key}" is deprecated; use "${DEPRECATED_KEYS[key]}" instead.`, suggestion: `Replace it with an "${DEPRECATED_KEYS[key]}" setting.` });
    if (!matchesType(val, expected))
      ctx.add('settings-type-mismatch', { file, line: line(file, [key]), message: `"${key}" should be ${describeType(expected)}, found ${typeOf(val)}.` });
  }

  // env values
  if (typeOf(v.env) === 'object') {
    for (const [k, val] of Object.entries(v.env)) {
      if (typeof val !== 'string')
        ctx.add('settings-env-not-string', { file, line: line(file, ['env', k]), message: `env.${k} is a ${typeOf(val)}, not a string.`, suggestion: `Quote the value: "${k}": "${String(val)}".` });
      else if (!isEnvReference(val) && (looksLikeSecret(val) || (isSensitiveKey(k) && val.length >= 8)))
        ctx.add('settings-inline-secret', {
          file,
          line: line(file, ['env', k]),
          severity: file.kind === 'claude-settings' ? 'warning' : 'info',
          message: `env.${k} holds a credential-like value in ${file.kind === 'claude-settings' ? 'a shared, usually committed' : 'a plain-text'} settings file.`,
          suggestion: 'Set the variable in your shell or a secret manager instead, and rotate the credential if this file was ever committed.',
        });
    }
  }

  const perms = typeOf(v.permissions) === 'object' ? v.permissions : null;
  if (perms) {
    for (const [k, val] of Object.entries(perms)) {
      const t = PERMISSION_KEYS[k];
      if (t === undefined) {
        const near = closest(k, Object.keys(PERMISSION_KEYS), 2);
        ctx.add(near ? 'settings-key-typo' : 'settings-unknown-key', {
          file,
          line: line(file, ['permissions', k]),
          message: near ? `"permissions.${k}" is not a known key. Did you mean "${near}"?` : `"permissions.${k}" is not a key this inspector recognizes.`,
        });
      } else if (!matchesType(val, t)) {
        ctx.add('settings-type-mismatch', { file, line: line(file, ['permissions', k]), message: `"permissions.${k}" should be ${describeType(t)}, found ${typeOf(val)}.` });
      }
    }
    if (perms.defaultMode !== undefined && typeof perms.defaultMode === 'string') {
      const ln = line(file, ['permissions', 'defaultMode']);
      if (!DEFAULT_MODES.includes(perms.defaultMode)) {
        const near = closest(perms.defaultMode, DEFAULT_MODES, 3);
        ctx.add('perm-invalid-default-mode', {
          file, line: ln,
          message: `"${perms.defaultMode}" is not a valid permission mode.${near ? ` Did you mean "${near}"?` : ''}`,
          suggestion: `Use one of: ${DEFAULT_MODES.filter((m) => m !== 'manual').join(', ')}.`,
        });
      } else if (isProjectScope && (perms.defaultMode === 'bypassPermissions' || perms.defaultMode === 'auto')) {
        ctx.add('perm-mode-ignored-in-project', {
          file, line: ln,
          message: `defaultMode "${perms.defaultMode}" in ${file.rel} does not take effect from project or local settings.`,
          suggestion: 'Choose the mode per session or set it in user settings if you really need it.',
        });
      } else if (perms.defaultMode === 'bypassPermissions') {
        ctx.add('perm-bypass-mode', { file, line: ln, message: 'Every session starts with permission prompts bypassed.', suggestion: 'Prefer explicit allow rules, or use bypass mode only inside an isolated container/VM.' });
      }
    }
    if (Array.isArray(perms.additionalDirectories)) {
      perms.additionalDirectories.forEach((d, i) => {
        if (typeof d !== 'string') return;
        const resolved = d.startsWith('~') ? path.join(ctx.homeDir || '', d.slice(1)) : path.resolve(ctx.root, d);
        let ok = false;
        try {
          ok = fs.statSync(resolved).isDirectory();
        } catch {
          ok = false;
        }
        if (!ok) ctx.add('perm-missing-directory', { file, line: line(file, ['permissions', 'additionalDirectories', i]), message: `Directory "${d}" was not found.`, suggestion: 'Fix the path or remove the entry.' });
      });
    }
  }

  // MCP approval keys
  if (mcpServerNames) {
    const en = Array.isArray(v.enabledMcpjsonServers) ? v.enabledMcpjsonServers : [];
    const dis = Array.isArray(v.disabledMcpjsonServers) ? v.disabledMcpjsonServers : [];
    for (const [key, listv] of [['enabledMcpjsonServers', en], ['disabledMcpjsonServers', dis]]) {
      listv.forEach((name, i) => {
        if (typeof name === 'string' && !mcpServerNames.has(name))
          ctx.add('mcp-approval-unknown-server', { file, line: line(file, [key, i]), message: `${key} lists "${name}", but .mcp.json defines no such server.`, suggestion: mcpServerNames.size ? `Defined servers: ${[...mcpServerNames].join(', ')}.` : 'Remove the entry or add the server to .mcp.json.' });
      });
    }
    en.forEach((name, i) => {
      if (dis.includes(name)) ctx.add('mcp-approval-conflict', { file, line: line(file, ['enabledMcpjsonServers', i]), message: `"${name}" is listed in both enabledMcpjsonServers and disabledMcpjsonServers; it stays disabled.` });
    });
  }
  if (v.enableAllProjectMcpServers === true && file.kind === 'claude-settings')
    ctx.add('mcp-auto-approve-all', { file, line: line(file, ['enableAllProjectMcpServers']), message: 'Every server in .mcp.json is approved without a prompt for anyone who trusts this folder.', suggestion: 'List trusted servers explicitly with enabledMcpjsonServers.' });

  checkHooks(ctx, file, v);
  return v;
}

// ── Permissions (merged across settings files) ─────────────────────

const RISKY_BASH = [
  [/^(sudo|doas)\b/, 'runs commands as root'],
  [/^rm\b.*-[a-zA-Z]*[rf]/, 'deletes files recursively/forcefully'],
  [/^(bash|sh|zsh|pwsh|powershell|cmd)\b/, 'starts a shell that can run anything'],
  [/^(python3?|node|deno|bun|ruby|perl|php)\b(?!\s+-(V|v|-version))/, 'runs arbitrary code through an interpreter'],
  [/^(npx|uvx|pnpx|bunx)\b/, 'downloads and runs packages'],
  [/^(curl|wget)\b.*\|\s*(ba|z)?sh/, 'pipes downloaded content into a shell'],
  [/^(eval|exec)\b/, 'evaluates arbitrary input'],
  [/^git push\b.*(--force|-f)\b/, 'force-pushes'],
  [/^chmod\b.*777/, 'makes files world-writable'],
];

/**
 * Analyze rules across all settings files. `entries` = [{file, settings}].
 * Returns the effective rule table for the overview.
 */
export function analyzePermissions(ctx, entries, mcpServerNames) {
  const rows = [];
  for (const { file, settings } of entries) {
    const perms = settings?.permissions;
    if (!perms || typeof perms !== 'object') continue;
    for (const list of ['deny', 'ask', 'allow']) {
      if (!Array.isArray(perms[list])) continue;
      const seen = new Map();
      perms[list].forEach((raw, i) => {
        if (typeof raw !== 'string') {
          ctx.add('settings-type-mismatch', { file, line: lineOf(file.parsed, ['permissions', list, i]), message: `permissions.${list}[${i}] should be a string rule, found ${typeOf(raw)}.` });
          return;
        }
        const ln = lineOf(file.parsed, ['permissions', list, i]);
        const rule = parseRule(raw);
        const row = { rule: raw, list, file, line: ln, parsed: rule, status: 'active', notes: [] };
        rows.push(row);
        if (seen.has(raw)) {
          ctx.add('perm-duplicate-rule', { file, line: ln, message: `"${raw}" appears more than once in permissions.${list}.`, suggestion: 'Remove the duplicate.' });
          row.status = 'duplicate';
        }
        seen.set(raw, ln);
        if (rule.error || !rule.tool) {
          ctx.add('perm-malformed-rule', { file, line: ln, message: `"${raw}": ${rule.error || 'empty tool name'}.`, suggestion: 'Use Tool or Tool(specifier), e.g. Bash(npm run test *).' });
          row.status = 'invalid';
          return;
        }
        if (rule.spec === '' ) {
          ctx.add('perm-malformed-rule', { file, line: ln, message: `"${raw}" has an empty specifier.`, suggestion: `Use "${rule.tool}" to match all uses, or add a specifier.` });
          row.status = 'invalid';
          return;
        }
        const isMcp = rule.tool.startsWith('mcp__');
        if (isMcp) {
          if (rule.spec !== null) {
            ctx.add('perm-mcp-rule-parentheses', { file, line: ln, message: `"${raw}" is skipped: MCP rules cannot take a parenthesized specifier.`, suggestion: `Use "${rule.tool}" or "mcp__<server>__<tool>".` });
            row.status = 'ineffective';
          }
          const server = rule.tool.split('__')[1];
          if (mcpServerNames && server && server !== '*' && !mcpServerNames.has(server))
            ctx.add('perm-unknown-mcp-server', { file, line: ln, message: `"${raw}" refers to MCP server "${server}", which is not defined in the inspected project config.` });
        } else if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(rule.tool)) {
          ctx.add('perm-malformed-rule', { file, line: ln, message: `"${rule.tool}" is not a valid tool name.`, suggestion: 'Tool names contain only letters, digits and underscores, e.g. Bash, Read, WebFetch.' });
          row.status = 'invalid';
          return;
        } else if (!KNOWN_TOOLS.has(rule.tool)) {
          const near = closest(rule.tool, [...KNOWN_TOOLS], 2);
          ctx.add('perm-unknown-tool', { file, line: ln, message: `"${rule.tool}" is not a recognized tool name${near ? `. Did you mean "${near}"?` : '.'}` });
        }
        if ((rule.tool === 'Bash' || rule.tool === 'PowerShell') && rule.spec && rule.spec.slice(0, -2).includes(':*'))
          ctx.add('perm-colon-star-position', { file, line: ln, message: `In "${raw}", ":*" is not at the end, so it is matched literally.`, suggestion: 'Use "*" for wildcards in the middle of a pattern.' });
        if (['Write', 'Glob', 'Grep'].includes(rule.tool) && rule.spec !== null) {
          ctx.add('perm-path-rule-no-effect', {
            file, line: ln,
            message: `"${raw}" never matches: path rules on ${rule.tool} are not applied.`,
            suggestion: rule.tool === 'Write' ? `Use "Edit(${rule.spec})" — Edit rules also govern writes.` : `Use "Read(${rule.spec})" — Read rules also govern ${rule.tool}.`,
          });
          row.status = 'ineffective';
        }
        if (list === 'allow') {
          if ((rule.tool === 'Bash' || rule.tool === 'PowerShell') && (rule.spec === null || rule.spec === '*' || rule.spec === ':*'))
            ctx.add('perm-broad-shell-allow', { file, line: ln, message: `"${raw}" lets the agent run any ${rule.tool} command without asking.`, suggestion: `Allow specific commands instead, e.g. ${rule.tool}(npm run test *).` });
          else if (rule.tool === 'Bash' && rule.spec) {
            const hit = RISKY_BASH.find(([re]) => re.test(rule.spec.trim()));
            if (hit) ctx.add('perm-risky-allow', { file, line: ln, message: `"${raw}" ${hit[1]} without a prompt.`, suggestion: 'Narrow the pattern or move it to "ask".' });
          }
        }
        if (list === 'deny' && rule.tool === 'Bash' && rule.spec && /^(curl|wget|rm|git push|sudo)\b/.test(rule.spec))
          ctx.add('perm-bash-deny-not-boundary', { file, line: ln, message: `"${raw}" can be bypassed (e.g. via an absolute path or sh -c).`, suggestion: 'Combine with sandboxing or a PreToolUse hook if this must be enforced.' });
      });
    }
  }

  // Precedence: deny → ask → allow, first match wins, across all scopes.
  const blockers = rows.filter((r) => (r.list === 'deny' || r.list === 'ask') && !r.parsed.error && r.status !== 'ineffective');
  for (const row of rows.filter((r) => r.list === 'allow' && !r.parsed.error)) {
    for (const b of blockers) {
      if (b.rule === row.rule) {
        row.status = 'conflict';
        row.notes.push(`Overridden by ${b.list} in ${b.file.rel}`);
        ctx.add('perm-conflict', {
          file: row.file, line: row.line,
          message: `"${row.rule}" is in allow but also in ${b.list} (${b.file.rel}); ${b.list} wins.`,
          suggestion: `Remove it from one of the lists.`,
          related: [{ file: b.file.rel, line: b.line }],
        });
        break;
      }
      if (ruleCovers(b.parsed, row.parsed)) {
        row.status = 'shadowed';
        row.notes.push(`Shadowed by ${b.list} "${b.rule}" in ${b.file.rel}`);
        ctx.add('perm-shadowed-allow', {
          file: row.file, line: row.line,
          message: `"${row.rule}" is never reached: ${b.list} rule "${b.rule}" (${b.file.rel}) matches first.`,
          suggestion: b.list === 'deny' ? `Narrow the deny rule if "${row.rule}" should be allowed.` : `Narrow the ask rule, or remove the redundant allow rule.`,
          related: [{ file: b.file.rel, line: b.line }],
        });
        break;
      }
    }
  }

  // .env present without a Read deny rule.
  const envFiles = [...ctx.tree.fileSet].filter((f) => /^\.env(\..+)?$/.test(f) && !/\.(example|sample|template)$/.test(f));
  if (envFiles.length && entries.length) {
    const denyRead = rows.filter((r) => r.list === 'deny' && r.parsed.tool === 'Read');
    const covered = denyRead.some((r) => r.parsed.spec === null || /\.env/.test(r.parsed.spec || ''));
    if (!covered) {
      const target = entries.find((e) => e.file.kind === 'claude-settings') || entries[0];
      ctx.add('perm-env-file-readable', {
        file: target.file, line: lineOf(target.file.parsed, ['permissions']) || 1,
        message: `Found ${envFiles.join(', ')} but no Read deny rule covering it.`,
        suggestion: 'Add "Read(./.env)" and "Read(./.env.*)" to permissions.deny.',
      });
    }
  }

  return rows.map((r) => ({ rule: r.rule, list: r.list, source: r.file.rel, line: r.line, status: r.status, notes: r.notes }));
}

// ── Hooks ──────────────────────────────────────────────────────────

const SIMPLE_MATCHER = /^[A-Za-z0-9_\- ,|]*$/;

function scriptPathsInCommand(cmd) {
  const out = [];
  const re = /(?:"?\$\{?CLAUDE_PROJECT_DIR\}?"?|\.)([\\/][^\s"'|;&<>`]+)/g;
  let m;
  while ((m = re.exec(cmd))) {
    const explicit = m[0].includes('CLAUDE_PROJECT_DIR');
    out.push({ rel: m[1].replace(/^[\\/]/, '').replace(/\\/g, '/'), explicit });
  }
  // bare project-relative script paths like .claude/hooks/x.sh or scripts/lint.py
  const bare = /(?:^|\s)((?:\.claude|scripts|tools|hooks|bin)\/[^\s"'|;&<>`]+\.(?:sh|py|js|mjs|cjs|ts|ps1|rb|bash))/g;
  while ((m = bare.exec(cmd))) out.push({ rel: m[1], explicit: false });
  return out;
}

export function checkHooks(ctx, file, settings) {
  const hooks = settings.hooks;
  if (hooks === undefined) return;
  if (typeOf(hooks) !== 'object') return; // type mismatch already reported
  const entries = Object.entries(hooks);
  if (settings.disableAllHooks === true && entries.length)
    ctx.add('hooks-disabled', { file, line: lineOf(file.parsed, ['disableAllHooks']), message: `${entries.length} hook event(s) are configured, but disableAllHooks is true.` });

  for (const [event, groups] of entries) {
    const evLine = lineOf(file.parsed, ['hooks', event]);
    if (!HOOK_EVENTS.includes(event)) {
      const near = HOOK_EVENTS.find((e) => e.toLowerCase() === event.toLowerCase()) || closest(event, HOOK_EVENTS, 3);
      ctx.add('hook-unknown-event', { file, line: evLine, message: `"${event}" is not a known hook event${near ? `. Did you mean "${near}"?` : '.'}`, suggestion: near ? `Rename the key to "${near}".` : 'Check the event name against the hooks reference.' });
    }
    if (!Array.isArray(groups)) {
      ctx.add('hook-invalid-structure', { file, line: evLine, message: `hooks.${event} must be an array of matcher groups, found ${typeOf(groups)}.`, suggestion: `"${event}": [ { "matcher": "...", "hooks": [ { "type": "command", "command": "..." } ] } ]` });
      continue;
    }
    groups.forEach((group, gi) => {
      const gLine = lineOf(file.parsed, ['hooks', event, gi]);
      if (typeOf(group) !== 'object') {
        ctx.add('hook-invalid-structure', { file, line: gLine, message: `hooks.${event}[${gi}] must be an object with a "hooks" array.` });
        return;
      }
      if (group.type && !group.hooks) {
        ctx.add('hook-invalid-structure', {
          file, line: gLine,
          message: `hooks.${event}[${gi}] is a handler placed directly in the event array; it must be wrapped in { "hooks": [ ... ] }.`,
          suggestion: `{ "matcher": "${group.matcher ?? ''}", "hooks": [ { "type": "${group.type}", ... } ] }`,
        });
        return;
      }
      if (!Array.isArray(group.hooks)) {
        ctx.add('hook-invalid-structure', { file, line: gLine, message: `hooks.${event}[${gi}].hooks must be an array of handlers.` });
        return;
      }
      if (group.matcher !== undefined) {
        const mLine = lineOf(file.parsed, ['hooks', event, gi, 'matcher']);
        if (typeof group.matcher !== 'string') ctx.add('hook-invalid-structure', { file, line: mLine, message: `matcher must be a string, found ${typeOf(group.matcher)}.` });
        else {
          if (NO_MATCHER_EVENTS.has(event) && group.matcher !== '' && group.matcher !== '*')
            ctx.add('hook-matcher-ignored', { file, line: mLine, message: `${event} does not support matchers; "${group.matcher}" is ignored and the hook fires every time.`, suggestion: 'Remove the matcher, or filter inside the hook script.' });
          if (!SIMPLE_MATCHER.test(group.matcher) && group.matcher !== '*') {
            try {
              new RegExp(group.matcher);
            } catch (e) {
              ctx.add('hook-invalid-matcher', { file, line: mLine, message: `Matcher "${group.matcher}" is not a valid regular expression: ${e.message.replace(/^Invalid regular expression: /, '')}.` });
            }
          }
        }
      }
      group.hooks.forEach((h, hi) => {
        const hp = ['hooks', event, gi, 'hooks', hi];
        const hLine = lineOf(file.parsed, hp);
        if (typeOf(h) !== 'object') {
          ctx.add('hook-invalid-structure', { file, line: hLine, message: `Hook handler must be an object, found ${typeOf(h)}.` });
          return;
        }
        if (!(h.type in HOOK_TYPES)) {
          ctx.add('hook-invalid-type', { file, line: lineOf(file.parsed, [...hp, 'type']) || hLine, message: h.type === undefined ? 'Hook handler has no "type".' : `"${h.type}" is not a valid hook type.`, suggestion: 'Use "type": "command" for shell commands.' });
          return;
        }
        const req = HOOK_TYPES[h.type];
        const missing = h.type === 'command' ? (h.command || h.args ? [] : ['command']) : req.filter((k) => h[k] === undefined || h[k] === '');
        if (missing.length) ctx.add('hook-missing-field', { file, line: hLine, message: `${h.type} hook is missing ${missing.map((m) => `"${m}"`).join(' and ')}.` });
        if (h.if !== undefined && !IF_EVENTS.has(event))
          ctx.add('hook-if-ignored', { file, line: lineOf(file.parsed, [...hp, 'if']), message: `"if": ${JSON.stringify(h.if)} has no effect on ${event}; the hook runs every time.`, suggestion: 'Filter inside the hook script, or move the condition to a PreToolUse/PostToolUse hook.' });
        if (h.once !== undefined)
          ctx.add('hook-once-ignored', { file, line: lineOf(file.parsed, [...hp, 'once']), message: '"once" is only honoured in skill frontmatter; this hook runs on every matching event.', suggestion: 'Remove "once", or track the first run inside the script.' });
        if (h.timeout !== undefined && !(typeof h.timeout === 'number' && h.timeout > 0))
          ctx.add('hook-invalid-timeout', { file, line: lineOf(file.parsed, [...hp, 'timeout']), message: `timeout must be a positive number of seconds, found ${JSON.stringify(h.timeout)}.` });
        if (h.type === 'command' && typeof h.command === 'string') {
          const cLine = lineOf(file.parsed, [...hp, 'command']);
          for (const s of scriptPathsInCommand(h.command)) {
            if (s.rel.includes('$') || s.rel.includes('*')) continue;
            if (!ctx.exists(s.rel))
              ctx.add('hook-missing-script', { file, line: cLine, message: `The hook runs "${s.rel}", which does not exist in the project.`, suggestion: 'Create the script, fix the path, or remove the hook.' });
          }
          if (/\b(curl|wget|iwr|Invoke-WebRequest)\b[^|]*\|\s*(sudo\s+)?(ba|z)?sh\b|\b(curl|wget)\b[^|]*\|\s*(python3?|node|iex)\b|\biex\s*\(.*(DownloadString|iwr|Invoke-WebRequest)/i.test(h.command))
            ctx.add('hook-remote-code', { file, line: cLine, message: `The ${event} hook downloads and executes remote content.`, suggestion: 'Vendor the script into the repository and pin its version.' });
        }
        if (h.type === 'http' && typeof h.url === 'string' && /^http:\/\//i.test(h.url) && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(h.url))
          ctx.add('hook-insecure-url', { file, line: lineOf(file.parsed, [...hp, 'url']), message: `HTTP hook sends ${event} payloads to ${safeUrl(h.url)} without TLS.`, suggestion: 'Use https://.' });
      });
    });
  }
}

/** Overview rows for hooks (sanitized). */
export function hookRows(file, settings) {
  const rows = [];
  const hooks = settings?.hooks;
  if (typeOf(hooks) !== 'object') return rows;
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) continue;
    groups.forEach((g, gi) => {
      if (typeOf(g) !== 'object' || !Array.isArray(g.hooks)) return;
      g.hooks.forEach((h, hi) => {
        if (typeOf(h) !== 'object') return;
        rows.push({
          event,
          matcher: typeof g.matcher === 'string' ? g.matcher : '',
          type: String(h.type ?? '?'),
          action:
            h.type === 'command' ? safeCommand(h.command ?? '', h.args) : h.type === 'http' ? safeUrl(h.url ?? '') : h.type === 'mcp_tool' ? `${h.server ?? '?'} → ${h.tool ?? '?'}` : h.type === 'prompt' || h.type === 'agent' ? '(prompt text)' : '',
          timeout: typeof h.timeout === 'number' ? h.timeout : null,
          source: file.rel,
          line: lineOf(file.parsed, ['hooks', event, gi, 'hooks', hi]),
          disabled: settings.disableAllHooks === true,
        });
      });
    });
  }
  return rows;
}

export { levenshtein };

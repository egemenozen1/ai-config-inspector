// Orchestrates discovery, parsing, checks and the report model.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { walk, classify } from './discover.js';
import { Context, loadFile } from './context.js';
import { CATEGORIES, RULES } from './catalog.js';
import { checkClaudeSettings, analyzePermissions, hookRows } from './checks/claude-settings.js';
import { checkMcpJson } from './checks/mcp.js';
import { checkCodexConfig, codexSummary } from './checks/codex.js';
import { inspectInstructions } from './checks/instructions.js';
import { redactText } from './util/redact.js';
import { estimateTokens } from './util/text.js';

export const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };

/**
 * Inspect a project directory. Read-only; never writes to disk.
 * @param {string} root
 * @param {{includeUser?: boolean, homeDir?: string, codexHome?: string, now?: Date}} [options]
 */
export function inspect(root, options = {}) {
  const absRoot = path.resolve(root);
  const st = fs.statSync(absRoot);
  if (!st.isDirectory()) throw new Error(`Not a directory: ${root}`);
  const homeDir = options.homeDir ?? os.homedir();
  const includeUser = !!options.includeUser;

  const ignore = Array.isArray(options.ignore) ? options.ignore : [];
  const tree = walk(absRoot, { ignore });
  const { artifacts, fileSet } = classify(absRoot, tree, { includeUser, homeDir, codexHome: options.codexHome });
  const ctx = new Context({ root: absRoot, homeDir, includeUser, tree: { ...tree, fileSet } });
  ctx.files = artifacts.map(loadFile);

  // Syntax errors first: they gate all structural checks for that file.
  for (const f of ctx.files) {
    if (f.parseError) {
      const isToml = f.kind.startsWith('codex-config');
      ctx.add(isToml ? 'invalid-toml' : 'invalid-json', {
        file: f,
        line: f.parseError.line,
        message: `${f.parseError.message} (line ${f.parseError.line}, column ${f.parseError.col}).`,
        suggestion: f.parseError.hint,
      });
    } else if (f.readError && !/md$/.test(f.kind) && !f.kind.startsWith('agents') && f.kind !== 'claude-rule') {
      ctx.add('unreadable-file', { file: f, message: `Could not read ${f.rel} (${f.readError}).` });
    }
  }

  // MCP (needed by settings checks for name cross-references)
  const mcpRows = [];
  let mcpNames = null;
  for (const f of ctx.byKind('mcp-json')) {
    if (!f.parsed) continue;
    ctx.guard(f, () => {
      const r = checkMcpJson(ctx, f);
      mcpNames = r.names;
      mcpRows.push(...r.rows);
    });
  }

  // Claude settings
  const settingsEntries = [];
  const hooks = [];
  for (const f of ctx.byKind('claude-settings', 'claude-settings-local', 'claude-settings-user')) {
    if (!f.parsed) continue;
    ctx.guard(f, () => {
      const s = checkClaudeSettings(ctx, f, mcpNames);
      if (s) {
        settingsEntries.push({ file: f, settings: s });
        hooks.push(...hookRows(f, s));
      }
    });
  }
  let permissions = [];
  if (settingsEntries.length) {
    try {
      permissions = analyzePermissions(ctx, settingsEntries, mcpNames);
    } catch (e) {
      ctx.add('internal-error', { file: settingsEntries[0].file, message: `Permission analysis failed: ${e.message}` });
    }
  }
  const modes = settingsEntries
    .filter((e) => typeof e.settings.permissions?.defaultMode === 'string')
    .map((e) => ({ source: e.file.rel, defaultMode: e.settings.permissions.defaultMode }));

  // Codex config
  const codexConfigs = [];
  let projectCodex = null;
  for (const f of ctx.byKind('codex-config', 'codex-config-user')) {
    if (!f.parsed) continue;
    ctx.guard(f, () => {
      const r = checkCodexConfig(ctx, f);
      if (!r) return;
      mcpRows.push(...r.mcpRows);
      codexConfigs.push(codexSummary(f, r.config));
      if (f.rel === '.codex/config.toml') projectCodex = r.config;
      else if (!projectCodex && f.scope === 'user') projectCodex = projectCodex || r.config;
    });
  }
  // Effective Codex doc settings: project overrides user.
  const userCodex = ctx.byKind('codex-config-user')[0]?.parsed?.value;
  const docConfig = { ...(userCodex || {}), ...(projectCodex || {}) };

  let instructions = { claude: { nodes: [], tokens: 0, files: [], detected: false }, codex: { nodes: [], tokens: 0, files: [], detected: false, chains: [] }, instructionFiles: [] };
  try {
    instructions = inspectInstructions(ctx, docConfig);
  } catch (e) {
    ctx.add('internal-error', { message: `Instruction analysis failed: ${e.message}` });
  }

  // Sort findings: severity, then file, then line.
  const findings = ctx.findings.sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || String(a.file).localeCompare(String(b.file)) || (a.line || 0) - (b.line || 0),
  );
  findings.forEach((f, i) => (f.id = `F${String(i + 1).padStart(3, '0')}`));

  const files = ctx.files
    .filter((f, i, arr) => arr.findIndex((x) => x.rel === f.rel) === i)
    .map((f) => ({
      path: f.rel,
      kind: f.kind,
      agent: f.agent,
      scope: f.scope,
      bytes: f.bytes,
      lines: f.lines,
      tokens: f.text !== null && (/md$/.test(f.kind) || f.kind.startsWith('agents') || f.kind === 'claude-rule') ? estimateTokens(f.text) : null,
      status: f.parseError ? 'invalid' : f.readError ? f.readError : 'ok',
      findings: findings.filter((x) => x.file === f.rel).length,
    }));

  const count = (pred) => findings.filter(pred).length;
  const summary = {
    files: files.length,
    errors: count((f) => f.severity === 'error'),
    warnings: count((f) => f.severity === 'warning'),
    infos: count((f) => f.severity === 'info'),
    verified: count((f) => f.confidence === 'verified'),
    heuristic: count((f) => f.confidence === 'heuristic'),
    byCategory: Object.fromEntries(Object.keys(CATEGORIES).map((c) => [c, count((f) => f.category === c)]).filter(([, n]) => n)),
  };

  // Defense in depth: every string in the report passes through redaction once more.
  return deepRedact({
    schema: 'ai-config-inspector/report@1',
    tool: { name: 'ai-config-inspector', version: VERSION },
    generatedAt: (options.now || new Date()).toISOString(),
    project: { name: redactText(path.basename(absRoot)) },
    options: { includeUser, ignore },
    scan: { entries: tree.files.length, truncated: tree.truncated },
    summary,
    agents: {
      claude: { detected: instructions.claude.detected || settingsEntries.length > 0 || ctx.byKind('mcp-json').length > 0, tokens: instructions.claude.tokens, files: instructions.claude.files, hierarchy: instructions.claude.nodes, modes },
      codex: {
        detected: instructions.codex.detected || codexConfigs.length > 0,
        tokens: instructions.codex.tokens,
        bytes: instructions.codex.bytes,
        maxBytes: instructions.codex.maxBytes,
        files: instructions.codex.files,
        hierarchy: instructions.codex.nodes,
        chains: instructions.codex.chains,
        config: codexConfigs,
      },
    },
    permissions,
    hooks,
    mcp: mcpRows,
    files,
    findings,
    categories: CATEGORIES,
    rules: Object.fromEntries(Object.entries(RULES).map(([id, r]) => [id, { title: r.title, category: r.category, confidence: r.confidence }])),
  });
}

function deepRedact(v) {
  if (typeof v === 'string') return redactText(v);
  if (Array.isArray(v)) return v.map(deepRedact);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deepRedact(x)]));
  return v;
}

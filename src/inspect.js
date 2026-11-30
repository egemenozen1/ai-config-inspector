// Orchestrates discovery, parsing, checks and the report model.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { walk, classify } from './discover.js';
import { Context, loadFile } from './context.js';
import { BASIS, CATEGORIES, RULES } from './catalog.js';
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

  // Cross-agent MCP matrix: same server name configured for both agents.
  const mcpMatrix = {};
  for (const m of mcpRows) {
    const e = (mcpMatrix[m.name] ||= { name: m.name, claude: null, codex: null, drift: false });
    e[m.agent] = { transport: m.transport, target: m.target, source: m.source, line: m.line, status: m.status };
  }
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').replace(/\/+$/, '').toLowerCase();
  for (const e of Object.values(mcpMatrix)) {
    if (!e.claude || !e.codex || !e.claude.target || !e.codex.target) continue;
    if (norm(e.claude.target) === norm(e.codex.target)) continue;
    e.drift = true;
    const file = ctx.files.find((f) => f.rel === e.codex.source);
    ctx.add('mcp-cross-agent-drift', {
      file, line: e.codex.line, agent: 'shared',
      message: `"${e.name}" runs ${e.codex.target} for Codex but ${e.claude.target} for Claude Code.`,
      suggestion: 'Point both agents at the same server, or give the servers different names.',
      related: [{ file: e.claude.source, line: e.claude.line }],
    });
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

  // Permission rows: scope and documented trust gating (project allow rules apply after folder trust).
  const scopeOf = (rel) => (rel.endsWith('settings.local.json') ? 'local' : rel.startsWith('~') ? 'user' : 'shared');
  const permissionRows = permissions.map((p) => ({ ...p, scope: scopeOf(p.source), trustGated: p.list === 'allow' && scopeOf(p.source) !== 'user' }));

  const graph = buildGraph({ files, findings, instructions, mcpRows, settingsEntries, permissionRows });

  const count = (pred) => findings.filter(pred).length;
  const summary = {
    files: files.length,
    errors: count((f) => f.severity === 'error'),
    warnings: count((f) => f.severity === 'warning'),
    infos: count((f) => f.severity === 'info'),
    verified: count((f) => f.confidence === 'verified'),
    heuristic: count((f) => f.confidence === 'heuristic'),
    byBasis: Object.fromEntries(['documented', 'fact', 'inferred', 'heuristic'].map((b) => [b, count((f) => f.basis === b)])),
    byCategory: Object.fromEntries(Object.keys(CATEGORIES).map((c) => [c, count((f) => f.category === c)]).filter(([, n]) => n)),
  };

  // Defense in depth: every string in the report passes through redaction once more.
  return deepRedact({
    schema: 'ai-config-inspector/report@1',
    tool: { name: 'ai-config-inspector', version: VERSION },
    generatedAt: (options.now || new Date()).toISOString(),
    project: { name: redactText(path.basename(absRoot)) },
    options: { includeUser, ignore, demo: !!options.demo },
    scan: { entries: tree.files.length, truncated: tree.truncated },
    summary,
    agents: {
      claude: {
        detected: instructions.claude.detected || settingsEntries.length > 0 || ctx.byKind('mcp-json').length > 0,
        tokens: instructions.claude.tokens,
        files: instructions.claude.files,
        hierarchy: instructions.claude.nodes,
        modes,
        budget: instructions.claude.budget || [],
        duplicateTokens: instructions.claude.duplicateTokens || 0,
        conditionalTokens: instructions.claude.conditionalTokens || 0,
        onDemandTokens: instructions.claude.onDemandTokens || 0,
        commentTokens: instructions.claude.commentTokens || 0,
      },
      codex: {
        detected: instructions.codex.detected || codexConfigs.length > 0,
        tokens: instructions.codex.tokens,
        budget: instructions.codex.budget || [],
        duplicateTokens: instructions.codex.duplicateTokens || 0,
        bytes: instructions.codex.bytes,
        maxBytes: instructions.codex.maxBytes,
        files: instructions.codex.files,
        hierarchy: instructions.codex.nodes,
        chains: instructions.codex.chains,
        config: codexConfigs,
      },
    },
    permissions: permissionRows,
    hooks,
    mcp: mcpRows,
    mcpMatrix: Object.values(mcpMatrix),
    graph,
    files,
    findings,
    categories: CATEGORIES,
    basis: BASIS,
    rules: Object.fromEntries(Object.entries(RULES).map(([id, r]) => [id, { title: r.title, category: r.category, confidence: r.confidence, basis: r.basis }])),
  });
}

/** Configuration map: files and MCP servers as nodes, documented relationships as edges. */
function buildGraph({ files, findings, instructions, mcpRows, settingsEntries, permissionRows }) {
  const nodes = new Map();
  const edges = [];
  const sevRank = { error: 3, warning: 2, info: 1 };
  const group = (kind) => (/^claude-settings/.test(kind) ? 'settings' : kind === 'mcp-json' ? 'mcp' : /^codex-config/.test(kind) ? 'codex' : 'instructions');
  const addNode = (id, data) => {
    if (!nodes.has(id)) nodes.set(id, { id, findings: 0, worst: null, ...data });
    return nodes.get(id);
  };
  for (const f of files) addNode(f.path, { label: f.path, group: group(f.kind), kind: f.kind, agent: f.agent });
  const walkTree = (list) => {
    for (const n of list) {
      for (const c of n.children || []) {
        if (c.status === 'external') continue;
        addNode(c.file, { label: c.file, group: 'instructions', kind: 'import', agent: 'claude', status: c.status });
        edges.push({ from: n.file, to: c.file, type: 'imports', status: c.status });
      }
      walkTree(n.children || []);
    }
  };
  walkTree(instructions.claude.nodes.filter((n) => n.kind !== 'placeholder'));
  for (const c of instructions.codex.chains || []) {
    for (let i = 1; i < c.files.length; i++) edges.push({ from: c.files[i - 1].file, to: c.files[i].file, type: 'chain', status: c.files[i].status });
  }
  for (const m of mcpRows) {
    const id = `mcp:${m.name}`;
    addNode(id, { label: m.name, group: 'server', kind: 'mcp-server', agent: nodes.get(id)?.agent && nodes.get(id).agent !== m.agent ? 'shared' : m.agent, status: m.status });
    edges.push({ from: m.source, to: id, type: 'defines', status: m.status });
  }
  for (const { file, settings } of settingsEntries) {
    for (const [key, type] of [['enabledMcpjsonServers', 'approves'], ['disabledMcpjsonServers', 'blocks']])
      for (const name of Array.isArray(settings[key]) ? settings[key] : []) if (nodes.has(`mcp:${name}`)) edges.push({ from: file.rel, to: `mcp:${name}`, type });
  }
  for (const p of permissionRows) {
    const m = p.rule.match(/^mcp__([^_(]+(?:_[^_(]+)*?)(?:__|$|\()/);
    if (m && nodes.has(`mcp:${m[1]}`)) edges.push({ from: p.source, to: `mcp:${m[1]}`, type: `permission-${p.list}` });
  }
  for (const f of findings) {
    const n = f.file && nodes.get(f.file);
    if (!n) continue;
    n.findings++;
    if (!n.worst || sevRank[f.severity] > sevRank[n.worst]) n.worst = f.severity;
  }
  const seen = new Set();
  return {
    nodes: [...nodes.values()],
    edges: edges.filter((e) => nodes.has(e.from) && nodes.has(e.to) && !seen.has(`${e.from}|${e.to}|${e.type}`) && seen.add(`${e.from}|${e.to}|${e.type}`)),
  };
}

function deepRedact(v) {
  if (typeof v === 'string') return redactText(v);
  if (Array.isArray(v)) return v.map(deepRedact);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deepRedact(x)]));
  return v;
}

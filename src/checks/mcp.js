// MCP server checks for Claude Code's .mcp.json and Codex [mcp_servers.*] tables.
import { lineOf } from '../parsers/index.js';
import { isEnvReference, isSensitiveKey, looksLikeSecret, safeCommand, safeUrl } from '../util/redact.js';
import { closest } from '../util/text.js';

const CLAUDE_TYPES = ['stdio', 'http', 'streamable-http', 'sse', 'ws'];
const CLAUDE_FIELDS = {
  stdio: ['type', 'command', 'args', 'env', 'timeout', 'alwaysLoad', 'oauth', 'cwd'],
  remote: ['type', 'url', 'headers', 'headersHelper', 'timeout', 'alwaysLoad', 'oauth'],
};
const CODEX_FIELDS = [
  'command', 'args', 'cwd', 'env', 'env_vars', 'url', 'bearer_token_env_var', 'http_headers', 'env_http_headers',
  'http_headers_helper', 'auth', 'enabled', 'required', 'enabled_tools', 'disabled_tools', 'omit_tools_from',
  'default_tools_approval_mode', 'environment_id', 'oauth_resource', 'oauth', 'scopes', 'startup_readiness',
  'startup_timeout_sec', 'startup_timeout_ms', 'tool_timeout_sec', 'supports_parallel_tool_calls',
  'tool_input_schema_max_bytes', 'tools',
];

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const isLocalHost = (u) => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)$/i.test(u.hostname);

function envVarNames(values) {
  const names = new Set();
  const scan = (s) => {
    if (typeof s !== 'string') return;
    for (const m of s.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-[^}]*)?\}/g)) names.add(m[1]);
  };
  for (const v of values) {
    if (Array.isArray(v)) v.forEach(scan);
    else if (v && typeof v === 'object') Object.values(v).forEach(scan);
    else scan(v);
  }
  return [...names];
}

function checkSecretMap(ctx, file, map, basePath, label) {
  if (typeOf(map) !== 'object') return;
  for (const [k, val] of Object.entries(map)) {
    if (typeof val !== 'string' || isEnvReference(val)) continue;
    if (/\$\{[^}]+\}/.test(val) && !looksLikeSecret(val.replace(/\$\{[^}]+\}/g, ''))) continue;
    if (looksLikeSecret(val) || (isSensitiveKey(k) && val.length >= 8))
      ctx.add('mcp-inline-secret', {
        file,
        line: lineOf(file.parsed, [...basePath, k]),
        message: `${label} "${k}" contains a hard-coded credential-like value.`,
        suggestion: file.kind === 'mcp-json' ? `Use expansion instead: "${k}": "\${${k.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}}".` : 'Use env_vars, bearer_token_env_var or env_http_headers to read it from the environment.',
      });
  }
}

function checkLocalPaths(ctx, file, command, args, basePath) {
  const candidates = [];
  if (typeof command === 'string' && /^\.{1,2}[\\/]/.test(command)) candidates.push([command, [...basePath, 'command']]);
  if (Array.isArray(args))
    args.forEach((a, i) => {
      if (typeof a === 'string' && !a.startsWith('-') && !a.includes('$') && !/^[a-z]+:\/\//i.test(a) && /^(\.{1,2}[\\/])?[\w.-]+([\\/][\w.@-]+)*\.(m?js|cjs|ts|py|sh|ps1|rb|jar)$/i.test(a) && !/^@/.test(a))
        candidates.push([a, [...basePath, 'args', i]]);
    });
  for (const [p, lp] of candidates) {
    const rel = p.replace(/\\/g, '/').replace(/^\.\//, '');
    if (rel.startsWith('../')) continue;
    if (!ctx.exists(rel))
      ctx.add('mcp-missing-local-path', { file, line: lineOf(file.parsed, lp), message: `"${p}" was not found relative to the project root.`, suggestion: 'Fix the path. Claude Code exposes ${CLAUDE_PROJECT_DIR:-.} for project-relative paths.' });
  }
}

function checkUnpinned(ctx, file, command, args, basePath) {
  if (typeof command !== 'string' || !Array.isArray(args)) return;
  const bin = command.split(/[\\/]/).pop().replace(/\.(cmd|exe)$/i, '');
  if (!['npx', 'uvx', 'pnpx', 'bunx'].includes(bin)) return;
  const pkgIndex = args.findIndex((a) => typeof a === 'string' && !a.startsWith('-'));
  if (pkgIndex === -1) return;
  const pkg = args[pkgIndex];
  const pinned = bin === 'uvx' ? /[=@]=?\d/.test(pkg) : /^(@[^/]+\/)?[^@]+@\d/.test(pkg);
  if (!pinned && !/^[.~\\/]/.test(pkg))
    ctx.add('mcp-unpinned-package', { file, line: lineOf(file.parsed, [...basePath, 'args', pkgIndex]), message: `${bin} runs "${pkg}" without a version, so each start may run a different release.`, suggestion: bin === 'uvx' ? `Pin it, e.g. "${pkg}==1.2.3".` : `Pin it, e.g. "${pkg}@1.2.3".` });
}

/** .mcp.json (Claude Code project scope). Returns {names:Set, rows:[]} */
export function checkMcpJson(ctx, file) {
  const v = file.parsed?.value;
  const names = new Set();
  const rows = [];
  if (typeOf(v) !== 'object' || typeOf(v.mcpServers) !== 'object') {
    ctx.add('mcp-invalid-structure', { file, line: lineOf(file.parsed, ['mcpServers']) || 1, message: typeOf(v) !== 'object' ? 'The root must be an object.' : v.mcpServers === undefined ? 'Missing the top-level "mcpServers" object.' : `"mcpServers" must be an object, found ${typeOf(v.mcpServers)}.`, suggestion: '{ "mcpServers": { "my-server": { "command": "...", "args": [] } } }' });
    return { names, rows };
  }
  for (const d of file.parsed.duplicates)
    ctx.add('duplicate-key', { file, line: file.parsed.pos(d.offset).line, message: `Key "${d.path.join('.')}" is defined more than once; only the last value is used.` });

  for (const [name, s] of Object.entries(v.mcpServers)) {
    names.add(name);
    const base = ['mcpServers', name];
    const ln = lineOf(file.parsed, base);
    if (typeOf(s) !== 'object') {
      ctx.add('mcp-invalid-structure', { file, line: ln, message: `Server "${name}" must be an object.` });
      continue;
    }
    let type = s.type ?? 'stdio';
    const row = { name, agent: 'claude', source: file.rel, line: ln, transport: String(type), target: '', envVars: [], status: 'ok' };
    rows.push(row);
    if (s.type === undefined && s.url !== undefined) {
      ctx.add('mcp-url-without-type', { file, line: ln, message: `Server "${name}" has "url" but no "type", so it is read as stdio and fails.`, suggestion: 'Add "type": "http".' });
      row.status = 'error';
      type = 'http';
      row.transport = 'http (missing type)';
    } else if (!CLAUDE_TYPES.includes(type)) {
      const near = closest(String(type), CLAUDE_TYPES, 3);
      ctx.add('mcp-invalid-type', { file, line: lineOf(file.parsed, [...base, 'type']), message: `"${type}" is not a supported transport for "${name}"${near ? `. Did you mean "${near}"?` : '.'}` });
      row.status = 'error';
      continue;
    }
    const remote = type !== 'stdio';
    if (type === 'sse') ctx.add('mcp-deprecated-sse', { file, line: lineOf(file.parsed, [...base, 'type']), message: `"${name}" uses the deprecated SSE transport.`, suggestion: 'Switch to "type": "http" if the server supports streamable HTTP.' });
    const allowed = remote ? CLAUDE_FIELDS.remote : CLAUDE_FIELDS.stdio;
    for (const k of Object.keys(s))
      if (!allowed.includes(k)) ctx.add('mcp-unknown-field', { file, line: lineOf(file.parsed, [...base, k]), message: `"${k}" is not a recognized field for a ${remote ? 'remote' : 'stdio'} server ("${name}").` });
    if (remote) {
      if (typeof s.url !== 'string' || !s.url) {
        ctx.add('mcp-missing-field', { file, line: ln, message: `Remote server "${name}" has no "url".` });
        row.status = 'error';
      } else {
        row.target = safeUrl(s.url);
        const expanded = s.url.replace(/\$\{[^}]+\}/g, 'x');
        let u = null;
        try {
          u = new URL(expanded);
        } catch {
          ctx.add('mcp-invalid-url', { file, line: lineOf(file.parsed, [...base, 'url']), message: `The url of "${name}" is not a valid absolute URL.` });
          row.status = 'error';
        }
        if (u && u.protocol === 'http:' && !isLocalHost(u) && !s.url.startsWith('${'))
          ctx.add('mcp-insecure-url', { file, line: lineOf(file.parsed, [...base, 'url']), message: `"${name}" connects to ${u.hostname} over plain HTTP.`, suggestion: 'Use https://.' });
      }
      checkSecretMap(ctx, file, s.headers, [...base, 'headers'], 'Header');
    } else {
      if (typeof s.command !== 'string' || !s.command) {
        ctx.add('mcp-missing-field', { file, line: ln, message: `stdio server "${name}" has no "command".` });
        row.status = 'error';
      } else row.target = safeCommand(s.command, s.args);
      if (s.args !== undefined && !(Array.isArray(s.args) && s.args.every((a) => typeof a === 'string')))
        ctx.add('mcp-invalid-structure', { file, line: lineOf(file.parsed, [...base, 'args']), message: `"args" of "${name}" must be an array of strings.` });
      if (s.env !== undefined && typeOf(s.env) !== 'object') ctx.add('mcp-invalid-structure', { file, line: lineOf(file.parsed, [...base, 'env']), message: `"env" of "${name}" must be an object.` });
      checkSecretMap(ctx, file, s.env, [...base, 'env'], 'Environment variable');
      checkLocalPaths(ctx, file, s.command, s.args, base);
      checkUnpinned(ctx, file, s.command, s.args, base);
      if (Array.isArray(s.args))
        s.args.forEach((a, i) => {
          if (typeof a === 'string' && looksLikeSecret(a))
            ctx.add('mcp-inline-secret', { file, line: lineOf(file.parsed, [...base, 'args', i]), message: `An argument of "${name}" looks like a hard-coded credential.`, suggestion: 'Pass it through an environment variable instead.' });
        });
    }
    row.envVars = envVarNames([s.command, s.args, s.url, s.env, s.headers]);
    row.envKeys = typeOf(s.env) === 'object' ? Object.keys(s.env) : [];
  }
  return { names, rows };
}

/** Codex [mcp_servers.<name>] tables. */
export function checkCodexMcp(ctx, file, servers) {
  const rows = [];
  if (servers === undefined) return rows;
  if (typeOf(servers) !== 'object') {
    ctx.add('codex-type-mismatch', { file, line: lineOf(file.parsed, ['mcp_servers']), message: `mcp_servers must be a table, found ${typeOf(servers)}.` });
    return rows;
  }
  for (const [name, s] of Object.entries(servers)) {
    const base = ['mcp_servers', name];
    const ln = lineOf(file.parsed, base);
    if (typeOf(s) !== 'object') {
      ctx.add('codex-type-mismatch', { file, line: ln, message: `[mcp_servers.${name}] must be a table.` });
      continue;
    }
    const row = { name, agent: 'codex', source: file.rel, line: ln, transport: s.url ? 'streamable http' : 'stdio', target: '', envVars: [], status: s.enabled === false ? 'disabled' : 'ok' };
    rows.push(row);
    if (!s.command && !s.url) {
      ctx.add('codex-mcp-transport', { file, line: ln, message: `[mcp_servers.${name}] has neither "command" nor "url".` });
      row.status = 'error';
    } else if (s.command && s.url) {
      ctx.add('codex-mcp-transport', { file, line: ln, message: `[mcp_servers.${name}] sets both "command" and "url"; choose one transport.` });
      row.status = 'error';
    }
    for (const k of Object.keys(s)) {
      if (CODEX_FIELDS.includes(k)) continue;
      if (k === 'bearer_token')
        ctx.add('mcp-inline-secret', { file, line: lineOf(file.parsed, [...base, k]), message: `[mcp_servers.${name}] stores a bearer token inline; the reference documents bearer_token_env_var instead.`, suggestion: 'Replace it with bearer_token_env_var = "MY_TOKEN_ENV_VAR".' });
      else {
        const near = closest(k, CODEX_FIELDS, 2);
        ctx.add(near ? 'codex-key-typo' : 'codex-unknown-key', { file, line: lineOf(file.parsed, [...base, k]), message: near ? `"${k}" is not a known MCP server key. Did you mean "${near}"?` : `"${k}" is not a recognized key for [mcp_servers.${name}].` });
      }
    }
    for (const k of ['startup_timeout_sec', 'tool_timeout_sec', 'startup_timeout_ms'])
      if (s[k] !== undefined && typeof s[k] !== 'number') ctx.add('codex-type-mismatch', { file, line: lineOf(file.parsed, [...base, k]), message: `${k} must be a number, found ${typeOf(s[k])}.` });
    for (const k of ['args', 'env_vars', 'enabled_tools', 'disabled_tools'])
      if (s[k] !== undefined && !Array.isArray(s[k])) ctx.add('codex-type-mismatch', { file, line: lineOf(file.parsed, [...base, k]), message: `${k} must be an array, found ${typeOf(s[k])}.` });
    if (s.enabled !== undefined && typeof s.enabled !== 'boolean') ctx.add('codex-type-mismatch', { file, line: lineOf(file.parsed, [...base, 'enabled']), message: `enabled must be a boolean, found ${typeOf(s.enabled)}.` });
    if (typeof s.url === 'string') {
      row.target = safeUrl(s.url);
      try {
        const u = new URL(s.url);
        if (u.protocol === 'http:' && !isLocalHost(u)) ctx.add('mcp-insecure-url', { file, line: lineOf(file.parsed, [...base, 'url']), message: `"${name}" connects to ${u.hostname} over plain HTTP.`, suggestion: 'Use https://.' });
      } catch {
        ctx.add('mcp-invalid-url', { file, line: lineOf(file.parsed, [...base, 'url']), message: `The url of "${name}" is not a valid absolute URL.` });
      }
    } else if (typeof s.command === 'string') row.target = safeCommand(s.command, s.args);
    checkSecretMap(ctx, file, s.env, [...base, 'env'], 'Environment variable');
    checkSecretMap(ctx, file, s.http_headers, [...base, 'http_headers'], 'Header');
    checkLocalPaths(ctx, file, s.command, s.args, base);
    checkUnpinned(ctx, file, s.command, s.args, base);
    row.envVars = [
      ...(Array.isArray(s.env_vars) ? s.env_vars.filter((x) => typeof x === 'string') : []),
      ...(typeof s.bearer_token_env_var === 'string' ? [s.bearer_token_env_var] : []),
      ...(typeOf(s.env_http_headers) === 'object' ? Object.values(s.env_http_headers).filter((x) => typeof x === 'string') : []),
    ];
    row.envKeys = typeOf(s.env) === 'object' ? Object.keys(s.env) : [];
    if (typeof s.cwd === 'string' && !s.cwd.includes('$') && !/^([A-Za-z]:)?[\\/]|^~/.test(s.cwd) && !ctx.exists(s.cwd.replace(/\\/g, '/').replace(/^\.\//, '')))
      ctx.add('codex-missing-path', { file, line: lineOf(file.parsed, [...base, 'cwd']), message: `cwd "${s.cwd}" of "${name}" was not found in the project.` });
  }
  return rows;
}

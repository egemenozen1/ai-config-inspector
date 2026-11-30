// Inspection context: loaded files (with masked text for evidence) and the
// finding collector. All evidence and messages are redacted when recorded.
import fs from 'node:fs';
import path from 'node:path';
import { RULES } from './catalog.js';
import { parseJson, ParseError, pathKey } from './parsers/json.js';
import { parseToml } from './parsers/toml.js';
import { isSensitiveKey, maskPrivateKeys, maskRanges, redactText } from './util/redact.js';
import { snippet, splitLines } from './util/text.js';

export const MAX_INSTRUCTION_BYTES = 4 * 1024 * 1024;
const MAX_CONFIG_BYTES = 5 * 1024 * 1024;

// Map segments whose *values* are always private configuration (env vars, headers).
const PRIVATE_MAPS = new Set(['env', 'headers', 'http_headers', 'set']);
// Keys whose values are environment-variable *names*, not secrets.
const NAME_ONLY = /(_env_var|^env_key|^env_vars|^env_http_headers)$/;

function sensitiveRanges(parsed) {
  const ranges = [];
  const walkValue = (v, p) => {
    const last = p[p.length - 1];
    const parent = p[p.length - 2];
    if (typeof v === 'string') {
      const nameOnly = typeof last === 'string' && NAME_ONLY.test(last);
      const inEnvNames = p.some((s) => typeof s === 'string' && NAME_ONLY.test(s));
      if (!nameOnly && !inEnvNames && ((typeof parent === 'string' && PRIVATE_MAPS.has(parent)) || (typeof last === 'string' && isSensitiveKey(last)))) {
        const node = parsed.nodes.get(pathKey(p));
        if (node && node.start !== undefined) ranges.push({ start: node.start, end: node.end });
      }
      return;
    }
    if (v && typeof v === 'object') for (const [k, c] of Object.entries(v)) walkValue(c, [...p, Array.isArray(v) ? Number(k) : k]);
  };
  walkValue(parsed.value, []);
  return ranges;
}

export function loadFile(artifact) {
  const f = { ...artifact, text: null, masked: null, parsed: null, parseError: null, bytes: 0, lines: 0, readError: null };
  let buf;
  try {
    const st = fs.statSync(artifact.abs);
    f.bytes = st.size;
    const isInstr = /md$/.test(artifact.kind) || artifact.kind.startsWith('agents') || artifact.kind === 'claude-rule';
    if (st.size > (isInstr ? MAX_INSTRUCTION_BYTES : MAX_CONFIG_BYTES)) {
      f.readError = 'too-large';
      return f;
    }
    buf = fs.readFileSync(artifact.abs);
  } catch (e) {
    f.readError = e.code || 'unreadable';
    return f;
  }
  if (buf.includes(0)) {
    f.readError = 'binary';
    return f;
  }
  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  f.text = text;
  f.lines = text === '' ? 0 : splitLines(text).length;
  const isJson = artifact.kind.startsWith('claude-settings') || artifact.kind === 'mcp-json';
  const isToml = artifact.kind.startsWith('codex-config');
  if (isJson || isToml) {
    try {
      f.parsed = isJson ? parseJson(text) : parseToml(text);
      f.masked = maskRanges(text, sensitiveRanges(f.parsed));
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      f.parseError = e;
      // Without a parse tree we cannot know which values are private: mask
      // every string-ish value on assignment lines so evidence stays safe.
      f.masked = text
        .split('\n')
        .map((l) => l.replace(/([:=]\s*)("(?:[^"\\]|\\.)*"|'[^']*')/g, (m, sep, val) => (/^["'][^"']{0,40}["']$/.test(val) && !/[\s]/.test(val) && val.length < 30 ? m : `${sep}"[REDACTED]"`)))
        .join('\n');
    }
  } else {
    f.masked = text;
  }
  f.masked = maskPrivateKeys(f.masked);
  return f;
}

export class Context {
  constructor({ root, homeDir, includeUser, tree }) {
    this.root = root;
    this.homeDir = homeDir;
    this.includeUser = includeUser;
    this.tree = tree;
    this.files = [];
    this.findings = [];
    this._seen = new Set();
  }

  byKind(...kinds) {
    return this.files.filter((f) => kinds.includes(f.kind));
  }

  exists(rel) {
    if (this.tree.fileSet.has(rel) || this.tree.dirs.has(rel)) return true;
    try {
      fs.statSync(path.join(this.root, rel));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Record a finding.
   * @param {string} ruleId
   * @param {{file?:object, line?:number, message:string, suggestion?:string, related?:{file:string,line?:number}[], severity?:string, data?:object}} d
   */
  add(ruleId, d) {
    const rule = RULES[ruleId];
    if (!rule) throw new Error(`Unknown rule ${ruleId}`);
    const file = d.file;
    const key = `${ruleId}|${file?.rel}|${d.line}|${d.message}`;
    if (this._seen.has(key)) return;
    this._seen.add(key);
    this.findings.push({
      ruleId,
      title: rule.title,
      severity: d.severity || rule.severity,
      confidence: rule.confidence,
      basis: rule.basis,
      category: rule.category,
      agent: d.agent || file?.agent || 'shared',
      file: file ? file.rel : null,
      line: d.line || null,
      message: redactText(d.message),
      why: rule.why,
      suggestion: d.suggestion ? redactText(d.suggestion) : null,
      docs: rule.docs,
      evidence: file && file.masked !== null && d.line ? snippet(file.masked, d.line).map((l) => ({ ...l, text: redactText(l.text) })) : [],
      related: (d.related || []).map((r) => ({ file: r.file, line: r.line || null })),
    });
  }

  /** Run a check defensively: one failing check never aborts the inspection. */
  guard(file, fn) {
    try {
      fn();
    } catch (e) {
      this.add('internal-error', { file, message: `A check failed while inspecting this file: ${e.message}` });
    }
  }
}

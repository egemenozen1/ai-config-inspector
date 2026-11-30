// Redaction is applied at ingest time: everything that can end up in a report
// (evidence lines, messages, overview values) passes through these functions.
// The guiding rule: when in doubt, redact. Over-redaction is a cosmetic issue,
// leaking a credential is not.
import os from 'node:os';

export const REDACTED = '[REDACTED]';

const PATTERNS = [
  [/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g, '[REDACTED:private-key]'],
  [/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/:@'"]+:[^\s/@'"]+@/gi, '$1[REDACTED]@'],
  [/\b(Bearer|Basic|Token)(\s+)[A-Za-z0-9._~+/=-]{8,}/g, '$1$2[REDACTED]'],
  [/\bsk-ant-[A-Za-z0-9_-]{8,}/g, '[REDACTED:anthropic-key]'],
  [/\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, '[REDACTED:api-key]'],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, '[REDACTED:github-token]'],
  [/\bglpat-[A-Za-z0-9_-]{20,}/g, '[REDACTED:gitlab-token]'],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/g, '[REDACTED:slack-token]'],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, '[REDACTED:aws-key]'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/g, '[REDACTED:google-key]'],
  [/\b[rsp]k_(?:live|test)_[A-Za-z0-9]{16,}/g, '[REDACTED:stripe-key]'],
  [/\bnpm_[A-Za-z0-9]{30,}/g, '[REDACTED:npm-token]'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[REDACTED:jwt]'],
  // Flags such as --api-key VALUE, --token=VALUE
  [/(--?[A-Za-z0-9-]*(?:token|api-?key|secret|password|passwd|auth)[A-Za-z0-9-]*)(=|\s+)("[^"]*"|'[^']*'|[^\s"'`]+)/gi, flagReplace],
  // KEY=value / KEY: value / "KEY": "value" where the key name looks sensitive
  [
    /(["']?\b[A-Za-z0-9_.-]*(?:PASSWORD|PASSWD|SECRET|TOKEN|API[_-]?KEY|APIKEY|ACCESS[_-]?KEY|PRIVATE[_-]?KEY|CREDENTIALS?|AUTH(?:ORIZATION)?)[A-Za-z0-9_.-]*["']?)(\s*[=:]\s*)(["']?)([^\s"'`,;]{4,})\3/gi,
    assignReplace,
  ],
  [/([?&](?:key|api_key|apikey|token|access_token|auth|secret|sig|signature|password|code)=)[^&\s"'#]+/gi, '$1[REDACTED]'],
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g, '[REDACTED:email]'],
];

function isReference(v) {
  return /^(\$\{?[A-Za-z_][A-Za-z0-9_]*|%[A-Za-z_]+%|\[REDACTED|<[^>]*>$|(Bearer|Basic|Token)$)/.test(v);
}

const PRIVATE_KEY_BLOCK = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g;

/** Mask multi-line private key blocks in a whole file, preserving line count. */
export function maskPrivateKeys(text) {
  return text.replace(PRIVATE_KEY_BLOCK, (m) => m.split('\n').map((_, i) => (i === 0 ? '[REDACTED:private-key]' : '')).join('\n'));
}
function flagReplace(m, flag, sep, val) {
  const raw = val.replace(/^["']|["']$/g, '');
  if (isReference(raw) || raw.startsWith('-')) return m;
  return `${flag}${sep}${REDACTED}`;
}
function assignReplace(m, key, sep, q, val) {
  if (isReference(val)) return m;
  return `${key}${sep}${q}${REDACTED}${q}`;
}

let homeVariants = null;
function homes() {
  if (homeVariants) return homeVariants;
  const h = os.homedir();
  const set = new Set();
  if (h && h.length > 3) {
    set.add(h);
    set.add(h.replace(/\\/g, '/'));
    set.add(h.replace(/\\/g, '\\\\'));
  }
  homeVariants = [...set].sort((a, b) => b.length - a.length);
  return homeVariants;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Replace home directories and generic user-profile paths with `~`. */
export function redactPaths(s) {
  let out = s;
  for (const h of homes()) out = out.replace(new RegExp(escapeRe(h), 'gi'), '~');
  out = out.replace(/(?:\b[A-Za-z]:)?(?:\\\\|\\|\/)(?:Users|home)(?:\\\\|\\|\/)[^\\/\s"'`:]+/gi, '~');
  return out;
}

/** Pattern-based redaction for any free text (evidence lines, commands, messages). */
export function redactText(s) {
  if (s === undefined || s === null) return s;
  let out = String(s);
  for (const [re, rep] of PATTERNS) out = out.replace(re, rep);
  return redactPaths(out);
}

const SENSITIVE_KEY =
  /(pass(word|wd)?|secret|token|api[-_]?key|apikey|access[-_]?key|private[-_]?key|credential|auth|cookie|session|signature|bearer|client[-_]?secret|webhook)/i;

export function isSensitiveKey(key) {
  return SENSITIVE_KEY.test(String(key));
}

/** True when a string value is only an environment-variable reference. */
export function isEnvReference(v) {
  return typeof v === 'string' && /^\$\{[A-Za-z_][A-Za-z0-9_]*(:-[^}]*)?\}$|^\$[A-Za-z_][A-Za-z0-9_]*$/.test(v.trim());
}

/** Heuristic: does this literal value look like a real credential? */
export function looksLikeSecret(v) {
  if (typeof v !== 'string') return false;
  const s = v.trim();
  if (s.length < 8 || isEnvReference(s) || /\$\{[^}]+\}/.test(s)) return false;
  if (redactText(s) !== s && !/^\[REDACTED:email\]$/.test(redactText(s))) return true;
  // Long high-entropy token without spaces, separators or paths.
  if (/\s|[\\/]|^[a-z]+:/i.test(s)) return false;
  if (/^[a-z0-9]+(?:[-_.][a-z0-9]+)+$/.test(s)) return false; // dashed identifiers, e.g. model names
  const mixed = /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s);
  if (s.length >= 24 && mixed && new Set(s).size >= 12) return true;
  if (/^[0-9a-f]{32,}$/i.test(s)) return true;
  return false;
}

/** Display form for a value that must never be shown. Keeps env references visible. */
export function maskValue(v) {
  if (typeof v !== 'string') return REDACTED;
  const ref = v.match(/^\$\{([A-Za-z_][A-Za-z0-9_]*)(:-[^}]*)?\}$/);
  if (ref) return ref[2] ? `\${${ref[1]}:-${REDACTED}}` : `\${${ref[1]}}`;
  if (isEnvReference(v)) return v;
  return REDACTED;
}

/** Sanitize a URL for display: drop credentials, query and fragment. */
export function safeUrl(u) {
  try {
    const url = new URL(u);
    return redactText(`${url.protocol}//${url.host}${url.pathname}${url.search ? '?…' : ''}`);
  } catch {
    return redactText(String(u)).replace(/\?.*$/, '?…');
  }
}

/** Sanitize a command line or argument list for display. */
export function safeCommand(cmd, args = []) {
  const parts = [cmd, ...(Array.isArray(args) ? args : [])].filter((x) => x !== undefined && x !== null).map(String);
  const out = [];
  for (let k = 0; k < parts.length; k++) {
    const prev = parts[k - 1] || '';
    let p = parts[k];
    if (/^--?[A-Za-z0-9-]*(token|key|secret|password|passwd|auth)[A-Za-z0-9-]*$/i.test(prev) && !isEnvReference(p)) p = REDACTED;
    if (looksLikeSecret(p)) p = REDACTED;
    // The first element may be a full shell command line (hooks); only quote arguments.
    out.push(k > 0 && /\s/.test(p) ? JSON.stringify(p) : p);
  }
  return redactText(out.join(' '));
}

/**
 * Produce a masked copy of a config file's text in which the values at the given
 * ranges are replaced, preserving line structure so evidence line numbers stay correct.
 */
export function maskRanges(text, ranges) {
  const sorted = [...ranges].filter((r) => r && r.end > r.start).sort((a, b) => b.start - a.start);
  let out = text;
  let lastStart = Infinity;
  for (const r of sorted) {
    if (r.end > lastStart) continue; // overlapping; outer range already masked
    const original = out.slice(r.start, r.end);
    const newlines = (original.match(/\n/g) || []).length;
    const quote = /^["']/.test(original) ? original[0] : '';
    out = out.slice(0, r.start) + `${quote}${REDACTED}${quote}` + '\n'.repeat(newlines) + out.slice(r.end);
    lastStart = r.start;
  }
  return out;
}

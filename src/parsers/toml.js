// Dependency-free TOML parser (TOML 1.0, lenient on 1.1 inline-table newlines)
// that records the source position of every key and value so findings can point
// at the exact line. Date/time values are returned as strings.
import { lineStarts, offsetToPos } from '../util/text.js';
import { ParseError, pathKey } from './json.js';

const BARE_KEY = /[A-Za-z0-9_-]+/y;
const DATETIME = /\d{4}-\d{2}-\d{2}(?:[Tt ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:[Zz]|[+-]\d{2}:\d{2})?)?|\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?/y;
const SPECIAL_FLOAT = /[+-]?(?:inf|nan)/y;
const HEX = /0x[0-9A-Fa-f](?:_?[0-9A-Fa-f])*/y;
const OCT = /0o[0-7](?:_?[0-7])*/y;
const BIN = /0b[01](?:_?[01])*/y;
const DEC = /[+-]?(?:0|[1-9](?:_?\d)*)(?:\.\d(?:_?\d)*)?(?:[eE][+-]?\d(?:_?\d)*)?/y;

export function parseToml(input) {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const starts = lineStarts(text);
  const pos = (o) => offsetToPos(starts, o);
  const nodes = new Map();
  const n = text.length;
  let i = 0;

  // Per-table metadata: how it was created, so redefinitions can be detected.
  const meta = new WeakMap();
  const root = {};
  meta.set(root, { explicit: true });

  const fail = (msg, at = i, hint) => {
    const p = pos(Math.min(at, Math.max(0, n - 1)));
    throw new ParseError(msg, p.line, p.col, hint);
  };

  const isTable = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const define = (obj, key, v) =>
    Object.defineProperty(obj, key, { value: v, enumerable: true, writable: true, configurable: true });
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  function skipWs() {
    while (i < n && (text[i] === ' ' || text[i] === '\t')) i++;
  }
  function skipComment() {
    if (text[i] === '#') while (i < n && text[i] !== '\n') i++;
  }
  function skipAll() {
    for (;;) {
      skipWs();
      skipComment();
      if (text[i] === '\r' && text[i + 1] === '\n') i += 2;
      else if (text[i] === '\n') i++;
      else break;
    }
  }
  function endOfLine() {
    skipWs();
    skipComment();
    if (i >= n) return;
    if (text[i] === '\r' && text[i + 1] === '\n') i += 2;
    else if (text[i] === '\n') i++;
    else fail('Expected end of line after value', i, 'Put each key/value pair on its own line.');
  }
  function sticky(re) {
    re.lastIndex = i;
    const m = re.exec(text);
    return m ? m[0] : null;
  }

  function keySegment() {
    if (text[i] === '"') return basicString();
    if (text[i] === "'") return literalString();
    const m = sticky(BARE_KEY);
    if (!m) fail('Invalid or missing key', i, 'Keys may contain A-Z, a-z, 0-9, _ and -, or be quoted.');
    i += m.length;
    return m;
  }
  function dottedKey() {
    const parts = [];
    for (;;) {
      skipWs();
      parts.push(keySegment());
      skipWs();
      if (text[i] === '.') {
        i++;
        continue;
      }
      return parts;
    }
  }

  function basicString() {
    const start = i;
    i++;
    let out = '';
    for (;;) {
      if (i >= n || text[i] === '\n') fail('Unterminated string', start);
      const c = text[i];
      if (c === '"') {
        i++;
        return out;
      }
      if (c === '\\') {
        out += escape();
        continue;
      }
      out += c;
      i++;
    }
  }
  function escape() {
    const e = text[i + 1];
    const map = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', '"': '"', '\\': '\\', e: '\x1b' };
    if (e in map) {
      i += 2;
      return map[e];
    }
    if (e === 'u' || e === 'U') {
      const len = e === 'u' ? 4 : 8;
      const hex = text.slice(i + 2, i + 2 + len);
      if (!new RegExp(`^[0-9A-Fa-f]{${len}}$`).test(hex)) fail('Invalid unicode escape', i);
      i += 2 + len;
      return String.fromCodePoint(parseInt(hex, 16));
    }
    fail('Invalid escape sequence', i, 'Windows paths need doubled backslashes in "..." strings, or use single-quoted literal strings.');
  }
  function literalString() {
    const start = i;
    i++;
    const end = text.indexOf("'", i);
    const nl = text.indexOf('\n', i);
    if (end === -1 || (nl !== -1 && nl < end)) fail('Unterminated literal string', start);
    const s = text.slice(i, end);
    i = end + 1;
    return s;
  }
  function multiline(quote) {
    const start = i;
    const delim = quote.repeat(3);
    i += 3;
    if (text[i] === '\n') i++;
    else if (text[i] === '\r' && text[i + 1] === '\n') i += 2;
    let out = '';
    for (;;) {
      if (i >= n) fail('Unterminated multi-line string', start);
      if (text.startsWith(delim, i)) {
        let q = 3;
        while (text[i + q] === quote && q < 5) q++;
        out += quote.repeat(q - 3);
        i += q;
        return out;
      }
      const c = text[i];
      if (quote === '"' && c === '\\') {
        // Line-ending backslash trims following whitespace and newlines.
        let j = i + 1;
        while (text[j] === ' ' || text[j] === '\t') j++;
        if (text[j] === '\n' || (text[j] === '\r' && text[j + 1] === '\n')) {
          i = j;
          while (i < n && /[\s]/.test(text[i])) i++;
          continue;
        }
        out += escape();
        continue;
      }
      out += c;
      i++;
    }
  }

  function value(path) {
    const start = i;
    const v = rawValue(path);
    nodes.set(pathKey(path), { ...(nodes.get(pathKey(path)) || {}), start, end: i });
    return v;
  }

  function rawValue(path) {
    const c = text[i];
    if (i >= n || c === '\n' || c === '\r') fail('Missing value after =', i);
    if (text.startsWith('"""', i)) return multiline('"');
    if (text.startsWith("'''", i)) return multiline("'");
    if (c === '"') return basicString();
    if (c === "'") return literalString();
    if (c === '[') return arrayValue(path);
    if (c === '{') return inlineTable(path);
    if (text.startsWith('true', i) && boundary(i + 4)) {
      i += 4;
      return true;
    }
    if (text.startsWith('false', i) && boundary(i + 5)) {
      i += 5;
      return false;
    }
    let m = sticky(DATETIME);
    if (m && boundary(i + m.length)) {
      i += m.length;
      return m;
    }
    m = sticky(SPECIAL_FLOAT);
    if (m && boundary(i + m.length)) {
      i += m.length;
      return m.includes('nan') ? NaN : m.startsWith('-') ? -Infinity : Infinity;
    }
    for (const [re, radix] of [
      [HEX, 16],
      [OCT, 8],
      [BIN, 2],
    ]) {
      m = sticky(re);
      if (m && boundary(i + m.length)) {
        i += m.length;
        return parseInt(m.slice(2).replace(/_/g, ''), radix);
      }
    }
    m = sticky(DEC);
    if (m && boundary(i + m.length)) {
      i += m.length;
      return Number(m.replace(/_/g, ''));
    }
    const word = /[^\s,\]}#]+/y;
    word.lastIndex = i;
    const w = word.exec(text);
    fail(
      `Invalid value${w ? ` ${JSON.stringify(w[0].slice(0, 40))}` : ''}`,
      i,
      'Strings must be quoted, e.g. key = "value".',
    );
  }
  function boundary(j) {
    return j >= n || /[\s,\]}#]/.test(text[j]);
  }

  function arrayValue(path) {
    i++;
    const arr = [];
    for (;;) {
      skipAll();
      if (text[i] === ']') {
        i++;
        return arr;
      }
      if (i >= n) fail("Unterminated array: missing ']'");
      arr.push(value([...path, arr.length]));
      skipAll();
      if (text[i] === ',') {
        i++;
        continue;
      }
      if (text[i] === ']') {
        i++;
        return arr;
      }
      fail("Expected ',' or ']' in array");
    }
  }

  function inlineTable(path) {
    i++;
    const tbl = {};
    meta.set(tbl, { inline: true, explicit: true });
    skipAll();
    if (text[i] === '}') {
      i++;
      return tbl;
    }
    for (;;) {
      skipAll();
      const keyAt = i;
      const parts = dottedKey();
      skipWs();
      if (text[i] !== '=') fail("Expected '=' after key in inline table");
      i++;
      skipWs();
      assign(tbl, path, parts, keyAt, true);
      skipAll();
      if (text[i] === ',') {
        i++;
        skipAll();
        if (text[i] === '}') fail('Trailing comma is not allowed in an inline table');
        continue;
      }
      if (text[i] === '}') {
        i++;
        return tbl;
      }
      fail("Expected ',' or '}' in inline table");
    }
  }

  /** Assign a dotted key/value relative to `table` (whose full path is `basePath`). */
  function assign(table, basePath, parts, keyAt, inInline = false) {
    let t = table;
    const full = [...basePath];
    for (let k = 0; k < parts.length - 1; k++) {
      const p = parts[k];
      full.push(p);
      if (!has(t, p)) {
        const child = {};
        meta.set(child, { dotted: true });
        define(t, p, child);
        nodes.set(pathKey(full), { keyStart: keyAt });
      } else if (!isTable(t[p]) || (meta.get(t[p])?.inline && !inInline)) {
        fail(`Cannot extend key "${full.join('.')}": it is already defined as a value`, keyAt);
      }
      t = t[p];
    }
    const last = parts[parts.length - 1];
    full.push(last);
    if (has(t, last)) fail(`Duplicate key "${full.join('.')}"`, keyAt, 'TOML does not allow defining the same key twice.');
    nodes.set(pathKey(full), { keyStart: keyAt });
    define(t, last, value(full));
  }

  let current = root;
  let currentPath = [];

  function header() {
    const at = i;
    const isArray = text[i + 1] === '[';
    i += isArray ? 2 : 1;
    const parts = dottedKey();
    skipWs();
    if (isArray) {
      if (!text.startsWith(']]', i)) fail("Expected ']]' to close array-of-tables header", i);
      i += 2;
    } else {
      if (text[i] !== ']') fail("Expected ']' to close table header", i);
      i++;
    }
    let t = root;
    const full = [];
    for (let k = 0; k < parts.length - 1; k++) {
      const p = parts[k];
      full.push(p);
      if (!has(t, p)) {
        const child = {};
        meta.set(child, { implicit: true });
        define(t, p, child);
        nodes.set(pathKey(full), { keyStart: at });
      }
      let next = t[p];
      if (Array.isArray(next) && meta.get(next)?.aot) {
        full.push(next.length - 1);
        next = next[next.length - 1];
      } else if (!isTable(next) || meta.get(next)?.inline) fail(`Key "${full.join('.')}" is not a table`, at);
      t = next;
    }
    const last = parts[parts.length - 1];
    full.push(last);
    if (isArray) {
      if (!has(t, last)) {
        const arr = [];
        meta.set(arr, { aot: true });
        define(t, last, arr);
      } else if (!Array.isArray(t[last]) || !meta.get(t[last])?.aot) {
        fail(`Cannot define "${full.join('.')}" as an array of tables: it is already defined`, at);
      }
      const entry = {};
      meta.set(entry, { explicit: true });
      t[last].push(entry);
      full.push(t[last].length - 1);
      nodes.set(pathKey(full), { keyStart: at, start: at, end: i });
      nodes.set(pathKey(full.slice(0, -1)), { keyStart: at, ...(nodes.get(pathKey(full.slice(0, -1))) || {}) });
      current = entry;
    } else {
      if (has(t, last)) {
        const existing = t[last];
        const m = isTable(existing) ? meta.get(existing) : null;
        if (!m || m.explicit || m.dotted || m.inline)
          fail(`Duplicate table [${full.join('.')}]`, at, 'Each table header may appear only once.');
        m.explicit = true;
        m.implicit = false;
        current = existing;
      } else {
        const child = {};
        meta.set(child, { explicit: true });
        define(t, last, child);
        current = child;
      }
      nodes.set(pathKey(full), { keyStart: at, start: at, end: i });
    }
    currentPath = full;
    endOfLine();
  }

  for (;;) {
    skipAll();
    if (i >= n) break;
    if (text[i] === '[') {
      header();
      continue;
    }
    const keyAt = i;
    const parts = dottedKey();
    skipWs();
    if (text[i] !== '=') fail("Expected '=' after key", i, 'Each line must be `key = value`, a [table] header, or a comment.');
    i++;
    skipWs();
    assign(current, currentPath, parts, keyAt);
    endOfLine();
  }

  return { value: root, nodes, duplicates: [], pos, text };
}

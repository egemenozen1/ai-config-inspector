// Strict JSON parser that records source positions for every value and reports
// duplicate keys. Claude Code settings files are strict JSON (no comments, no
// trailing commas), so this parser is intentionally strict too.
import { lineStarts, offsetToPos } from '../util/text.js';

export class ParseError extends Error {
  constructor(message, line, col, hint) {
    super(message);
    this.line = line;
    this.col = col;
    this.hint = hint;
  }
}

export const pathKey = (path) => JSON.stringify(path);

/**
 * @returns {{ value: any, nodes: Map<string, {start:number,end:number,keyStart?:number}>, duplicates: {path:any[], offset:number}[], pos: (offset:number)=>{line:number,col:number} }}
 */
export function parseJson(input) {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const starts = lineStarts(text);
  const pos = (o) => offsetToPos(starts, o);
  const nodes = new Map();
  const duplicates = [];
  const n = text.length;
  let i = 0;

  const fail = (msg, at = i, hint) => {
    const p = pos(Math.min(at, Math.max(0, n - 1)));
    throw new ParseError(msg, p.line, p.col, hint);
  };

  function ws() {
    while (i < n) {
      const c = text[i];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') i++;
      else if (c === '/' && (text[i + 1] === '/' || text[i + 1] === '*'))
        fail('Comments are not allowed in JSON', i, 'Remove the comment. These files are strict JSON.');
      else break;
    }
  }

  function setNode(path, data) {
    const k = pathKey(path);
    nodes.set(k, { ...(nodes.get(k) || {}), ...data });
  }

  function value(path) {
    ws();
    const start = i;
    const c = text[i];
    let v;
    if (i >= n) fail('Unexpected end of input');
    if (c === '{') v = object(path);
    else if (c === '[') v = array(path);
    else if (c === '"') v = string();
    else if (c === '-' || (c >= '0' && c <= '9')) v = number();
    else if (text.startsWith('true', i)) {
      i += 4;
      v = true;
    } else if (text.startsWith('false', i)) {
      i += 5;
      v = false;
    } else if (text.startsWith('null', i)) {
      i += 4;
      v = null;
    } else if (c === "'") fail('Strings must use double quotes', i, 'Replace single quotes with double quotes.');
    else fail(`Unexpected character ${JSON.stringify(c)}`);
    setNode(path, { start, end: i });
    return v;
  }

  function object(path) {
    i++;
    const obj = {};
    ws();
    if (text[i] === '}') {
      i++;
      return obj;
    }
    for (;;) {
      ws();
      if (text[i] !== '"') {
        if (text[i] === '}') fail('Trailing comma is not allowed in JSON', i, 'Remove the comma before the closing brace.');
        fail('Expected a double-quoted property name');
      }
      const keyStart = i;
      const key = string();
      const childPath = [...path, key];
      if (Object.prototype.hasOwnProperty.call(obj, key)) duplicates.push({ path: childPath, offset: keyStart });
      setNode(childPath, { keyStart });
      ws();
      if (text[i] !== ':') fail("Expected ':' after property name");
      i++;
      const v = value(childPath);
      Object.defineProperty(obj, key, { value: v, enumerable: true, writable: true, configurable: true });
      ws();
      if (text[i] === ',') {
        i++;
        ws();
        if (text[i] === '}') fail('Trailing comma is not allowed in JSON', i, 'Remove the comma before the closing brace.');
        continue;
      }
      if (text[i] === '}') {
        i++;
        return obj;
      }
      if (i >= n) fail("Unexpected end of input: missing '}'");
      fail("Expected ',' or '}' after property value", i, 'A comma may be missing between two properties.');
    }
  }

  function array(path) {
    i++;
    const arr = [];
    ws();
    if (text[i] === ']') {
      i++;
      return arr;
    }
    for (;;) {
      arr.push(value([...path, arr.length]));
      ws();
      if (text[i] === ',') {
        i++;
        ws();
        if (text[i] === ']') fail('Trailing comma is not allowed in JSON', i, 'Remove the comma before the closing bracket.');
        continue;
      }
      if (text[i] === ']') {
        i++;
        return arr;
      }
      if (i >= n) fail("Unexpected end of input: missing ']'");
      fail("Expected ',' or ']' after array element", i, 'A comma may be missing between two elements.');
    }
  }

  function string() {
    const start = i;
    i++;
    for (;;) {
      if (i >= n) fail('Unterminated string', start);
      const c = text.charCodeAt(i);
      if (c === 34) {
        i++;
        break;
      }
      if (c === 92) {
        const e = text[i + 1];
        if (e === 'u') {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) fail('Invalid unicode escape', i);
          i += 6;
        } else if ('"\\/bfnrt'.includes(e) && e !== undefined) i += 2;
        else fail('Invalid escape sequence in string', i, 'On Windows paths, escape backslashes as \\\\ or use forward slashes.');
        continue;
      }
      if (c < 0x20) fail('Unescaped control character or line break in string', i);
      i++;
    }
    return JSON.parse(text.slice(start, i));
  }

  const NUM = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  function number() {
    NUM.lastIndex = i;
    const m = NUM.exec(text);
    if (!m) fail('Invalid number');
    i += m[0].length;
    return Number(m[0]);
  }

  const v = value([]);
  ws();
  if (i < n) fail('Unexpected content after the JSON value');
  return { value: v, nodes, duplicates, pos, text };
}

/** Locate a path in a parse result: line of the key (or value) for evidence. */
export function jsonLine(parsed, path) {
  if (!parsed) return undefined;
  for (let p = path; p.length >= 0; p = p.slice(0, -1)) {
    const node = parsed.nodes.get(pathKey(p));
    if (node) return parsed.pos(node.keyStart ?? node.start).line;
    if (!p.length) break;
  }
  return undefined;
}

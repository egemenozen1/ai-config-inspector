import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJson, parseToml, ParseError, lineOf } from '../src/parsers/index.js';

test('JSON: parses values and records key lines', () => {
  const r = parseJson('{\n  "a": 1,\n  "b": { "c": [true, null, "x"] }\n}');
  assert.deepEqual(r.value, { a: 1, b: { c: [true, null, 'x'] } });
  assert.equal(lineOf(r, ['a']), 2);
  assert.equal(lineOf(r, ['b', 'c', 2]), 3);
});

test('JSON: reports duplicate keys', () => {
  const r = parseJson('{"a": 1,\n "a": 2}');
  assert.equal(r.value.a, 2);
  assert.equal(r.duplicates.length, 1);
  assert.equal(r.pos(r.duplicates[0].offset).line, 2);
});

test('JSON: comments and trailing commas are errors with positions', () => {
  assert.throws(() => parseJson('{\n  // hi\n  "a": 1\n}'), (e) => e instanceof ParseError && e.line === 2 && /Comments/.test(e.message));
  assert.throws(() => parseJson('{"a": [1, 2,]}'), (e) => e instanceof ParseError && /Trailing comma/.test(e.message));
  assert.throws(() => parseJson('{"a": 1 "b": 2}'), (e) => e instanceof ParseError && e.col === 9);
  assert.throws(() => parseJson('{"p": "C:\\Users"}'), (e) => e instanceof ParseError && /escape/.test(e.message));
});

test('JSON: __proto__ keys do not pollute prototypes', () => {
  const r = parseJson('{"__proto__": {"polluted": true}}');
  assert.equal(({}).polluted, undefined);
  assert.equal(r.value.__proto__.polluted, true);
  assert.equal(Object.getPrototypeOf(r.value), Object.prototype);
});

test('JSON: tolerates a UTF-8 BOM', () => {
  assert.deepEqual(parseJson('\uFEFF{"a":1}').value, { a: 1 });
});

test('TOML: tables, dotted keys, arrays of tables, inline tables, strings', () => {
  const src = `
title = "x" # comment
num = 1_000
hex = 0xff
flt = 6.5e-1
bool = true
date = 2026-11-30T10:00:00Z
arr = [
  "a", 'b', # trailing comment
]
lit = 'C:\\no\\escape'
multi = """
line1
line2"""
[server]
host.name = "h"
opts = { a = 1, b.c = "d" }

[[plugins]]
name = "one"
[[plugins]]
name = "two"

[mcp_servers."quoted name"]
command = "npx"
`;
  const r = parseToml(src);
  assert.equal(r.value.title, 'x');
  assert.equal(r.value.num, 1000);
  assert.equal(r.value.hex, 255);
  assert.equal(r.value.flt, 0.65);
  assert.equal(r.value.bool, true);
  assert.equal(r.value.date, '2026-11-30T10:00:00Z');
  assert.deepEqual(r.value.arr, ['a', 'b']);
  assert.equal(r.value.lit, 'C:\\no\\escape');
  assert.equal(r.value.multi, 'line1\nline2');
  assert.deepEqual(r.value.server, { host: { name: 'h' }, opts: { a: 1, b: { c: 'd' } } });
  assert.deepEqual(r.value.plugins, [{ name: 'one' }, { name: 'two' }]);
  assert.equal(r.value.mcp_servers['quoted name'].command, 'npx');
  assert.equal(lineOf(r, ['server', 'host', 'name']), 16);
  assert.equal(lineOf(r, ['mcp_servers', 'quoted name', 'command']), 25);
});

test('TOML: errors carry line numbers and hints', () => {
  assert.throws(() => parseToml('a = 1\nmodel = gpt-5\n'), (e) => e instanceof ParseError && e.line === 2 && /quoted/.test(e.hint));
  assert.throws(() => parseToml('a = 1\na = 2\n'), (e) => e.line === 2 && /Duplicate key/.test(e.message));
  assert.throws(() => parseToml('[t]\nx=1\n[t]\n'), (e) => e.line === 3 && /Duplicate table/.test(e.message));
  assert.throws(() => parseToml('a = "unterminated\n'), (e) => /Unterminated/.test(e.message));
  assert.throws(() => parseToml('a = 1 b = 2\n'), (e) => /end of line/.test(e.message));
  assert.throws(() => parseToml('p = "C:\\Users\\x"\n'), (e) => /escape/.test(e.message));
});

test('TOML: implicit parent tables may be defined later', () => {
  const r = parseToml('[a.b]\nx = 1\n[a]\ny = 2\n');
  assert.deepEqual(r.value, { a: { b: { x: 1 }, y: 2 } });
});

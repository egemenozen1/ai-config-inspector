import test from 'node:test';
import assert from 'node:assert/strict';
import { permDecide, permBashMatches, permPathMatches, permSplitCompound } from '../src/permission-match.js';

const rows = [
  { rule: 'Bash(git *)', list: 'deny', source: 's' },
  { rule: 'Read(./.env)', list: 'deny', source: 's' },
  { rule: 'Bash(npm publish)', list: 'ask', source: 's' },
  { rule: 'Bash(npm run test *)', list: 'allow', source: 's' },
  { rule: 'Bash(ls *)', list: 'allow', source: 's' },
  { rule: 'Bash(git status)', list: 'allow', source: 's' },
  { rule: 'Edit(./src/**)', list: 'allow', source: 's' },
  { rule: 'WebFetch(domain:*.example.com)', list: 'allow', source: 's' },
  { rule: 'mcp__docs', list: 'allow', source: 's' },
  { rule: 'Write(src/**)', list: 'allow', source: 's', status: 'ineffective' },
];
const d = (input) => permDecide(rows, input);

test('deny → ask → allow, first match wins regardless of specificity', () => {
  assert.equal(d('Bash(git status)').decision, 'deny');
  assert.equal(d('Bash(npm publish)').decision, 'ask');
  assert.equal(d('Bash(npm run test --watch)').decision, 'allow');
  assert.equal(d('Bash(npm run build)').decision, 'prompt');
});

test('compound commands need every part allowed; any denied part denies', () => {
  assert.equal(d('Bash(ls && npm run test)').decision, 'allow');
  assert.equal(d('Bash(ls && rm -rf /)').decision, 'prompt');
  assert.equal(d('Bash(ls; git push)').decision, 'deny');
  assert.deepEqual(permSplitCompound('a && b || c | d; e & f'), ['a', 'b', 'c', 'd', 'e', 'f']);
});

test('wildcard semantics', () => {
  assert.ok(permBashMatches('ls *', 'ls'));
  assert.ok(!permBashMatches('ls *', 'lsof'));
  assert.ok(permBashMatches('ls*', 'lsof'));
  assert.ok(permBashMatches('npm run test:*', 'npm run test'));
});

test('paths: Read deny also blocks Edit and Write; Edit allow covers Write', () => {
  assert.equal(d('Read(./.env)').decision, 'deny');
  assert.equal(d('Edit(.env)').decision, 'deny');
  assert.equal(d('Write(./.env)').decision, 'deny');
  assert.equal(d('Edit(src/app/main.ts)').decision, 'allow');
  assert.equal(d('Write(src/new.ts)').decision, 'allow');
  assert.equal(d('Edit(docs/readme.md)').decision, 'prompt');
  assert.ok(permPathMatches('**/.env', 'config/.env'));
});

test('WebFetch domains, MCP servers and ineffective rules', () => {
  assert.equal(d('WebFetch(https://docs.example.com/x)').decision, 'allow');
  assert.equal(d('WebFetch(https://example.com)').decision, 'prompt', '*.example.com matches subdomains only');
  assert.equal(d('mcp__docs__search').decision, 'allow');
  assert.equal(d('mcp__other__x').decision, 'prompt');
  assert.equal(d('not a call(').decision, 'invalid');
});

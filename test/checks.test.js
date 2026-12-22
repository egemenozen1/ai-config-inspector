import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { inspect } from '../src/inspect.js';
import { parseRule, ruleCovers, SETTINGS_KEYS } from '../src/checks/claude-settings.js';
import { RULES } from '../src/catalog.js';
import { EXAMPLES, project, ids, find } from './helpers.js';

const at = (report, ruleId, file, line) => report.findings.some((f) => f.ruleId === ruleId && f.file === file && (line === undefined || f.line === line));

test('clean example produces no findings (false-positive guard)', () => {
  const r = inspect(path.join(EXAMPLES, 'clean-project'));
  assert.deepEqual(r.findings.map((f) => `${f.ruleId} ${f.file}:${f.line} ${f.message}`), []);
  assert.equal(r.agents.claude.detected, true);
  assert.equal(r.agents.codex.detected, true);
  assert.deepEqual(r.agents.claude.files, ['CLAUDE.md', 'AGENTS.md']);
});

test('messy example: every expected diagnostic is found at the right place', () => {
  const r = inspect(path.join(EXAMPLES, 'messy-project'));
  const S = '.claude/settings.json';
  const expected = [
    ['perm-malformed-rule', S, 18],
    ['settings-env-not-string', S, 26],
    ['hook-if-ignored', S, 53],
    ['hook-once-ignored', S, 53],
    ['settings-deprecated-key', S, 56],
    ['mcp-cross-agent-drift', '.codex/config.toml', 20],
    ['context-large-import', 'docs/architecture.md', 4],
    ['hook-invalid-structure', S, 32],
    ['hook-invalid-timeout', S, 41],
    ['hook-missing-script', S, 41],
    ['hook-invalid-matcher', S, 44],
    ['hook-invalid-type', S, 44],
    ['perm-mode-ignored-in-project', S, 3],
    ['perm-broad-shell-allow', S, 5],
    ['perm-shadowed-allow', S, 6],
    ['perm-conflict', S, 7],
    ['perm-colon-star-position', S, 8],
    ['perm-path-rule-no-effect', S, 9],
    ['perm-path-rule-no-effect', S, 10],
    ['perm-mcp-rule-parentheses', S, 12],
    ['perm-duplicate-rule', S, 15],
    ['perm-missing-directory', S, 22],
    ['settings-inline-secret', S, 27],
    ['settings-key-typo', S, 29],
    ['hook-matcher-ignored', S, 35],
    ['hook-remote-code', S, 47],
    ['hook-unknown-event', S, 49],
    ['hook-insecure-url', S, 50],
    ['perm-env-file-readable', S],
    ['mcp-approval-conflict', '.claude/settings.local.json'],
    ['mcp-approval-unknown-server', '.claude/settings.local.json'],
    ['mcp-url-without-type', '.mcp.json', 13],
    ['mcp-invalid-type', '.mcp.json', 37],
    ['mcp-deprecated-sse', '.mcp.json', 17],
    ['mcp-insecure-url', '.mcp.json', 22],
    ['mcp-inline-secret', '.mcp.json', 24],
    ['mcp-missing-local-path', '.mcp.json', 30],
    ['mcp-inline-secret', '.mcp.json', 33],
    ['mcp-unpinned-package', '.mcp.json', 7],
    ['codex-key-typo', '.codex/config.toml', 2],
    ['codex-full-access', '.codex/config.toml', 4],
    ['codex-project-ignored-key', '.codex/config.toml', 5],
    ['codex-missing-path', '.codex/config.toml', 9],
    ['codex-key-typo', '.codex/config.toml', 10],
    ['codex-invalid-enum', '.codex/config.toml', 13],
    ['codex-mcp-transport', '.codex/config.toml', 15],
    ['mcp-inline-secret', '.codex/config.toml', 22],
    ['codex-type-mismatch', '.codex/config.toml', 23],
    ['import-not-found', 'CLAUDE.md', 4],
    ['import-maybe-unintended', 'CLAUDE.md', 5],
    ['broken-link', 'CLAUDE.md', 7],
    ['broken-path-reference', 'CLAUDE.md', 7],
    ['instructions-inline-secret', 'CLAUDE.md', 17],
    ['instructions-too-long', 'CLAUDE.md'],
    ['import-depth-exceeded', 'docs/level3.md', 3],
    ['rule-frontmatter-invalid', '.claude/rules/broken-frontmatter.md', 1],
    ['rule-frontmatter-ignored-key', '.claude/rules/python-api.md', 2],
    ['rule-paths-match-nothing', '.claude/rules/python-api.md', 3],
    ['agents-limit-exceeded', 'packages/api/AGENTS.md'],
    ['agents-override-shadows', 'packages/web/AGENTS.md'],
    ['agents-md-not-read-by-claude', 'AGENTS.md'],
    ['cross-agent-duplicates', 'AGENTS.md'],
    ['conflicting-instructions', 'AGENTS.md', 4],
    ['conflicting-instructions', 'AGENTS.md', 5],
    ['possible-contradiction', 'AGENTS.md', 7],
  ];
  const missing = expected.filter(([id, file, line]) => !at(r, id, file, line));
  assert.deepEqual(missing, []);
  // Nothing crashed internally.
  assert.equal(find(r, 'internal-error').length, 0);
});

test('messy example: precedence analysis marks rule statuses', () => {
  const r = inspect(path.join(EXAMPLES, 'messy-project'));
  const status = (rule) => r.permissions.find((p) => p.rule === rule && p.list === 'allow')?.status;
  assert.equal(status('Bash(git status)'), 'shadowed');
  assert.equal(status('Bash(npm publish)'), 'conflict');
  assert.equal(status('Write(src/**)'), 'ineffective');
  assert.equal(status('Read(./src/**)'), 'active');
  assert.equal(status('Edit(src/**'), 'invalid');
});

test('messy example: hierarchy reflects documented loading behaviour', () => {
  const r = inspect(path.join(EXAMPLES, 'messy-project'));
  const claudeRoot = r.agents.claude.hierarchy.find((n) => n.file === 'CLAUDE.md');
  assert.equal(claudeRoot.status, 'loaded');
  const flat = (nodes) => nodes.flatMap((n) => [n, ...flat(n.children || [])]);
  const all = flat(r.agents.claude.hierarchy);
  assert.equal(all.find((n) => n.file === 'docs/level4.md').status, 'not-loaded');
  assert.equal(all.find((n) => n.file === 'docs/level3.md').status, 'loaded');
  assert.equal(all.find((n) => n.file === '.claude/rules/python-api.md').status, 'conditional');
  assert.equal(all.find((n) => n.file === '.claude/rules/broken-frontmatter.md').status, 'loaded');
  assert.equal(all.find((n) => n.file === 'AGENTS.md').status, 'not-loaded');
  const codex = r.agents.codex.hierarchy;
  assert.equal(codex.find((n) => n.file === 'packages/api/AGENTS.md').status, 'truncated');
  assert.equal(r.agents.codex.maxBytes, 32768);
});

test('broken example: syntax errors are reported with exact lines, other checks are skipped safely', () => {
  const r = inspect(path.join(EXAMPLES, 'broken-project'));
  assert.ok(at(r, 'invalid-json', '.claude/settings.json', 2));
  assert.ok(at(r, 'invalid-json', '.mcp.json', 4));
  assert.ok(at(r, 'invalid-toml', '.codex/config.toml', 1));
  assert.ok(at(r, 'empty-instructions', 'CLAUDE.md', 1));
  assert.equal(r.summary.errors, 3);
});

test('every finding references a rule in the catalog with docs or explanation', () => {
  const r = inspect(path.join(EXAMPLES, 'messy-project'));
  for (const f of r.findings) {
    assert.ok(RULES[f.ruleId], f.ruleId);
    assert.ok(['verified', 'heuristic'].includes(f.confidence));
    assert.ok(f.why && f.message);
  }
});

test('permission rule parsing and coverage follow documented wildcard semantics', () => {
  const p = parseRule;
  assert.deepEqual(p('Bash(npm run *)'), { raw: 'Bash(npm run *)', tool: 'Bash', spec: 'npm run *' });
  assert.ok(p('Bash(npm').error);
  assert.ok(ruleCovers(p('Bash'), p('Bash(ls)')));
  assert.ok(ruleCovers(p('Bash(git *)'), p('Bash(git status)')));
  assert.ok(ruleCovers(p('Bash(git *)'), p('Bash(git)')), 'trailing " *" also matches the bare command');
  assert.ok(!ruleCovers(p('Bash(git *)'), p('Bash(gitk)')));
  assert.ok(ruleCovers(p('Bash(ls*)'), p('Bash(lsof)')));
  assert.ok(ruleCovers(p('Bash(npm run test:*)'), p('Bash(npm run test --watch)')));
  assert.ok(ruleCovers(p('Bash(git *)'), p('Bash(git push *)')));
  assert.ok(!ruleCovers(p('Bash(git push *)'), p('Bash(git *)')));
  assert.ok(ruleCovers(p('mcp__github'), p('mcp__github__create_issue')));
  assert.ok(!ruleCovers(p('Read(./secrets/**)'), p('Read(./src/**)')));
});

test('AGENTS.md is Claude’s project file when no CLAUDE.md exists', () => {
  const dir = project({ 'AGENTS.md': '# Guide\n- Use npm.\n' });
  const r = inspect(dir);
  assert.deepEqual(r.agents.claude.files, ['AGENTS.md']);
  assert.ok(!ids(r).includes('agents-md-not-read-by-claude'));
});

test('import cycles and imports inside code are handled', () => {
  const dir = project({
    'CLAUDE.md': '# A\n@docs/a.md\n\n```\n@not/an/import.md\n```\nInline `@also/not.md` stays literal.\n',
    'docs/a.md': 'See @b.md\n',
    'docs/b.md': 'Back to @a.md\n',
  });
  const r = inspect(dir);
  assert.equal(find(r, 'import-cycle').length, 1);
  assert.equal(find(r, 'import-not-found').length, 0);
});

test('custom project_doc_max_bytes and fallback filenames are honoured', () => {
  const dir = project({
    '.codex/config.toml': 'project_doc_max_bytes = 100\nproject_doc_fallback_filenames = ["TEAM_GUIDE.md"]\n',
    'TEAM_GUIDE.md': '# Team guide\n' + 'x'.repeat(200) + '\n',
  });
  const r = inspect(dir);
  const f = find(r, 'agents-limit-exceeded');
  assert.equal(f.length, 1);
  assert.equal(f[0].file, 'TEAM_GUIDE.md');
  assert.equal(r.agents.codex.maxBytes, 100);
});

test('unknown but plausible settings are informational, not errors', () => {
  const dir = project({ '.claude/settings.json': { someFutureSetting: true, permissions: { allow: ['Bash(npm test)'] } } });
  const r = inspect(dir);
  assert.deepEqual(r.findings.map((f) => [f.ruleId, f.severity]), [['settings-unknown-key', 'info']]);
});

test('documented settings and hook events are recognized', () => {
  const keys = ['skillOverrides', 'autoCompactEnabled', 'enableWorkflows', 'agent', 'includeGitInstructions', 'verbose'];
  for (const k of keys) assert.ok(Object.hasOwn(SETTINGS_KEYS, k), k);
  const dir = project({ '.claude/settings.json': {
    skillOverrides: { demo: 'off' }, autoCompactEnabled: true, agent: 'reviewer',
    hooks: { Interrupt: [{ matcher: 'user', hooks: [{ type: 'command', command: 'echo stopped' }] }] },
  } });
  assert.deepEqual(inspect(dir).findings.map((f) => f.ruleId), []);
});

test('prose after a colon in instructions is not a credential, a value still is', () => {
  const prose = project({ 'CLAUDE.md': '# Rules\n\nApproval gates: section 2; standing authorizations: section 2a.\nTokens: keep them short.\nSecrets: never commit them.\n' });
  assert.equal(find(inspect(prose), 'instructions-inline-secret').length, 0);
  const real = project({ 'CLAUDE.md': '# Rules\n\nStaging password: hunterhunter\nAPI token: q7Zp2Lm9Xw4T use it for staging\n' });
  assert.equal(find(inspect(real), 'instructions-inline-secret').length, 2);
});

test('legitimate capabilities are not flagged as security problems', () => {
  const dir = project({
    '.claude/settings.json': { permissions: { allow: ['WebFetch(domain:docs.example.com)', 'Edit(./src/**)', 'mcp__docs'] } },
    '.mcp.json': { mcpServers: { docs: { type: 'http', url: 'https://docs.example.com/mcp', headers: { Authorization: 'Bearer ${DOCS_TOKEN}' } } } },
  });
  const r = inspect(dir);
  assert.deepEqual(r.findings.map((f) => f.ruleId), []);
});

test('malformed and binary files do not crash the inspection', () => {
  const dir = project({ '.claude/settings.json': '[1, 2', '.mcp.json': '"just a string"', 'CLAUDE.md': 'ok\n' });
  const bin = path.join(dir, 'AGENTS.md');
  fs.writeFileSync(bin, Buffer.from([0x41, 0x00, 0x42]));
  const r = inspect(dir);
  assert.ok(ids(r).includes('invalid-json'));
  assert.ok(ids(r).includes('mcp-invalid-structure'));
  assert.ok(ids(r).includes('unreadable-file'));
  assert.equal(find(r, 'internal-error').length, 0);
});


test('--ignore skips matching paths', () => {
  const dir = project({ 'CLAUDE.md': '# Root\n', 'fixtures/bad/CLAUDE.md': '@missing.md\n' });
  assert.equal(find(inspect(dir), 'import-not-found').length, 1);
  assert.equal(find(inspect(dir, { ignore: ['fixtures/**'] }), 'import-not-found').length, 0);
  assert.equal(find(inspect(dir, { ignore: ['fixtures'] }), 'import-not-found').length, 0);
});

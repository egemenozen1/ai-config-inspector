import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { inspect } from '../src/inspect.js';
import { renderHtml } from '../src/render/html.js';
import { EXAMPLES, ROOT, project } from './helpers.js';

const CLI = path.join(ROOT, 'bin', 'aci.js');
const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

test('CLI exit codes', () => {
  assert.equal(run(path.join(EXAMPLES, 'clean-project')).status, 0);
  assert.equal(run(path.join(EXAMPLES, 'messy-project')).status, 1);
  assert.equal(run(path.join(EXAMPLES, 'messy-project'), '--fail-on', 'none').status, 0);
  assert.equal(run(path.join(EXAMPLES, 'clean-project'), '--fail-on', 'info').status, 0);
  assert.equal(run('does-not-exist-dir').status, 2);
  assert.equal(run('--bogus').status, 2);
  assert.equal(run('--fail-on', 'sometimes').status, 2);
  assert.match(run('--help').stdout, /Usage/);
});

test('CLI writes sanitized JSON, Markdown and HTML reports only where asked', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'aci-out-'));
  const res = run(path.join(EXAMPLES, 'messy-project'), '--fail-on', 'none', '--no-color', '--html', path.join(out, 'r.html'), '--json', path.join(out, 'r.json'), '--md', path.join(out, 'r.md'));
  assert.equal(res.status, 0, res.stderr);
  assert.deepEqual(fs.readdirSync(out).sort(), ['r.html', 'r.json', 'r.md']);
  const json = JSON.parse(fs.readFileSync(path.join(out, 'r.json'), 'utf8'));
  assert.equal(json.schema, 'ai-config-inspector/report@1');
  assert.ok(json.findings.length > 40);
  assert.match(fs.readFileSync(path.join(out, 'r.md'), 'utf8'), /^# AI Config Inspector report/);
  assert.match(res.stdout, /errors?, \d+ warnings?/);
});

test('aci demo writes a demo report for the bundled synthetic project', () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aci-demo-')), 'demo.html');
  const res = run('demo', '--no-open', '--no-color', '--html', out);
  assert.equal(res.status, 0, res.stderr);
  const html = fs.readFileSync(out, 'utf8');
  assert.match(html, /messy-project/);
  const data = JSON.parse(html.match(/<script type="application\/json" id="aci-data">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data.options.demo, true);
});

test('CLI --format json prints a parseable report', () => {
  const res = run(path.join(EXAMPLES, 'clean-project'), '--format', 'json');
  assert.equal(JSON.parse(res.stdout).summary.errors, 0);
});

test('HTML report: strict CSP with matching hashes and no external resources', () => {
  const html = renderHtml(inspect(path.join(EXAMPLES, 'messy-project')));
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /connect-src 'none'/);
  const hash = (s) => `'sha256-${crypto.createHash('sha256').update(s).digest('base64')}'`;
  const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const script = html.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/)[1];
  assert.ok(csp.includes(`style-src ${hash(style)}`));
  assert.ok(csp.includes(`script-src ${hash(script)}`));
  assert.ok(!/<(script|img|link|iframe)[^>]+(src|href)=["']?https?:/i.test(html), 'no external resources');
  assert.ok(!/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket\(/.test(script), 'client script makes no network calls');
  assert.ok(!/\r/.test(style + script), 'inline content is LF-normalized so hashes match browser parsing');
});

test('HTML report: hostile configuration content cannot break out of the data block', () => {
  const dir = project({ 'CLAUDE.md': '# x\n</script><script>alert(1)</script><!-- @evil.md\n', '.mcp.json': { mcpServers: { '</script><img src=x onerror=alert(2)>': { command: 'node' } } } });
  const html = renderHtml(inspect(dir));
  const scripts = html.match(/<script/gi).length;
  assert.equal(scripts, 3, 'only the two data blocks and the app script');
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('alert(1)</script>'));
});

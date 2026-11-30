import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { inspect } from '../src/inspect.js';
import { renderHtml } from '../src/render/html.js';
import { renderMarkdown } from '../src/render/markdown.js';
import { renderText } from '../src/render/text.js';
import { redactText, maskValue, safeUrl, safeCommand, looksLikeSecret } from '../src/util/redact.js';
import { project } from './helpers.js';

// Synthetic credentials are assembled at runtime so no credential-shaped
// literal is ever committed to the repository.
const SECRETS = {
  anthropic: 'sk-' + 'ant-api03-' + 'q7Rv2LmN8pXw4KtY6bHs',
  openai: 'sk-' + 'proj-' + 'Ab12Cd34Ef56Gh78Ij90Kl12',
  github: 'gh' + 'p_' + 'R4nd0mV4lu3F0rT3st1ngOnly0123456789',
  aws: 'AK' + 'IA' + 'Z7Q3XK9M2P4L8N6R',
  urlPassword: 'hunter2' + 'Pass',
  bearer: 'eyJ' + 'hbGciOiJIUzI1NiJ9.' + 'eyJzdWIiOiJ0ZXN0In0.' + 'c2lnbmF0dXJlLXRlc3Q',
  plainEnv: 'eu-central-' + 'plainvalue',
  header: 'hdr' + 'Secret' + '9876543210',
  codexToken: 'codex' + 'Inline' + 'Token12345',
  hookToken: 'hook' + 'Token' + 'abcdef123',
  mdPassword: 'mdPass' + 'word42',
  email: 'jane.doe' + '@example.org',
};
const PRIVATE_KEY = '-----BEGIN ' + 'PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END ' + 'PRIVATE KEY-----';

function secretProject() {
  return project({
    '.claude/settings.json': {
      env: { ANTHROPIC_API_KEY: SECRETS.anthropic, REGION: SECRETS.plainEnv },
      permissions: { allow: [`Bash(curl -H "Authorization: Bearer ${SECRETS.bearer}" https://api.example.com *)`] },
      hooks: { PostToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: `notify --token ${SECRETS.hookToken} --quiet` }] }] },
    },
    '.mcp.json': {
      mcpServers: {
        api: { type: 'http', url: `https://user:${SECRETS.urlPassword}@mcp.example.com/x?api_key=${SECRETS.openai}`, headers: { 'X-Api-Key': SECRETS.header } },
        gh: { command: 'npx', args: ['-y', 'gh-mcp@1.0.0', '--token', SECRETS.github], env: { AWS_ACCESS_KEY_ID: SECRETS.aws } },
      },
    },
    '.codex/config.toml': `[mcp_servers.search]\nurl = "https://search.example.com/mcp"\nbearer_token = "${SECRETS.codexToken}"\n\n[shell_environment_policy]\nset = { DB_PASSWORD = "${SECRETS.mdPassword}" }\n`,
    'CLAUDE.md': `# Notes\n\nContact ${SECRETS.email}.\nexport OPENAI_API_KEY=${SECRETS.openai}\npassword: ${SECRETS.mdPassword}\nSee ${os.homedir()}${path.sep}private-notes.md\n\n${PRIVATE_KEY}\n`,
  });
}

test('no credential or private value appears in any report format', () => {
  const dir = secretProject();
  const r = inspect(dir);
  const outputs = {
    json: JSON.stringify(r),
    markdown: renderMarkdown(r),
    html: renderHtml(r),
    text: renderText(r, { verbose: true }),
  };
  for (const [fmt, out] of Object.entries(outputs)) {
    for (const [name, secret] of Object.entries(SECRETS)) assert.ok(!out.includes(secret), `${name} leaked in ${fmt}`);
    assert.ok(!out.includes('MIIEvQIBADANBgkqhkiG9w0BAQEFAASC'), `private key leaked in ${fmt}`);
    assert.ok(!out.toLowerCase().includes(os.homedir().toLowerCase()), `home directory leaked in ${fmt}`);
    assert.ok(!out.includes(dir), `absolute project path leaked in ${fmt}`);
  }
  // The findings still explain what was found.
  const rules = new Set(r.findings.map((f) => f.ruleId));
  for (const id of ['settings-inline-secret', 'mcp-inline-secret', 'instructions-inline-secret']) assert.ok(rules.has(id), id);
  // Env var *names* stay visible; values never do.
  const api = r.mcp.find((m) => m.name === 'gh');
  assert.deepEqual(api.envKeys, ['AWS_ACCESS_KEY_ID']);
});

test('inspection is strictly read-only', () => {
  const dir = secretProject();
  const snapshot = () => {
    const out = {};
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else {
          const st = fs.statSync(p);
          out[p] = `${st.mtimeMs}:${st.size}:${crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')}`;
        }
      }
    };
    walk(dir);
    return out;
  };
  const before = snapshot();
  const r = inspect(dir);
  renderHtml(r);
  renderMarkdown(r);
  assert.deepEqual(snapshot(), before);
});

test('redaction primitives', () => {
  assert.equal(redactText(`key ${SECRETS.anthropic}`), 'key [REDACTED:anthropic-key]');
  assert.equal(redactText(`Authorization: Bearer ${SECRETS.bearer}`), 'Authorization: Bearer [REDACTED]');
  assert.equal(redactText(`API_TOKEN=${SECRETS.hookToken}`), 'API_TOKEN=[REDACTED]');
  assert.equal(redactText('API_TOKEN=${API_TOKEN}'), 'API_TOKEN=${API_TOKEN}', 'env references stay visible');
  assert.equal(redactText(`--api-key ${SECRETS.hookToken}`), '--api-key [REDACTED]');
  assert.equal(maskValue('${GITHUB_TOKEN}'), '${GITHUB_TOKEN}');
  assert.equal(maskValue('${X:-fallback}'), '${X:-[REDACTED]}');
  assert.equal(maskValue('literal'), '[REDACTED]');
  assert.equal(safeUrl(`https://u:${SECRETS.urlPassword}@h.example.com/p?token=abc#f`), 'https://h.example.com/p?…');
  assert.equal(safeCommand('npx', ['-y', 'pkg', '--token', SECRETS.github]), 'npx -y pkg --token [REDACTED]');
  assert.equal(looksLikeSecret('claude-sonnet-4-5-20250929'), false, 'model ids are not secrets');
  assert.equal(looksLikeSecret('Qm9vbGVhblN0cmluZzEyMzQ1Njc4OTA'), true);
  assert.equal(looksLikeSecret('${TOKEN}'), false);
});

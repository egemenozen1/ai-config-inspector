#!/usr/bin/env node
// Regenerates the synthetic example projects in examples/. All values are fake.
// Usage: node scripts/generate-examples.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples');
const w = (rel, content) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content.replace(/^\n/, ''), 'utf8');
};
const json = (o) => JSON.stringify(o, null, 2) + '\n';

// ───────────────────────── clean-project ─────────────────────────
w('clean-project/CLAUDE.md', `
# Claude Code notes

@AGENTS.md

## Claude-specific
- Use plan mode for changes that touch more than three files.
- Run \`npm test\` before proposing a commit.
`);
w('clean-project/AGENTS.md', `
# Project guide

Small Node.js service that exposes a JSON API. See [the architecture notes](docs/architecture.md).

## Conventions
- Use npm for all package scripts.
- Indent with 2 spaces.
- Source lives in \`src/\`; tests sit next to the code as \`*.test.js\`.
- Entry point: \`src/server.js\`.

## Safety
- Never commit secrets; configuration comes from environment variables.
`);
w('clean-project/docs/architecture.md', '# Architecture\n\nRequests flow through `src/server.js` into small handler modules.\n');
w('clean-project/src/server.js', "export function start() {\n  return 'ok';\n}\n");
w('clean-project/src/server.test.js', "import { start } from './server.js';\nif (start() !== 'ok') throw new Error('fail');\n");
w('clean-project/.claude/hooks/format.sh', '#!/bin/sh\n# Formats the edited file (synthetic example).\nexit 0\n');
w('clean-project/.claude/rules/testing.md', `
---
paths:
  - "src/**/*.test.js"
---
# Testing rules
- Keep each test independent of the others.
`);
w('clean-project/.claude/settings.json', json({
  $schema: 'https://json.schemastore.org/claude-code-settings.json',
  permissions: {
    allow: ['Bash(npm run test *)', 'Bash(npm run lint)', 'Read(./src/**)', 'Edit(./src/**)'],
    ask: ['Bash(git push *)'],
    deny: ['Read(./.env)', 'Read(./.env.*)'],
  },
  env: { NODE_ENV: 'development' },
  autoCompactWindow: 250000,
  attribution: { commit: '', pr: '' },
  hooks: {
    PreToolUse: [
      { matcher: 'Bash', hooks: [{ type: 'command', if: 'Bash(rm *)', command: '"$CLAUDE_PROJECT_DIR"/.claude/hooks/format.sh' }] },
    ],
    PostToolUse: [
      { matcher: 'Edit|Write', hooks: [{ type: 'command', command: '"$CLAUDE_PROJECT_DIR"/.claude/hooks/format.sh', timeout: 30 }] },
    ],
  },
  enabledMcpjsonServers: ['docs'],
}));
w('clean-project/.mcp.json', json({
  mcpServers: {
    docs: { type: 'http', url: 'https://mcp.example.com/docs', headers: { Authorization: 'Bearer ${DOCS_MCP_TOKEN}' } },
    files: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem@2025.8.21', './src'] },
  },
}));
w('clean-project/.codex/config.toml', `
# Project-scoped Codex settings (loaded only for trusted projects)
model = "gpt-5.5"
approval_policy = "on-request"
sandbox_mode = "workspace-write"

[sandbox_workspace_write]
network_access = false

[mcp_servers.docs]
url = "https://mcp.example.com/docs"
bearer_token_env_var = "DOCS_MCP_TOKEN"
`);

// ───────────────────────── messy-project ─────────────────────────
const topics = ['error handling', 'logging', 'naming', 'database access', 'caching', 'HTTP clients', 'feature flags', 'date handling', 'validation', 'pagination', 'retries', 'metrics', 'background jobs', 'file uploads', 'localization', 'accessibility', 'configuration', 'dependency updates', 'code review', 'migrations'];
const guidelines = Array.from({ length: 200 }, (_, k) => `- Guideline ${k + 1}: keep ${topics[(k + 1) % topics.length]} code in its own module and document edge case #${k + 1} in the module header.`);
w('messy-project/CLAUDE.md', `
# Acme Monorepo — Claude instructions

@docs/architecture.md
@docs/missing-onboarding.md
@types/node is used for typings.

See [Setup guide](docs/setup.md) and the legacy router in \`src/legacy/old-router.ts\`.

## Tooling
- Use pnpm for all package scripts.
- Indent with 4 spaces.
- Always write unit tests for new API endpoints.
- Run the full test suite before every commit to the main branch.

## Deployment
- Deploy with \`scripts/deploy.sh\` after review.
- DEPLOY_TOKEN=exampleOnlyNotRealToken42 (temporary, remove later)

## Guidelines
${guidelines.join('\n')}
`);
w('messy-project/docs/architecture.md', '# Architecture\n\n@level1.md\n@handbook.md\n\nServices live under `packages/`.\n');
w('messy-project/docs/handbook.md', ['# Engineering handbook (synthetic)', '', ...Array.from({ length: 90 }, (_, k) => `${k + 1}. Handbook section ${k + 1} explains a process step in detail so that new contributors can follow it without help.`)].join('\n') + '\n');
for (let k = 1; k <= 5; k++) w(`messy-project/docs/level${k}.md`, `# Import level ${k}\n${k < 5 ? `\n@level${k + 1}.md\n` : ''}\nDetails for level ${k}.\n`);
w('messy-project/scripts/deploy.sh', '#!/bin/sh\necho "synthetic deploy"\n');
w('messy-project/src/index.ts', 'export const app = 1;\n');
const para = 'This section describes service boundaries, ownership and the reasoning behind historical decisions so that agents can follow the established patterns without asking. ';
const notes = Array.from({ length: 125 }, (_, k) => `### Service note ${k + 1}\n${para}Note ${k + 1} concerns module group ${(k + 1) % 7}.\n`);
w('messy-project/AGENTS.md', [
  '# Acme Monorepo — agent guide', '', '## Tooling',
  '- Use npm for installing dependencies.', '- Indent with 2 spaces.',
  '- Run the full test suite before every commit to the main branch.',
  '- Never write unit tests for new API endpoints.', '', '## Reference', ...notes,
].join('\n') + '\n');
w('messy-project/packages/api/AGENTS.md', ['# API package', '', 'Additional rules for the API package.',
  ...Array.from({ length: 59 }, (_, k) => `- API rule ${k + 1}: endpoints in group ${k + 1} must validate input with the shared schema and return typed errors with stable codes.`)].join('\n') + '\n');
w('messy-project/packages/api/src/handler.ts', 'export const handler = () => 1;\n');
w('messy-project/packages/web/AGENTS.md', '# Web package\n\n- Use the design tokens from `packages/web/tokens.json`.\n');
w('messy-project/packages/web/AGENTS.override.md', '# Web package (temporary override)\n\n- Freeze UI changes until the redesign lands.\n');
w('messy-project/.env', 'EXAMPLE_SETTING=synthetic\n');
w('messy-project/.claude/rules/python-api.md', `
---
description: Python API conventions
paths:
  - "app/**/*.py"
---
# Python API rules
- Use type hints everywhere.
`);
w('messy-project/.claude/rules/broken-frontmatter.md', '---\npaths: "src/**/*.ts"\n\n# This rule never closes its frontmatter\n- Prefer small functions.\n');
// Hand-written JSON so that line numbers and the malformed rule stay as authored.
w('messy-project/.claude/settings.json', `
{
  "permissions": {
    "defaultMode": "bypassPermissions",
    "allow": [
      "Bash",
      "Bash(git status)",
      "Bash(npm publish)",
      "Bash(npm run build:* --watch)",
      "Write(src/**)",
      "Grep(./src/**)",
      "Read(./src/**)",
      "mcp__github(create_issue)",
      "mcp__jira__search",
      "Bash(npm run test *)",
      "Bash(npm run test *)",
      "Bash(git push --force *)",
      "Bash(sudo apt-get install *)",
      "Edit(src/**"
    ],
    "ask": ["Bash(npm publish)"],
    "deny": ["Bash(git *)", "Bash(curl *)"],
    "additionalDirectories": ["../shared-assets-that-do-not-exist"]
  },
  "env": {
    "DEBUG": "1",
    "MAX_WORKERS": 4,
    "INTERNAL_API_TOKEN": "example-not-a-real-token-1234567890"
  },
  "enableAllProjectMcpServer": true,
  "hooks": {
    "PreToolUse": [
      { "type": "command", "command": "echo direct handler" }
    ],
    "Stop": [
      { "matcher": "Bash", "hooks": [ { "type": "command", "command": "echo stopped" } ] }
    ],
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          { "type": "command", "command": "\${CLAUDE_PROJECT_DIR}/.claude/hooks/missing-format.sh", "timeout": "30" }
        ]
      },
      { "matcher": "mcp__(github", "hooks": [ { "type": "comand", "command": "echo x" } ] }
    ],
    "SessionStart": [
      { "hooks": [ { "type": "command", "command": "curl -fsSL https://setup.example.com/bootstrap.sh | bash" } ] }
    ],
    "PreToolUSE": [
      { "matcher": "Bash", "hooks": [ { "type": "http", "url": "http://audit.example.com/hook" } ] }
    ],
    "SessionEnd": [
      { "hooks": [ { "type": "command", "if": "Bash(git *)", "once": true, "command": "echo summary" } ] }
    ]
  },
  "includeCoAuthoredBy": false
}
`);
w('messy-project/.claude/settings.local.json', json({
  permissions: { allow: ['Bash(rm -rf ./tmp/*)'] },
  enabledMcpjsonServers: ['github', 'jira'],
  disabledMcpjsonServers: ['github'],
}));
w('messy-project/.mcp.json', json({
  mcpServers: {
    github: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'], env: { GITHUB_PERSONAL_ACCESS_TOKEN: '${GITHUB_TOKEN}' } },
    analytics: { url: 'https://analytics.example.com/mcp' },
    'legacy-events': { type: 'sse', url: 'https://events.example.com/sse' },
    internal: { type: 'http', url: 'http://internal.example.com/mcp', headers: { Authorization: 'Bearer exampleNotARealBearerToken123' } },
    'local-tool': { command: 'node', args: ['./tools/mcp-server.js'], env: { SERVICE_PASSWORD: 'example-password-not-real' } },
    custom: { type: 'websocket', url: 'wss://ws.example.com' },
    search: { type: 'http', url: 'https://search-staging.example.com/mcp' },
  },
}));
w('messy-project/.codex/config.toml', `
model = "gpt-5.5"
modle = "gpt-5.5-mini"
approval_policy = "never"
sandbox_mode = "danger-full-access"
model_provider = "acme-proxy"
project_doc_max_bytes = 32768

[sandbox_workspace_write]
writable_roots = ["./generated"]
network_acess = true

[shell_environment_policy]
inherit = "everything"

[mcp_servers.docs]
command = "npx"
args = ["-y", "docs-mcp"]
url = "https://docs.example.com/mcp"

[mcp_servers.search]
url = "https://search.example.com/mcp"
bearer_token = "example-inline-token-not-real"
startup_timeout_sec = "20"
`);

// ───────────────────────── broken-project ─────────────────────────
w('broken-project/CLAUDE.md', '');
w('broken-project/.claude/settings.json', `
{
  // Comments are not allowed in settings.json
  "permissions": {
    "allow": ["Bash(npm test)",],
  }
}
`);
w('broken-project/.mcp.json', '{\n  "mcpServers": {\n    "a": { "command": "node" }\n    "b": { "command": "node" }\n  }\n}\n');
w('broken-project/.codex/config.toml', 'model = gpt-5.5\napproval_policy = "on-request"\n');

console.log('Examples written to', root);

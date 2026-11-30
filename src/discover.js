// File discovery. Strictly read-only: uses lstat/readdir and never follows
// directory symlinks, so the walk cannot escape the inspected tree.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { toPosix, globToRegExp } from './util/text.js';

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.hg', '.svn', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', 'target',
  'vendor', '.venv', 'venv', '__pycache__', '.cache', 'coverage', '.turbo', '.idea', '.gradle', 'Pods',
  '.terraform', '.pytest_cache', '.mypy_cache', 'bower_components', '.yarn', '.pnpm-store',
]);

export const INSTRUCTION_NAMES = new Set(['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md', 'AGENTS.override.md']);

/** Walk the project tree and return every file (posix relative paths) plus directories. */
export function walk(root, { maxDepth = 10, maxEntries = 40000, ignore = [] } = {}) {
  // A pattern matches the path itself or anything below it ("fixtures" == "fixtures/**").
  const ignoreRes = ignore.map((g) => globToRegExp(g.replace(/\\/g, '/').replace(/\/+$/, '').replace(/\/\*\*$/, '')));
  const ignored = (rel) => ignoreRes.some((re) => re.test(rel));
  const files = [];
  const dirs = new Set(['']);
  let count = 0;
  let truncated = false;
  const visit = (dirAbs, rel, depth) => {
    if (depth > maxDepth || truncated) return;
    let entries;
    try {
      entries = fs.readdirSync(dirAbs, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (++count > maxEntries) {
        truncated = true;
        return;
      }
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (ignored(childRel)) continue;
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name)) continue;
        dirs.add(childRel);
        visit(path.join(dirAbs, e.name), childRel, depth + 1);
      } else if (e.isFile() || e.isSymbolicLink()) {
        files.push(childRel);
      }
    }
  };
  visit(root, '', 0);
  return { files, dirs, truncated };
}

/**
 * Classify discovered files into configuration artifacts.
 * @returns {{rel:string, abs:string, kind:string, agent:string, scope:'project'|'user'}[]}
 */
export function classify(root, tree, { includeUser = false, homeDir = os.homedir(), codexHome } = {}) {
  const out = [];
  const add = (rel, kind, agent, scope = 'project', abs = path.join(root, rel)) => out.push({ rel, abs, kind, agent, scope });
  const fileSet = new Set(tree.files);

  for (const rel of tree.files) {
    const base = rel.split('/').pop();
    if (rel === '.claude/settings.json') add(rel, 'claude-settings', 'claude');
    else if (rel === '.claude/settings.local.json') add(rel, 'claude-settings-local', 'claude');
    else if (rel === '.mcp.json') add(rel, 'mcp-json', 'claude');
    else if (/(^|\/)\.codex\/config\.toml$/.test(rel)) add(rel, 'codex-config', 'codex');
    else if (rel === '.claude/CLAUDE.md') add(rel, 'claude-md', 'claude');
    else if (/^\.claude\/rules\/.+\.md$/i.test(rel)) add(rel, 'claude-rule', 'claude');
    else if (base === 'CLAUDE.md' && !rel.startsWith('.claude/')) add(rel, 'claude-md', 'claude');
    else if (base === 'CLAUDE.local.md') add(rel, 'claude-local-md', 'claude');
    else if (base === 'AGENTS.md') add(rel, 'agents-md', 'codex');
    else if (base === 'AGENTS.override.md') add(rel, 'agents-override', 'codex');
  }

  if (includeUser && homeDir) {
    const ch = codexHome || process.env.CODEX_HOME || path.join(homeDir, '.codex');
    const userFiles = [
      [path.join(homeDir, '.claude', 'settings.json'), '~/.claude/settings.json', 'claude-settings-user', 'claude'],
      [path.join(homeDir, '.claude', 'CLAUDE.md'), '~/.claude/CLAUDE.md', 'claude-md-user', 'claude'],
      [path.join(ch, 'config.toml'), '~/.codex/config.toml', 'codex-config-user', 'codex'],
      [path.join(ch, 'AGENTS.override.md'), '~/.codex/AGENTS.override.md', 'agents-user', 'codex'],
      [path.join(ch, 'AGENTS.md'), '~/.codex/AGENTS.md', 'agents-user', 'codex'],
    ];
    for (const [abs, rel, kind, agent] of userFiles) {
      try {
        if (fs.statSync(abs).isFile()) add(rel, kind, agent, 'user', abs);
      } catch {
        /* not present */
      }
    }
  }
  return { artifacts: out, fileSet };
}

export function relFromRoot(root, abs) {
  return toPosix(path.relative(root, abs));
}

export function isInside(root, abs) {
  const r = path.relative(root, abs);
  return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
}

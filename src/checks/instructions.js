// Instruction files: CLAUDE.md family, .claude/rules, AGENTS.md family.
// Builds each agent's effective instruction hierarchy and checks references,
// size, duplication and conflicts.
import fs from 'node:fs';
import path from 'node:path';
import { loadFile } from '../context.js';
import { isInside } from '../discover.js';
import { redactText } from '../util/redact.js';
import { estimateTokens, globToRegExp, toPosix } from '../util/text.js';
import { scanMarkdown, parseFrontmatter, frontmatterList, instructionUnits, normalizeUnit, contentWords } from './markdown.js';
import { DEFAULT_PROJECT_DOC_MAX_BYTES } from './codex.js';

const MAX_IMPORT_HOPS = 4;
const LARGE_IMPORT_TOKENS = 2000;
const CLAUDE_LINE_GUIDANCE = 200;
const SKIP_REF_DIRS = new Set(['dist', 'build', 'out', 'node_modules', '.next', 'target', 'coverage', 'tmp', '.cache']);

function scanOf(file) {
  if (!file._scan && file.text !== null) file._scan = scanMarkdown(file.text);
  return file._scan;
}

function dirOfRel(rel) {
  const i = rel.lastIndexOf('/');
  return i === -1 ? '' : rel.slice(0, i);
}

function joinRel(dir, p) {
  return toPosix(path.posix.normalize(dir ? `${dir}/${p}` : p)).replace(/^\.\//, '');
}

function nodeFor(file, status, extra = {}) {
  const scan = file.text !== null ? scanOf(file) : null;
  const text = file.agentView === 'codex' ? file.text : scan?.claudeText ?? '';
  return {
    file: file.rel,
    kind: file.kind,
    scope: file.scope,
    bytes: file.bytes,
    lines: file.lines,
    tokens: estimateTokens(text || ''),
    status,
    children: [],
    ...extra,
  };
}

/** Resolve a Claude @import token relative to the importing file. */
function resolveImport(ctx, fromFile, token) {
  if (token.startsWith('~/') || token === '~') return { external: true, display: token, abs: ctx.homeDir ? path.join(ctx.homeDir, token.slice(2)) : null };
  let abs;
  if (path.isAbsolute(token) || /^[A-Za-z]:[\\/]/.test(token)) abs = path.resolve(token);
  else abs = path.resolve(path.dirname(fromFile.abs), token);
  if (!isInside(ctx.root, abs)) return { external: true, display: token, abs };
  return { external: false, rel: toPosix(path.relative(ctx.root, abs)), abs };
}

const looksLikePath = (t) => /^(\.{1,2}\/|~\/|\/)/.test(t) || /\.[A-Za-z0-9]{1,8}$/.test(t);

/**
 * Expand Claude imports depth-first, recording findings. Returns child nodes.
 * `chain` holds rel paths of the current import stack (for cycle detection).
 */
function expandImports(ctx, file, depth, chain, loaded, cache) {
  const scan = scanOf(file);
  if (!scan) return [];
  const children = [];
  for (const imp of scan.imports) {
    const r = resolveImport(ctx, file, imp.token);
    if (r.external) {
      if (ctx.includeUser && r.abs) {
        let exists = false;
        try {
          exists = fs.statSync(r.abs).isFile();
        } catch {
          exists = false;
        }
        if (!exists) {
          ctx.add('import-not-found', { file, line: imp.line, message: `@${imp.token} does not exist.`, suggestion: 'Fix the path or remove the import.' });
          children.push({ file: redactText(imp.token), status: 'missing', children: [], tokens: 0, bytes: 0, lines: 0, kind: 'import' });
          continue;
        }
      }
      ctx.add('import-external', { file, line: imp.line, message: `@${imp.token} resolves outside the project${ctx.includeUser ? '' : ' and was not inspected'}.`, suggestion: 'Collaborators will not have this file. Keep shared instructions inside the repository.' });
      children.push({ file: redactText(imp.token), status: 'external', children: [], tokens: 0, bytes: 0, lines: 0, kind: 'import' });
      continue;
    }
    if (!ctx.exists(r.rel)) {
      if (looksLikePath(imp.token))
        ctx.add('import-not-found', { file, line: imp.line, message: `@${imp.token} does not exist, so its instructions are never loaded.`, suggestion: 'Fix the path, or wrap it in backticks if it is not meant as an import.' });
      else if (imp.token.includes('/'))
        ctx.add('import-maybe-unintended', { file, line: imp.line, message: `"@${imp.token}" is read as an import, but no such file exists.`, suggestion: `Write \`@${imp.token}\` in backticks if it is a package or mention.` });
      if (looksLikePath(imp.token) || imp.token.includes('/')) children.push({ file: r.rel, status: 'missing', children: [], tokens: 0, bytes: 0, lines: 0, kind: 'import' });
      continue;
    }
    let st;
    try {
      st = fs.statSync(r.abs);
    } catch {
      continue;
    }
    if (st.isDirectory()) continue;
    if (chain.includes(r.rel)) {
      ctx.add('import-cycle', { file, line: imp.line, message: `@${imp.token} creates a cycle: ${[...chain, r.rel].join(' → ')}.`, suggestion: 'Remove one of the imports.' });
      continue;
    }
    if (depth + 1 > MAX_IMPORT_HOPS) {
      ctx.add('import-depth-exceeded', { file, line: imp.line, message: `@${imp.token} is ${depth + 1} hops from the root instruction file and is not loaded.`, suggestion: 'Import it from a file closer to CLAUDE.md.' });
      children.push({ file: r.rel, status: 'not-loaded', children: [], tokens: 0, bytes: st.size, lines: 0, kind: 'import', note: 'beyond 4 hops' });
      continue;
    }
    let child = cache.get(r.rel) || ctx.files.find((f) => f.rel === r.rel);
    if (!child) {
      child = loadFile({ rel: r.rel, abs: r.abs, kind: 'imported-md', agent: 'claude', scope: 'project' });
      cache.set(r.rel, child);
    }
    if (child.text === null) continue;
    const node = nodeFor(child, 'loaded', { kind: 'import', via: file.rel });
    if (node.tokens > LARGE_IMPORT_TOKENS)
      ctx.add('context-large-import', { file, line: imp.line, agent: 'claude', message: `@${imp.token} pulls ≈${node.tokens.toLocaleString('en-US')} tokens (${child.lines} lines) into every session.`, suggestion: 'Reference the file in prose so Claude reads it when needed, or move the relevant part into a scoped .claude/rules file.' });
    loaded.push(child);
    node.children = expandImports(ctx, child, depth + 1, [...chain, r.rel], loaded, cache);
    children.push(node);
  }
  return children;
}

function checkReferences(ctx, file) {
  const scan = scanOf(file);
  if (!scan) return;
  const dir = dirOfRel(file.rel);
  const userScope = file.scope === 'user';
  if (userScope) return; // user-level files reference paths relative to arbitrary projects
  for (const l of scan.links) {
    const t = l.target;
    if (/^[a-z][a-z0-9+.-]*:/i.test(t) || t.startsWith('#') || t.startsWith('//')) continue;
    let p;
    try {
      p = decodeURI(t.split('#')[0].split('?')[0]);
    } catch {
      p = t.split('#')[0];
    }
    if (!p) continue;
    const rel = p.startsWith('/') ? p.slice(1) : joinRel(dir, p);
    if (rel.startsWith('..')) continue;
    if (!ctx.exists(rel.replace(/\/$/, '')))
      ctx.add('broken-link', { file, line: l.line, message: `Link target "${t}" does not exist.`, suggestion: 'Update or remove the link.' });
  }
  const seen = new Set();
  for (const s of scan.spans) {
    const t = s.text;
    if (seen.has(`${t}|${s.line}`)) continue;
    seen.add(`${t}|${s.line}`);
    if (!/^(?:\.{1,2}\/)?[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.@-]+)+\/?$/.test(t)) continue;
    if (/[*?{}<>$]/.test(t) || t.startsWith('@')) continue;
    const last = t.replace(/\/$/, '').split('/').pop();
    if (!t.endsWith('/') && !/\.[A-Za-z0-9]{1,6}$/.test(last)) continue;
    const segs = t.replace(/^\.\//, '').split('/');
    if (segs.some((x) => SKIP_REF_DIRS.has(x))) continue;
    const relToFile = joinRel(dir, t).replace(/\/$/, '');
    const relToRoot = joinRel('', t).replace(/\/$/, '');
    if (relToFile.startsWith('..') && relToRoot.startsWith('..')) continue;
    if (ctx.exists(relToFile) || ctx.exists(relToRoot)) continue;
    // Only flag when the first directory exists: strong signal the path is real-but-stale.
    const first = segs[0] === '..' ? null : segs[0];
    const anchored = /^\.{1,2}\//.test(t) || (first && (ctx.exists(joinRel(dir, first)) || ctx.exists(first)));
    if (!anchored) continue;
    ctx.add('broken-path-reference', { file, line: s.line, message: `\`${t}\` is mentioned but does not exist.`, suggestion: 'Update the path if the file moved, or remove the outdated reference.' });
  }
}

// "Tokens: keep them short" is a sentence, not a credential: a plain word follows
// the colon and the text goes on. A lone value or one with digits is still checked.
const PROSE_COLON = /:\s+(?!(?:Bearer|Basic|Token)\b)(?=[A-Za-z]+[,.]?\s+\S)/g;

function checkSecrets(ctx, file) {
  if (file.text === null) return;
  file.text.split(/\r?\n/).forEach((l, i) => {
    const text = l.replace(PROSE_COLON, ' - ');
    const r = redactText(text);
    if (r !== text && /\[REDACTED(?!:email)/.test(r))
      ctx.add('instructions-inline-secret', { file, line: i + 1, message: 'This line contains what looks like a credential.', suggestion: 'Remove it from the instructions and rotate it if the file was ever committed or shared.' });
  });
}

function checkRuleFrontmatter(ctx, file) {
  const fm = parseFrontmatter(file.text || '');
  if (!fm) return { conditional: false };
  if (fm.error) {
    ctx.add('rule-frontmatter-invalid', { file, line: fm.line, message: `${fm.error}; the rule loads unconditionally.`, suggestion: 'Use:\n---\npaths:\n  - "src/**/*.ts"\n---' });
    return { conditional: false };
  }
  for (const [k, e] of Object.entries(fm.keys))
    if (k !== 'paths') ctx.add('rule-frontmatter-ignored-key', { file, line: e.line, message: `"${k}" in rule frontmatter is ignored; only "paths" is read.` });
  if (!fm.keys.paths) return { conditional: false };
  const patterns = frontmatterList(fm.keys.paths);
  if (!patterns.length) return { conditional: false };
  const res = patterns.map((p) => {
    try {
      return globToRegExp(p);
    } catch {
      return null;
    }
  });
  const any = ctx.tree.files.some((f) => res.some((re) => re && re.test(f)));
  if (!any) ctx.add('rule-paths-match-nothing', { file, line: fm.keys.paths.line, message: `None of ${patterns.map((p) => `"${p}"`).join(', ')} match a file in the project.`, suggestion: 'Patterns are relative to the project root, e.g. "src/**/*.ts".' });
  return { conditional: true, patterns };
}

// ── Duplicates & conflicts ─────────────────────────────────────────

function unitsOf(files) {
  const out = [];
  for (const f of files) {
    const scan = scanOf(f);
    if (!scan) continue;
    for (const u of instructionUnits(scan)) out.push({ ...u, file: f });
  }
  return out;
}

function duplicateFindings(ctx, files, ruleId, crossSets) {
  const map = new Map();
  for (const u of unitsOf(files)) {
    const norm = normalizeUnit(u.text);
    if (norm.length < 24 || norm.split(' ').length < 4) continue;
    if (!map.has(norm)) map.set(norm, []);
    map.get(norm).push(u);
  }
  const pairs = new Map();
  for (const [, occ] of map) {
    if (occ.length < 2) continue;
    for (let k = 1; k < occ.length; k++) {
      const a = occ[0];
      const b = occ[k];
      if (crossSets && crossSets.claude.has(a.file.rel) === crossSets.claude.has(b.file.rel)) continue;
      const key = `${a.file.rel}|${b.file.rel}`;
      if (!pairs.has(key)) pairs.set(key, { a: a.file, b: b.file, items: [] });
      pairs.get(key).items.push({ a, b });
    }
  }
  let wasted = 0;
  for (const { a, b, items } of pairs.values()) {
    const tokens = items.reduce((s, it) => s + estimateTokens(it.b.text), 0);
    wasted += tokens;
    const first = items[0];
    const same = a.rel === b.rel;
    ctx.add(ruleId, {
      file: b,
      line: first.b.line,
      agent: ruleId === 'cross-agent-duplicates' ? 'shared' : b.agent,
      message: same
        ? `${items.length} instruction line(s) appear more than once in ${b.rel} (≈${tokens} tokens).`
        : ruleId === 'cross-agent-duplicates'
          ? `${items.length} line(s) are maintained in both ${a.rel} and ${b.rel}.`
          : `${items.length} instruction line(s) in ${b.rel} duplicate ${a.rel} and are loaded twice (≈${tokens} tokens).`,
      suggestion: ruleId === 'cross-agent-duplicates' ? 'Keep shared guidance in AGENTS.md and add "@AGENTS.md" to CLAUDE.md, then delete the copies.' : 'Keep each instruction in one place.',
      related: items.slice(0, 5).map((it) => ({ file: it.a.file.rel, line: it.a.line })),
    });
  }
  return wasted;
}

const DIMENSIONS = [
  {
    name: 'package manager',
    extract(t) {
      if (/\b(not|never|don'?t|avoid|instead of|rather than)\s+(use\s+)?(npm|pnpm|yarn|bun)\b/i.test(t) && !/\b(use|prefer)\s+(npm|pnpm|yarn|bun)\b/i.test(t)) return null;
      const m = t.match(/\b(?:always use|only use|use|prefer|using)\s+(npm|pnpm|yarn|bun)\b/i);
      return m ? m[1].toLowerCase() : null;
    },
  },
  {
    name: 'indentation',
    extract(t) {
      if (!/\bindent/i.test(t)) return null;
      const sp = t.match(/\b(\d)[- ]?spaces?\b/i);
      if (sp) return `${sp[1]} spaces`;
      if (/\btabs?\b/i.test(t) && !/\bspaces?\b/i.test(t)) return 'tabs';
      return null;
    },
  },
  {
    name: 'quote style',
    extract(t) {
      const s = /\bsingle[- ]quot/i.test(t);
      const d = /\bdouble[- ]quot/i.test(t);
      if (s === d) return null;
      if (/\b(never|don'?t|avoid|no)\b/i.test(t)) return null;
      return s ? 'single quotes' : 'double quotes';
    },
  },
  {
    name: 'semicolons',
    extract(t) {
      if (/\b(no|without|omit|avoid|never use)\s+semicolons?\b/i.test(t)) return 'no semicolons';
      if (/\b(use|always use|require|with|always add)\s+semicolons?\b/i.test(t)) return 'semicolons';
      return null;
    },
  },
];

function dimensionValues(files) {
  const found = {};
  for (const u of unitsOf(files)) {
    for (const d of DIMENSIONS) {
      const v = d.extract(u.text);
      if (!v) continue;
      (found[d.name] ||= []).push({ value: v, unit: u });
    }
  }
  return found;
}

function conflictFindings(ctx, setA, setB, label) {
  const a = dimensionValues(setA);
  const b = setB ? dimensionValues(setB) : null;
  for (const d of DIMENSIONS) {
    const listA = a[d.name] || [];
    if (!b) {
      const values = [...new Set(listA.map((x) => x.value))];
      if (values.length < 2) continue;
      const first = listA[0];
      const other = listA.find((x) => x.value !== first.value);
      ctx.add('conflicting-instructions', {
        file: other.unit.file,
        line: other.unit.line,
        message: `${label} receives conflicting ${d.name} guidance: ${values.map((v) => `"${v}"`).join(' vs ')}.`,
        suggestion: `Pick one ${d.name} and update the other instruction (see ${first.unit.file.rel}:${first.unit.line}).`,
        related: [{ file: first.unit.file.rel, line: first.unit.line }],
      });
    } else {
      const listB = b[d.name] || [];
      if (!listA.length || !listB.length) continue;
      const va = new Set(listA.map((x) => x.value));
      const vb = new Set(listB.map((x) => x.value));
      if (va.size !== 1 || vb.size !== 1 || [...va][0] === [...vb][0]) continue;
      ctx.add('conflicting-instructions', {
        file: listB[0].unit.file,
        line: listB[0].unit.line,
        agent: 'shared',
        message: `Claude Code is told "${[...va][0]}" but Codex is told "${[...vb][0]}" (${d.name}).`,
        suggestion: 'Align both instruction sets, ideally from a single shared AGENTS.md.',
        related: [{ file: listA[0].unit.file.rel, line: listA[0].unit.line }],
      });
    }
  }
}

const NEG = /\b(never|don'?t|do not|must not|mustn'?t|should not|shouldn'?t|avoid|no longer|forbidden|prohibited)\b/i;
const POS = /\b(always|must|should|prefer|ensure|make sure)\b|^(use|run|do|add|keep|write)\b/i;
const QUALIFIER = /\b(without|unless|before|until|except|instead|other than|only if|after)\b/i;

function polarityFindings(ctx, files) {
  const units = unitsOf(files)
    .map((u) => ({ ...u, neg: NEG.test(u.text), pos: POS.test(u.text), words: contentWords(u.text) }))
    .filter((u) => u.words.size >= 3 && (u.neg || u.pos));
  let count = 0;
  for (let i = 0; i < units.length && count < 10; i++) {
    for (let j = i + 1; j < units.length && count < 10; j++) {
      const a = units[i];
      const b = units[j];
      if (a.neg === b.neg) continue;
      const negU = a.neg ? a : b;
      if (QUALIFIER.test(negU.text)) continue;
      const inter = [...a.words].filter((w) => b.words.has(w)).length;
      const union = new Set([...a.words, ...b.words]).size;
      if (inter < 3 || inter / union < 0.7) continue;
      count++;
      ctx.add('possible-contradiction', {
        file: b.file,
        line: b.line,
        message: `"${b.text.slice(0, 90)}" may contradict "${a.text.slice(0, 90)}" (${a.file.rel}:${a.line}).`,
        suggestion: 'If both are intended, add the condition that distinguishes them.',
        related: [{ file: a.file.rel, line: a.line }],
      });
    }
  }
}

// ── Main entry ─────────────────────────────────────────────────────

export function inspectInstructions(ctx, codexConfig) {
  const instr = ctx.files.filter((f) => /md$/.test(f.kind) || f.kind.startsWith('agents') || f.kind === 'claude-rule');
  const cache = new Map();
  const tooLarge = (f) => f.readError === 'too-large';

  for (const f of instr) {
    if (f.readError) {
      if (tooLarge(f)) ctx.add('file-too-large', { file: f, message: `${f.rel} is ${(f.bytes / 1048576).toFixed(1)} MiB and is skipped by Claude Code.` });
      else ctx.add('unreadable-file', { file: f, message: `Could not read ${f.rel} (${f.readError}).` });
      continue;
    }
    if (!f.text.trim()) ctx.add('empty-instructions', { file: f, line: 1, message: `${f.rel} is empty.`, suggestion: 'Add instructions or delete the file.' });
    checkSecrets(ctx, f);
  }
  const ok = instr.filter((f) => f.text !== null);
  const byRel = (rel) => ok.find((f) => f.rel === rel);

  // ── Claude Code hierarchy ──
  const claude = { detected: false, nodes: [], tokens: 0, files: [] };
  const rootClaude = ['CLAUDE.md', '.claude/CLAUDE.md'].map(byRel).filter(Boolean);
  const rootLocal = byRel('CLAUDE.local.md');
  const rootAgents = byRel('AGENTS.md');
  const userClaude = ok.find((f) => f.kind === 'claude-md-user');
  const rules = ok.filter((f) => f.kind === 'claude-rule');
  const claudeHasProjectFile = rootClaude.length > 0 || !!rootLocal;
  const always = [];
  const loadedForClaude = [];

  const addRoot = (f, status, extra) => {
    const node = nodeFor(f, status, extra);
    if (status === 'loaded') {
      always.push(f);
      loadedForClaude.push(f);
      node.children = expandImports(ctx, f, 0, [f.rel], loadedForClaude, cache);
    }
    claude.nodes.push(node);
    return node;
  };
  claude.nodes.push({ file: 'Managed policy CLAUDE.md', kind: 'placeholder', status: 'not-inspected', children: [], tokens: 0, bytes: 0, lines: 0, note: 'organization-managed, outside the project' });
  if (userClaude) addRoot(userClaude, 'loaded', { note: 'user scope' });
  else claude.nodes.push({ file: '~/.claude/CLAUDE.md', kind: 'placeholder', status: 'not-inspected', children: [], tokens: 0, bytes: 0, lines: 0, note: ctx.includeUser ? 'not present' : 'run with --include-user to inspect' });
  for (const f of rootClaude) addRoot(f, 'loaded', { note: 'project' });
  for (const r of rules) {
    const fm = checkRuleFrontmatter(ctx, r);
    addRoot(r, fm.conditional ? 'conditional' : 'loaded', { note: fm.conditional ? `when files match ${fm.patterns.join(', ')}` : 'rule (always)' });
  }
  if (rootLocal) addRoot(rootLocal, 'loaded', { note: 'local, personal' });
  if (!claudeHasProjectFile && rootAgents) addRoot(rootAgents, 'loaded', { note: 'read because no CLAUDE.md exists' });
  else if (rootAgents && !rootClaude.some((f) => scanOf(f)?.imports.some((i) => i.token.replace(/^\.\//, '') === 'AGENTS.md')))
    claude.nodes.push({ ...nodeFor(rootAgents, 'not-loaded'), tokens: 0, note: 'not read: CLAUDE.md exists (import it with @AGENTS.md)' });
  for (const f of ok.filter((x) => (x.kind === 'claude-md' || x.kind === 'claude-local-md') && x.rel.includes('/') && !x.rel.startsWith('.claude/'))) {
    const node = nodeFor(f, 'on-demand', { note: `when Claude works in ${dirOfRel(f.rel)}/` });
    claude.nodes.push(node);
    const onDemand = [f];
    node.children = expandImports(ctx, f, 0, [f.rel], onDemand, cache);
  }
  claude.detected = ok.some((f) => f.agent === 'claude') || ctx.files.some((f) => f.agent === 'claude');
  const uniq = (arr) => [...new Map(arr.map((f) => [f.rel, f])).values()];
  const claudeSet = uniq(loadedForClaude);
  claude.tokens = claudeSet.reduce((s, f) => s + estimateTokens(scanOf(f)?.claudeText || ''), 0);
  claude.files = claudeSet.map((f) => f.rel);

  // Size guidance applies to each CLAUDE.md-style file loaded by Claude Code.
  for (const f of uniq([...claudeSet, ...ok.filter((x) => x.kind === 'claude-md' || x.kind === 'claude-local-md')])) {
    if (f.kind === 'agents-md' || f.kind === 'imported-md') continue;
    if (f.lines > CLAUDE_LINE_GUIDANCE)
      ctx.add('instructions-too-long', { file: f, line: CLAUDE_LINE_GUIDANCE + 1, message: `${f.rel} has ${f.lines} lines (≈${estimateTokens(scanOf(f).claudeText)} tokens); the documented target is under ${CLAUDE_LINE_GUIDANCE}.`, suggestion: 'Move detailed or path-specific guidance into .claude/rules/ with "paths" frontmatter, or into on-demand docs.' });
  }
  if (claude.tokens > 10000)
    ctx.add('context-overhead-high', { file: claudeSet[0], line: 1, agent: 'claude', message: `Claude Code loads ≈${claude.tokens.toLocaleString('en-US')} tokens of instructions at every session start (${claudeSet.length} files).`, suggestion: 'Trim always-loaded files; scope the rest with .claude/rules "paths".' });

  // ── Codex hierarchy ──
  const maxBytes = typeof codexConfig?.project_doc_max_bytes === 'number' && codexConfig.project_doc_max_bytes > 0 ? codexConfig.project_doc_max_bytes : DEFAULT_PROJECT_DOC_MAX_BYTES;
  const fallbackNames = Array.isArray(codexConfig?.project_doc_fallback_filenames) ? codexConfig.project_doc_fallback_filenames.filter((x) => typeof x === 'string') : [];
  // Load fallback files that were not discovered by name.
  for (const name of fallbackNames) {
    for (const dir of ctx.tree.dirs) {
      const rel = dir ? `${dir}/${name}` : name;
      if (ctx.tree.fileSet.has(rel) && !ok.find((f) => f.rel === rel)) {
        const f = loadFile({ rel, abs: path.join(ctx.root, rel), kind: 'agents-fallback', agent: 'codex', scope: 'project' });
        if (f.text !== null) {
          ok.push(f);
          ctx.files.push(f);
        }
      }
    }
  }
  const pick = (dir) => {
    const cand = [
      ['AGENTS.override.md', 'agents-override'],
      ['AGENTS.md', 'agents-md'],
      ...fallbackNames.map((n) => [n, 'agents-fallback']),
    ];
    const present = cand.map(([name]) => byRel(dir ? `${dir}/${name}` : name) || ok.find((f) => f.rel === (dir ? `${dir}/${name}` : name))).filter(Boolean);
    const chosen = present.find((f) => f.text.trim());
    return { chosen, present };
  };
  const codex = { detected: false, nodes: [], tokens: 0, files: [], maxBytes, bytes: 0, chains: [] };
  const userAgents = ok.filter((f) => f.kind === 'agents-user');
  const globalFile = userAgents.find((f) => f.rel.endsWith('AGENTS.override.md') && f.text.trim()) || userAgents.find((f) => f.text.trim());

  const agentDirs = [...new Set(ok.filter((f) => ['agents-md', 'agents-override', 'agents-fallback'].includes(f.kind)).map((f) => dirOfRel(f.rel)))].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  for (const dir of agentDirs) {
    const { chosen, present } = pick(dir);
    for (const p of present) if (p !== chosen && chosen && chosen.kind === 'agents-override' && p.kind === 'agents-md')
      ctx.add('agents-override-shadows', { file: p, line: 1, message: `Codex ignores ${p.rel} because ${chosen.rel} exists in the same directory.` });
  }
  const buildChain = (leafDir) => {
    const dirs = [''];
    if (leafDir) leafDir.split('/').reduce((acc, s) => (dirs.push(acc ? `${acc}/${s}` : s), acc ? `${acc}/${s}` : s), '');
    const chain = [];
    if (globalFile) chain.push(globalFile);
    for (const d of dirs) {
      const { chosen } = pick(d);
      if (chosen) chain.push(chosen);
    }
    return chain;
  };
  const evalChain = (chain) => {
    let total = 0;
    return chain.map((f, idx) => {
      const sep = idx ? 2 : 0;
      const b = Buffer.byteLength(f.text, 'utf8');
      const before = total;
      total += b + sep;
      const status = before >= maxBytes ? 'not-loaded' : total > maxBytes ? 'truncated' : 'loaded';
      return { f, bytes: b, before, status, total };
    });
  };
  const rootChain = evalChain(buildChain(''));
  for (const c of rootChain) {
    c.f.agentView = 'codex';
    codex.nodes.push(nodeFor(c.f, c.status, { note: c.f.scope === 'user' ? 'global (Codex home)' : c.f.kind === 'agents-override' ? 'override' : 'project root', cumulativeBytes: c.total }));
  }
  if (!globalFile) codex.nodes.unshift({ file: '~/.codex/AGENTS.md', kind: 'placeholder', status: 'not-inspected', children: [], tokens: 0, bytes: 0, lines: 0, note: ctx.includeUser ? 'not present' : 'run with --include-user to inspect' });
  codex.bytes = rootChain.length ? rootChain[rootChain.length - 1].total : 0;
  codex.files = rootChain.filter((c) => c.status !== 'not-loaded').map((c) => c.f.rel);
  codex.tokens = rootChain.reduce((s, c) => s + estimateTokens(c.status === 'truncated' ? c.f.text.slice(0, Math.max(0, maxBytes - c.before)) : c.status === 'loaded' ? c.f.text : ''), 0);
  for (const dir of agentDirs.filter((d) => d)) {
    const chain = evalChain(buildChain(dir));
    const leaf = chain[chain.length - 1];
    if (!leaf || dirOfRel(leaf.f.rel) !== dir) continue;
    leaf.f.agentView = 'codex';
    codex.chains.push({ dir, files: chain.map((c) => ({ file: c.f.rel, bytes: c.bytes, status: c.status })), bytes: leaf.total });
    codex.nodes.push(nodeFor(leaf.f, leaf.status === 'loaded' ? 'on-demand' : leaf.status, { note: `when Codex runs in ${dir}/ (chain ${(leaf.total / 1024).toFixed(1)} KiB)`, cumulativeBytes: leaf.total }));
  }
  codex.detected = ok.some((f) => f.agent === 'codex') || ctx.files.some((f) => f.agent === 'codex');

  const limitLabel = `${(maxBytes / 1024).toFixed(maxBytes % 1024 ? 1 : 0)} KiB`;
  const chainsToCheck = [{ dir: '', chain: rootChain }, ...codex.chains.map((c) => ({ dir: c.dir, chain: evalChain(buildChain(c.dir)) }))];
  for (const { dir, chain } of chainsToCheck) {
    if (!chain.length) continue;
    const total = chain[chain.length - 1].total;
    const where = dir ? ` when working in ${dir}/` : '';
    const cut = chain.find((c) => c.status !== 'loaded');
    if (cut) {
      const dropped = chain.filter((c) => c.status !== 'loaded').map((c) => c.f.rel);
      ctx.add('agents-limit-exceeded', {
        file: cut.f,
        line: cut.status === 'truncated' ? lineAtByte(cut.f.text, maxBytes - cut.before) : 1,
        agent: 'codex',
        message: `Combined AGENTS instructions${where} are ${(total / 1024).toFixed(1)} KiB, over the ${limitLabel} project_doc_max_bytes limit. Not fully loaded: ${dropped.join(', ')}.`,
        suggestion: 'Shorten or split the files, move detail into docs the agent reads on demand, or raise project_doc_max_bytes in config.toml.',
      });
    } else if (total > maxBytes * 0.8) {
      ctx.add('agents-limit-near', { file: chain[chain.length - 1].f, line: 1, agent: 'codex', message: `Combined AGENTS instructions${where} use ${(total / 1024).toFixed(1)} of ${limitLabel} (${Math.round((total / maxBytes) * 100)}%).` });
    }
  }

  // ── Cross-agent ──
  const codexSet = rootChain.filter((c) => c.status !== 'not-loaded').map((c) => c.f);
  const claudeImportsAgents = claudeSet.some((f) => f.rel === 'AGENTS.md');
  if (claudeHasProjectFile && rootAgents && !claudeImportsAgents)
    ctx.add('agents-md-not-read-by-claude', { file: rootAgents, line: 1, agent: 'shared', message: `Claude Code reads ${rootClaude[0]?.rel || 'CLAUDE.local.md'} here, not AGENTS.md, so Claude Code and Codex get different project instructions.`, suggestion: 'If AGENTS.md should be shared, add a line "@AGENTS.md" to CLAUDE.md.' });

  // References for every readable project instruction file.
  for (const f of uniq([...ok, ...cache.values()].filter((x) => x.text !== null))) checkReferences(ctx, f);

  // Duplicates within each agent's always-loaded set, across agents, and conflicts.
  claude.duplicateTokens = duplicateFindings(ctx, claudeSet, 'duplicate-instructions');
  codex.duplicateTokens = duplicateFindings(ctx, codexSet, 'duplicate-instructions');
  // Per-file token budget for the context view (what each agent re-sends every request).
  const budget = (set, view) => set.map((f) => ({ file: f.rel, tokens: estimateTokens(view === 'claude' ? scanOf(f)?.claudeText || '' : f.text) }));
  claude.budget = budget(claudeSet, 'claude');
  claude.conditionalTokens = rules.filter((r) => claude.nodes.some((n) => n.file === r.rel && n.status === 'conditional')).reduce((s, r) => s + estimateTokens(scanOf(r).claudeText), 0);
  claude.onDemandTokens = claude.nodes.filter((n) => n.status === 'on-demand').reduce((s, n) => s + (n.tokens || 0), 0);
  claude.commentTokens = claudeSet.reduce((s, f) => s + Math.max(0, estimateTokens(f.text) - estimateTokens(scanOf(f)?.claudeText || '')), 0);
  codex.budget = rootChain.filter((c) => c.status !== 'not-loaded').map((c) => ({ file: c.f.rel, tokens: estimateTokens(c.status === 'truncated' ? c.f.text.slice(0, Math.max(0, maxBytes - c.before)) : c.f.text) }));
  const shared = new Set(claudeSet.map((f) => f.rel).filter((r) => codexSet.some((c) => c.rel === r)));
  const claudeOnly = claudeSet.filter((f) => !shared.has(f.rel));
  const codexOnly = codexSet.filter((f) => !shared.has(f.rel));
  if (claudeOnly.length && codexOnly.length) duplicateFindings(ctx, [...claudeOnly, ...codexOnly], 'cross-agent-duplicates', { claude: new Set(claudeOnly.map((f) => f.rel)) });
  conflictFindings(ctx, claudeSet, null, 'Claude Code');
  conflictFindings(ctx, codexSet, null, 'Codex');
  if (claudeOnly.length && codexOnly.length) conflictFindings(ctx, claudeSet, codexSet);
  polarityFindings(ctx, uniq([...claudeSet, ...codexSet]));

  return { claude, codex, instructionFiles: uniq([...ok, ...cache.values()]) };
}

function lineAtByte(text, byteOffset) {
  const buf = Buffer.from(text, 'utf8');
  const prefix = buf.subarray(0, Math.max(0, byteOffset)).toString('utf8');
  return prefix.split('\n').length;
}

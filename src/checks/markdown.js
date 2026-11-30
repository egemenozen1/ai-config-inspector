// Lightweight Markdown scanner: separates prose from code, and extracts
// @imports, links, code-span path references and frontmatter.

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;

/**
 * @returns {{
 *   lines: {n:number, raw:string, prose:string, code:boolean}[],
 *   imports: {token:string, line:number}[],
 *   links: {target:string, line:number}[],
 *   spans: {text:string, line:number}[],
 *   claudeText: string,
 * }}
 */
export function scanMarkdown(text) {
  const rawLines = text.split(/\r?\n/);
  const lines = [];
  const imports = [];
  const links = [];
  const spans = [];
  let fence = null;
  let inComment = false;
  const claudeParts = [];

  rawLines.forEach((raw, idx) => {
    const n = idx + 1;
    const fm = raw.match(FENCE);
    if (fence) {
      lines.push({ n, raw, prose: '', code: true });
      claudeParts.push(raw);
      if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length && raw.trim() === fm[1]) fence = null;
      return;
    }
    if (fm && !inComment) {
      fence = fm[1];
      lines.push({ n, raw, prose: '', code: true });
      claudeParts.push(raw);
      return;
    }
    // Strip HTML comments (Claude Code strips block comments before injection).
    let visible = '';
    let rest = raw;
    while (rest.length) {
      if (inComment) {
        const end = rest.indexOf('-->');
        if (end === -1) {
          rest = '';
          break;
        }
        inComment = false;
        rest = rest.slice(end + 3);
      } else {
        const start = rest.indexOf('<!--');
        if (start === -1) {
          visible += rest;
          break;
        }
        visible += rest.slice(0, start);
        inComment = true;
        rest = rest.slice(start + 4);
      }
    }
    claudeParts.push(visible);
    // Remove inline code spans from prose, but keep their content as references.
    let prose = '';
    let last = 0;
    const spanRe = /(`+)([\s\S]*?[^`])\1(?!`)/g;
    let m;
    while ((m = spanRe.exec(visible))) {
      prose += visible.slice(last, m.index) + ' '.repeat(m[0].length);
      spans.push({ text: m[2].trim(), line: n });
      last = m.index + m[0].length;
    }
    prose += visible.slice(last);
    lines.push({ n, raw, prose, code: false });

    const importRe = /(^|[\s(\[])@((?:\\ |[^\s`()[\]<>"'@])+)/g;
    while ((m = importRe.exec(prose))) {
      let token = m[2].replace(/[.,;:!?]+$/, '').replace(/\\ /g, ' ');
      if (!token || /^[\d.]+$/.test(token)) continue;
      imports.push({ token, line: n });
    }
    const linkRe = /!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;
    while ((m = linkRe.exec(prose))) links.push({ target: m[1], line: n });
  });

  return { lines, imports, links, spans, claudeText: claudeParts.join('\n') };
}

/** Minimal YAML-ish frontmatter parser for .claude/rules files. */
export function parseFrontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') return null;
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end === -1) return { error: 'Frontmatter starts with --- but is never closed', line: 1, keys: {} };
  const keys = {};
  let current = null;
  for (let i = 1; i < end; i++) {
    const l = lines[i];
    if (!l.trim() || l.trim().startsWith('#')) continue;
    const kv = l.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (kv) {
      current = kv[1];
      keys[current] = { line: i + 1, value: kv[2].trim(), items: [] };
      continue;
    }
    const item = l.match(/^\s+-\s+(.*)$|^-\s+(.*)$/);
    if (item && current) {
      keys[current].items.push((item[1] ?? item[2]).trim());
      continue;
    }
    if (/^\s+\S/.test(l) && current) continue; // continuation of a block value
    return { error: `Line ${i + 1} is not valid frontmatter`, line: i + 1, keys };
  }
  return { keys, endLine: end + 1 };
}

export function frontmatterList(entry) {
  if (!entry) return [];
  const unq = (s) => s.replace(/^["']|["']$/g, '').trim();
  if (entry.items.length) return entry.items.map(unq).filter(Boolean);
  const v = entry.value;
  if (!v) return [];
  if (v.startsWith('[') && v.endsWith(']')) return v.slice(1, -1).split(',').map(unq).filter(Boolean);
  return v.split(',').map(unq).filter(Boolean);
}

const STOP = new Set('a an the and or of to in on for with by at from as is are be this that these those it its your you we our all any when if then than into via per use using do does should must always never not no don t can may will run'.split(' '));

/** Instruction units: prose lines (list markers stripped) suitable for duplicate/conflict analysis. */
export function instructionUnits(scan) {
  const out = [];
  for (const l of scan.lines) {
    if (l.code) continue;
    const t = l.prose.replace(/^\s*(?:[-*+]|\d+[.)]|>|#{1,6})\s+/, '').replace(/[*_~]/g, '').trim();
    if (!t) continue;
    out.push({ line: l.n, text: t });
  }
  return out;
}

export function normalizeUnit(t) {
  return t.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function contentWords(t) {
  return new Set(
    normalizeUnit(t)
      .split(' ')
      .map((w) => w.replace(/(ing|ed|es|s)$/, ''))
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

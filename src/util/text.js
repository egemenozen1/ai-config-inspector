// Small, dependency-free text helpers shared by parsers, checks and renderers.

/** Rough token estimate (~4 characters per token). Always labelled as an estimate in output. */
export function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

/** Convert a character offset to a 1-based {line, col}. */
export function offsetToPos(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, col: offset - starts[lo] + 1 };
}

export function splitLines(text) {
  return text.split(/\r?\n/);
}

const MAX_SNIPPET_LINE = 220;

/** Lines around `line` (1-based) for evidence display. `text` must already be masked. */
export function snippet(text, line, radius = 2) {
  if (!text || !line) return [];
  const lines = splitLines(text);
  const from = Math.max(1, line - radius);
  const to = Math.min(lines.length, line + radius);
  const out = [];
  for (let n = from; n <= to; n++) {
    let t = lines[n - 1];
    if (t.length > MAX_SNIPPET_LINE) t = t.slice(0, MAX_SNIPPET_LINE) + ' …';
    out.push({ n, text: t, hl: n === line });
  }
  return out;
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  // Optimal string alignment distance: adjacent transpositions count as one edit.
  let prev2 = null;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[n];
}

/** Closest candidate within an edit distance budget (case-insensitive), or null. */
export function closest(word, candidates, maxDist = 2) {
  let best = null;
  let bestD = Infinity;
  const w = word.toLowerCase();
  for (const c of candidates) {
    const d = levenshtein(w, c.toLowerCase());
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  if (best !== null && bestD <= Math.min(maxDist, Math.max(1, Math.floor(word.length / 3)))) return best;
  return null;
}

/** Convert a gitignore-style glob (`**`, `*`, `?`, `{a,b}`) to a RegExp over forward-slash paths. */
export function globToRegExp(glob) {
  let re = '';
  let i = 0;
  let inBrace = 0;
  const g = glob.replace(/^\.\//, '');
  while (i < g.length) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        if (g[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 3;
        } else {
          re += '.*';
          i += 2;
        }
        continue;
      }
      re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '{') {
      inBrace++;
      re += '(?:';
    } else if (c === '}' && inBrace) {
      inBrace--;
      re += ')';
    } else if (c === ',' && inBrace) re += '|';
    else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
    i++;
  }
  return new RegExp('^' + re + '$');
}

export function toPosix(p) {
  return p.replace(/\\/g, '/');
}

export function pluralize(n, word, plural = word + 's') {
  return `${n} ${n === 1 ? word : plural}`;
}

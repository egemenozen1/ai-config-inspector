// AI Config Inspector report client ("Plan Check"). Runs inside an IIFE (see html.js)
// together with the permission simulator from src/permission-match.js. All dynamic
// content is inserted with textContent: configuration text is never parsed as HTML.
const R = JSON.parse(document.getElementById('aci-data').textContent);
const MD = JSON.parse(document.getElementById('aci-md').textContent);
const $ = (s, el = document) => el.querySelector(s);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NARROW = matchMedia('(max-width: 960px)');
const STACKED = matchMedia('(max-width: 720px)');
const NF = new Intl.NumberFormat('en-US');
const fmt = (n) => NF.format(n || 0);
const kib = (b) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format((b || 0) / 1024)} KiB`;
const plural = (n, w, p = `${w}s`) => `${fmt(n)} ${n === 1 ? w : p}`;
const pad2 = (n) => String(n).padStart(2, '0');

// ── DOM helpers ───────────────────────────────────────────────
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs)
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
// replaceChildren() would turn null into the text "null"; filter it out.
const put = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  for (const kid of kids.flat()) if (kid) el.append(kid);
  return el;
}
const P = {
  findings: ['M3 6l2 2 4-4', 'M3 16l2 2 4-4', 'M13 6h8', 'M13 12h8', 'M13 18h8'],
  instructions: ['M12 3l9 5-9 5-9-5 9-5z', 'M3 13l9 5 9-5', 'M3 18l9 5 9-5'],
  permissions: ['M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z', 'M9 12l2 2 4-4'],
  map: ['M3 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0', 'M17 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0', 'M10 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0', 'M6.2 7.6l4.6 8.8', 'M17.8 7.6l-4.6 8.8', 'M7 6h10'],
  overview: ['M3 21V9l9-6 9 6v12', 'M3 21h18', 'M9 21v-6h6v6'],
  integrations: ['M9 2v5', 'M15 2v5', 'M6 7h12v4a6 6 0 0 1-12 0z', 'M12 17v5'],
  files: ['M3 6.5A2.5 2.5 0 0 1 5.5 4H9l2 2h7.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M21 21l-4.3-4.3'],
  download: ['M12 4v11', 'M7 10l5 5 5-5', 'M5 20h14'],
  sun: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4', 'M2 12h2', 'M20 12h2', 'M4.9 19.1l1.4-1.4', 'M17.7 6.3l1.4-1.4'],
  moon: ['M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'],
  copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  ext: ['M14 4h6v6', 'M10 14L20 4', 'M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5'],
  chev: ['M9 6l6 6-6 6'],
  back: ['M15 6l-6 6 6 6'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 16v-4.5', 'M12 8h.01'],
  zap: ['M13 2L4 14h7l-1 8 9-12h-7z'],
  server: ['M4 4h16v6H4z', 'M4 14h16v6H4z', 'M8 7h.01', 'M8 17h.01'],
  braces: ['M8 4H7a2 2 0 0 0-2 2v4l-2 2 2 2v4a2 2 0 0 0 2 2h1', 'M16 4h1a2 2 0 0 1 2 2v4l2 2-2 2v4a2 2 0 0 1-2 2h-1'],
  schema: ['M4 5h16', 'M4 12h10', 'M4 19h13'],
  link: ['M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1', 'M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1'],
  gauge: ['M12 14l4-4', 'M3.3 19a10 10 0 1 1 17.4 0'],
  lock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4'],
  x: ['M6 6l12 12', 'M18 6L6 18'],
  play: ['M7 4l13 8-13 8z'],
};
function icon(name, cls = 'i') {
  const s = svg('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: cls });
  for (const d of P[name] || []) s.append(svg('path', { d }));
  return s;
}
// Severity by shape: ◆ error, ▲ warning (a drafting revision delta), ● info.
const SEV_D = { error: 'M5 .4 9.6 5 5 9.6.4 5z', warning: 'M5 .6 9.8 9.3H.2z', info: 'M5 1a4 4 0 1 0 .01 0z' };
const SEV_LABEL = { error: 'Error', warning: 'Warning', info: 'Info' };
function sev(level, label = true) {
  return h('span', { class: `sev ${level}`, role: label ? 'img' : null, 'aria-label': label ? SEV_LABEL[level] : null, 'aria-hidden': label ? null : 'true' }, svg('svg', { viewBox: '0 0 10 10', 'aria-hidden': 'true' }, svg('path', { d: SEV_D[level], fill: 'currentColor' })));
}
const BASIS_LABEL = { documented: 'Documented', fact: 'File fact', inferred: 'Inferred', heuristic: 'Heuristic' };
const ltype = (b) => svg('svg', { class: `ltype lt-${b}`, viewBox: '0 0 26 6', 'aria-hidden': 'true' }, svg('path', { d: 'M0 3h26' }));
const basisChip = (b) => h('span', { class: 'basis', title: R.basis[b] }, ltype(b), BASIS_LABEL[b] || b);
const AGENT_LABEL = { claude: 'Claude Code', codex: 'Codex', shared: 'Both agents' };
const agentGlyph = (a) => h('span', { class: `agent-glyph ${a}`, 'aria-hidden': 'true', text: a === 'claude' ? 'C' : a === 'codex' ? 'X' : '⇄' });
const CAT_ICON = { syntax: 'braces', schema: 'schema', permissions: 'permissions', hooks: 'zap', mcp: 'server', references: 'link', instructions: 'instructions', context: 'gauge', security: 'lock' };
const SEV_RANK = { error: 0, warning: 1, info: 2 };
const worstOf = (list) => list.slice().sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity])[0]?.severity;
const plateHead = (n, title, aside, id, ...extra) => h('div', { class: 'plate-h' }, n ? h('span', { class: 'bubble', 'aria-hidden': 'true', text: n }) : null, h('h2', { id, text: title }), ...extra, aside ? h('span', { class: 'aside', text: aside }) : null);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 1700);
}
async function copyText(text, what) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${what} copied`);
  } catch {
    toast('Clipboard is not available here');
  }
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name, class: 'sr' });
  document.body.append(a);
  a.click();
  setTimeout(() => (URL.revokeObjectURL(url), a.remove()), 0);
  toast(`Saved ${name}`);
}
function countUp(el, to) {
  if (REDUCED || !to) return (el.textContent = fmt(to));
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 700);
    el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - k, 3))));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ── Derived data ──────────────────────────────────────────────
const S = R.summary;
const F = R.findings;
const TOTAL = S.errors + S.warnings + S.infos;
const byId = new Map(F.map((f) => [f.id, f]));
const A = R.agents;
const hasConfig = R.files.length > 0;
const isDemo = !!R.options.demo;
const flatten = (nodes, d = 0) => nodes.flatMap((n) => [{ ...n, depth: d }, ...flatten(n.children || [], d + 1)]);

// ── State & routing (URL reflects state) ──────────────────────
const VIEWS = [
  ['overview', 'Overview', 'overview', 'Cover sheet', 'What each agent loads, what is broken and what to fix first.'],
  ['findings', 'Findings', 'findings', 'Redline schedule', 'Every finding with sanitized evidence, the recommended fix and how it was determined.'],
  ['instructions', 'Instructions', 'instructions', 'Load order', 'The instruction files each agent reads, in the order it reads them.'],
  ['permissions', 'Permissions', 'permissions', 'Section A–A', 'Claude Code permission rules cut by precedence: deny, then ask, then allow.'],
  ['map', 'Config map', 'map', 'Plan view', 'Files, imports, Codex chains and MCP servers drawn as one plan.'],
  ['integrations', 'Hooks & MCP', 'integrations', 'Systems', 'MCP servers per agent and hooks along the session lifecycle.'],
  ['files', 'Files', 'files', 'Sheet index', 'Every configuration file that was inspected.'],
];
const state = { view: 'overview', q: '', sev: new Set(['error', 'warning', 'info']), basis: new Set(['documented', 'fact', 'inferred', 'heuristic']), agent: 'all', cat: 'all', file: '', group: 'file', id: '' };
const ALL_SEV = ['error', 'warning', 'info'];
const ALL_BASIS = ['documented', 'fact', 'inferred', 'heuristic'];
function readHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [view, qs] = raw.split('?');
  const p = new URLSearchParams(qs || '');
  state.view = VIEWS.some((v) => v[0] === view) ? view : 'overview';
  state.q = p.get('q') ?? new URLSearchParams(location.search).get('q') ?? '';
  state.sev = new Set((p.get('sev') || ALL_SEV.join(',')).split(',').filter((x) => ALL_SEV.includes(x)));
  if (!state.sev.size) state.sev = new Set(ALL_SEV);
  state.basis = new Set((p.get('basis') || ALL_BASIS.join(',')).split(',').filter((x) => ALL_BASIS.includes(x)));
  if (!state.basis.size) state.basis = new Set(ALL_BASIS);
  state.agent = p.get('agent') || 'all';
  state.cat = p.get('cat') || 'all';
  state.file = p.get('file') || '';
  state.group = p.get('group') || 'file';
  state.id = p.get('id') || '';
}
function writeHash(push = false) {
  const p = new URLSearchParams();
  if (state.view === 'findings') {
    if (state.q) p.set('q', state.q);
    if (state.sev.size < 3) p.set('sev', [...state.sev].join(','));
    if (state.basis.size < 4) p.set('basis', [...state.basis].join(','));
    if (state.agent !== 'all') p.set('agent', state.agent);
    if (state.cat !== 'all') p.set('cat', state.cat);
    if (state.file) p.set('file', state.file);
    if (state.group !== 'file') p.set('group', state.group);
    if (state.id) p.set('id', state.id);
  }
  const url = `${location.pathname}${location.search}#/${state.view}${p.toString() ? `?${p}` : ''}`;
  history[push ? 'pushState' : 'replaceState'](null, '', url);
}
function go(view, patch = {}) {
  Object.assign(state, { view }, patch);
  writeHash(true);
  render();
  $('#main').focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' });
}
function goFindings(patch = {}) {
  go('findings', { q: '', sev: new Set(ALL_SEV), basis: new Set(ALL_BASIS), agent: 'all', cat: 'all', file: '', ...patch });
}

// ── Theme: Cyanotype (dark) and Vellum (light) ───────────────
const root = document.documentElement;
let theme = null;
try {
  theme = localStorage.getItem('aci-theme');
} catch {
  /* storage blocked */
}
const forced = new URLSearchParams(location.search).get('theme');
if (forced === 'light' || forced === 'dark') theme = forced;
if (!theme) theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
function applyTheme() {
  root.dataset.theme = theme;
  const b = $('#theme');
  b.replaceChildren(icon(theme === 'dark' ? 'sun' : 'moon'));
  b.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light (Vellum)' : 'dark (Cyanotype)'} theme`);
  b.title = theme === 'dark' ? 'Vellum (light)' : 'Cyanotype (dark)';
}
$('#theme').addEventListener('click', () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem('aci-theme', theme);
  } catch {
    /* ignore */
  }
  const swap = () => applyTheme();
  if (document.startViewTransition && !REDUCED) document.startViewTransition(swap).ready?.catch(() => {});
  else swap();
});
applyTheme();

// ── Static chrome ─────────────────────────────────────────────
const when = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(R.generatedAt));
$('#cmdk').append(icon('search'), h('span', { class: 'lbl', text: 'Find a finding, file or rule' }), h('kbd', { text: '/' }));
$('#export-md').append(icon('download'), h('span', { class: 'lbl', text: 'MD' }));
$('#export-json').append(icon('download'), h('span', { class: 'lbl', text: 'JSON' }));
$('#export-md').title = 'Download the sanitized Markdown report';
$('#export-json').title = 'Download the sanitized JSON report';
$('#export-md').setAttribute('aria-label', 'Download Markdown report');
$('#export-json').setAttribute('aria-label', 'Download JSON report');
const slug = R.project.name.replace(/[^A-Za-z0-9._-]+/g, '-') || 'project';
$('#export-json').addEventListener('click', () => download(`aci-${slug}.json`, JSON.stringify(R, null, 2), 'application/json'));
$('#export-md').addEventListener('click', () => download(`aci-${slug}.md`, MD, 'text/markdown'));

const COUNTS = { findings: TOTAL, permissions: R.permissions.length, integrations: R.hooks.length + R.mcpMatrix.length, files: R.files.length, map: R.graph.nodes.length };
const nav = $('#nav');
VIEWS.forEach(([id, label], i) => {
  nav.append(h('a', { href: `#/${id}`, 'data-view': id, onclick: (e) => (e.preventDefault(), go(id)) }, h('span', { class: 'no', 'aria-hidden': 'true', text: pad2(i + 1) }), label, COUNTS[id] !== undefined ? h('span', { class: `n${id === 'findings' && S.errors ? ' hot' : ''}`, text: fmt(COUNTS[id]) }) : null));
});

// Title block: printed at the foot of every sheet.
const tbSheet = h('span', { class: 'v' });
const tbCell = (k, v, cls) => h('div', { class: cls }, h('span', { class: 'k', text: k }), typeof v === 'string' ? h('span', { class: 'v', translate: 'no', title: v, text: v }) : v);
$('#titleblock').append(h('div', { class: 'tb' },
  h('div', { class: 'tb-brand' }, h('span', { 'aria-hidden': 'true', html: null }), h('span', null, h('span', { class: 'k', text: 'Drawn by' }), h('span', { class: 'v', text: 'AI Config Inspector' }))),
  tbCell('Project', `${R.project.name}${isDemo ? ' · demo' : ''}`),
  tbCell('Inspected', when),
  tbCell('Scope', R.options.includeUser ? 'Project + user files' : 'Project files only'),
  tbCell('Sheet', tbSheet),
  tbCell('Guarantee', 'Read-only · offline · redacted'),
));
$('#titleblock .tb-brand > span').replaceWith($('.brand svg').cloneNode(true));

// ── Overview: cover sheet ─────────────────────────────────────
function renderOverview(el) {
  if (!hasConfig) return el.append(emptyProject());
  el.append(
    h('div', { class: 'grid g-hero' }, h('div', { class: 'stack' }, verdictPlate(), fixFirstPlate()), elevationPlate()),
    h('div', { class: 'grid g-2 mt' }, areasPlate(), comparePlate()),
  );
}
function verdictPlate() {
  const lead = S.errors ? 'error' : S.warnings ? 'warning' : TOTAL ? 'info' : 'ok';
  const n = S.errors || S.warnings || S.infos;
  const headline = { error: `${S.errors === 1 ? 'error' : 'errors'} to fix before your agents behave as configured`, warning: `${S.warnings === 1 ? 'warning' : 'warnings'} worth a look; nothing is broken`, info: `${S.infos === 1 ? 'note' : 'notes'}; nothing is broken`, ok: 'All clear. No issues in the inspected configuration' }[lead];
  const detected = ['claude', 'codex'].filter((a) => A[a].detected);
  const per = detected.map((a) => `${AGENT_LABEL[a]}: ${plural(F.filter((f) => f.agent === a && f.severity === 'error').length, 'error')}`);
  const cats = Object.entries(S.byCategory).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => R.categories[c].toLowerCase());
  const summary = TOTAL ? `${per.join(' · ')}${cats.length ? ` · most findings in ${cats.join(' and ')}` : ''}.` : `${plural(S.files, 'configuration file')} inspected for ${detected.map((a) => AGENT_LABEL[a]).join(' and ') || 'your agents'}.`;
  const num = h('div', { class: `big-num ${lead}` });
  if (lead === 'ok') num.append(icon('check'));
  else {
    num.textContent = '0';
    requestAnimationFrame(() => countUp(num, n));
  }
  return h('section', { class: 'plate verdict', 'aria-label': 'Verdict' },
    isDemo ? h('div', { class: 'stamp', 'aria-label': 'Demo report with synthetic data' }, 'Demo', h('small', { text: 'synthetic data' })) : null,
    h('div', { class: 'eyebrow' }, h('span', { text: 'Plan check' }), h('span', { 'aria-hidden': 'true', text: '·' }), h('span', { translate: 'no', text: R.project.name })),
    h('div', { class: 'head' }, num),
    h('h2', { text: headline }),
    h('p', { class: 'sum', text: summary }),
    h('div', { class: 'triplet' }, ...ALL_SEV.map((s) => {
      const c = s === 'error' ? S.errors : s === 'warning' ? S.warnings : S.infos;
      const nEl = h('span', { class: 'n', text: '0' });
      requestAnimationFrame(() => countUp(nEl, c));
      return h('button', { class: `stat ${s}${c ? '' : ' zero'}`, type: 'button', onclick: () => goFindings({ sev: new Set([s]) }), 'aria-label': `Show ${plural(c, SEV_LABEL[s].toLowerCase())}` }, nEl, h('span', { class: 'l' }, sev(s, false), s === 'info' ? 'Info' : `${SEV_LABEL[s]}s`));
    })),
    TOTAL ? h('div', { class: 'basis-legend' },
      h('h3', { class: 'label', text: 'How each finding was determined' }),
      ...ALL_BASIS.map((b) => h('span', { class: 'basis', title: R.basis[b] }, ltype(b), h('b', { text: fmt(S.byBasis[b]) }), BASIS_LABEL[b]))) : null,
  );
}
function fixFirstPlate() {
  const top = F.filter((f) => f.severity === 'error').concat(F.filter((f) => f.severity === 'warning')).slice(0, 5);
  return h('section', { class: 'plate fixfirst', 'aria-labelledby': 'fixfirst-h' },
    plateHead('1', 'Fix first', top.length ? 'Highest severity, in file order' : '', 'fixfirst-h'),
    top.length
      ? h('ol', null, ...top.map((f) => h('li', null, h('button', { type: 'button', onclick: () => goFindings({ id: f.id }) }, sev(f.severity), h('span', { style: { 'min-width': '0' } }, h('div', { class: 't', text: f.title }), h('div', { class: 's', text: f.message })), h('span', { class: 'loc', translate: 'no', text: f.file ? `${f.file.split('/').pop()}${f.line ? `:${f.line}` : ''}` : '' })))))
      : h('div', { class: 'empty' }, icon('check', 'glyph'), h('b', { text: 'Nothing urgent' }), 'No errors or warnings. Notes are listed under Findings.'),
  );
}

// The elevation: each agent drawn as a building. Above ground is what is loaded into
// context (floor height ∝ size); below ground is the machinery (settings, permissions,
// hooks, MCP) that shapes behaviour without costing tokens. Bridges are cross-agent findings.
const SIZED = new Set(['loaded', 'conditional', 'on-demand', 'truncated']);
const GHOST_NOTE = { 'not-inspected': 'not inspected', missing: 'missing', 'not-loaded': 'not loaded', external: 'outside project' };
function floorFindings(agent, file) {
  return F.filter((f) => f.file === file && f.agent === agent);
}
function marks(list) {
  if (!list.length) return null;
  return h('span', { class: 'marks', 'aria-hidden': 'true' }, sev(worstOf(list), false), String(list.length));
}
function elevationPlate() {
  const plate = h('section', { class: 'plate', 'aria-labelledby': 'elev-h' }, plateHead('2', 'Elevation · what each agent loads', 'Floor height ∝ size · minimum one storey', 'elev-h'));
  const wrap = h('div', { class: 'elev-wrap' });
  plate.append(wrap);
  const stacked = STACKED.matches;
  const MIN = 22;
  const GHOST = 18;
  const BASE = 30;
  const H = stacked ? 220 : 290;

  // Claude Code tower
  const cFloors = flatten(A.claude.hierarchy).map((n) => ({ ...n, agent: 'claude' }));
  // Codex: a podium (global + root AGENTS.md) with one column per subdirectory chain.
  const chainFiles = new Set(A.codex.chains.flatMap((c) => c.files.map((x) => x.file)));
  const isRoot = (f) => !f.includes('/') || f.startsWith('~');
  const xPodium = flatten(A.codex.hierarchy).filter((n) => isRoot(n.file) || !chainFiles.has(n.file)).filter((n) => isRoot(n.file) || n.status === 'not-inspected').map((n) => ({ ...n, agent: 'codex' }));
  const xChains = A.codex.chains.slice(0, 4).map((c) => ({
    dir: c.dir,
    bytes: c.bytes,
    floors: c.files.filter((x) => !isRoot(x.file)).map((x) => {
      const node = flatten(A.codex.hierarchy).find((n) => n.file === x.file);
      return { ...(node || {}), file: x.file, bytes: x.bytes, status: x.status, agent: 'codex', tokens: node?.tokens ?? Math.round(x.bytes / 4) };
    }),
  }));
  const bytesOf = (list) => list.filter((n) => SIZED.has(n.status)).reduce((s, n) => s + (n.bytes || 0), 0);
  const maxB = Math.max(bytesOf(cFloors), bytesOf(xPodium) + Math.max(0, ...xChains.map((c) => bytesOf(c.floors))), A.codex.detected ? A.codex.maxBytes * 1.12 : 0, 1);
  const k = H / maxB;
  const fh = (n) => (SIZED.has(n.status) ? Math.max(MIN, (n.bytes || 0) * k) : GHOST);
  const stackH = (list) => list.reduce((s, n) => s + fh(n), 0);
  const xH = stackH(xPodium) + Math.max(0, ...xChains.map((c) => stackH(c.floors)));
  const cH = stackH(cFloors);
  const aboveH = Math.max(cH, xH, A.codex.detected ? A.codex.maxBytes * k + 24 : 0) + 22;

  const floorEls = new Map();
  let order = 0;
  const floorBtn = (n, bottom, height, extraCls = '') => {
    const list = floorFindings(n.agent, n.file);
    const sized = SIZED.has(n.status);
    const ghost = !sized;
    const cls = ['floor', extraCls, ghost ? (n.status === 'missing' ? 'missing' : n.status === 'not-loaded' ? 'excluded' : 'ghost') : '', ['conditional', 'on-demand'].includes(n.status) ? 'soft' : '', n.depth ? `depth-${Math.min(4, n.depth)}` : '', height >= 44 ? 'tall' : ''].filter(Boolean).join(' ');
    const size = n.agent === 'codex' ? kib(n.bytes) : `≈${fmt(n.tokens)} tok`;
    const label = n.kind === 'import' ? `@${n.file}` : n.file;
    const shown = extraCls === 'in-chain' ? n.file.split('/').pop() : label;
    const b = h('button', {
      class: cls, type: 'button', translate: 'no',
      style: { bottom: `${bottom}px`, height: `${height}px`, '--k': order++ },
      'aria-label': `${AGENT_LABEL[n.agent]}: ${label}, ${GHOST_NOTE[n.status] || n.status}${sized ? `, ${size}` : ''}${list.length ? `, ${plural(list.length, 'finding')}` : ''}`,
      title: `${label}${n.note ? ` · ${n.note}` : ''}`,
      onclick: () => (list.length || F.some((f) => f.file === n.file) ? goFindings({ file: n.file }) : go('instructions')),
    }, h('span', { class: 'fn', text: shown }), h('span', { class: 'fs', text: sized ? size : GHOST_NOTE[n.status] || n.status }), marks(list));
    floorEls.set(`${n.agent}|${n.file}`, b);
    return b;
  };
  const stackInto = (box, list, base = 0) => {
    let y = base;
    for (const n of list) {
      const hgt = fh(n);
      box.append(floorBtn(n, y, hgt));
      y += hgt;
    }
    return y;
  };
  const basementFloors = (agent) =>
    R.files.filter((f) => f.agent === agent && /settings|mcp-json|codex-config/.test(f.kind)).map((f) => {
      let facts = '';
      if (/settings/.test(f.kind)) {
        const perms = R.permissions.filter((p) => p.source === f.path).length;
        const hooks = R.hooks.filter((x) => x.source === f.path).length;
        const mode = A.claude.modes.find((m) => m.source === f.path)?.defaultMode;
        facts = [perms ? plural(perms, 'rule') : '', hooks ? plural(hooks, 'hook') : '', mode ? `mode ${mode}` : ''].filter(Boolean).join(' · ') || 'settings';
      } else if (f.kind === 'mcp-json') facts = plural(R.mcp.filter((m) => m.source === f.path).length, 'server');
      else {
        const c = A.codex.config.find((x) => x.source === f.path);
        facts = c ? `${c.approval_policy ?? 'default'} · ${c.sandbox_mode ?? 'default'}` : 'config';
      }
      return { file: f.path, kind: f.kind, status: 'loaded', agent, facts };
    });
  const below = { claude: basementFloors('claude'), codex: basementFloors('codex') };
  const belowH = Math.max(1, below.claude.length, below.codex.length) * BASE + 6;
  const basement = (agent) => {
    const box = h('div', { class: 'below', style: { height: `${stacked ? Math.max(1, below[agent].length) * BASE + 6 : belowH}px` } });
    below[agent].forEach((n, i) => {
      const list = floorFindings(agent, n.file);
      const b = h('button', { class: 'floor', type: 'button', translate: 'no', style: { top: `${i * BASE}px`, height: `${BASE}px`, '--k': order++ }, 'aria-label': `${AGENT_LABEL[agent]}: ${n.file}, ${n.facts}${list.length ? `, ${plural(list.length, 'finding')}` : ''}`, onclick: () => goFindings({ file: n.file }) },
        h('span', { class: 'fn', text: n.file }), h('span', { class: 'fs hide-sm', text: n.facts }), marks(list));
      floorEls.set(`${agent}|${n.file}`, b);
      box.append(b);
    });
    if (!below[agent].length) box.append(h('span', { class: 'ground-l down', style: { top: '8px', left: '0' }, text: 'No settings files' }));
    return box;
  };

  const tower = (agent) => {
    const t = h('div', { class: `tower ${agent}` });
    const detected = A[agent].detected;
    const name = h('div', { class: 'tower-name' }, agentGlyph(agent), AGENT_LABEL[agent],
      h('span', { class: 'faint', text: agent === 'claude' ? `≈${fmt(A.claude.tokens)} tok at start` : detected ? `${kib(A.codex.bytes)} of ${kib(A.codex.maxBytes)}` : '' }));
    const myH = stacked ? (agent === 'claude' ? cH : xH) + 26 : aboveH;
    const above = h('div', { class: 'above', style: { height: `${myH}px` } });
    if (!detected) above.append(h('div', { class: 'floor ghost', style: { bottom: '0', height: `${Math.min(80, myH)}px` } }, h('span', { class: 'fn', text: 'Not configured' })));
    else if (agent === 'claude') {
      const top = stackInto(above, cFloors);
      if (!stacked && A.claude.tokens) above.append(h('div', { class: 'dimline', style: { bottom: '0', height: `${top}px` } }, h('span', { text: `≈${fmt(A.claude.tokens)} tok` })));
    } else {
      const podTop = stackInto(above, xPodium);
      const podBytes = bytesOf(xPodium);
      // Height (px from ground) where the chain reaches project_doc_max_bytes: inside the
      // podium if the root chain already exceeds it, otherwise above the podium.
      let limY = podTop + (A.codex.maxBytes - podBytes) * k;
      let acc = 0;
      let yy = 0;
      for (const n of xPodium) {
        const hgt = fh(n);
        if (SIZED.has(n.status) && acc + n.bytes >= A.codex.maxBytes) {
          limY = yy + ((A.codex.maxBytes - acc) / Math.max(1, n.bytes)) * hgt;
          break;
        }
        if (SIZED.has(n.status)) acc += n.bytes;
        yy += hgt;
      }
      let colTop = podTop;
      if (xChains.length) {
        const cols = h('div', { class: 'chains', style: { bottom: `${podTop}px`, top: '0', 'grid-template-columns': `repeat(${xChains.length}, minmax(0, 1fr))` } });
        for (const c of xChains) {
          const col = h('div', { class: 'chain-col' });
          let y = 0;
          for (const n of c.floors) {
            const hgt = fh(n);
            col.append(floorBtn(n, y, hgt, 'in-chain'));
            y += hgt;
          }
          colTop = Math.max(colTop, podTop + y);
          col.append(h('div', { class: 'chain-tag', style: { bottom: `${Math.max(y + 2, limY - podTop + 18)}px` }, title: `When Codex runs in ${c.dir}/`, text: `${c.dir}/` }));
          cols.append(col);
        }
        above.append(cols);
      }
      // Hatch every storey (or the part of it) that lies above the limit line.
      for (const b of above.querySelectorAll('.floor')) {
        const base = b.closest('.chains') ? podTop : 0;
        const fb = base + parseFloat(b.style.bottom);
        const ft = fb + parseFloat(b.style.height);
        if (ft > limY + 0.5 && !b.classList.contains('ghost')) b.append(h('span', { class: 'over', 'aria-hidden': 'true', style: { height: `${Math.min(ft - fb, ft - limY)}px` } }));
      }
      above.append(h('div', { class: 'limit', style: { bottom: `${Math.min(limY, myH - 4)}px` } }, h('span', { title: 'project_doc_max_bytes', text: `max ${kib(A.codex.maxBytes)}` })));
    }
    const ground = h('div', { class: 'ground', 'aria-hidden': 'true' }, agent === 'claude' && !stacked ? h('span', { class: 'datum', text: '±0' }) : null);
    t.append(name, above, ground, basement(agent));
    return t;
  };

  const elev = h('figure', { class: `elev${REDUCED ? '' : ' build'}`, style: { margin: '0' } });
  const gapCol = h('div', { class: 'gapcol', 'aria-hidden': 'true' }, h('div', { style: { height: '30px' } }), h('div', { style: { height: `${aboveH}px` } }), h('div', { class: 'ground' }));
  elev.append(h('div', { class: 'elev-row' }, tower('claude'), gapCol, tower('codex')));
  elev.append(h('figcaption', { class: 'sr', text: `Elevation drawing. Claude Code loads about ${fmt(A.claude.tokens)} tokens of instructions; Codex loads ${kib(A.codex.bytes)} of its ${kib(A.codex.maxBytes)} AGENTS budget.` }));

  // Cross-agent bridges, grouped by the pair of files they connect.
  const shared = F.filter((f) => f.agent === 'shared');
  const pairs = new Map();
  for (const f of shared) {
    const files = [f.file, ...f.related.map((r) => r.file)].filter(Boolean);
    const cEnd = [...files].reverse().find((x) => floorEls.has(`claude|${x}`));
    const xEnd = files.find((x) => floorEls.has(`codex|${x}`));
    if (!cEnd || !xEnd) continue;
    const key = `${cEnd}|${xEnd}`;
    if (!pairs.has(key)) pairs.set(key, { c: cEnd, x: xEnd, list: [] });
    pairs.get(key).list.push(f);
  }
  const bridges = [...pairs.values()];
  const bsvg = svg('svg', { class: 'bridges', 'aria-hidden': 'true' });
  const tags = bridges.map((b, i) => {
    const w = worstOf(b.list);
    const tag = h('button', { class: 'bridge-tag', type: 'button', 'aria-label': `Cross-agent link Δ${i + 1}: ${b.c} and ${b.x}, ${plural(b.list.length, 'finding')}`, onclick: () => goFindings({ agent: 'shared', file: b.x }) }, `Δ${i + 1}`, sev(w, false), String(b.list.length));
    const hi = (on) => {
      tag.classList.toggle('lit', on);
      floorEls.get(`claude|${b.c}`)?.classList.toggle('lit', on);
      floorEls.get(`codex|${b.x}`)?.classList.toggle('lit', on);
      bsvg.querySelectorAll(`[data-b="${i}"]`).forEach((p) => p.classList.toggle('lit', on));
    };
    tag.addEventListener('mouseenter', () => hi(true));
    tag.addEventListener('mouseleave', () => hi(false));
    tag.addEventListener('focus', () => hi(true));
    tag.addEventListener('blur', () => hi(false));
    b.tag = tag;
    b.w = w;
    return tag;
  });
  elev.append(bsvg, ...tags);
  const boxOf = (el) => {
    let x = 0;
    let y = 0;
    for (let e = el; e && e !== elev; e = e.offsetParent) (x += e.offsetLeft), (y += e.offsetTop);
    return { left: x, top: y, right: x + el.offsetWidth, height: el.offsetHeight };
  };
  const draw = () => {
    if (STACKED.matches || !elev.isConnected) return;
    bsvg.replaceChildren();
    bridges.forEach((b, i) => {
      const ce = boxOf(floorEls.get(`claude|${b.c}`));
      const xe = boxOf(floorEls.get(`codex|${b.x}`));
      const x1 = ce.right;
      const y1 = ce.top + Math.min(ce.height / 2, 11);
      const x2 = xe.left;
      const y2 = xe.top + Math.min(xe.height / 2, 11);
      const mx = x1 + (x2 - x1) * (bridges.length > 1 ? 0.3 + (0.4 * i) / (bridges.length - 1) : 0.5);
      const d = roundPath([[x1, y1], [mx, y1], [mx, y2], [x2, y2]], 6);
      bsvg.append(svg('path', { d, class: `bridge ${b.w}`, 'data-b': i }), svg('circle', { cx: x1, cy: y1, r: 3, class: `bridge-end ${b.w}` }), svg('circle', { cx: x2, cy: y2, r: 3, class: `bridge-end ${b.w}` }));
      b.tag.style.left = `${mx}px`;
      b.tag.style.top = `${(y1 + y2) / 2}px`;
    });
  };
  wrap.append(elev);
  if (bridges.length)
    wrap.append(h('ul', { class: 'links', 'aria-label': 'Cross-agent links' }, ...bridges.map((b, i) => h('li', null, h('button', { type: 'button', onclick: () => goFindings({ agent: 'shared', file: b.x }) },
      h('span', { class: 'd', text: `Δ${i + 1}` }),
      h('span', null, h('span', { class: 'p', translate: 'no', text: b.c === b.x ? b.c : `${b.c} ⇄ ${b.x}` }), h('div', { class: 'w', text: [...new Set(b.list.map((f) => f.title))].join(' · ') })),
      h('span', { class: 'marks' }, sev(b.w), String(b.list.length)))))));
  wrap.append(h('div', { class: 'elev-legend', 'aria-hidden': 'true' },
    h('span', null, h('b', { text: '▲' }), 'above ground: loaded into context'), h('span', null, h('b', { text: '▼' }), 'below ground: settings & machinery, no tokens'), h('span', { class: 'br' }),
    h('span', null, h('i'), 'loaded'), h('span', null, h('i', { class: 'soft' }), 'conditional / on demand'), h('span', null, h('i', { class: 'ghost' }), 'not inspected / not loaded'), h('span', null, h('i', { class: 'missing' }), 'missing'), A.codex.detected ? h('span', null, h('i', { class: 'over' }), 'beyond Codex limit') : null));
  requestAnimationFrame(draw);
  if (bridges.length && 'ResizeObserver' in window) {
    const ro = new ResizeObserver(() => draw());
    ro.observe(elev);
    elevationPlate.ro?.disconnect();
    elevationPlate.ro = ro;
  }
  return plate;
}
// Orthogonal polyline with rounded corners.
function roundPath(pts, r) {
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    const r1 = Math.min(r, Math.hypot(x - px, y - py) / 2, Math.hypot(nx - x, ny - y) / 2);
    if (r1 < 0.5) {
      d += `L${x.toFixed(1)} ${y.toFixed(1)}`;
      continue;
    }
    const ax = x - Math.sign(x - px) * r1;
    const ay = y - Math.sign(y - py) * r1;
    const bx = x + Math.sign(nx - x) * r1;
    const by = y + Math.sign(ny - y) * r1;
    d += `L${ax.toFixed(1)} ${ay.toFixed(1)}Q${x.toFixed(1)} ${y.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  return `${d}L${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
}
function areasPlate() {
  const rows = Object.keys(R.categories).map((c) => {
    const items = F.filter((f) => f.category === c).sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity]);
    const max = 30;
    const ticks = items.slice(0, max).map((f, i) => {
      const s = sev(f.severity, false);
      s.style.setProperty('--i', i);
      return s;
    });
    if (items.length > max) ticks.push(h('span', { class: 'more', text: `+${items.length - max}` }));
    if (!items.length) ticks.push(h('span', { class: 'none' }));
    return h('button', { class: 'area', type: 'button', disabled: items.length ? null : true, onclick: () => goFindings({ cat: c }), 'aria-label': `${R.categories[c]}: ${plural(items.length, 'finding')}` },
      icon(CAT_ICON[c]), h('span', { class: 'nm', text: R.categories[c] }), h('span', { class: 'ticks', 'aria-hidden': 'true' }, ticks), h('span', { class: 'count', text: fmt(items.length) }));
  });
  return h('section', { class: 'plate', 'aria-labelledby': 'areas-h' }, plateHead('3', 'Findings by area', 'One mark per finding · ◆ error ▲ warning ● info', 'areas-h'), h('div', { class: 'areas' }, rows));
}
function comparePlate() {
  const perm = R.permissions;
  const cnt = (l) => perm.filter((p) => p.list === l).length;
  const cfg = A.codex.config.find((c) => c.source === '.codex/config.toml') || A.codex.config[0];
  const has = (id) => F.some((f) => f.ruleId === id);
  const mcpC = R.mcpMatrix.filter((m) => m.claude).map((m) => m.name);
  const mcpX = R.mcpMatrix.filter((m) => m.codex).map((m) => m.name);
  const drifted = R.mcpMatrix.filter((m) => m.drift).map((m) => m.name);
  const conflicts = F.filter((f) => f.ruleId === 'conflicting-instructions' && f.agent === 'shared');
  const agentFindings = (a) => {
    const fs = F.filter((f) => f.agent === a);
    return `${fs.filter((f) => f.severity === 'error').length} errors · ${fs.filter((f) => f.severity === 'warning').length} warnings`;
  };
  const claudeProject = A.claude.hierarchy.find((n) => n.status === 'loaded' && n.scope === 'project' && n.kind !== 'claude-rule');
  const rows = [
    ['Instructions at start', [`≈${fmt(A.claude.tokens)} tokens`, plural(A.claude.files.length, 'file')], [`≈${fmt(A.codex.tokens)} tokens`, `${kib(A.codex.bytes)} of ${kib(A.codex.maxBytes)}`], false],
    ['Project instructions', [claudeProject ? claudeProject.file : '—', has('agents-md-not-read-by-claude') ? 'AGENTS.md is not read' : ''], [A.codex.files.find((f) => !f.startsWith('~')) || '—', A.codex.files.length > 1 ? `+${A.codex.files.length - 1} in chain` : ''], has('agents-md-not-read-by-claude')],
    ['Instruction conflicts', [conflicts.length ? plural(conflicts.length, 'conflict') : 'None detected', ''], [conflicts.length ? conflicts.map((c) => c.message.match(/\(([^)]+)\)\.?$/)?.[1] || 'guidance').join(', ') : 'None detected', ''], conflicts.length > 0],
    ['Approvals', [A.claude.modes.length ? A.claude.modes.map((m) => m.defaultMode).join(', ') : 'default (asks)', `${cnt('allow')} allow · ${cnt('ask')} ask · ${cnt('deny')} deny`], [cfg?.approval_policy ?? 'default', cfg?.sandbox_mode ? `sandbox: ${cfg.sandbox_mode}` : 'sandbox: default'], false],
    ['MCP servers', [mcpC.length ? mcpC.join(', ') : 'None', plural(mcpC.length, 'server')], [mcpX.length ? mcpX.join(', ') : 'None', drifted.length ? `differs: ${drifted.join(', ')}` : plural(mcpX.length, 'server')], drifted.length > 0],
    ['Hooks', [R.hooks.length ? plural(R.hooks.length, 'handler') : 'None', R.hooks.length ? `${new Set(R.hooks.map((x) => x.event)).size} events` : ''], ['Not inspected', 'Codex hooks are out of scope'], false],
    ['Findings', [agentFindings('claude'), ''], [agentFindings('codex'), F.filter((f) => f.agent === 'shared').length ? `${F.filter((f) => f.agent === 'shared').length} affect both` : ''], false],
  ];
  const cell = ([v, d], on) => h('td', null, on ? h('div', { class: 'v', translate: 'no', text: v }) : h('div', { class: 'v faint', text: 'Not configured' }), on && d ? h('div', { class: 'd', text: d }) : null);
  const t = h('table', { class: 'compare' },
    h('caption', { class: 'sr', text: 'Claude Code and Codex side by side' }),
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, h('span', { class: 'sr', text: 'Aspect' })), h('th', { scope: 'col' }, h('span', { class: 'agent' }, agentGlyph('claude'), 'Claude Code')), h('th', { scope: 'col', class: 'delta' }, h('span', { 'aria-hidden': 'true', text: 'Δ' }), h('span', { class: 'sr', text: 'Drift' })), h('th', { scope: 'col' }, h('span', { class: 'agent' }, agentGlyph('codex'), 'Codex')))),
    h('tbody', null, ...rows.map(([k, c, x, drift]) => h('tr', { class: drift ? 'drift' : null }, h('th', { scope: 'row', text: k }), cell(c, A.claude.detected), h('td', { class: 'delta' }, drift ? h('span', { 'aria-label': 'differs', text: 'Δ' }) : h('span', { class: 'faint', 'aria-hidden': 'true', text: '·' })), cell(x, A.codex.detected)))),
  );
  const driftCount = rows.filter((r) => r[3]).length;
  return h('section', { class: 'plate', 'aria-labelledby': 'cmp-h' },
    plateHead('4', 'Claude Code ⇄ Codex', driftCount ? `${plural(driftCount, 'area')} drifting apart` : 'No drift detected', 'cmp-h',
      driftCount ? h('button', { class: 'btn sm', type: 'button', onclick: () => goFindings({ agent: 'shared' }) }, 'Cross-agent findings') : null),
    h('div', { class: 'scroll-x' }, t));
}
function emptyProject() {
  return h('section', { class: 'plate' }, h('div', { class: 'empty' },
    icon('search', 'glyph'),
    h('b', { text: 'No Claude Code or Codex configuration found' }),
    h('p', { style: { 'max-width': '56ch', margin: '6px auto 14px' }, text: 'The inspector looked for CLAUDE.md, CLAUDE.local.md, .claude/settings.json, .claude/rules, .mcp.json, AGENTS.md and .codex/config.toml in this directory.' }),
    h('p', { class: 'faint', style: { margin: 0 } }, 'Want to see a full report first? Run ', h('code', { translate: 'no', text: 'npx ai-config-inspector demo' }), '.'),
  ));
}

// ── Findings: redline schedule ────────────────────────────────
function matches(f) {
  if (!state.sev.has(f.severity) || !state.basis.has(f.basis)) return false;
  if (state.cat !== 'all' && f.category !== state.cat) return false;
  if (state.agent !== 'all' && f.agent !== state.agent) return false;
  if (state.file && f.file !== state.file && !f.related.some((r) => r.file === state.file)) return false;
  if (state.q) {
    const hay = `${f.title} ${f.message} ${f.file} ${f.ruleId} ${f.suggestion || ''} ${f.category}`.toLowerCase();
    if (!state.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}
function relatedOf(f) {
  const out = [];
  const seen = new Set([f.id]);
  const add = (x, why) => {
    if (x && !seen.has(x.id)) (seen.add(x.id), out.push({ f: x, why }));
  };
  for (const r of f.related) F.filter((x) => x.file === r.file && (!r.line || x.line === r.line)).forEach((x) => add(x, 'Referenced location'));
  F.filter((x) => x.ruleId === f.ruleId).forEach((x) => add(x, 'Same rule'));
  F.filter((x) => f.file && x.file === f.file && Math.abs((x.line || 0) - (f.line || 0)) <= 3).forEach((x) => add(x, 'Nearby lines'));
  return out.slice(0, 6);
}
function findingMarkdown(f) {
  return [`**${SEV_LABEL[f.severity]} · ${f.title}** (${BASIS_LABEL[f.basis]}, \`${f.ruleId}\`)`, `\`${f.file || 'project'}${f.line ? `:${f.line}` : ''}\` — ${f.message}`, f.suggestion ? `Fix: ${f.suggestion}` : '', f.docs ? `Docs: ${f.docs}` : ''].filter(Boolean).join('\n');
}
let findingsEls = null;
function renderFindings(el) {
  if (!TOTAL) {
    return el.append(h('section', { class: 'plate' }, h('div', { class: 'empty' }, icon('check', 'glyph'), h('b', { text: hasConfig ? 'No findings' : 'Nothing to inspect yet' }), hasConfig ? 'The inspected configuration has no errors, warnings or notes.' : 'No agent configuration was found in this directory.')));
  }
  const toggles = (set, keys, label, render) =>
    h('div', { class: 'seg', role: 'group', 'aria-label': label }, ...keys.map((k) => {
      const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(set.has(k)) }, ...render(k));
      b.addEventListener('click', () => {
        if (set.has(k) && set.size === 1) return;
        set.has(k) ? set.delete(k) : set.add(k);
        b.setAttribute('aria-pressed', String(set.has(k)));
        state.id = '';
        updateFindings();
      });
      return b;
    }));
  const search = h('input', { type: 'search', name: 'q', placeholder: 'Filter findings…', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Filter findings', value: state.q });
  search.addEventListener('input', () => ((state.q = search.value), (state.id = ''), updateFindings()));
  const sel = (name, value, opts, onchange) => {
    const s = h('select', { 'aria-label': name, name }, ...opts.map(([v, l]) => h('option', { value: v, text: l })));
    s.value = value;
    s.addEventListener('change', () => (onchange(s.value), updateFindings()));
    return s;
  };
  const fileChip = h('span');
  const filters = h('div', { class: 'filters' },
    h('label', { class: 'search' }, icon('search'), search),
    toggles(state.sev, ALL_SEV, 'Severity', (k) => [sev(k, false), k === 'info' ? 'Info' : `${SEV_LABEL[k]}s`, h('span', { class: 'n', text: fmt(k === 'error' ? S.errors : k === 'warning' ? S.warnings : S.infos) })]),
    toggles(state.basis, ALL_BASIS, 'Basis', (k) => [ltype(k), BASIS_LABEL[k], h('span', { class: 'n', text: fmt(S.byBasis[k]) })]),
    sel('Agent', state.agent, [['all', 'All agents'], ['claude', 'Claude Code'], ['codex', 'Codex'], ['shared', 'Both agents']], (v) => (state.agent = v)),
    sel('Category', state.cat, [['all', 'All areas'], ...Object.entries(R.categories).filter(([k]) => S.byCategory[k]).map(([k, l]) => [k, `${l} (${S.byCategory[k]})`])], (v) => (state.cat = v)),
    sel('Group by', state.group, [['file', 'Group by file'], ['category', 'Group by area'], ['severity', 'Group by severity']], (v) => (state.group = v)),
    fileChip,
  );
  const count = h('div', { class: 'fcount' });
  const list = h('div', { class: 'plate flist', id: 'flist', role: 'region', 'aria-label': 'Findings list', tabindex: '-1' });
  const detail = h('aside', { class: 'plate detail', id: 'detail', 'aria-label': 'Finding detail', 'aria-live': 'polite' });
  el.append(filters, h('div', { class: 'split' }, h('div', null, count, list), detail));
  findingsEls = { list, detail, count, fileChip };
  updateFindings(true);
}
function updateFindings(initial = false) {
  const { list, count, fileChip } = findingsEls;
  fileChip.replaceChildren(state.file ? h('button', { class: 'btn sm', type: 'button', onclick: () => ((state.file = ''), updateFindings()), 'aria-label': `Remove file filter ${state.file}` }, h('span', { class: 'mono', text: state.file }), icon('x')) : '');
  const shown = F.filter(matches);
  count.replaceChildren(h('span', { text: `${fmt(shown.length)} of ${fmt(TOTAL)} findings` }), h('span', { class: 'hide-sm' }, h('kbd', { text: 'j' }), ' ', h('kbd', { text: 'k' }), ' to move · ', h('kbd', { text: '/' }), ' to find'));
  list.replaceChildren();
  if (!shown.length) list.append(h('div', { class: 'empty' }, h('b', { text: 'No findings match' }), 'Clear the filter or enable more severities.'));
  const key = (f) => (state.group === 'category' ? R.categories[f.category] : state.group === 'severity' ? `${SEV_LABEL[f.severity]}s` : f.file || '(project)');
  const groups = new Map();
  for (const f of shown) (groups.get(key(f)) || groups.set(key(f), []).get(key(f))).push(f);
  for (const [k, items] of groups) {
    list.append(h('div', { class: 'fgroup' }, h('span', { class: state.group === 'file' ? 'mono' : null, translate: state.group === 'file' ? 'no' : null, text: k }), h('span', { text: plural(items.length, 'mark') })));
    for (const f of items)
      list.append(h('button', { class: 'frow', type: 'button', id: `row-${f.id}`, 'aria-current': String(f.id === state.id), onclick: () => select(f.id, true) },
        h('span', { class: 'id', 'aria-hidden': 'true', text: f.id }),
        sev(f.severity),
        h('span', { style: { 'min-width': '0' } }, h('div', { class: 't', text: f.title }), h('div', { class: 'm', text: f.message })),
        h('span', { class: 'r' }, f.file ? h('span', { class: 'loc', translate: 'no', text: `${state.group === 'file' ? '' : `${f.file.split('/').pop()}`}${f.line ? `:${f.line}` : ''}` }) : null, h('span', { class: 'basis', title: BASIS_LABEL[f.basis] }, ltype(f.basis)))));
  }
  if (!shown.some((f) => f.id === state.id)) state.id = shown[0]?.id || '';
  renderDetail(byId.get(state.id));
  for (const r of list.querySelectorAll('.frow')) r.setAttribute('aria-current', String(r.id === `row-${state.id}`));
  if (!initial) writeHash();
  else if (state.id) {
    // Scroll the list itself, not the page, so a deep link keeps the sheet header in view.
    const row = $(`#row-${state.id}`);
    if (row && list.scrollHeight > list.clientHeight) list.scrollTop = row.offsetTop - list.clientHeight / 2;
  }
}
function select(id, user) {
  state.id = id;
  for (const r of findingsEls.list.querySelectorAll('.frow')) r.setAttribute('aria-current', String(r.id === `row-${id}`));
  renderDetail(byId.get(id));
  writeHash();
  if (user && NARROW.matches) {
    findingsEls.detail.classList.add('open');
    findingsEls.detail.querySelector('.back')?.focus();
  }
}
function renderDetail(f) {
  const d = findingsEls.detail;
  d.replaceChildren();
  if (!f) return d.append(h('div', { class: 'empty' }, h('b', { text: 'Select a finding' }), 'Its evidence, explanation and fix appear here.'));
  const inner = h('div', { class: 'detail-in' });
  let no = 0;
  const sec = (title, body, cls) => h('section', { class: `sec${cls ? ` ${cls}` : ''}` }, h('span', { class: 'no', 'aria-hidden': 'true', text: pad2(++no) }), h('div', null, h('h3', { text: title }), body));
  inner.append(
    h('div', { class: 'top' },
      h('button', { class: 'btn sm back', type: 'button', onclick: () => d.classList.remove('open') }, icon('back'), 'All findings'),
      h('span', { class: 'fid', translate: 'no', text: f.id }),
      h('span', { class: 'tag' }, sev(f.severity, false), SEV_LABEL[f.severity]), h('span', { class: 'tag', text: R.categories[f.category] }), h('span', { class: 'tag' }, agentGlyph(f.agent), AGENT_LABEL[f.agent] || f.agent)),
    h('h2', { text: f.title }),
  );
  const spec = h('div', { class: 'spec' });
  spec.append(sec('Observation', h('p', { text: f.message })));
  if (f.evidence.length) {
    const pre = h('pre', null, ...f.evidence.map((l) => h('span', { class: `ln${l.hl ? ' hl' : ''}` }, h('span', { class: 'g', 'aria-hidden': 'true' }, l.hl ? sev(f.severity, false) : null), h('span', { class: 'n', text: l.n }), h('span', { class: 'c', text: l.text || ' ' }))));
    spec.append(sec('Evidence', h('div', { class: 'ev' }, h('div', { class: 'ev-h' }, h('span', { translate: 'no', text: `${f.file}${f.line ? `:${f.line}` : ''}` }), h('span', { text: 'sanitized' })), pre)));
  } else if (f.file) spec.append(sec('Location', h('p', { class: 'loc', translate: 'no', text: `${f.file}${f.line ? `:${f.line}` : ''}` })));
  if (f.suggestion) spec.append(sec('Next action', h('div', { class: 'fixbox', text: f.suggestion }), 'fix'));
  spec.append(sec('Why it matters', h('p', { text: f.why })));
  spec.append(sec('Certainty', h('div', null, h('div', { class: 'certainty' }, basisChip(f.basis), h('span', { class: 'faint', text: f.confidence === 'verified' ? 'verified rule' : 'heuristic rule' })), h('p', { class: 'muted', style: { 'margin-top': '4px' }, text: R.basis[f.basis] }))));
  const rel = relatedOf(f);
  if (rel.length)
    spec.append(sec('Related', h('div', { class: 'rel' }, ...rel.map(({ f: x, why }) => h('button', { type: 'button', onclick: () => { if (!F.filter(matches).some((y) => y.id === x.id)) Object.assign(state, { q: '', sev: new Set(ALL_SEV), basis: new Set(ALL_BASIS), agent: 'all', cat: 'all', file: '' }); state.id = x.id; render(); $(`#row-${x.id}`)?.scrollIntoView({ block: 'nearest' }); } }, sev(x.severity), h('span', { style: { 'min-width': '0' } }, h('div', { text: x.title }), h('div', { class: 'why', text: `${x.id} · ${why} · ${x.file || ''}${x.line ? `:${x.line}` : ''}` })), icon('chev'))))));
  inner.append(spec,
    h('div', { class: 'dfoot' },
      h('span', { class: 'tag mono', translate: 'no', text: f.ruleId }),
      h('span', { class: 'spacer' }),
      f.docs ? h('a', { href: f.docs, target: '_blank', rel: 'noopener noreferrer' }, 'Documentation', icon('ext')) : null,
      h('button', { class: 'btn sm', type: 'button', onclick: () => copyText(findingMarkdown(f), 'Finding') }, icon('copy'), 'Copy as Markdown'),
    ),
  );
  d.append(inner);
}

// ── Instructions: load order ──────────────────────────────────
const STATUS_TEXT = { loaded: 'loaded', 'on-demand': 'on demand', conditional: 'conditional', missing: 'missing', 'not-loaded': 'not loaded', external: 'external', truncated: 'truncated', 'not-inspected': 'not inspected' };
function tree(nodes, maxTok, counter, depth = 0) {
  const ul = h('ul', { class: 'tree', role: depth ? 'group' : 'tree' });
  for (const n of nodes) {
    const kids = n.children || [];
    const dim = ['not-inspected', 'external', 'missing', 'not-loaded'].includes(n.status);
    const fs = F.filter((f) => f.file === n.file);
    const worst = worstOf(fs);
    const ord = pad2(++counter.n);
    const sub = kids.length ? tree(kids, maxTok, counter, depth + 1) : null;
    const tog = kids.length ? h('button', { class: 'tog', type: 'button', 'aria-expanded': 'true', 'aria-label': `Collapse imports of ${n.file}` }, icon('chev')) : h('span');
    if (sub)
      tog.addEventListener('click', () => {
        const open = tog.getAttribute('aria-expanded') !== 'true';
        tog.setAttribute('aria-expanded', String(open));
        tog.setAttribute('aria-label', `${open ? 'Collapse' : 'Expand'} imports of ${n.file}`);
        sub.hidden = !open;
      });
    ul.append(h('li', { role: 'treeitem', 'aria-expanded': kids.length ? 'true' : null },
      h('div', { class: `node${dim ? ' dim' : ''}` },
        tog,
        h('span', { class: 'ord', 'aria-hidden': 'true', text: ord }),
        h('div', { class: 'nm' }, h('b', { translate: 'no', text: n.kind === 'import' ? `@${n.file}` : n.file }), n.note ? h('span', { class: 'why', text: n.note }) : null),
        h('div', { class: 'nums' },
          fs.length ? h('button', { class: 'fbadge', type: 'button', onclick: () => goFindings({ file: n.file }), 'aria-label': `${plural(fs.length, 'finding')} in ${n.file}` }, sev(worst, false), String(fs.length)) : null,
          n.tokens ? h('span', { class: 'bar hide-sm', 'aria-hidden': 'true' }, h('i', { style: { width: `${Math.max(4, (n.tokens / maxTok) * 100)}%` } })) : null,
          n.tokens ? h('span', { class: 'hide-sm', text: `≈${fmt(n.tokens)} tok` }) : null,
          h('span', { class: `st ${n.status}`, text: STATUS_TEXT[n.status] || n.status })),
      ),
      sub));
  }
  return ul;
}
function meter(segments, max, label) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  const scale = Math.max(total, max || 0) * 1.06 || 1;
  const m = h('div', { class: `meter${max ? ' has-limit' : ''}`, role: 'img', 'aria-label': label });
  let acc = 0;
  segments.forEach((s, i) => {
    const inside = max ? Math.max(0, Math.min(s.value, max - acc)) : s.value;
    const over = s.value - inside;
    if (inside > 0) m.append(h('i', { class: 'seg', title: `${s.label} · ${s.text}`, style: { width: `${(inside / scale) * 100}%`, 'animation-delay': `${i * 60}ms` } }));
    if (over > 0) m.append(h('i', { class: 'seg over', title: `${s.label} · beyond the limit`, style: { width: `${(over / scale) * 100}%` } }));
    acc += s.value;
  });
  m.append(h('i', { class: 'ticks-scale', 'aria-hidden': 'true' }));
  if (max) m.append(h('i', { class: 'limit-m', style: { left: `${(max / scale) * 100}%` } }, h('span', { text: `limit ${kib(max)}` })));
  return m;
}
function renderInstructions(el) {
  const maxC = Math.max(1, ...flatten(A.claude.hierarchy).map((n) => n.tokens || 0));
  const maxX = Math.max(1, ...flatten(A.codex.hierarchy).map((n) => n.tokens || 0));
  const legend = () => h('div', { class: 'legend' }, ...['loaded', 'conditional', 'on-demand', 'truncated', 'missing', 'not-loaded', 'not-inspected'].map((s) => h('span', { class: `st ${s}`, text: STATUS_TEXT[s] })));
  const claude = h('section', { class: 'plate', 'aria-labelledby': 'ic-h' },
    plateHead('1', 'Claude Code', `≈${fmt(A.claude.tokens)} tokens at session start`, 'ic-h'),
    h('div', { class: 'plate-b' },
      h('p', { class: 'muted', style: { 'margin-top': '0' }, text: 'Concatenated from broadest to most specific. @imports are followed up to four hops; rules with paths load only when matching files are touched; subdirectory files load on demand.' }),
      A.claude.hierarchy.length ? tree(A.claude.hierarchy, maxC, { n: 0 }) : h('p', { class: 'faint', text: 'No Claude Code instruction files.' }), legend()));
  const codexBody = h('div', { class: 'plate-b' }, h('p', { class: 'muted', style: { 'margin-top': '0' }, text: `One file per directory from the project root to the working directory (AGENTS.override.md › AGENTS.md › fallbacks). Content stops being added at project_doc_max_bytes (${kib(A.codex.maxBytes)}).` }));
  if (A.codex.detected) {
    const loaded = A.codex.hierarchy.filter((n) => ['loaded', 'truncated', 'not-loaded'].includes(n.status));
    codexBody.append(h('div', { class: 'ruler' }, h('div', { class: 'ruler-h' }, h('span', { class: 'label', text: 'Root chain' }), h('b', { text: `${kib(A.codex.bytes)} / ${kib(A.codex.maxBytes)}` })), meter(loaded.map((n) => ({ label: n.file, value: n.bytes, text: kib(n.bytes) })), A.codex.maxBytes, `Root chain ${kib(A.codex.bytes)} of ${kib(A.codex.maxBytes)}`)));
  }
  codexBody.append(A.codex.hierarchy.length ? tree(A.codex.hierarchy, maxX, { n: 0 }) : h('p', { class: 'faint', text: 'No Codex instruction files.' }));
  if (A.codex.chains.length)
    codexBody.append(h('h3', { class: 'label', style: { margin: '20px 0 10px' }, text: 'Chains in subdirectories' }), h('div', { class: 'chain-list' }, ...A.codex.chains.map((c) => h('div', { class: 'ruler' }, h('div', { class: 'ruler-h' }, h('span', { class: 'mono', translate: 'no', text: `${c.dir}/` }), h('b', { style: c.bytes > A.codex.maxBytes ? { color: 'var(--red)' } : {}, text: `${kib(c.bytes)} · ${plural(c.files.length, 'file')}` })), meter(c.files.map((x) => ({ label: x.file, value: x.bytes, text: kib(x.bytes) })), A.codex.maxBytes, `${c.dir}: ${kib(c.bytes)} of ${kib(A.codex.maxBytes)}`)))));
  codexBody.append(legend());
  const codex = h('section', { class: 'plate', 'aria-labelledby': 'ix-h' }, plateHead('2', 'Codex', `≈${fmt(A.codex.tokens)} tokens`, 'ix-h'), codexBody);
  el.append(h('div', { class: 'grid g-2' }, claude, codex));
}

// ── Permissions: section A–A ──────────────────────────────────
function renderPermissions(el) {
  const rows = R.permissions;
  const input = h('input', { type: 'text', name: 'call', autocomplete: 'off', spellcheck: 'false', placeholder: 'Bash(git push origin main)…', 'aria-label': 'Tool call to test', translate: 'no' });
  const out = h('div', { class: 'verdict-box', 'aria-live': 'polite' }, h('div', { class: 'label', text: 'Decision' }), h('p', { class: 'muted', text: 'Type a tool call to see which rule decides it.' }));
  const strata = h('div', { class: 'strata' });
  const probe = h('div', { class: 'probe', 'aria-hidden': 'true' }, h('span', { class: 'cap', text: 'call' }), h('i', { class: 'shaft' }), h('i', { class: 'tip' }));
  const ruleEls = new Map();
  const layerEls = {};
  const run = () => {
    const v = input.value.trim();
    strata.classList.remove('focus');
    ruleEls.forEach((e) => e.classList.remove('lit'));
    probe.classList.remove('on');
    probe.querySelector('.shaft').style.height = '0px';
    if (!v) return;
    const r = permDecide(rows, v);
    const label = { deny: 'Denied', ask: 'Asks first', allow: 'Allowed', prompt: 'No rule · prompts', invalid: 'Not a tool call' }[r.decision];
    put(out,
      h('div', { class: 'label', text: 'Decision' }),
      h('div', { class: `dec ${r.decision}`, text: label }),
      r.match ? h('p', { style: { margin: '6px 0 0' } }, 'Matched ', h('span', { class: `pill ${r.match.list}`, text: r.match.list }), ' ', h('code', { translate: 'no', text: r.match.rule }), h('span', { class: 'faint', text: ` · ${r.match.source}${r.match.line ? `:${r.match.line}` : ''}` }), r.part ? h('span', { class: 'faint', text: ` (part: ${r.part})` }) : null) : null,
      r.notes.length ? h('ul', null, ...r.notes.map((n) => h('li', { text: n }))) : null,
      h('p', { class: 'faint', style: { margin: '10px 0 0', 'font-size': '11.5px' }, text: 'Inferred from documented matching semantics; Claude Code remains the authority.' }),
    );
    let target = null;
    if (r.match) {
      const e = ruleEls.get(`${r.match.list}|${r.match.rule}|${r.match.source}|${r.match.line}`);
      if (e) (e.classList.add('lit'), strata.classList.add('focus'), (target = e));
    }
    // Drop the probe through the strata to the layer that decides the call.
    if (r.decision !== 'invalid') {
      const top = strata.getBoundingClientRect().top;
      const end = target ? target.getBoundingClientRect().top + target.offsetHeight / 2 - top : (r.decision === 'prompt' ? strata.offsetHeight + 12 : (layerEls[r.decision]?.offsetTop ?? 0) + 24);
      probe.classList.add('on');
      const tip = probe.querySelector('.tip');
      tip.className = `tip ${r.decision}`;
      probe.querySelector('.shaft').style.height = `${end}px`;
      tip.style.top = `${end}px`;
    }
  };
  input.addEventListener('input', run);
  const examples = ['Bash(git push origin main)', 'Bash(npm run test --watch)', 'Read(./.env)', 'Edit(src/app.ts)', 'Bash(ls && rm -rf build)', 'mcp__github__create_issue'];
  const tester = h('section', { class: 'plate', 'aria-labelledby': 'tst-h' },
    plateHead('1', 'Test a tool call', 'deny → ask → allow · first match wins', 'tst-h'),
    h('div', { class: 'plate-b tester' },
      h('div', null, h('form', { onsubmit: (e) => (e.preventDefault(), run()) }, input, h('button', { class: 'btn ink', type: 'submit' }, icon('play'), 'Check')), h('div', { class: 'examples' }, ...examples.map((x) => h('button', { type: 'button', translate: 'no', onclick: () => ((input.value = x), run()) }, x)))),
      out));
  const layer = (list, step, title, sub) => {
    const items = rows.filter((r) => r.list === list);
    const l = h('div', { class: `stratum ${list}` },
      h('div', { class: 'sh' }, h('span', { class: 'label', text: `Layer ${step}` }), h('b', { text: title }), h('span', { text: `${plural(items.length, 'rule')} · ${sub}` })),
      h('div', { class: 'stratum-b' }, items.length ? items.map((r) => {
        const e = h('div', { class: `rule ${r.status}` },
          h('code', { translate: 'no', text: r.rule }),
          h('div', { class: 'meta' }, h('span', { class: 'loc', text: `${r.source}${r.line ? `:${r.line}` : ''}` }), r.status !== 'active' ? h('span', { class: `st ${r.status}`, text: r.status }) : null, r.trustGated ? h('span', { class: 'st on-demand', text: 'after trust' }) : null),
          r.notes.length ? h('div', { class: 'because', text: r.notes.join(' · ') }) : null);
        ruleEls.set(`${r.list}|${r.rule}|${r.source}|${r.line}`, e);
        return e;
      }) : h('p', { class: 'faint', style: { margin: '4px 0' }, text: 'No rules in this layer' })));
    layerEls[list] = l;
    return l;
  };
  strata.append(layer('deny', 1, 'Deny', 'blocks, always wins'), layer('ask', 2, 'Ask', 'prompts before use'), layer('allow', 3, 'Allow', 'runs without asking'));
  const modes = A.claude.modes.map((m) => h('span', { class: 'tag mono', text: `defaultMode: ${m.defaultMode} · ${m.source}` }));
  const trustGated = rows.filter((r) => r.trustGated).length;
  el.append(tester,
    h('section', { class: 'plate mt', 'aria-labelledby': 'lanes-h' },
      plateHead('2', 'Section A–A · precedence', rows.length ? 'A tool call falls through the layers until one matches' : '', 'lanes-h', ...modes),
      h('div', { class: 'plate-b' },
        trustGated ? h('div', { class: 'note', style: { 'margin-bottom': '14px' } }, icon('info'), h('span', null, `${plural(trustGated, 'allow rule')} from project settings apply only after the folder is trusted; deny and ask rules apply immediately (documented).`)) : null,
        rows.length ? h('div', { class: 'section-cut' }, probe, strata) : h('p', { class: 'faint', text: 'No permission rules are configured. Claude Code asks before using tools that need permission.' }))));
  const cfg = A.codex.config;
  if (cfg.length)
    el.append(h('section', { class: 'plate mt' }, plateHead('3', 'Codex approvals & sandbox', '', null),
      h('div', { class: 'scroll-x' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ...['Source', 'approval_policy', 'sandbox_mode', 'network', 'writable roots'].map((x) => h('th', { scope: 'col', text: x })))),
        h('tbody', null, ...cfg.map((c) => h('tr', null, h('td', { class: 'mono', text: c.source }), h('td', { class: 'mono', text: c.approval_policy ?? 'default' }), h('td', { class: 'mono', style: c.sandbox_mode === 'danger-full-access' ? { color: 'var(--amber)', 'font-weight': '700' } : {}, text: c.sandbox_mode ?? 'default' }), h('td', { class: 'mono', text: c.network_access === null ? 'default' : String(c.network_access) }), h('td', { text: fmt(c.writable_roots) }))))))));
}

// ── Config map: plan view ─────────────────────────────────────
// Keep the distinctive end of a path: ".claude/settings.local.json" → "…/settings.local.json".
function shortLabel(label, max = 22) {
  if (label.length <= max) return label;
  const parts = label.split('/');
  let tail = parts.pop();
  while (parts.length && tail.length + parts[parts.length - 1].length + 1 <= max - 2) tail = `${parts.pop()}/${tail}`;
  return tail.length > max ? `…${tail.slice(-(max - 1))}` : `…/${tail}`;
}
function renderMap(el) {
  const G = R.graph;
  if (!G.nodes.length) return el.append(h('section', { class: 'plate' }, h('div', { class: 'empty' }, h('b', { text: 'Nothing to map' }), 'No configuration files were found.')));
  const colIndex = { instructions: 0, settings: 1, mcp: 2, codex: 2, server: 3 };
  const order = flatten(A.claude.hierarchy).map((n) => n.file).concat(flatten(A.codex.hierarchy).map((n) => n.file));
  const rank = (n) => {
    const i = order.indexOf(n.id);
    return i === -1 ? 999 : i;
  };
  const byCol = [[], [], [], []];
  for (const n of G.nodes) byCol[colIndex[n.group] ?? 0].push(n);
  byCol[0].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  byCol[2].sort((a, b) => (a.group === 'mcp' ? 0 : 1) - (b.group === 'mcp' ? 0 : 1));
  const W = 260;
  const NODE_W = 196;
  const ROW = 48;
  const TOP = 34;
  const pos = new Map();
  byCol.forEach((list, c) => list.forEach((n, i) => pos.set(n.id, { x: c * W, y: TOP + i * ROW })));
  const height = TOP + Math.max(...byCol.map((l) => l.length)) * ROW + 10;
  const map = h('div', { class: 'map', style: { height: `${height}px`, width: `${W * 3 + NODE_W + 40}px` } });
  ['A · Instructions', 'B · Claude settings', 'C · Server configs', 'D · MCP servers'].forEach((t, i) => map.append(h('div', { class: 'col-h', style: { left: `${i * W}px` }, text: t })));
  const edgesSvg = svg('svg', { class: 'edges', 'aria-hidden': 'true' });
  const edgeEls = [];
  // Same-column edges loop out to the right; stagger the loops so they don't overlap.
  const loops = new Map();
  for (const e of G.edges) {
    const a = pos.get(e.from);
    const b = pos.get(e.to);
    if (!a || !b) continue;
    const ay = a.y + 17;
    const by = b.y + 17;
    let d;
    if (a.x === b.x) {
      const n = (loops.get(a.x) || 0) + 1;
      loops.set(a.x, n);
      const x = a.x + NODE_W;
      const bend = 12 + ((n - 1) % 5) * 7;
      d = roundPath([[x, ay], [x + bend, ay], [x + bend, by], [x, by]], 5);
    } else {
      const x1 = a.x + NODE_W;
      const x2 = b.x;
      const mx = x1 + (x2 - x1) / 2 + ((e.to.length % 5) - 2) * 4;
      d = roundPath([[x1, ay], [mx, ay], [mx, by], [x2, by]], 6);
    }
    const p = svg('path', { d, class: `edge ${e.type}${e.status === 'missing' || e.status === 'not-loaded' ? ` ${e.status}` : ''}` });
    edgeEls.push({ e, p });
    edgesSvg.append(p);
  }
  map.append(edgesSvg);
  const info = h('div', { class: 'map-side' });
  const nodeEls = new Map();
  const clear = () => {
    map.classList.remove('focus');
    nodeEls.forEach((x) => x.classList.remove('lit'));
    edgeEls.forEach((x) => x.p.classList.remove('lit'));
    info.replaceChildren(h('p', { class: 'faint', style: { margin: 0 }, text: 'Select a node to trace its relationships. Press Esc to clear.' }));
  };
  const focusNode = (n) => {
    map.classList.add('focus');
    nodeEls.forEach((x) => x.classList.remove('lit'));
    edgeEls.forEach((x) => x.p.classList.remove('lit'));
    const linked = edgeEls.filter((x) => x.e.from === n.id || x.e.to === n.id);
    nodeEls.get(n.id).classList.add('lit');
    for (const x of linked) {
      x.p.classList.add('lit');
      nodeEls.get(x.e.from)?.classList.add('lit');
      nodeEls.get(x.e.to)?.classList.add('lit');
    }
    const label = (id) => G.nodes.find((m) => m.id === id)?.label || id;
    const VERB = { imports: 'imports', chain: 'continues Codex chain to', defines: 'defines', approves: 'approves', blocks: 'blocks', 'permission-allow': 'allows tools of', 'permission-ask': 'asks for tools of', 'permission-deny': 'denies tools of' };
    info.replaceChildren(h('div', { class: 'map-info' },
      h('div', { style: { display: 'flex', gap: '10px', 'align-items': 'center', 'flex-wrap': 'wrap' } }, h('b', { class: 'mono', translate: 'no', text: n.label }), h('span', { class: 'tag', text: n.group === 'server' ? 'MCP server' : n.kind }), n.agent ? h('span', { class: 'tag', text: AGENT_LABEL[n.agent] || n.agent }) : null, h('span', { class: 'spacer' }),
        n.findings ? h('button', { class: 'btn sm', type: 'button', onclick: () => goFindings({ file: n.id }) }, `Show ${plural(n.findings, 'finding')}`) : null),
      linked.length ? h('ul', null, ...linked.map((x) => h('li', null, h('span', { class: 'mono', text: label(x.e.from) }), ` ${VERB[x.e.type] || x.e.type} `, h('span', { class: 'mono', text: label(x.e.to) }), x.e.status && x.e.status !== 'ok' && x.e.status !== 'loaded' ? h('span', { style: { color: 'var(--red)' }, text: ` (${x.e.status})` }) : null))) : h('p', { class: 'faint', style: { margin: '8px 0 0' }, text: 'No documented relationships.' })));
  };
  for (const n of G.nodes) {
    const p = pos.get(n.id);
    const b = h('button', { class: `mnode${n.status === 'missing' || n.status === 'not-loaded' ? ' missing' : ''}${n.group === 'server' ? ' server' : ''}`, type: 'button', translate: 'no', style: { left: `${p.x}px`, top: `${p.y}px`, width: `${NODE_W}px` }, 'aria-label': `${n.label}${n.findings ? `, ${plural(n.findings, 'finding')}` : ''}`, onclick: () => focusNode(n) },
      n.group === 'server' ? icon('server') : n.group === 'instructions' ? icon('instructions') : n.group === 'settings' ? icon('permissions') : icon('braces'),
      h('span', { class: 'lbl', title: n.label, text: shortLabel(n.label) }), n.findings ? h('span', { class: 'cnt' }, sev(n.worst || 'info', false), String(n.findings)) : null);
    nodeEls.set(n.id, b);
    map.append(b);
  }
  const legend = h('div', { class: 'map-legend' }, ...[['imports', 'imports'], ['chain', 'Codex chain'], ['defines', 'defines server'], ['approves', 'approves / allows'], ['blocks', 'blocks / denies'], ['missing', 'missing target']].map(([c, t]) => h('span', null, svg('svg', { viewBox: '0 0 30 8', 'aria-hidden': 'true' }, svg('path', { d: 'M1 4h28', class: `edge ${c}` })), t)));
  el.append(h('section', { class: 'plate', 'aria-labelledby': 'map-h' },
    plateHead('1', 'Plan view · configuration map', `${plural(G.nodes.length, 'node')} · ${plural(G.edges.length, 'relationship')}`, 'map-h'),
    h('div', { class: 'plate-b' }, legend, h('div', { class: 'map-wrap', style: { 'margin-top': '14px' } }, map), info)));
  clear();
  map.addEventListener('keydown', (e) => e.key === 'Escape' && clear());
}

// ── Hooks & MCP: systems ──────────────────────────────────────
const LIFECYCLE = ['SessionStart', 'Setup', 'InstructionsLoaded', 'UserPromptSubmit', 'UserPromptExpansion', 'PreToolUse', 'PermissionRequest', 'PermissionDenied', 'PostToolUse', 'PostToolUseFailure', 'PostToolBatch', 'Notification', 'SubagentStart', 'SubagentStop', 'Stop', 'StopFailure', 'PreCompact', 'PostCompact', 'SessionEnd'];
const OTHER_EVENTS = ['MessageDisplay', 'TaskCreated', 'TaskCompleted', 'TeammateIdle', 'ConfigChange', 'CwdChanged', 'DirectoryAdded', 'FileChanged', 'WorktreeCreate', 'WorktreeRemove', 'PreModelSwitch', 'PostModelSwitch', 'Elicitation', 'ElicitationResult', 'PreSkillShellCommand'];
function renderIntegrations(el) {
  const events = [...new Set(R.hooks.map((x) => x.event))].sort((a, b) => (LIFECYCLE.indexOf(a) + 1 || 99) - (LIFECYCLE.indexOf(b) + 1 || 99));
  const mcp = h('section', { class: 'plate', 'aria-labelledby': 'mcp-h' },
    plateHead('1', 'MCP server schedule', 'Env and header values are never shown', 'mcp-h'),
    R.mcpMatrix.length ? h('div', { class: 'scroll-x' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, h('th', { scope: 'col', text: 'Server' }), h('th', { scope: 'col' }, h('span', { class: 'agent' }, agentGlyph('claude'), 'Claude Code')), h('th', { scope: 'col' }, h('span', { class: 'agent' }, agentGlyph('codex'), 'Codex')), h('th', { scope: 'col', class: 'hide-sm', text: 'Needs env' }))),
      h('tbody', null, ...R.mcpMatrix.map((m) => {
        const rows = R.mcp.filter((x) => x.name === m.name);
        const envs = [...new Set(rows.flatMap((x) => [...(x.envVars || []), ...(x.envKeys || [])]))];
        const cell = (c) => (c ? h('td', null, h('div', { class: 'mono', translate: 'no', text: c.target || '—' }), h('div', { class: 'sub' }, h('span', { class: `st ${c.status}`, text: `${c.transport} · ${c.status}` }))) : h('td', null, h('span', { class: 'faint', text: 'not configured' })));
        return h('tr', null, h('td', null, h('b', { translate: 'no', text: m.name }), m.drift ? h('div', { class: 'sub drift-mark', text: 'Δ differs between agents' }) : null), cell(m.claude), cell(m.codex), h('td', { class: 'mono hide-sm', text: envs.join(', ') || '—' }));
      })))) : h('div', { class: 'plate-b' }, h('p', { class: 'faint', text: 'No MCP servers configured.' })));
  const hooks = h('section', { class: 'plate', 'aria-labelledby': 'hk-h' },
    plateHead('2', 'Hook riser · session lifecycle', 'Claude Code · commands shown with credentials redacted', 'hk-h'),
    h('div', { class: 'plate-b' }, events.length ? h('ol', { class: 'riser' }, ...events.map((ev) => {
      const items = R.hooks.filter((x) => x.event === ev);
      const known = LIFECYCLE.includes(ev) || OTHER_EVENTS.includes(ev);
      const at = LIFECYCLE.indexOf(ev);
      return h('li', { class: items.every((x) => x.disabled) || !known ? 'off' : null },
        h('div', null, h('span', { class: 'ev-name', translate: 'no', text: ev }), known ? h('span', { class: 'ev-order', text: at >= 0 ? `lifecycle step ${at + 1} of ${LIFECYCLE.length}` : 'event' }) : h('span', { class: 'tag', style: { 'margin-left': '8px', color: 'var(--red)' }, text: 'unknown event · never fires' })),
        h('div', { class: 'hk' }, ...items.map((x) => h('div', null,
          h('div', { class: 'hk-meta' }, h('span', { class: 'tag mono', text: x.type }), h('span', { class: 'tag mono', text: `matcher: ${x.matcher || '*'}` }), x.timeout ? h('span', { class: 'tag', text: `${x.timeout}s` }) : null, x.disabled ? h('span', { class: 'tag', text: 'disabled' }) : null, h('span', { class: 'spacer' }), h('span', { class: 'loc', text: `${x.source}${x.line ? `:${x.line}` : ''}` })),
          h('code', { translate: 'no', text: x.action || '—' })))));
    })) : h('p', { class: 'faint', text: 'No hooks configured.' })));
  el.append(h('div', { class: 'stack' }, mcp, hooks));
}

// ── Files: sheet index ────────────────────────────────────────
const KIND = { 'claude-settings': 'Settings (shared)', 'claude-settings-local': 'Settings (local)', 'claude-settings-user': 'Settings (user)', 'mcp-json': 'MCP servers', 'codex-config': 'Codex config', 'codex-config-user': 'Codex config (user)', 'claude-md': 'CLAUDE.md', 'claude-local-md': 'CLAUDE.local.md', 'claude-rule': 'Rule', 'agents-md': 'AGENTS.md', 'agents-override': 'AGENTS.override.md', 'agents-fallback': 'Fallback instructions', 'claude-md-user': 'CLAUDE.md (user)', 'agents-user': 'AGENTS.md (user)' };
function renderFiles(el) {
  el.append(h('section', { class: 'plate' },
    plateHead('1', 'Inspected files', `${fmt(R.scan.entries)} project files scanned${R.scan.truncated ? ' (limit reached)' : ''}${R.options.includeUser ? ' · user scope included' : ''}`, null),
    R.files.length ? h('div', { class: 'scroll-x' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, ...['File', 'Kind', 'Agent', 'Size', 'Est. tokens', 'Findings', 'Status'].map((x, i) => h('th', { scope: 'col', class: [2, 3].includes(i) ? 'hide-sm' : null, text: x })))),
      h('tbody', null, ...R.files.map((f) => {
        const list = F.filter((x) => x.file === f.path);
        return h('tr', null,
          h('td', { class: 'mono', translate: 'no', text: f.path }), h('td', { text: KIND[f.kind] || f.kind }), h('td', { class: 'hide-sm', text: AGENT_LABEL[f.agent] || f.agent }), h('td', { class: 'hide-sm', text: f.bytes >= 1024 ? kib(f.bytes) : `${fmt(f.bytes)} B` }), h('td', { text: f.tokens === null ? '—' : `≈${fmt(f.tokens)}` }),
          h('td', null, f.findings ? h('button', { class: 'fbadge', type: 'button', onclick: () => goFindings({ file: f.path }), 'aria-label': `${plural(f.findings, 'finding')} in ${f.path}` }, list.length ? sev(worstOf(list), false) : null, fmt(f.findings)) : '0'),
          h('td', null, h('span', { class: `st ${f.status === 'ok' ? 'ok' : 'error'}`, text: f.status })));
      })))) : h('div', { class: 'plate-b' }, emptyProject())));
}

// ── Command palette ───────────────────────────────────────────
const pal = $('#palette');
const palInput = h('input', { type: 'text', placeholder: 'Jump to a finding, file, rule or sheet…', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Search', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'pal-list', 'aria-autocomplete': 'list' });
const palList = h('ul', { class: 'pal-list', id: 'pal-list', role: 'listbox', 'aria-label': 'Results' });
pal.append(h('div', { class: 'pal-in' }, icon('search'), palInput, h('kbd', { text: 'Esc' })), palList, h('div', { class: 'pal-foot' }, h('span', null, h('kbd', { text: '↑' }), ' ', h('kbd', { text: '↓' }), ' navigate'), h('span', null, h('kbd', { text: 'Enter' }), ' open')));
const ENTRIES = [
  ...VIEWS.map(([id, label, ic, sub], i) => ({ k: `Sheet ${pad2(i + 1)}`, t: label, s: sub, ic, run: () => go(id) })),
  ...F.map((f) => ({ k: f.id, t: f.title, s: `${f.file || ''}${f.line ? `:${f.line}` : ''} · ${f.message}`, sevl: f.severity, run: () => goFindings({ id: f.id }) })),
  ...R.files.map((f) => ({ k: 'File', t: f.path, s: `${KIND[f.kind] || f.kind} · ${plural(f.findings, 'finding')}`, ic: 'files', run: () => goFindings({ file: f.path }) })),
  ...R.mcpMatrix.map((m) => ({ k: 'Server', t: m.name, s: [m.claude && 'Claude Code', m.codex && 'Codex'].filter(Boolean).join(' · '), ic: 'server', run: () => go('integrations') })),
  ...[...new Set(F.map((f) => f.ruleId))].map((id) => ({ k: 'Rule', t: id, s: R.rules[id].title, ic: 'schema', run: () => goFindings({ q: id }) })),
];
let palSel = 0;
let palItems = [];
function palRender() {
  const q = palInput.value.trim().toLowerCase();
  palItems = (q ? ENTRIES.filter((e) => `${e.t} ${e.s} ${e.k}`.toLowerCase().includes(q)) : ENTRIES.slice(0, VIEWS.length + 6)).slice(0, 40);
  palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
  palList.replaceChildren(...(palItems.length ? palItems.map((e, i) => h('li', { role: 'option', id: `pal-${i}`, 'aria-selected': String(i === palSel), onclick: () => palRun(i), onmousemove: () => palMark(i) }, e.sevl ? sev(e.sevl) : icon(e.ic || 'chev'), h('span', { style: { 'min-width': '0' } }, h('div', { translate: 'no', text: e.t }), e.s ? h('div', { class: 's', text: e.s }) : null), h('span', { class: 'k', text: e.k }))) : [h('li', { 'aria-disabled': 'true' }, h('span'), h('span', { class: 'faint', text: 'No matches' }), h('span'))]));
  palInput.setAttribute('aria-activedescendant', palItems.length ? `pal-${palSel}` : '');
}
function palMark(i) {
  palSel = i;
  palList.querySelectorAll('li').forEach((li, j) => li.setAttribute('aria-selected', String(j === i)));
  palInput.setAttribute('aria-activedescendant', `pal-${i}`);
  palList.children[i]?.scrollIntoView({ block: 'nearest' });
}
function palRun(i) {
  const e = palItems[i];
  if (!e) return;
  pal.close();
  e.run();
}
function openPalette() {
  if (pal.open) return;
  palInput.value = '';
  palSel = 0;
  palRender();
  pal.showModal();
  palInput.focus();
}
palInput.addEventListener('input', () => ((palSel = 0), palRender()));
palInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') (e.preventDefault(), palMark(Math.min(palItems.length - 1, palSel + 1)));
  else if (e.key === 'ArrowUp') (e.preventDefault(), palMark(Math.max(0, palSel - 1)));
  else if (e.key === 'Enter') (e.preventDefault(), palRun(palSel));
});
pal.addEventListener('click', (e) => e.target === pal && pal.close());
$('#cmdk').addEventListener('click', openPalette);

document.addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
    e.preventDefault();
    openPalette();
    return;
  }
  if (e.key === 'Escape' && findingsEls?.detail.classList.contains('open')) findingsEls.detail.classList.remove('open');
  if (typing || pal.open || state.view !== 'findings' || !findingsEls) return;
  if (e.key === 'j' || e.key === 'k') {
    const ids = F.filter(matches).map((f) => f.id);
    const i = ids.indexOf(state.id);
    const next = ids[e.key === 'j' ? Math.min(ids.length - 1, i + 1) : Math.max(0, i - 1)];
    if (next) {
      select(next, false);
      $(`#row-${next}`)?.scrollIntoView({ block: 'nearest' });
    }
  }
});

// ── Render ────────────────────────────────────────────────────
const RENDER = { overview: renderOverview, findings: renderFindings, instructions: renderInstructions, permissions: renderPermissions, map: renderMap, integrations: renderIntegrations, files: renderFiles };
function render() {
  const swap = () => {
    VIEWS.forEach(([id, label, , sub, desc], i) => {
      const el = $(`#v-${id}`);
      const on = id === state.view;
      el.classList.toggle('on', on);
      if (on) {
        el.replaceChildren();
        findingsEls = null;
        RENDER[id](el);
        $('#view-title').textContent = label;
        put($('#sheet-no'), 'Sheet', h('b', { text: pad2(i + 1) }), `of ${pad2(VIEWS.length)}`);
        put($('#scale'), sub, h('br'), 'Not to scale');
        $('#crumb').textContent = desc;
        tbSheet.textContent = `${pad2(i + 1)} / ${pad2(VIEWS.length)} · ${sub}`;
        document.title = `${label} · ${R.project.name} · AI Config Inspector`;
      }
    });
    for (const a of nav.querySelectorAll('a')) {
      if (a.dataset.view === state.view) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
  };
  if (document.startViewTransition && !REDUCED && render.done) {
    // A newer navigation may skip this transition; that is expected, not an error.
    const t = document.startViewTransition(swap);
    for (const p of [t.ready, t.finished, t.updateCallbackDone]) p?.catch(() => {});
  } else swap();
  render.done = true;
}
window.addEventListener('popstate', () => (readHash(), render()));
window.addEventListener('hashchange', () => (readHash(), render()));
let lastStacked = STACKED.matches;
STACKED.addEventListener?.('change', () => {
  if (state.view === 'overview' && STACKED.matches !== lastStacked) render();
  lastStacked = STACKED.matches;
});
readHash();
render();

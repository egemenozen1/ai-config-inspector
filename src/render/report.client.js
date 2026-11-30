(() => {
  'use strict';
  const R = JSON.parse(document.getElementById('aci-data').textContent);
  const MD = JSON.parse(document.getElementById('aci-md').textContent);
  const $ = (sel, el = document) => el.querySelector(sel);

  // Safe DOM builder: all dynamic content goes through textContent.
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs)
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'style') for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const svgNS = 'http://www.w3.org/2000/svg';
  function icon(paths, cls) {
    const s = document.createElementNS(svgNS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '2');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls);
    for (const d of paths) {
      const p = document.createElementNS(svgNS, 'path');
      p.setAttribute('d', d);
      s.append(p);
    }
    return s;
  }
  const I = {
    chev: ['M9 6l6 6-6 6'],
    search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.3-4.3'],
    copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
    ext: ['M14 4h6v6', 'M10 14L20 4', 'M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5'],
  };
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const kib = (b) => `${(b / 1024).toFixed(1)} KiB`;
  const SEV_LABEL = { error: 'Error', warning: 'Warning', info: 'Info' };
  const AGENT_LABEL = { claude: 'Claude Code', codex: 'Codex', shared: 'Both agents' };

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove('show'), 1600);
  }
  async function copy(text, what) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      toast('Copy is not available in this browser context');
    }
  }
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 0);
    toast(`Saved ${name}`);
  }

  // ── Theme ─────────────────────────────
  const root = document.documentElement;
  let theme = null;
  try {
    theme = localStorage.getItem('aci-theme');
  } catch {
    /* storage unavailable */
  }
  const forced = new URLSearchParams(location.search).get('theme');
  if (forced === 'light' || forced === 'dark') theme = forced;
  if (!theme) theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  const applyTheme = () => {
    root.dataset.theme = theme;
    $('#theme').setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
  };
  $('#theme').addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem('aci-theme', theme);
    } catch {
      /* ignore */
    }
    applyTheme();
  });
  applyTheme();

  // ── Header & exports ─────────────────
  $('#project').textContent = R.project.name;
  $('#meta').textContent = `${new Date(R.generatedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })} · v${R.tool.version}`;
  const slug = R.project.name.replace(/[^A-Za-z0-9._-]+/g, '-') || 'project';
  $('#export-json').addEventListener('click', () => download(`aci-${slug}.json`, JSON.stringify(R, null, 2), 'application/json'));
  $('#export-md').addEventListener('click', () => download(`aci-${slug}.md`, MD, 'text/markdown'));

  // ── Hero ──────────────────────────────
  const S = R.summary;
  const total = S.errors + S.warnings + S.infos;
  const verdict = $('#verdict');
  const headline = S.errors
    ? [h('em', { text: `${S.errors} ${S.errors === 1 ? 'error' : 'errors'}` }), ' to fix']
    : S.warnings
      ? [h('em', { text: `${S.warnings} ${S.warnings === 1 ? 'warning' : 'warnings'}` }), ' worth a look']
      : total
        ? ['Configuration looks healthy']
        : ['No issues found'];
  const filesLabel = `${S.files} configuration ${S.files === 1 ? 'file' : 'files'}`;
  verdict.append(
    h('div', { class: 'eyebrow', text: 'Inspection summary' }),
    h('h1', null, ...headline),
    h('p', { text: total ? `${filesLabel} inspected. Verified findings come from documented behaviour or file facts; heuristic findings are patterns that need your judgement.` : `${filesLabel} inspected. No errors, warnings or notes.` }),
  );
  const sevrow = h('div', { class: 'sevrow' });
  for (const s of ['error', 'warning', 'info']) {
    const n = s === 'error' ? S.errors : s === 'warning' ? S.warnings : S.infos;
    sevrow.append(
      h('button', { class: `sevstat ${s}${n ? '' : ' zero'}`, type: 'button', onclick: () => soloSeverity(s), title: `Show only ${s} findings` },
        h('div', { class: 'n', text: fmt(n) }),
        h('div', { class: 'l' }, h('span', { class: `dot ${s}` }), s === 'info' ? 'Info' : `${SEV_LABEL[s]}s`),
      ),
    );
  }
  verdict.append(sevrow);
  if (total) {
    const v = (S.verified / total) * 100;
    verdict.append(
      h('div', { class: 'confbar' },
        h('span', null, h('b', { text: fmt(S.verified) }), ' verified'),
        h('div', { class: 'bar', role: 'img', 'aria-label': `${S.verified} verified, ${S.heuristic} heuristic` }, h('i', { class: 'v', style: { width: `${v}%` } }), h('i', { class: 'h', style: { width: `${100 - v}%` } })),
        h('span', null, h('b', { text: fmt(S.heuristic) }), ' heuristic'),
      ),
    );
  }

  const agentsEl = $('#agents');
  const A = R.agents;
  const claudeErr = R.findings.filter((f) => f.agent === 'claude' && f.severity === 'error').length;
  const codexErr = R.findings.filter((f) => f.agent === 'codex' && f.severity === 'error').length;
  agentsEl.append(
    h('div', { class: `agent${A.claude.detected ? '' : ' off'}` },
      h('div', { class: 'agent-head' }, h('div', { class: 'agent-icon', text: 'C' }), h('h3', { text: 'Claude Code' }), h('span', { class: 'tag', text: A.claude.detected ? (claudeErr ? `${claudeErr} errors` : 'configured') : 'not configured' })),
      h('div', { class: 'big' }, `≈${fmt(A.claude.tokens)}`, h('small', { text: 'tokens loaded every session' })),
      h('div', { class: 'sub', text: A.claude.files.length ? `${A.claude.files.length} instruction file${A.claude.files.length === 1 ? '' : 's'} · ${R.permissions.length} permission rules · ${R.hooks.length} hooks · ${R.mcp.filter((m) => m.agent === 'claude').length} MCP servers` : 'No always-loaded instruction files' }),
    ),
  );
  const codexCard = h('div', { class: `agent${A.codex.detected ? '' : ' off'}` },
    h('div', { class: 'agent-head' }, h('div', { class: 'agent-icon', text: 'X' }), h('h3', { text: 'Codex' }), h('span', { class: 'tag', text: A.codex.detected ? (codexErr ? `${codexErr} errors` : 'configured') : 'not configured' })),
    h('div', { class: 'big' }, `≈${fmt(A.codex.tokens)}`, h('small', { text: `tokens · ${kib(A.codex.bytes)} of ${kib(A.codex.maxBytes)} AGENTS budget` })),
  );
  if (A.codex.detected) codexCard.append(budgetMeter(A.codex.hierarchy.filter((n) => ['loaded', 'truncated', 'not-loaded'].includes(n.status)), A.codex.maxBytes));
  agentsEl.append(codexCard);

  function budgetMeter(nodes, max) {
    const totalBytes = nodes.reduce((s, n) => s + (n.bytes || 0), 0);
    const scale = Math.max(totalBytes, max) * 1.08;
    const meter = h('div', { class: 'meter', role: 'img', 'aria-label': `${kib(totalBytes)} of ${kib(max)}` });
    const colors = ['var(--accent)', 'var(--info)', 'var(--heur)', 'var(--warning)'];
    let acc = 0;
    nodes.forEach((n, i) => {
      const inBudget = Math.max(0, Math.min(n.bytes, max - acc));
      const over = n.bytes - inBudget;
      if (inBudget > 0) meter.append(h('i', { class: 'seg', title: `${n.file} · ${kib(n.bytes)}`, style: { width: `${(inBudget / scale) * 100}%`, background: colors[i % colors.length] } }));
      if (over > 0) meter.append(h('i', { class: 'seg over', title: `${n.file} · ${kib(over)} beyond the limit`, style: { width: `${(over / scale) * 100}%` } }));
      acc += n.bytes;
    });
    meter.append(h('i', { class: 'limit', 'data-label': `limit ${kib(max)}`, style: { left: `${(max / scale) * 100}%` } }));
    return meter;
  }

  // ── Tabs ──────────────────────────────
  const views = ['findings', 'instructions', 'permissions', 'integrations', 'files'];
  function showView(name) {
    if (!views.includes(name)) name = 'findings';
    for (const v of views) {
      $(`#view-${v}`).hidden = v !== name;
      $(`#tab-${v}`).setAttribute('aria-selected', String(v === name));
      $(`#tab-${v}`).tabIndex = v === name ? 0 : -1;
    }
  }
  for (const v of views) $(`#tab-${v}`).addEventListener('click', () => {
    history.replaceState(null, '', `#${v}`);
    showView(v);
  });
  $('#tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const cur = views.findIndex((v) => $(`#tab-${v}`).getAttribute('aria-selected') === 'true');
    const next = views[(cur + (e.key === 'ArrowRight' ? 1 : views.length - 1)) % views.length];
    $(`#tab-${next}`).focus();
    $(`#tab-${next}`).click();
  });
  $('#tab-findings .count').textContent = fmt(total);
  $('#tab-permissions .count').textContent = fmt(R.permissions.length);
  $('#tab-integrations .count').textContent = fmt(R.hooks.length + R.mcp.length);
  $('#tab-files .count').textContent = fmt(R.files.length);

  // ── Findings ──────────────────────────
  const state = { q: '', sev: new Set(['error', 'warning', 'info']), conf: new Set(['verified', 'heuristic']), agent: 'all', cat: 'all', group: 'file' };
  const open = new Set();
  const sevSeg = $('#f-sev');
  const confSeg = $('#f-conf');
  const mkToggle = (seg, set, key, label, n, cls) => {
    const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': 'true', 'data-key': key }, cls ? h('span', { class: `dot ${cls}` }) : null, label, h('span', { class: 'n', text: fmt(n) }));
    b.addEventListener('click', () => {
      if (set.has(key) && set.size === 1) return;
      set.has(key) ? set.delete(key) : set.add(key);
      b.setAttribute('aria-pressed', String(set.has(key)));
      renderFindings();
    });
    seg.append(b);
  };
  mkToggle(sevSeg, state.sev, 'error', 'Errors', S.errors, 'error');
  mkToggle(sevSeg, state.sev, 'warning', 'Warnings', S.warnings, 'warning');
  mkToggle(sevSeg, state.sev, 'info', 'Info', S.infos, 'info');
  mkToggle(confSeg, state.conf, 'verified', 'Verified', S.verified);
  mkToggle(confSeg, state.conf, 'heuristic', 'Heuristic', S.heuristic);
  function soloSeverity(s) {
    state.sev.clear();
    state.sev.add(s);
    for (const b of sevSeg.children) b.setAttribute('aria-pressed', String(b.dataset.key === s));
    history.replaceState(null, '', '#findings');
    showView('findings');
    renderFindings();
    $('#view-findings').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const catSel = $('#f-cat');
  for (const [k, label] of Object.entries(R.categories)) if (S.byCategory[k]) catSel.append(h('option', { value: k, text: `${label} (${S.byCategory[k]})` }));
  catSel.addEventListener('change', () => ((state.cat = catSel.value), renderFindings()));
  $('#f-agent').addEventListener('change', (e) => ((state.agent = e.target.value), renderFindings()));
  $('#f-group').addEventListener('change', (e) => ((state.group = e.target.value), renderFindings()));
  $('#f-q').addEventListener('input', (e) => ((state.q = e.target.value.trim().toLowerCase()), renderFindings()));
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT') {
      e.preventDefault();
      showView('findings');
      $('#f-q').focus();
    }
  });

  function matches(f) {
    if (!state.sev.has(f.severity) || !state.conf.has(f.confidence)) return false;
    if (state.cat !== 'all' && f.category !== state.cat) return false;
    if (state.agent !== 'all' && f.agent !== state.agent && !(f.agent === 'shared')) return false;
    if (state.q) {
      const hay = `${f.title} ${f.message} ${f.file} ${f.ruleId} ${f.suggestion || ''}`.toLowerCase();
      if (!hay.includes(state.q)) return false;
    }
    return true;
  }

  function findingMarkdown(f) {
    const lines = [`**${SEV_LABEL[f.severity]} · ${f.title}** (${f.confidence}, \`${f.ruleId}\`)`, `\`${f.file || 'project'}${f.line ? `:${f.line}` : ''}\` — ${f.message}`];
    if (f.suggestion) lines.push(`Suggestion: ${f.suggestion}`);
    if (f.docs) lines.push(`Docs: ${f.docs}`);
    return lines.join('\n');
  }

  function card(f) {
    const isOpen = open.has(f.id);
    const el = h('article', { class: `card ${f.severity} ${f.confidence}${isOpen ? ' open' : ''}`, id: f.id });
    const toggle = () => {
      open.has(f.id) ? open.delete(f.id) : open.add(f.id);
      el.classList.toggle('open');
      head.setAttribute('aria-expanded', String(el.classList.contains('open')));
    };
    const head = h('div', { class: 'card-head', role: 'button', tabindex: '0', 'aria-expanded': String(isOpen), onclick: toggle, onkeydown: (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggle()) },
      h('span', { class: `dot ${f.severity}`, title: SEV_LABEL[f.severity] }),
      h('div', null, h('div', { class: 'card-title', text: f.title }), h('div', { class: 'card-msg', text: f.message })),
      h('div', { class: 'card-meta' },
        h('span', { class: `badge ${f.confidence}`, title: f.confidence === 'verified' ? 'Deterministic check against documented behaviour or file facts' : 'Pattern-based signal; may be intentional' }, f.confidence),
        f.file ? h('span', { class: 'loc', title: `${f.file}${f.line ? `:${f.line}` : ''}`, text: `${f.file.split('/').pop()}${f.line ? `:${f.line}` : ''}` }) : null,
        icon(I.chev, 'chev'),
      ),
    );
    const body = h('div', { class: 'card-body' });
    if (f.evidence.length) {
      const pre = h('pre');
      for (const l of f.evidence) pre.append(h('span', { class: `ln${l.hl ? ' hl' : ''}` }, h('span', { text: l.n }), l.text || ' '));
      body.append(h('div', { class: 'evidence' }, h('div', { class: 'file' }, h('span', { text: f.file }), h('span', { text: 'evidence · sanitized' })), pre));
    }
    body.append(
      h('div', { class: 'detail-grid' },
        h('div', { class: 'detail' }, h('h4', { text: 'Why it matters' }), h('p', { text: f.why })),
        f.suggestion ? h('div', { class: 'detail fix' }, h('h4', { text: 'Suggested fix' }), h('div', { class: 'fixbox' }, h('p', { text: f.suggestion }))) : h('div'),
      ),
    );
    if (f.related.length) body.append(h('div', { class: 'related' }, 'Related: ', ...f.related.map((r, i) => [i ? ', ' : '', h('code', { text: `${r.file}${r.line ? `:${r.line}` : ''}` })])));
    body.append(
      h('div', { class: 'card-foot' },
        h('span', { class: 'tag mono', text: f.ruleId }),
        h('span', { class: 'tag', text: R.categories[f.category] || f.category }),
        h('span', { class: 'tag', text: AGENT_LABEL[f.agent] || f.agent }),
        h('span', { class: 'spacer' }),
        f.docs ? h('a', { href: f.docs, target: '_blank', rel: 'noopener noreferrer' }, 'Documentation ', icon(I.ext)) : null,
        h('button', { class: 'btn', type: 'button', onclick: (e) => (e.stopPropagation(), copy(findingMarkdown(f), 'Finding')) }, icon(I.copy), h('span', { class: 'lbl', text: 'Copy' })),
      ),
    );
    el.append(head, body);
    return el;
  }

  function renderFindings() {
    const list = $('#f-list');
    list.replaceChildren();
    const shown = R.findings.filter(matches);
    $('#f-count').textContent = `${shown.length} of ${total} findings`;
    if (!total) {
      list.append(h('div', { class: 'empty' }, h('b', { text: 'Nothing to fix' }), 'No errors, warnings or notes in the inspected configuration.'));
      return;
    }
    if (!shown.length) {
      list.append(h('div', { class: 'empty' }, h('b', { text: 'No findings match these filters' }), 'Clear the search or enable more severities.'));
      return;
    }
    const keyOf = (f) => (state.group === 'file' ? f.file || '(project)' : state.group === 'category' ? R.categories[f.category] || f.category : SEV_LABEL[f.severity]);
    const groups = new Map();
    for (const f of shown) {
      const k = keyOf(f);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(f);
    }
    for (const [k, items] of groups) {
      list.append(h('div', { class: 'group-title' }, h('span', { class: state.group === 'file' ? 'mono' : '', text: k }), h('span', { text: String(items.length) })));
      for (const f of items) list.append(card(f));
    }
  }
  $('#expand-all').addEventListener('click', () => {
    const shown = R.findings.filter(matches);
    const allOpen = shown.every((f) => open.has(f.id));
    for (const f of shown) allOpen ? open.delete(f.id) : open.add(f.id);
    $('#expand-all').textContent = allOpen ? 'Expand all' : 'Collapse all';
    renderFindings();
  });

  // ── Instructions ──────────────────────
  const STATUS_TEXT = { loaded: 'loaded', 'on-demand': 'on demand', conditional: 'conditional', missing: 'missing', 'not-loaded': 'not loaded', external: 'external', truncated: 'truncated', 'not-inspected': 'not inspected' };
  function tree(nodes) {
    const ul = h('ul', { class: 'tree' });
    for (const n of nodes) {
      const dim = ['not-inspected', 'external', 'missing', 'not-loaded'].includes(n.status);
      ul.append(
        h('li', null,
          h('div', { class: `node${dim ? ' dim' : ''}` },
            h('div', null, h('div', { class: 'name', text: n.kind === 'import' ? `@${n.file}` : n.file }), n.note ? h('div', { class: 'why', text: n.note }) : null),
            h('div', { class: 'nums' }, n.tokens ? h('span', { text: `≈${fmt(n.tokens)} tok` }) : null, n.lines ? h('span', { class: 'hide-sm', text: `${fmt(n.lines)} lines` }) : null, h('span', { class: `st ${n.status}`, text: STATUS_TEXT[n.status] || n.status })),
          ),
          n.children && n.children.length ? tree(n.children) : null,
        ),
      );
    }
    return ul;
  }
  const legend = () => h('div', { class: 'legend' }, ...['loaded', 'on-demand', 'conditional', 'truncated', 'missing', 'not-inspected'].map((s) => h('span', { class: `st ${s}`, text: STATUS_TEXT[s] })));
  const vi = $('#view-instructions');
  const claudePanel = h('section', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('div', { class: 'agent-icon', text: 'C' }), h('h3', { text: 'Claude Code — instruction hierarchy' }), h('span', { class: 'note', text: `≈${fmt(A.claude.tokens)} tokens at session start` })),
    h('div', { class: 'panel-body' },
      h('p', { class: 'explain', text: 'Load order from broadest to most specific. Files are concatenated; @imports are followed up to four hops. HTML comments are excluded from estimates because Claude Code strips them.' }),
      A.claude.hierarchy.length ? tree(A.claude.hierarchy) : h('p', { class: 'explain', text: 'No Claude Code instruction files found.' }),
      legend(),
    ),
  );
  const codexBody = h('div', { class: 'panel-body' },
    h('p', { class: 'explain', text: `Codex walks from the project root to the working directory and uses at most one file per directory (AGENTS.override.md, then AGENTS.md, then fallback names). It stops adding content once the combined size reaches project_doc_max_bytes (${kib(A.codex.maxBytes)}).` }),
  );
  if (A.codex.detected) {
    codexBody.append(
      h('div', { class: 'budget' }, h('div', { class: 'row' }, h('span', null, 'Root chain ', h('b', { text: kib(A.codex.bytes) })), h('span', { text: `${A.codex.files.length} file${A.codex.files.length === 1 ? '' : 's'} loaded` })), budgetMeter(A.codex.hierarchy.filter((n) => ['loaded', 'truncated', 'not-loaded'].includes(n.status)), A.codex.maxBytes)),
    );
  }
  codexBody.append(A.codex.hierarchy.length ? tree(A.codex.hierarchy) : h('p', { class: 'explain', text: 'No Codex instruction files found.' }));
  if (A.codex.chains.length) {
    const cl = h('div', { class: 'chainlist' });
    for (const c of A.codex.chains) {
      const nodes = c.files.map((f) => ({ file: f.file, bytes: f.bytes }));
      cl.append(h('div', { class: 'chain' }, h('div', { class: 't' }, h('span', { class: 'mono', text: `${c.dir}/` }), h('span', { text: `${kib(c.bytes)} · ${c.files.length} files` })), budgetMeter(nodes, A.codex.maxBytes)));
    }
    codexBody.append(h('h4', { class: 'group-title', text: 'Chains in subdirectories' }), cl);
  }
  codexBody.append(legend());
  const codexPanel = h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('div', { class: 'agent-icon', text: 'X' }), h('h3', { text: 'Codex — AGENTS.md chain' }), h('span', { class: 'note', text: `≈${fmt(A.codex.tokens)} tokens` })), codexBody);
  vi.append(h('div', { class: 'grid2' }, claudePanel, codexPanel));

  // ── Permissions ───────────────────────
  const vp = $('#view-permissions');
  const order = h('div', { class: 'order' }, 'Evaluation order:', h('span', { class: 'pill deny', text: 'deny' }), h('span', { class: 'arrow', text: '→' }), h('span', { class: 'pill ask', text: 'ask' }), h('span', { class: 'arrow', text: '→' }), h('span', { class: 'pill allow', text: 'allow' }), h('span', { text: '· first match wins, across all settings files' }));
  const modes = A.claude.modes.map((m) => h('span', { class: 'tag mono', text: `defaultMode: ${m.defaultMode} (${m.source})` }));
  const permTable = h('table', null, h('thead', null, h('tr', null, h('th', { text: 'List' }), h('th', { text: 'Rule' }), h('th', { text: 'Status' }), h('th', { class: 'hide-sm', text: 'Source' }))));
  const tb = h('tbody');
  const listRank = { deny: 0, ask: 1, allow: 2 };
  for (const p of [...R.permissions].sort((a, b) => listRank[a.list] - listRank[b.list])) {
    tb.append(
      h('tr', null,
        h('td', null, h('span', { class: `pill ${p.list}`, text: p.list })),
        h('td', { class: 'mono' }, p.rule, p.notes.length ? h('div', { class: 'sub', text: p.notes.join(' · ') }) : null),
        h('td', null, h('span', { class: `st ${p.status}`, text: p.status })),
        h('td', { class: 'mono hide-sm', text: `${p.source}${p.line ? `:${p.line}` : ''}` }),
      ),
    );
  }
  permTable.append(tb);
  vp.append(
    h('section', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h3', { text: 'Claude Code permission rules' }), ...modes),
      h('div', { class: 'panel-body' }, order),
      R.permissions.length ? h('div', { class: 'table-scroll' }, permTable) : h('div', { class: 'panel-body' }, h('p', { class: 'explain', text: 'No permission rules configured.' })),
    ),
  );
  const cfg = A.codex.config;
  if (cfg.length) {
    const t = h('table', null, h('thead', null, h('tr', null, ...['Source', 'approval_policy', 'sandbox_mode', 'network', 'model'].map((x) => h('th', { text: x })))));
    const b = h('tbody');
    for (const c of cfg) b.append(h('tr', null, h('td', { class: 'mono', text: c.source }), h('td', { class: 'mono', text: c.approval_policy ?? 'default' }), h('td', { class: 'mono', text: c.sandbox_mode ?? 'default' }), h('td', { class: 'mono', text: c.network_access === null ? 'default' : String(c.network_access) }), h('td', { class: 'mono', text: c.model ?? '—' })));
    t.append(b);
    vp.append(h('div', { style: { height: '18px' } }), h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', { text: 'Codex approval & sandbox' })), h('div', { class: 'table-scroll' }, t)));
  }

  // ── Hooks & MCP ───────────────────────
  const vint = $('#view-integrations');
  const mcpT = h('table', null, h('thead', null, h('tr', null, ...['Server', 'Agent', 'Transport', 'Target', 'Env vars', 'Status'].map((x, i) => h('th', { class: i === 4 ? 'hide-sm' : null, text: x })))));
  const mb = h('tbody');
  for (const m of R.mcp)
    mb.append(
      h('tr', null,
        h('td', null, h('b', { text: m.name }), h('div', { class: 'sub mono', text: `${m.source}${m.line ? `:${m.line}` : ''}` })),
        h('td', { text: AGENT_LABEL[m.agent] }),
        h('td', { class: 'mono', text: m.transport }),
        h('td', { class: 'mono', text: m.target || '—' }),
        h('td', { class: 'mono hide-sm', text: [...(m.envVars || []), ...(m.envKeys || [])].filter((v, i, a) => a.indexOf(v) === i).join(', ') || '—' }),
        h('td', null, h('span', { class: `st ${m.status}`, text: m.status })),
      ),
    );
  mcpT.append(mb);
  const hookT = h('table', null, h('thead', null, h('tr', null, ...['Event', 'Matcher', 'Type', 'Action', 'Source'].map((x, i) => h('th', { class: i === 4 ? 'hide-sm' : null, text: x })))));
  const hb = h('tbody');
  for (const x of R.hooks)
    hb.append(h('tr', null, h('td', null, h('b', { text: x.event }), x.disabled ? h('div', { class: 'sub', text: 'disabled by disableAllHooks' }) : null), h('td', { class: 'mono', text: x.matcher || '*' }), h('td', { class: 'mono', text: x.type }), h('td', { class: 'mono', text: x.action || '—' }), h('td', { class: 'mono hide-sm', text: `${x.source}${x.line ? `:${x.line}` : ''}` })));
  hookT.append(hb);
  vint.append(
    h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', { text: 'MCP servers' }), h('span', { class: 'note', text: 'Values of env vars and headers are never shown' })), R.mcp.length ? h('div', { class: 'table-scroll' }, mcpT) : h('div', { class: 'panel-body' }, h('p', { class: 'explain', text: 'No MCP servers configured.' }))),
    h('div', { style: { height: '18px' } }),
    h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', { text: 'Claude Code hooks' }), h('span', { class: 'note', text: 'Commands are shown with credentials redacted' })), R.hooks.length ? h('div', { class: 'table-scroll' }, hookT) : h('div', { class: 'panel-body' }, h('p', { class: 'explain', text: 'No hooks configured.' }))),
  );

  // ── Files ─────────────────────────────
  const KIND = { 'claude-settings': 'Settings (shared)', 'claude-settings-local': 'Settings (local)', 'claude-settings-user': 'Settings (user)', 'mcp-json': 'MCP servers', 'codex-config': 'Codex config', 'codex-config-user': 'Codex config (user)', 'claude-md': 'CLAUDE.md', 'claude-local-md': 'CLAUDE.local.md', 'claude-rule': 'Rule', 'agents-md': 'AGENTS.md', 'agents-override': 'AGENTS.override.md', 'agents-fallback': 'Fallback instructions', 'claude-md-user': 'CLAUDE.md (user)', 'agents-user': 'AGENTS.md (user)' };
  const fT = h('table', null, h('thead', null, h('tr', null, ...['File', 'Kind', 'Agent', 'Size', 'Est. tokens', 'Findings', 'Status'].map((x, i) => h('th', { class: [2, 3].includes(i) ? 'hide-sm' : null, text: x })))));
  const fb = h('tbody');
  for (const f of R.files)
    fb.append(h('tr', null, h('td', { class: 'mono', text: f.path }), h('td', { text: KIND[f.kind] || f.kind }), h('td', { class: 'hide-sm', text: AGENT_LABEL[f.agent] || f.agent }), h('td', { class: 'hide-sm', text: f.bytes >= 1024 ? kib(f.bytes) : `${f.bytes} B` }), h('td', { text: f.tokens === null ? '—' : `≈${fmt(f.tokens)}` }), h('td', { text: fmt(f.findings) }), h('td', null, h('span', { class: `st ${f.status === 'ok' ? 'ok' : 'error'}`, text: f.status }))));
  fT.append(fb);
  $('#view-files').append(
    h('section', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h3', { text: 'Inspected files' }), h('span', { class: 'note', text: `${fmt(R.scan.entries)} project files scanned${R.scan.truncated ? ' (scan limit reached)' : ''}${R.options.includeUser ? ' · user scope included' : ''}` })),
      R.files.length ? h('div', { class: 'table-scroll' }, fT) : h('div', { class: 'panel-body' }, h('p', { class: 'explain', text: 'No Claude Code or Codex configuration files were found in this directory.' })),
    ),
  );

  // ── Routing ───────────────────────────
  function route() {
    const [view, target] = (location.hash.slice(1) || 'findings').split(':');
    if (target === 'all') for (const f of R.findings) open.add(f.id);
    else if (target) open.add(target);
    showView(view);
    renderFindings();
    const el = target && target !== 'all' ? document.getElementById(target) : null;
    if (el && el.getBoundingClientRect().top > innerHeight - 120) el.scrollIntoView({ block: 'center' });
  }
  const q = new URLSearchParams(location.search).get('q');
  if (q) {
    $('#f-q').value = q;
    state.q = q.trim().toLowerCase();
  }
  window.addEventListener('hashchange', route);
  route();
})();

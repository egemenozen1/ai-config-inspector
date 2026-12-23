#!/usr/bin/env node
// End-to-end UI verification and screenshot generation (dev only).
//   node scripts/ui-check.js            → checks + screenshots into docs/screenshots
//   node scripts/ui-check.js --no-shots → checks only
// Uses headless Chrome/Edge through the DevTools protocol (scripts/lib/cdp.js).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch } from './lib/cdp.js';
import { inspect } from '../src/inspect.js';
import { renderHtml } from '../src/render/html.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = !process.argv.includes('--no-shots');
const outDir = path.join(root, 'docs', 'screenshots');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aci-ui-'));
const now = new Date('2026-11-30T12:00:00Z');
const write = (name, dir, opts = {}) => {
  const file = path.join(tmp, name);
  fs.writeFileSync(file, renderHtml(inspect(dir, { now, ...opts })));
  return pathToFileURL(file).href;
};
const messy = write('messy.html', path.join(root, 'examples', 'messy-project'), { demo: true });
const clean = write('clean.html', path.join(root, 'examples', 'clean-project'));
fs.mkdirSync(path.join(tmp, 'empty'));
const empty = write('empty.html', path.join(tmp, 'empty'));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '✔' : '✖'} ${name}${detail ? ` — ${detail}` : ''}`);
};

// Static accessibility probe run inside the page.
const A11Y = `(() => {
  const issues = [];
  const name = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').trim();
  document.querySelectorAll('button, a[href]').forEach((el) => { if (!name(el)) issues.push('unnamed ' + el.tagName + '.' + el.className); });
  document.querySelectorAll('input, select').forEach((el) => { if (!el.getAttribute('aria-label') && !el.closest('label') && !el.id) issues.push('unlabelled ' + el.tagName); });
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); const dup = ids.filter((x, i) => ids.indexOf(x) !== i); if (dup.length) issues.push('duplicate ids ' + [...new Set(dup)].join(','));
  if (!document.querySelector('main')) issues.push('no main landmark');
  if (!document.querySelector('.skip')) issues.push('no skip link');
  const de = document.documentElement;
  if (de.scrollWidth > de.clientWidth + 1) issues.push('horizontal overflow ' + de.scrollWidth + '>' + de.clientWidth);
  return issues;
})()`;

const b = await launch();
try {
  // ── Desktop dark: every view ──
  const p = await b.newPage({ width: 1440, height: 1000, colorScheme: 'dark' });
  for (const [view, shot] of [['overview', 'overview.png'], ['findings?id=F005', 'findings.png'], ['instructions', 'instructions.png'], ['permissions', null], ['map', null], ['integrations', 'hooks-mcp.png'], ['files', null]]) {
    await p.goto(`${messy}?theme=dark#/${view}`, 700);
    const issues = await p.eval(A11Y);
    check(`a11y probe · ${view.split('?')[0]}`, issues.length === 0, issues.slice(0, 4).join('; '));
    if (shots && shot) await p.screenshot(path.join(outDir, shot));
  }

  // Elevation (signature drawing): floors, cross-agent bridges, datum and limit line
  await p.goto(`${messy}?theme=dark#/overview`, 1500);
  const elev = await p.eval(`({ floors: document.querySelectorAll('.elev .floor').length, bridges: document.querySelectorAll('.bridges path.bridge').length, tags: document.querySelectorAll('.bridge-tag').length, limit: !!document.querySelector('.tower.codex .limit'), over: document.querySelectorAll('.tower.codex .over').length })`);
  check('elevation draws both agents with floors and the Codex limit', elev.floors >= 15 && elev.limit && elev.over > 0, JSON.stringify(elev));
  check('cross-agent bridges connect the towers', elev.bridges === 3 && elev.tags === 3, `${elev.bridges} bridges`);
  const bridgeOk = await p.eval(`(() => { const pth = document.querySelector('.bridges path.bridge'); const b = pth.getBBox(); return b.width > 40; })()`);
  check('bridges span the gap between towers', bridgeOk);
  check('embedded font is loaded (no system fallback)', await p.eval(`document.fonts.check("16px 'Archivo ACI'")`));
  await p.eval(`document.querySelector('.bridge-tag').click()`);
  await new Promise((r) => setTimeout(r, 300));
  check('bridge opens the cross-agent findings', (await p.eval('location.hash')).includes('agent=shared'));
  check('title block names the current sheet', (await p.eval(`document.getElementById('titleblock').textContent`)).includes('02 / 07') && !!(await p.eval(`document.getElementById('titleblock').textContent`)));

  // Findings interactions
  await p.goto(`${messy}?theme=dark#/findings`, 600);
  const total = await p.eval(`document.querySelectorAll('.frow').length`);
  await p.eval(`(() => { const i = document.querySelector('.filters input[type=search]'); i.value = 'mcp'; i.dispatchEvent(new Event('input')); })()`);
  const filtered = await p.eval(`document.querySelectorAll('.frow').length`);
  check('search filters the findings list', filtered > 0 && filtered < total, `${total} → ${filtered}`);
  check('URL reflects filter state', (await p.eval('location.hash')).includes('q=mcp'));
  await p.eval(`document.querySelectorAll('.frow')[1].click()`);
  check('selecting a finding updates the detail panel', (await p.eval(`document.querySelector('#detail h2').textContent`)) === (await p.eval(`document.querySelectorAll('.frow')[1].querySelector('.t').textContent`)));
  await p.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }))`);
  check('j moves the selection', (await p.eval(`document.querySelectorAll('.frow')[2].getAttribute('aria-current')`)) === 'true');

  // Permission tester
  await p.goto(`${messy}?theme=dark#/permissions`, 600);
  await p.eval(`(() => { const i = document.querySelector('.tester input'); i.value = 'Bash(git status)'; i.dispatchEvent(new Event('input')); })()`);
  const dec = await p.eval(`document.querySelector('.verdict-box .dec').textContent`);
  check('permission tester explains deny precedence', dec === 'Denied', dec);
  check('matched rule is highlighted in the lanes', await p.eval(`!!document.querySelector('.rule.lit')`));
  await new Promise((r) => setTimeout(r, 700));
  const probe = await p.eval(`(() => { const t = document.querySelector('.probe .tip'); const lit = document.querySelector('.rule.lit').getBoundingClientRect(); const tr = t.getBoundingClientRect(); return { on: document.querySelector('.probe').classList.contains('on'), deny: t.classList.contains('deny'), dy: Math.abs((tr.top + tr.height / 2) - (lit.top + lit.height / 2)) }; })()`);
  check('probe drops to the deciding rule', probe.on && probe.deny && probe.dy < 4, JSON.stringify(probe));
  if (shots) await p.screenshot(path.join(outDir, 'permissions.png'));

  // Map focus
  await p.goto(`${messy}?theme=dark#/map`, 700);
  await p.eval(`[...document.querySelectorAll('.mnode')].find((n) => n.textContent.includes('.mcp.json')).click()`);
  const lit = await p.eval(`document.querySelectorAll('.edge.lit').length`);
  check('map node focus traces relationships', lit > 0, `${lit} edges`);
  if (shots) await p.screenshot(path.join(outDir, 'map.png'));

  // Command palette
  await p.goto(`${messy}?theme=dark#/overview`, 500);
  await p.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: '/' }))`);
  check('"/" opens the command palette', await p.eval(`document.getElementById('palette').open`));
  await p.eval(`(() => { const i = document.querySelector('.pal-in input'); i.value = 'shadowed'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); })()`);
  // The jump renders on hashchange: give a slow machine up to 3 s before judging.
  await p.eval(`new Promise((done) => { const t0 = Date.now(); const tick = () => (/shadowed/i.test(document.querySelector('#detail h2')?.textContent || '') || Date.now() - t0 > 3000 ? done(true) : setTimeout(tick, 50)); tick(); })`);
  check('palette jumps to the finding', (await p.eval('location.hash')).startsWith('#/findings') && /shadowed/i.test(await p.eval(`document.querySelector('#detail h2').textContent`)));

  // Downloads into a controlled temporary directory
  const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'aci-dl-'));
  await b.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
  await p.goto(`${messy}?theme=dark#/overview`, 400);
  await p.eval(`document.getElementById('export-json').click()`);
  await p.eval(`document.getElementById('export-md').click()`);
  let files = [];
  for (let i = 0; i < 40 && files.length < 2; i++) {
    await new Promise((r) => setTimeout(r, 150));
    files = fs.readdirSync(dl).filter((f) => !f.endsWith('.crdownload'));
  }
  const json = files.find((f) => f.endsWith('.json'));
  const md = files.find((f) => f.endsWith('.md'));
  let parsed = null;
  try {
    parsed = JSON.parse(fs.readFileSync(path.join(dl, json), 'utf8'));
  } catch {
    parsed = null;
  }
  check('JSON download is a valid sanitized report', parsed?.schema === 'ai-config-inspector/report@1', json || 'missing');
  check('Markdown download is the sanitized report', md && fs.readFileSync(path.join(dl, md), 'utf8').startsWith('# AI Config Inspector report'), md || 'missing');
  fs.rmSync(dl, { recursive: true, force: true });

  // Offline / CSP
  const external = p.requests.filter((u) => !u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:'));
  check('no network requests beyond the file itself', external.length === 0, external.slice(0, 3).join(', '));
  const errors = p.console.filter((c) => /error|exception/i.test(c.type));
  check('no console errors or CSP violations', errors.length === 0, errors.slice(0, 2).map((e) => e.text).join(' | '));
  // Theme toggle
  await p.goto(`${messy}?theme=dark#/overview`, 400);
  await p.eval(`document.getElementById('theme').click()`);
  await new Promise((r) => setTimeout(r, 300));
  check('theme toggle switches to Vellum (light)', (await p.eval('document.documentElement.dataset.theme')) === 'light');
  await p.eval(`localStorage.removeItem('aci-theme')`);
  await p.close();

  // ── Light theme ──
  const l = await b.newPage({ width: 1440, height: 1000, colorScheme: 'light' });
  await l.goto(`${messy}?theme=light#/overview`, 700);
  check('light theme applies', (await l.eval('document.documentElement.dataset.theme')) === 'light');
  if (shots) await l.screenshot(path.join(outDir, 'overview-light.png'));
  await l.goto(`${messy}?theme=light#/findings?id=F009`, 700);
  if (shots) await l.screenshot(path.join(outDir, 'findings-light.png'));
  await l.close();

  // ── Mobile ──
  const m = await b.newPage({ width: 390, height: 844, mobile: true, scale: 2, colorScheme: 'dark' });
  for (const v of ['overview', 'findings', 'instructions', 'permissions', 'map', 'integrations', 'files']) {
    await m.goto(`${messy}?theme=dark#/${v}`, 600);
    const issues = await m.eval(A11Y);
    check(`mobile layout · ${v}`, issues.length === 0, issues.slice(0, 3).join('; '));
    if (shots && v === 'overview') await m.screenshot(path.join(outDir, 'mobile-overview.png'));
  }
  await m.goto(`${messy}?theme=dark#/overview`, 900);
  check('mobile: elevation stacks towers and lists cross-agent links', await m.eval(`getComputedStyle(document.querySelector('.bridges')).display === 'none' && document.querySelectorAll('.links li').length === 3 && document.querySelector('.tower.codex').getBoundingClientRect().top > document.querySelector('.tower.claude').getBoundingClientRect().bottom`));
  await m.goto(`${messy}?theme=dark#/findings`, 600);
  await m.eval(`document.querySelectorAll('.frow')[0].click()`);
  await new Promise((r) => setTimeout(r, 400));
  check('mobile: finding opens as a full-screen sheet', await m.eval(`(() => { const d = document.getElementById('detail'); const r = d.getBoundingClientRect(); return d.classList.contains('open') && r.top <= 1 && r.height >= innerHeight - 1 && !!d.querySelector('h2')?.textContent; })()`));
  if (shots) await m.screenshot(path.join(outDir, 'mobile-finding.png'));
  await m.close();

  // ── Clean & empty states, reduced motion ──
  const c = await b.newPage({ width: 1280, height: 900, colorScheme: 'dark', reducedMotion: true });
  await c.goto(`${clean}#/overview`, 400);
  check('clean project shows the all-clear state', /All clear/.test(await c.eval(`document.querySelector('.verdict h2').textContent`)));
  await c.goto(`${empty}#/overview`, 400);
  check('empty directory shows guidance', /No Claude Code or Codex configuration/.test(await c.eval('document.body.innerText')));
  if (shots) await c.screenshot(path.join(outDir, 'empty-state.png'));
  const anim = await c.eval(`getComputedStyle(document.querySelector('.view.on')).animationName`);
  check('reduced motion disables animations', anim === 'none', anim);
  await c.close();
} finally {
  await b.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} UI checks passed`);
process.exitCode = failed.length ? 1 : 0;

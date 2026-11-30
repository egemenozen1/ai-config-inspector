// Self-contained HTML report. No external resources; a strict Content-Security-Policy
// (hash-pinned script and style, connect-src 'none') guarantees the page cannot
// make network requests. All configuration content is rendered as text by the
// client script, never as HTML.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { renderMarkdown } from './markdown.js';

// Normalize line endings: browsers hash inline content after CRLF→LF normalization.
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
const sha = (s) => `'sha256-${crypto.createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// JSON embedded in <script type="application/json"> must not contain "</script" or "<!--".
const embedJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

// Section-cut marker: the inspector "cuts through" configuration to show what it really does.
export const MARK = `<svg viewBox="0 0 36 32" aria-hidden="true"><path class="mk-red" d="M5 16a11 11 0 0 1 22 0z"/><circle class="mk-ring" cx="16" cy="16" r="11"/><path class="mk-line" d="M2.5 16h27"/><path class="mk-ink" d="M27.5 8.5 35 16l-7.5 7.5z"/></svg>`;

// The only web font (Archivo, SIL OFL 1.1, see fonts/OFL-Archivo.txt) is embedded so the
// report renders identically offline. Allowed by CSP via font-src data:.
function fontFace() {
  const b64 = fs.readFileSync(new URL('./fonts/archivo-latin-wdth.woff2', import.meta.url)).toString('base64');
  return `@font-face{font-family:'Archivo ACI';src:url(data:font/woff2;base64,${b64}) format('woff2');font-weight:100 900;font-stretch:62% 125%;font-style:normal;font-display:swap}
`;
}

function clientScript() {
  // The permission simulator is shared with the Node test suite; strip ESM syntax to inline it.
  const matcher = read('../permission-match.js').replace(/^export /gm, '');
  return `(() => {\n'use strict';\n${matcher}\n${read('./report.client.js')}\n})();`;
}

export function renderHtml(report) {
  const css = fontFace() + read('./report.css');
  const js = clientScript();
  const csp = ["default-src 'none'", `style-src ${sha(css)}`, `script-src ${sha(js)}`, 'img-src data:', 'font-src data:', "connect-src 'none'", "base-uri 'none'", "form-action 'none'"].join('; ');
  const title = `${report.project.name} · AI Config Inspector`;
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${escAttr(csp)}">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="dark light">
<meta name="theme-color" content="#0c1824" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#f2f0e8" media="(prefers-color-scheme: light)">
<meta name="generator" content="ai-config-inspector ${escAttr(report.tool.version)}">
<title>${escAttr(title)}</title>
<style>${css}</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="masthead">
  <a class="brand" href="#/overview" aria-label="AI Config Inspector, overview">${MARK}<span class="wm"><b>AI Config Inspector</b><span translate="no">Plan check · v${escAttr(report.tool.version)}</span></span></a>
  <nav class="sheets" id="nav" aria-label="Sheets"></nav>
  <div class="tools">
    <button class="cmdk" id="cmdk" type="button" aria-label="Search findings, files and rules" aria-haspopup="dialog"></button>
    <button class="btn" id="export-md" type="button"></button>
    <button class="btn ink" id="export-json" type="button"></button>
    <button class="btn icon" id="theme" type="button" aria-label="Toggle color theme"></button>
  </div>
</header>
<main class="drawing" id="main" tabindex="-1">
  <div class="sheet-head">
    <div class="sheet-no" id="sheet-no" aria-hidden="true"></div>
    <div><h1 id="view-title">Overview</h1><div id="crumb"></div></div>
    <div class="scale" id="scale" aria-hidden="true"></div>
  </div>
  <section class="view" id="v-overview" aria-labelledby="view-title"></section>
  <section class="view" id="v-findings" aria-labelledby="view-title"></section>
  <section class="view" id="v-instructions" aria-labelledby="view-title"></section>
  <section class="view" id="v-permissions" aria-labelledby="view-title"></section>
  <section class="view" id="v-map" aria-labelledby="view-title"></section>
  <section class="view" id="v-integrations" aria-labelledby="view-title"></section>
  <section class="view" id="v-files" aria-labelledby="view-title"></section>
</main>
<footer class="titleblock" id="titleblock" aria-label="Report details"></footer>
<dialog class="palette" id="palette" aria-label="Command palette"></dialog>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="aci-data">${embedJson(report)}</script>
<script type="application/json" id="aci-md">${embedJson(renderMarkdown(report))}</script>
<script>${js}</script>
</body>
</html>
`;
}

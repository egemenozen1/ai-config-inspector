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

export const MARK = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect class="mark-bg" x="0" y="0" width="32" height="32" rx="9"/><path class="mark-corner" d="M8 13V9.5A1.5 1.5 0 0 1 9.5 8H13M19 8h3.5A1.5 1.5 0 0 1 24 9.5V13M24 19v3.5a1.5 1.5 0 0 1-1.5 1.5H19M13 24H9.5A1.5 1.5 0 0 1 8 22.5V19"/><rect class="mark-dot" x="13.5" y="13.5" width="5" height="5" rx="1.4"/></svg>`;

function clientScript() {
  // The permission simulator is shared with the Node test suite; strip ESM syntax to inline it.
  const matcher = read('../permission-match.js').replace(/^export /gm, '');
  return `(() => {\n'use strict';\n${matcher}\n${read('./report.client.js')}\n})();`;
}

export function renderHtml(report) {
  const css = read('./report.css');
  const js = clientScript();
  const csp = ["default-src 'none'", `style-src ${sha(css)}`, `script-src ${sha(js)}`, 'img-src data:', "connect-src 'none'", "base-uri 'none'", "form-action 'none'"].join('; ');
  const title = `${report.project.name} · AI Config Inspector`;
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${escAttr(csp)}">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="dark light">
<meta name="theme-color" content="#0a0c08" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#f3f4ee" media="(prefers-color-scheme: light)">
<meta name="generator" content="ai-config-inspector ${escAttr(report.tool.version)}">
<title>${escAttr(title)}</title>
<style>${css}</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="shell">
  <aside class="side" aria-label="Report navigation">
    <a class="brand" href="#/overview" aria-label="AI Config Inspector overview">${MARK}<div><b>AI Config Inspector</b><span translate="no">v${escAttr(report.tool.version)} · local</span></div></a>
    <div class="project" id="project"></div>
    <nav class="nav" id="nav" aria-label="Sections"></nav>
    <div class="side-foot">
      <div class="guarantee" id="guarantee"></div>
    </div>
  </aside>
  <div class="main">
    <header class="topbar">
      <div><h1 id="view-title">Overview</h1><div class="crumb" id="crumb"></div></div>
      <div class="spacer"></div>
      <button class="cmdk" id="cmdk" type="button" aria-label="Search findings, files and rules" aria-haspopup="dialog"></button>
      <button class="btn" id="export-md" type="button"></button>
      <button class="btn primary" id="export-json" type="button"></button>
      <button class="btn icon" id="theme" type="button" aria-label="Toggle color theme"></button>
    </header>
    <main class="content" id="main" tabindex="-1">
      <section class="view" id="v-overview" aria-labelledby="view-title"></section>
      <section class="view" id="v-findings" aria-labelledby="view-title"></section>
      <section class="view" id="v-instructions" aria-labelledby="view-title"></section>
      <section class="view" id="v-permissions" aria-labelledby="view-title"></section>
      <section class="view" id="v-map" aria-labelledby="view-title"></section>
      <section class="view" id="v-integrations" aria-labelledby="view-title"></section>
      <section class="view" id="v-files" aria-labelledby="view-title"></section>
    </main>
  </div>
</div>
<dialog class="palette" id="palette" aria-label="Command palette"></dialog>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="aci-data">${embedJson(report)}</script>
<script type="application/json" id="aci-md">${embedJson(renderMarkdown(report))}</script>
<script>${js}</script>
</body>
</html>
`;
}

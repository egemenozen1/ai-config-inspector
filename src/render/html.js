// Self-contained HTML report. No external resources; a strict Content-Security-Policy
// (hash-pinned script and style, connect-src 'none') guarantees the page cannot
// make network requests.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { renderMarkdown } from './markdown.js';

// Normalize line endings: browsers hash inline content after CRLF→LF normalization.
const read = (name) => fs.readFileSync(new URL(name, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
const sha = (s) => `'sha256-${crypto.createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// JSON embedded in <script type="application/json"> must not contain "</script" or "<!--".
const embedJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect class="logo-bg" x="1" y="1" width="30" height="30" rx="9"/><circle class="logo-lens" cx="14.5" cy="14.5" r="6.5"/><path class="logo-lens" d="M19.5 19.5l5 5"/><path class="logo-check" d="M11.8 14.6l2 2 3.6-4"/></svg>`;

export function renderHtml(report) {
  const css = read('./report.css');
  const js = read('./report.client.js');
  const csp = [
    "default-src 'none'",
    `style-src ${sha(css)}`,
    `script-src ${sha(js)}`,
    'img-src data:',
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  const title = `AI Config Inspector · ${report.project.name}`;
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${escAttr(csp)}">
<meta name="referrer" content="no-referrer">
<meta name="generator" content="ai-config-inspector ${escAttr(report.tool.version)}">
<title>${escAttr(title)}</title>
<style>${css}</style>
</head>
<body>
<header class="topbar"><div class="wrap">
  <div class="brand">${LOGO}<span>AI Config Inspector</span><small>local report</small></div>
  <div class="crumb"><span class="meta">/</span><b id="project"></b><span class="meta" id="meta"></span></div>
  <div class="spacer"></div>
  <button class="btn" id="export-md" type="button" title="Download a sanitized Markdown report"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/></svg><span class="lbl">Markdown</span></button>
  <button class="btn primary" id="export-json" type="button" title="Download the sanitized report as JSON"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/></svg><span class="lbl">JSON</span></button>
  <button class="btn icon-btn" id="theme" type="button" aria-label="Toggle theme"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z"/></svg></button>
</div></header>
<main class="wrap">
  <section class="hero">
    <div class="verdict" id="verdict"></div>
    <div class="agents" id="agents"></div>
  </section>
  <nav class="tabs" id="tabs" role="tablist" aria-label="Report sections">
    <button class="tab" role="tab" id="tab-findings" aria-controls="view-findings">Findings <span class="count"></span></button>
    <button class="tab" role="tab" id="tab-instructions" aria-controls="view-instructions">Instructions</button>
    <button class="tab" role="tab" id="tab-permissions" aria-controls="view-permissions">Permissions <span class="count"></span></button>
    <button class="tab" role="tab" id="tab-integrations" aria-controls="view-integrations">Hooks &amp; MCP <span class="count"></span></button>
    <button class="tab" role="tab" id="tab-files" aria-controls="view-files">Files <span class="count"></span></button>
  </nav>
  <section class="view" id="view-findings" role="tabpanel" aria-labelledby="tab-findings">
    <div class="toolbar">
      <label class="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg><span class="sr">Search findings</span><input id="f-q" type="search" placeholder="Search findings, files, rules…  ( / )" autocomplete="off"></label>
      <div class="seg" id="f-sev" role="group" aria-label="Severity"></div>
      <div class="seg" id="f-conf" role="group" aria-label="Confidence"></div>
      <select id="f-agent" aria-label="Agent"><option value="all">All agents</option><option value="claude">Claude Code</option><option value="codex">Codex</option></select>
      <select id="f-cat" aria-label="Category"><option value="all">All categories</option></select>
      <select id="f-group" aria-label="Group by"><option value="file">Group by file</option><option value="category">Group by category</option><option value="severity">Group by severity</option></select>
    </div>
    <div class="result-meta"><span id="f-count"></span><button class="linkish" id="expand-all" type="button">Expand all</button></div>
    <div id="f-list"></div>
  </section>
  <section class="view" id="view-instructions" role="tabpanel" aria-labelledby="tab-instructions" hidden></section>
  <section class="view" id="view-permissions" role="tabpanel" aria-labelledby="tab-permissions" hidden></section>
  <section class="view" id="view-integrations" role="tabpanel" aria-labelledby="tab-integrations" hidden></section>
  <section class="view" id="view-files" role="tabpanel" aria-labelledby="tab-files" hidden></section>
</main>
<footer><div class="wrap">
  <div class="privacy"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>Generated locally and read-only. This page makes no network requests, and values that may be private are redacted.</div>
  <div>Token counts are estimates (~4 characters per token).</div>
</div></footer>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="aci-data">${embedJson(report)}</script>
<script type="application/json" id="aci-md">${embedJson(renderMarkdown(report))}</script>
<script>${js}</script>
</body>
</html>
`;
}

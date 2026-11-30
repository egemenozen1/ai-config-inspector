#!/usr/bin/env node
// AI Config Inspector CLI. Read-only: the only files it writes are the report
// files you explicitly ask for with --html/--json/--md/--out.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inspect, VERSION } from '../src/inspect.js';
import { renderText } from '../src/render/text.js';
import { renderMarkdown } from '../src/render/markdown.js';
import { renderHtml } from '../src/render/html.js';

const HELP = `AI Config Inspector ${VERSION}
Local-first, read-only inspector for Claude Code and Codex project configuration.

Usage
  aci [dir] [options]
  aci demo [--no-open]  Open a report for a bundled synthetic project (to inspect a folder named "demo", use ./demo)

Output
  --html [file]        Write the interactive HTML report (default: ai-config-report.html)
  --json <file>        Write the sanitized JSON report
  --md <file>          Write the sanitized Markdown report
  --format <fmt>       Print to stdout as text (default), json, md or html
  --out <file>         Write --format output to a file instead of stdout
  --open               Open the HTML report in your browser after writing it
  -v, --verbose        Show evidence lines in terminal output
  --no-color           Disable colors

Scope
  --include-user       Also inspect ~/.claude and ~/.codex (opt-in; still read-only)
  --ignore <glob>      Skip matching paths, e.g. --ignore "fixtures/**" (repeatable)

Exit codes
  --fail-on <level>    Exit 1 when findings at this level or above exist:
                       error (default), warning, info, none
  Exit 2 means a usage or runtime error.

Examples
  aci                                  Inspect the current directory
  aci ./my-repo --html --open          Build and open the interactive report
  aci . --format json --fail-on warning > report.json
`;

function parseArgs(argv) {
  const o = { dir: '.', format: 'text', failOn: 'error', ignore: [], color: process.stdout.isTTY && !process.env.NO_COLOR };
  const takesValue = (i, flag) => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Error(`${flag} requires a value`);
    return v;
  };
  let positional = 0;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '-h':
      case '--help':
        o.help = true;
        break;
      case '--version':
        o.version = true;
        break;
      case '--html':
        o.html = argv[i + 1] && !argv[i + 1].startsWith('-') && /\.html?$/i.test(argv[i + 1]) ? argv[++i] : 'ai-config-report.html';
        break;
      case '--json':
        o.json = takesValue(i, a);
        i++;
        break;
      case '--md':
        o.md = takesValue(i, a);
        i++;
        break;
      case '--format':
        o.format = takesValue(i, a);
        i++;
        if (!['text', 'json', 'md', 'html'].includes(o.format)) throw new Error(`Unknown format "${o.format}"`);
        break;
      case '--out':
        o.out = takesValue(i, a);
        i++;
        break;
      case '--fail-on':
        o.failOn = takesValue(i, a);
        i++;
        if (!['error', 'warning', 'info', 'none'].includes(o.failOn)) throw new Error(`Unknown --fail-on level "${o.failOn}"`);
        break;
      case '--ignore':
        o.ignore.push(takesValue(i, a));
        i++;
        break;
      case '--no-open':
        o.noOpen = true;
        break;
      case '--open':
        o.open = true;
        break;
      case '--include-user':
        o.includeUser = true;
        break;
      case '-v':
      case '--verbose':
        o.verbose = true;
        break;
      case '--no-color':
        o.color = false;
        break;
      default:
        if (a.startsWith('-')) throw new Error(`Unknown option ${a}`);
        if (positional++) throw new Error(`Unexpected argument ${a}`);
        o.dir = a;
    }
  }
  return o;
}

function openFile(file) {
  const abs = path.resolve(file);
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', abs]] : process.platform === 'darwin' ? ['open', [abs]] : ['xdg-open', [abs]];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true }).unref();
  } catch {
    /* opening is best-effort */
  }
}

function write(file, content) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
}

function main() {
  let o;
  try {
    o = parseArgs(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`aci: ${e.message}\nRun "aci --help" for usage.\n`);
    return 2;
  }
  if (o.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (o.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }
  // `aci demo`: a full report for the bundled synthetic project, written to the temp directory.
  if (o.dir === 'demo') {
    o.demo = true;
    o.dir = fileURLToPath(new URL('../examples/messy-project', import.meta.url));
    o.html ||= path.join(os.tmpdir(), 'ai-config-inspector-demo.html');
    o.open = !o.noOpen;
    o.failOn = 'none';
  }
  let report;
  try {
    report = inspect(o.dir, { includeUser: o.includeUser, ignore: o.ignore, demo: o.demo });
  } catch (e) {
    process.stderr.write(`aci: ${e.code === 'ENOENT' ? `directory not found: ${o.dir}` : e.message}\n`);
    return 2;
  }

  const renderers = { text: () => renderText(report, { color: o.color && !o.out, verbose: o.verbose }), json: () => JSON.stringify(report, null, 2) + '\n', md: () => renderMarkdown(report), html: () => renderHtml(report) };
  const written = [];
  try {
    if (o.html) {
      write(o.html, renderHtml(report));
      written.push(o.html);
    }
    if (o.json) {
      write(o.json, renderers.json());
      written.push(o.json);
    }
    if (o.md) {
      write(o.md, renderers.md());
      written.push(o.md);
    }
    const main = renderers[o.format]();
    if (o.out) {
      write(o.out, main);
      written.push(o.out);
    } else process.stdout.write(main);
  } catch (e) {
    process.stderr.write(`aci: could not write report: ${e.message}\n`);
    return 2;
  }
  for (const f of written) process.stderr.write(`Report written to ${f}\n`);
  if (o.open && o.html) openFile(o.html);

  const s = report.summary;
  const failing = { error: s.errors, warning: s.errors + s.warnings, info: s.errors + s.warnings + s.infos, none: 0 }[o.failOn];
  return failing > 0 ? 1 : 0;
}

process.exitCode = main();

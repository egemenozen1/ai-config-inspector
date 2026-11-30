#!/usr/bin/env node
// Regenerates README screenshots from the synthetic examples using a locally
// installed Chromium-based browser in headless mode (Chrome or Edge).
// Usage: node scripts/screenshots.js   (set BROWSER=/path/to/chrome to override)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inspect } from '../src/inspect.js';
import { renderHtml } from '../src/render/html.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'docs', 'screenshots');
fs.mkdirSync(outDir, { recursive: true });

const candidates = [
  process.env.BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const browser = candidates.find((p) => fs.existsSync(p));
if (!browser) {
  console.error('No Chromium-based browser found. Set BROWSER=/path/to/chrome.');
  process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aci-shots-'));
const report = path.join(tmp, 'report.html');
const r = inspect(path.join(root, 'examples', 'messy-project'), { now: new Date('2026-11-30T12:00:00Z') });
fs.writeFileSync(report, renderHtml(r));
const url = pathToFileURL(report).href;

const shots = [
  ['overview.png', `${url}?theme=dark#findings`, '1440,1180'],
  ['finding-detail.png', `${url}?theme=dark&q=hook#findings:F005`, '1440,1180'],
  ['instructions.png', `${url}?theme=dark#instructions`, '1440,1080'],
  ['permissions-light.png', `${url}?theme=light#permissions`, '1440,1180'],
  ['mobile.png', `${url}?theme=dark#findings`, '500,1100'],
];
for (const [name, target, size] of shots) {
  const file = path.join(outDir, name);
  const res = spawnSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${path.join(tmp, 'profile')}`, `--window-size=${size}`, '--force-device-scale-factor=1', '--virtual-time-budget=2000', `--screenshot=${file}`, target], { encoding: 'utf8' });
  console.log(fs.existsSync(file) ? `✔ ${name}` : `✖ ${name}\n${res.stderr}`);
}
fs.rmSync(tmp, { recursive: true, force: true });

#!/usr/bin/env node
// Ad-hoc screenshot helper: node scripts/shot.js <url-or-file> <out.png> [width] [height] [--full] [--mobile] [--light]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './lib/cdp.js';

const [target, out, w = '1440', h = '1000', ...flags] = process.argv.slice(2);
const url = /^[a-z]+:/i.test(target) ? target : pathToFileURL(path.resolve(target)).href;
const b = await launch();
try {
  const p = await b.newPage({ width: +w, height: +h, mobile: flags.includes('--mobile'), colorScheme: flags.includes('--light') ? 'light' : 'dark' });
  await p.goto(url);
  await p.screenshot(out, { fullPage: flags.includes('--full') });
  const errors = p.console.filter((c) => /error|exception/.test(c.type));
  console.log(`✔ ${out}${errors.length ? `  console: ${errors.map((e) => e.text).join(' | ')}` : ''}`);
} finally {
  await b.close();
}

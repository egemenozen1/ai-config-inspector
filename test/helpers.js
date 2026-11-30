import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXAMPLES = path.join(ROOT, 'examples');

/** Create a temporary project from a {relPath: content} map. */
export function project(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aci-test-'));
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
  }
  return dir;
}

export const ids = (report) => report.findings.map((f) => f.ruleId);
export const find = (report, ruleId) => report.findings.filter((f) => f.ruleId === ruleId);

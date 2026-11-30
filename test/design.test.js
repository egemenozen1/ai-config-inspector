// Guards the report's colour tokens against WCAG 2.2 AA contrast regressions.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './helpers.js';

const css = fs.readFileSync(path.join(ROOT, 'src', 'render', 'report.css'), 'utf8');
function tokens(selector) {
  const block = css.slice(css.indexOf(selector)).match(/\{([\s\S]*?)\}/)[1];
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const dark = tokens(':root {');
const light = { ...dark, ...tokens(":root[data-theme='light']") };

for (const [name, t] of [['dark', dark], ['light', light]]) {
  test(`${name} theme: text tokens meet 4.5:1 on every surface`, () => {
    for (const fg of ['ink', 'ink-2', 'ink-3', 'red', 'amber', 'cyan'])
      for (const bg of ['paper', 'sheet', 'well', 'wash']) {
        const r = ratio(t[fg], t[bg]);
        assert.ok(r >= 4.5, `--${fg} on --${bg}: ${r.toFixed(2)}:1`);
      }
  });
  test(`${name} theme: graphics meet 3:1 against their track`, () => {
    for (const fg of ['red', 'amber', 'cyan', 'ink-2']) {
      const r = ratio(t[fg], t.track);
      assert.ok(r >= 3, `--${fg} on --track: ${r.toFixed(2)}:1`);
    }
  });
}

for (const [name, t] of [['dark', dark], ['light', light]])
  test(`${name} theme: primary (ink) button text meets 4.5:1`, () => {
    assert.ok(ratio(t['btn-ink'], t.btn) >= 4.5);
  });

test('report embeds its font and allows it via font-src data: only', async () => {
  const { renderHtml } = await import('../src/render/html.js');
  const { inspect } = await import('../src/inspect.js');
  const html = renderHtml(inspect(path.join(ROOT, 'examples', 'clean-project')));
  assert.ok(html.includes("@font-face{font-family:'Archivo ACI';src:url(data:font/woff2;base64,"), 'font embedded as a data URI');
  assert.match(html, /font-src data:/);
  assert.ok(fs.existsSync(path.join(ROOT, 'src', 'render', 'fonts', 'OFL-Archivo.txt')), 'font licence ships with the font');
});

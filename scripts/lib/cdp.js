// Minimal Chrome DevTools Protocol client for dev scripts (screenshots, UI checks).
// Uses only Node built-ins (child_process + global WebSocket, Node >= 22) and a
// locally installed Chrome or Edge. Not part of the published package.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export function findBrowser() {
  const candidates = [
    process.env.BROWSER,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export async function launch() {
  const exe = findBrowser();
  if (!exe) throw new Error('No Chromium-based browser found. Set BROWSER=/path/to/chrome.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aci-cdp-'));
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('Browser did not start')), 20000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(t);
        resolve(m[1]);
      }
    });
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method) for (const l of listeners) l(msg);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
    });
  const on = (fn) => listeners.push(fn);

  async function newPage({ width = 1440, height = 1000, mobile = false, scale = 1, colorScheme, reducedMotion } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => send(m, p, sessionId);
    const console = [];
    const requests = [];
    on((msg) => {
      if (msg.sessionId !== sessionId) return;
      if (msg.method === 'Runtime.consoleAPICalled') console.push({ type: msg.params.type, text: msg.params.args.map((a) => a.value ?? a.description).join(' ') });
      if (msg.method === 'Runtime.exceptionThrown') console.push({ type: 'exception', text: msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text });
      if (msg.method === 'Log.entryAdded') console.push({ type: msg.params.entry.level, text: msg.params.entry.text });
      if (msg.method === 'Network.requestWillBeSent') requests.push(msg.params.request.url);
    });
    await s('Page.enable');
    // A background target gets no animation frames; bring it to front so motion settles before screenshots.
    await s('Page.bringToFront');
    await s('Runtime.enable');
    await s('Log.enable');
    await s('Network.enable');
    await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
    if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true });
    const features = [];
    if (colorScheme) features.push({ name: 'prefers-color-scheme', value: colorScheme });
    if (reducedMotion) features.push({ name: 'prefers-reduced-motion', value: 'reduce' });
    if (features.length) await s('Emulation.setEmulatedMedia', { features });
    const page = {
      console,
      requests,
      send: s,
      async goto(url, settle = 900) {
        // Hash-only navigations fire navigatedWithinDocument instead of a load event.
        let done;
        const loaded = new Promise((r) => (done = r));
        on((m) => m.sessionId === sessionId && (m.method === 'Page.loadEventFired' || m.method === 'Page.navigatedWithinDocument') && done());
        const timer = setTimeout(done, 8000);
        await s('Page.navigate', { url });
        await loaded;
        clearTimeout(timer);
        await new Promise((r) => setTimeout(r, settle));
      },
      async eval(expression) {
        const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      },
      async screenshot(file, { fullPage = false } = {}) {
        let clip;
        if (fullPage) {
          const { contentSize } = await s('Page.getLayoutMetrics');
          clip = { x: 0, y: 0, width, height: Math.ceil(contentSize.height), scale: 1 };
        }
        const { data } = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage, ...(clip ? { clip } : {}) });
        fs.writeFileSync(file, Buffer.from(data, 'base64'));
      },
      close: () => send('Target.closeTarget', { targetId }),
    };
    return page;
  }

  async function close() {
    try {
      await send('Browser.close');
    } catch {
      /* already closed */
    }
    proc.kill();
    setTimeout(() => fs.rmSync(profile, { recursive: true, force: true }), 500);
  }

  return { send, newPage, close };
}

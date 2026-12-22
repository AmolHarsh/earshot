import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { platform, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** A very small Chrome driver (DevTools protocol over WebSocket), so the checks need no extra packages. */

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (platform() === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  for (const c of ['google-chrome', 'chromium', 'chromium-browser']) {
    try { return execFileSync('which', [c], { encoding: 'utf8' }).trim(); } catch { /* try the next one */ }
  }
  for (const c of ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome']) if (existsSync(c)) return c;
  throw new Error('Chrome was not found. Set CHROME_PATH to the Chrome or Chromium executable.');
}

class Page {
  constructor(socket) {
    this.socket = socket; this.id = 0; this.pending = new Map(); this.errors = [];
    socket.addEventListener('message', (e) => {
      const m = JSON.parse(String(e.data));
      if (m.method === 'Runtime.exceptionThrown') this.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') this.errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      if (m.error) p.reject(new Error(`${p.method}: ${m.error.message}`)); else p.resolve(m.result ?? {});
    });
  }
  call(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => { this.pending.set(id, { method, resolve, reject }); this.socket.send(JSON.stringify({ id, method, params })); });
  }
  async eval(expression) {
    const r = await this.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  async screenshot() { return Buffer.from((await this.call('Page.captureScreenshot', { format: 'png' })).data, 'base64'); }
}

export async function withChrome(fn, { width = 1440, height = 810, args = [] } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'earshot-chrome-'));
  const child = spawn(chromePath(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, `--window-size=${width},${height}`,
    '--no-first-run', '--no-default-browser-check', '--mute-audio', '--autoplay-policy=no-user-gesture-required', ...args, 'about:blank'], { stdio: 'ignore' });
  try {
    let port = null;
    for (let i = 0; i < 100 && !port; i++) {
      await sleep(100);
      try { port = (await readFile(join(dir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; } catch { /* still starting */ }
    }
    if (!port) throw new Error('Chrome did not start.');
    const open = async (url) => {
      const t = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();
      const ws = new WebSocket(t.webSocketDebuggerUrl);
      await new Promise((ok, no) => { ws.addEventListener('open', ok, { once: true }); ws.addEventListener('error', no, { once: true }); });
      const page = new Page(ws);
      await page.call('Runtime.enable'); await page.call('Page.enable');
      await page.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      return page;
    };
    return await fn({ open });
  } finally {
    child.kill();
    await sleep(300);
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

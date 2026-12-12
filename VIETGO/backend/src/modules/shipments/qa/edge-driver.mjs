import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export async function eventually(label, predicate) {
  const end = Date.now() + 14_000;
  let lastError;
  while (Date.now() < end) {
    try {
      const result = await predicate();
      if (result) return result;
    } catch (error) { lastError = error; }
    await sleep(65);
  }
  throw new Error(`Timed out: ${label}`, { cause: lastError });
}

export async function withEdge(run) {
  const temp = await realpath(tmpdir());
  const profile = await mkdtemp(join(temp, 'vietgo-shipment-browser-'));
  const executable = process.env.SHIPMENTS_TEST_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const processHandle = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking',
    '--disable-extensions', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let spawnError;
  processHandle.on('error', (error) => { spawnError = error; });
  let socket;
  try {
    const port = await eventually('Edge DevTools', async () => {
      if (spawnError) throw spawnError;
      return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0];
    });
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    socket = new WebSocket(targets.find(({ type }) => type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let serial = 0;
    const pending = new Map();
    const listeners = new Map();
    const errors = [];
    const requests = [];
    const byId = new Map();

    function send(method, params = {}) {
      const id = ++serial;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 12_000);
        pending.set(id, { resolve, reject, timer });
        socket.send(JSON.stringify({ id, method, params }));
      });
    }

    socket.addEventListener('message', ({ data }) => {
      const packet = JSON.parse(data);
      if (packet.method === 'Runtime.exceptionThrown') errors.push(packet.params.exceptionDetails.exception?.description ?? packet.params.exceptionDetails.text);
      if (packet.method === 'Network.requestWillBeSent') {
        const { requestId, request } = packet.params;
        const url = new URL(request.url);
        if (url.pathname.startsWith('/api/v1/')) {
          const entry = { method: request.method, path: `${url.pathname}${url.search}`, body: request.postData, authorized: Object.keys(request.headers).some((key) => key.toLowerCase() === 'authorization') };
          requests.push(entry);
          byId.set(requestId, entry);
        }
      }
      if (packet.method === 'Network.responseReceived') {
        const entry = byId.get(packet.params.requestId);
        if (entry) entry.status = packet.params.response.status;
      }
      const listener = listeners.get(packet.method);
      if (listener) void Promise.resolve().then(() => listener(packet.params)).catch((error) => errors.push(String(error)));
      const call = pending.get(packet.id);
      if (!call) return;
      pending.delete(packet.id);
      clearTimeout(call.timer);
      if (packet.error) call.reject(new Error(packet.error.message));
      else call.resolve(packet.result);
    });
    socket.addEventListener('close', () => {
      for (const call of pending.values()) { clearTimeout(call.timer); call.reject(new Error('Edge disconnected')); }
      pending.clear();
    });

    async function js(expression) {
      const packet = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (packet.exceptionDetails) throw new Error(packet.exceptionDetails.exception?.description ?? packet.exceptionDetails.text);
      return packet.result.value;
    }

    const button = (name) => `Array.from(document.querySelectorAll('button')).find(b=>b.getClientRects().length&&(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(name)})`;
    const has = (value) => eventually(value, () => js(`document.body.innerText.includes(${JSON.stringify(value)})`));
    const click = (name, twice = false) => eventually(`button ${name}`, () => js(`(()=>{
      const b=${button(name)}; if (!b || b.disabled) return false; b.click(); ${twice ? 'b.click();' : ''} return true;
    })()`));
    const select = (id, value) => js(`(()=>{const n=document.getElementById(${JSON.stringify(id)});n.value=${JSON.stringify(value)};n.dispatchEvent(new Event('change',{bubbles:true}));})()`);

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false });
    try {
      await run({ send, js, has, click, button, select, requests, on: (event, listener) => listeners.set(event, listener), off: (event) => listeners.delete(event) });
      assert.deepEqual(errors, [], 'Browser runtime and CDP handlers');
    } finally {
      await send('Browser.close').catch(() => {});
    }
  } finally {
    socket?.close();
    if (processHandle.exitCode === null && !spawnError) processHandle.kill();
    const cleanup = await realpath(profile);
    assert.equal(dirname(cleanup), temp);
    assert.ok(basename(cleanup).startsWith('vietgo-shipment-browser-'));
    await rm(cleanup, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
}

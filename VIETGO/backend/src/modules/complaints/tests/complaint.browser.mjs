import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startComplaintTestApp } from './complaint-test-app.ts';

const databaseUrl = process.env.COMPLAINT_TEST_DATABASE_URL;
assert.ok(databaseUrl, 'Set COMPLAINT_TEST_DATABASE_URL to a fresh disposable database');
const browserPath = process.env.COMPLAINT_TEST_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const frontendRoot = fileURLToPath(new URL('../../../../../frontend/', import.meta.url));
const port = 5187;
const origin = `http://127.0.0.1:${port}`;
const temp = await realpath(tmpdir());
const workspace = await mkdtemp(join(temp, 'vietgo-complaint-browser-'));
const profile = join(workspace, 'profile');
const files = join(workspace, 'evidence');
const downloads = join(workspace, 'downloads');
await mkdir(downloads);
process.env.COMPLAINT_EVIDENCE_DIR = files;

async function waitFor(label, check) {
  const deadline = Date.now() + 12_000;
  let lastError;
  while (Date.now() < deadline) {
    try { if (await check()) return; } catch (error) { lastError = error; }
    await sleep(100);
  }
  throw new Error(`Timed out: ${label}`, { cause: lastError });
}

async function devtools() {
  const activeFile = join(profile, 'DevToolsActivePort');
  let debugPort;
  await waitFor('Chromium debugging port', async () => {
    debugPort = (await readFile(activeFile, 'utf8')).split(/\r?\n/)[0];
    return debugPort;
  });
  const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const socket = new WebSocket(pages.find((page) => page.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let serial = 0;
  const requests = new Map();
  const listeners = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.method) listeners.get(message.method)?.(message.params);
    const pending = requests.get(message.id);
    if (!pending) return;
    requests.delete(message.id);
    clearTimeout(pending.timer);
    if (message.error) pending.reject(new Error(message.error.message));
    else pending.resolve(message.result);
  });
  socket.addEventListener('close', () => {
    for (const { reject, timer } of requests.values()) {
      clearTimeout(timer);
      reject(new Error('Chromium disconnected'));
    }
    requests.clear();
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++serial;
    const timer = setTimeout(() => { requests.delete(id); reject(new Error(`DevTools timeout: ${method}`)); }, 10_000);
    requests.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
  return { socket, send, on: (method, handler) => listeners.set(method, handler) };
}

let application;
let vite;
let edge;
let cdp;
let passed = 0;
try {
  application = await startComplaintTestApp(databaseUrl, origin);
  process.env.VITE_API_MODE = 'api';
  process.env.VITE_API_BASE_URL = application.base;
  process.env.VITE_COMPLAINT_E2E = '1';
  const resolveFrontend = createRequire(join(frontendRoot, 'package.json'));
  const { createServer } = await import(pathToFileURL(resolveFrontend.resolve('vite')).href);
  vite = await createServer({
    root: frontendRoot, cacheDir: join(workspace, 'vite-cache'), envDir: workspace,
    configFile: join(frontendRoot, 'vite.config.ts'), server: { host: '127.0.0.1', port, strictPort: true },
  });
  await vite.listen();

  edge = spawn(browserPath, [
    '--headless=new', '--disable-gpu', '--disable-background-networking', '--disable-component-update',
    '--no-first-run', '--disable-sync', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  edge.on('error', () => {});
  cdp = await devtools();
  const { send } = cdp;
  await send('Page.enable');
  await send('Network.enable');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  const requests = [];
  const responses = [];
  cdp.on('Network.requestWillBeSent', ({ request }) => {
    if (request.url.startsWith(application.base)) requests.push({ url: request.url, method: request.method });
  });
  cdp.on('Network.responseReceived', ({ response }) => {
    if (response.url.startsWith(application.base)) responses.push({ url: response.url, status: response.status });
  });
  const read = async (fn, ...args) => {
    const result = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  const waitText = (text) => waitFor(text, () => read((value) => document.querySelector('main')?.innerText.includes(value), text));
  const waitDetail = (text) => waitFor(`ticket detail: ${text}`, () => read((value) =>
    document.querySelector('section[aria-label="Chi tiết khiếu nại"]')?.innerText.includes(value), text));
  const click = async (label) => {
    await waitFor(`enabled button: ${label}`, () => read((value) => {
      const button = [...document.querySelectorAll('main button')].find((item) => item.textContent.trim() === value || item.getAttribute('aria-label') === value);
      if (!button || button.disabled) return false;
      button.click();
      return true;
    }, label));
  };
  const chooseTicket = (code) => waitFor(`ticket ${code}`, () => read((value) => {
    const row = [...document.querySelectorAll('main section[aria-label="Danh sách khiếu nại"] button')].find((button) => button.textContent.includes(value));
    if (!row) return false;
    row.click();
    return true;
  }, code));
  async function fill(label, value) {
    await waitFor(`field: ${label}`, () => read((name, content) => {
      const control = [...document.querySelectorAll('main label')].find((item) => item.textContent.trim() === name)?.control;
      if (!control || control.disabled) return false;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), 'value').set.call(control, content);
      control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
      return control.value === content;
    }, label, value));
  }
  let preload;
  let navigation = 0;
  async function open(screen, userId, token, title) {
    if (preload) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: preload });
    const session = { userId, token, sessionKey: `browser-fixture-${userId}` };
    preload = (await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `if (location.origin === ${JSON.stringify(origin)} && location.pathname === '/src/features/admin/preview.html') {
        Object.defineProperty(window, '__vietgoComplaintE2E', { value:${JSON.stringify(session)}, configurable:true })
      }`,
    })).identifier;
    const step = String(++navigation);
    await send('Page.navigate', { url: `${origin}/src/features/admin/preview.html?screen=${screen}&step=${step}` });
    await waitFor(title, () => read((key, heading) => new URL(location.href).searchParams.get('step') === key
      && document.querySelector('main h1')?.textContent === heading && !document.body.innerText.includes('Dữ liệu mô phỏng'), step, title));
  }
  const stage = async (name, run) => { await run(); passed++; console.log(`PASS ${name}`); };

  let ticket;
  await stage('USER creates, loses the response, then replays the same key after page reload', async () => {
    await open('shop', '-11', application.owner, 'Khiếu nại');
    let dropped = false;
    const errors = [];
    cdp.on('Fetch.requestPaused', ({ request, requestId, responseStatusCode }) => {
      const drop = !dropped && request.method === 'POST' && responseStatusCode === 201;
      if (drop) dropped = true;
      void send(drop ? 'Fetch.failRequest' : 'Fetch.continueResponse', drop ? { requestId, errorReason: 'Failed' } : { requestId })
        .catch((error) => errors.push(error));
    });
    await send('Fetch.enable', { patterns: [{ urlPattern: `${application.base}/complaints`, requestStage: 'Response' }] });
    const description = 'Browser E2E: vận đơn giao chậm';
    await fill('Mô tả khiếu nại', description);
    await click('Gửi khiếu nại');
    await waitText('Chưa thể xác nhận tạo khiếu nại');
    await send('Fetch.disable');
    assert.equal(dropped, true);
    assert.equal(errors.length, 0);
    ticket = await application.db.complaintTickets.findFirstOrThrow({ where: { description } });
    await open('shop', '-11', application.owner, 'Khiếu nại');
    await waitText('Có lần gửi cần đối chiếu');
    await fill('Mô tả khiếu nại', description);
    await click('Gửi khiếu nại');
    await waitText('Đã lưu khiếu nại');
    assert.ok(responses.some((item) => item.url === `${application.base}/complaints` && item.status === 200));
    assert.equal(await application.db.complaintTickets.count({ where: { description } }), 1);
    assert.equal(await application.db.complaintHistory.count({ where: { complaint_id: ticket.complaint_id, event_type: 'CREATED' } }), 1);
  });

  const pdf = '%PDF-1.4\nxref\n0 1\n0000000000 65535 f\nstartxref\n9\n%%EOF\n';
  let evidence;
  await stage('USER uploads and downloads the original bytes through authenticated HTTP and private storage', async () => {
    await waitFor('evidence upload field', () => read((contents) => {
      const input = document.querySelector('main input[type=file]');
      if (!input) return false;
      const transfer = new DataTransfer();
      transfer.items.add(new File([contents], 'evidence-e2e.pdf', { type: 'application/pdf' }));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, pdf));
    await click('Tải chứng từ lên');
    await waitText('Đã tải chứng từ lên');
    await click('Tải evidence-e2e.pdf');
    await waitFor('downloaded bytes', async () => (await readFile(join(downloads, 'evidence-e2e.pdf'), 'utf8')) === pdf);
    evidence = await application.db.complaintEvidence.findFirstOrThrow({ where: { complaint_id: ticket.complaint_id } });
    assert.equal(evidence.file_size_bytes, BigInt(Buffer.byteLength(pdf)));
  });

  await stage('another USER sees no ticket and is denied evidence and ADMIN routes', async () => {
    await open('shop', '-12', application.stranger, 'Khiếu nại');
    await waitText('Không có khiếu nại');
    const denied = await read(async (url, token) => (await fetch(url, { headers: { Authorization: `Bearer ${token}` } })).status,
      `${application.base}/complaints/${ticket.complaint_id}/evidence/${evidence.evidence_id}`, application.stranger);
    assert.equal(denied, 404);
    await open('complaints', '-12', application.stranger, 'Quản lý khiếu nại');
    await waitText('Bạn không có quyền');
  });

  await stage('ADMIN accepts and requests information, then USER supplements with history', async () => {
    await open('complaints', '-13', application.admin, 'Quản lý khiếu nại');
    await chooseTicket(ticket.complaint_code);
    await fill('Thao tác', 'START_REVIEW');
    await click('Xác nhận thao tác');
    await waitDetail('Đang xem xét');
    await fill('Thao tác', 'REQUEST_INFORMATION');
    await fill('Nội dung hoặc căn cứ xử lý', 'Cần bổ sung thông tin vận đơn');
    await click('Xác nhận thao tác');
    await waitText('Cần bổ sung thông tin vận đơn');
    await open('shop', '-11', application.owner, 'Khiếu nại');
    await chooseTicket(ticket.complaint_code);
    await fill('Nội dung bổ sung', 'Bổ sung E2E từ người gửi');
    await click('Gửi bổ sung');
    await waitText('Đã ghi nhận nội dung bổ sung');
    await waitText('Bổ sung E2E từ người gửi');
    assert.equal((await application.db.complaintTickets.findUniqueOrThrow({ where: { complaint_id: ticket.complaint_id } })).status, 'WAITING_CUSTOMER');
  });

  await stage('ADMIN records verified carrier evidence, resolves and closes the ticket', async () => {
    // Represents a previously verified send on the disposable DB. The pending forwarding endpoints are never called.
    await application.db.complaintTickets.update({ where: { complaint_id: ticket.complaint_id }, data: {
      status: 'WAITING_CARRIER', forwarding_status: 'SENT', last_forwarded_at: new Date('2026-12-09T04:00:00Z'),
    } });
    await application.db.complaintHistory.create({ data: {
      complaint_id: ticket.complaint_id, actor_user_id: -13n, actor_type: 'ADMIN', event_type: 'FORWARDED_MANUAL',
      from_status: 'IN_REVIEW', to_status: 'WAITING_CARRIER', occurred_at: new Date('2026-12-09T04:00:00Z'),
      event_metadata: { actual_forwarding_channel: 'Kênh chứng cứ E2E' },
    } });
    await open('complaints', '-13', application.admin, 'Quản lý khiếu nại');
    await chooseTicket(ticket.complaint_code);
    await waitText('Kênh thực tế: Kênh chứng cứ E2E');
    assert.equal(await read(() => !!document.querySelector('option[value=MARK_RESOLVED]')), false);
    await fill('Nguồn xác minh', 'Nguồn hãng xác minh E2E');
    await fill('Thời điểm phản hồi (giờ Việt Nam)', '2026-12-09T12:00');
    await fill('Nội dung phản hồi đã xác minh', 'Hãng xác nhận kết quả E2E');
    await click('Lưu phản hồi hãng');
    await waitText('Hãng xác nhận kết quả E2E');
    await fill('Thao tác', 'MARK_RESOLVED');
    await fill('Nội dung hoặc căn cứ xử lý', 'Đã đối chiếu phản hồi có căn cứ');
    await click('Xác nhận thao tác');
    await waitDetail('Đã giải quyết');
    await fill('Thao tác', 'CLOSE');
    await click('Xác nhận thao tác');
    await waitDetail('Đã đóng');
    const closed = await application.db.complaintTickets.findUniqueOrThrow({ where: { complaint_id: ticket.complaint_id } });
    assert.equal(closed.status, 'CLOSED');
    assert.ok(closed.resolved_at && closed.closed_at);
  });

  await stage('ADMIN dashboard, shipments and integration monitoring read real database totals', async () => {
    await open('dashboard', '-13', application.admin, 'Tổng quan vận hành');
    await waitText('Lỗi tích hợp đã ghi nhận');
    const metrics = await read(() => [...document.querySelectorAll('main section[aria-label="Chỉ số toàn thời gian"] > div')]
      .map((card) => card.querySelector('.font-bold')?.textContent));
    assert.deepEqual(metrics, ['2', '1', '1', '2']);
    await open('shipments', '-13', application.admin, 'Giám sát vận đơn');
    await waitText('complaint-track-11');
    await open('integration', '-13', application.admin, 'Giám sát tích hợp');
    await waitText('BOOKING_UNKNOWN');
    await waitText('CARRIER_TIMEOUT');
    assert.equal(await read(() => document.body.innerText.includes('internal test token')), false);
    assert.ok(!requests.some(({ url }) => /\/(?:forward|manual-forward|booking-verifications)(?:\?|$)/.test(url)));
  });
  console.log(`BROWSER E2E ${passed} passed, 0 failed`);
} catch (error) {
  console.error(`BROWSER E2E ${passed} passed, 1 failed`);
  throw error;
} finally {
  if (cdp) {
    await cdp.send('Browser.close').catch(() => undefined);
    cdp.socket.close();
  }
  if (edge && edge.exitCode === null) edge.kill();
  try { await vite?.close(); } finally { await application?.app.close(); }
  const resolved = await realpath(workspace);
  assert.equal(dirname(resolved), temp);
  assert.ok(basename(resolved).startsWith('vietgo-complaint-browser-'));
  await rm(resolved, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
}

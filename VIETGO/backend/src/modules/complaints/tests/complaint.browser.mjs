import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, readFile, realpath, rm } from 'node:fs/promises';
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
  const deadline = Date.now() + 35_000;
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
    const timer = setTimeout(() => { requests.delete(id); reject(new Error(`DevTools timeout: ${method}`)); }, 45_000);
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
  process.env.VITE_API_BASE_URL = application.base;
  // A labelled delivered GHN fixture, independent of the UNKNOWN booking under verification.
  await application.db.shipmentStatuses.create({ data: { status_code: 'DELIVERED', status_name: 'Đã giao', is_final: true } });
  if (!['final', 'tablet'].includes(process.env.UC06_CAPTURE)) await application.db.shipments.update({ where: { shipment_id: -12n }, data: {
    user_id: -11n, booking_status: 'SUCCESS', shipment_status: 'DELIVERED', carrier_tracking_code: 'TEST-GHN-12',
  } });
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
  cdp.on('Page.javascriptDialogOpening', () => void send('Page.handleJavaScriptDialog', { accept: true }));
  await send('Network.enable');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  const phase = process.env.UC06_CAPTURE;
  const diagnostics = { exceptions: 0, consoleErrors: 0 };
  cdp.on('Runtime.exceptionThrown', () => diagnostics.exceptions++);
  cdp.on('Runtime.consoleAPICalled', e => { if (e.type === 'error') diagnostics.consoleErrors++; });
  await send('Runtime.enable');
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
      const button = [...document.querySelectorAll('button')].find((item) => item.textContent.trim() === value || item.getAttribute('aria-label') === value);
      if (!button || button.disabled) return false;
      button.click();
      return true;
    }, label));
  };
  const chooseTicket = (id) => waitFor('ticket ' + id, () => read(value => {
    const link = [...document.querySelectorAll('main a')].find(a => a.pathname.endsWith('/khieu-nai/' + value));
    if (!link) return false;
    link.click();
    return true;
  }, String(id)));
  async function fill(label, value) {
    if (label === 'Thao tác') return click({
      ASSIGN: 'Tiếp nhận và phân công', START_REVIEW: 'Tiếp nhận và bắt đầu xác minh', RESUME: 'Xác nhận thông tin bổ sung',
      REQUEST_INFORMATION: 'Yêu cầu Shop bổ sung', MARK_RESOLVED: 'Giải quyết khiếu nại', CLOSE: 'Đóng khiếu nại',
    }[value]);
    await waitFor(`field: ${label}`, () => read((name, content) => {
      const control = [...document.querySelectorAll('input[aria-label]')].find(i => i.ariaLabel === name) ?? [...document.querySelectorAll('label')].find((item) => item.textContent.trim() === name)?.control;
      if (!control || control.disabled) return false;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), 'value').set.call(control, content);
      control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
      return control.value === content;
    }, label, value));
  }
  let loggedIn;
  async function open(screen, userId, _token, title) {
    if (loggedIn !== userId) {
      if (loggedIn) await read(() => sessionStorage.removeItem('vietgo:session:v1'));
      await send('Page.navigate', { url: origin + '/dang-nhap' });
      await fill('Email', 'complaint-test' + userId + '@example.invalid');
      await fill('Mật khẩu', application.password);
      await click('Đăng nhập');
      await waitFor('login', () => read(id => JSON.parse(sessionStorage.getItem('vietgo:session:v1'))?.user.id === id, userId));
      loggedIn = userId;
    }
    const paths = { shop: '/app/khieu-nai', complaints: '/admin/khieu-nai', dashboard: '/admin',
      shipments: '/admin/van-don', integration: '/admin/tich-hop', shopShipments: '/app/van-don', ghtk: '/app/van-don/-14' };
    await send('Page.navigate', { url: origin + paths[screen] });
    await waitText(title);
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await waitFor('mobile width ' + screen, () => read(() => document.documentElement.scrollWidth <= 390));
    await send('Emulation.clearDeviceMetricsOverride');
  }
  const stage = async (name, run) => { await run(); passed++; console.log(`PASS ${name}`); };

  async function capture(name, mobile = false) {
    if (!['before', 'after', 'refine'].includes(phase)) return;
    const dir = join(dirname(fileURLToPath(import.meta.url)), '../acceptance', phase);
    await mkdir(dir, { recursive: true });
    await send('Emulation.setDeviceMetricsOverride', { width: mobile ? 390 : 1440, height: mobile ? 844 : 930, mobile, deviceScaleFactor: 1 });
    await read(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
    await sleep(350);
    const { cssContentSize } = await send('Page.getLayoutMetrics');
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...cssContentSize, scale: 1 } });
    await writeFile(join(dir, name + '.png'), Buffer.from(data, 'base64'));
    console.log('Capture', name, cssContentSize.width, cssContentSize.height);
    if (phase !== 'before') assert.ok(cssContentSize.width <= (mobile ? 390 : 1440));
    await send('Emulation.clearDeviceMetricsOverride');
  }
  if (phase === 'final' || phase === 'tablet') {
    const { finalAcceptance } = await import('./final-acceptance.mjs');
    await finalAcceptance({ application, open, send, waitFor, read, waitText, waitDetail, fill, chooseTicket, stage });
  } else {
  const pdf = '%PDF-1.4\nxref\n0 1\n0000000000 65535 f\nstartxref\n9\n%%EOF\n';
  async function attach(name) {
    await read((contents, filename) => {
      const input = document.querySelector('main input[type=file]');
      const transfer = new DataTransfer();
      transfer.items.add(new File([contents], filename, { type: 'application/pdf' }));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, pdf, name);
  }
  let ticket;
  await stage('USER creates, loses the response, then replays the same key after page reload', async () => {
    await open('shopShipments', '-11', application.owner, 'complaint-track-12');
    await click('complaint-track-12');
    await waitText('Tạo khiếu nại');
    await read(() => document.querySelector('a[href="/app/khieu-nai?shipmentId=-12"]').click());
    await waitText('Mô tả khiếu nại');
    await capture('create');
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
    assert.equal(ticket.shipment_id, -12n);
    await read(() => { document.body.dataset.beforeReload = 'yes'; });
    await send('Page.reload');
    await waitFor('fresh form', () => read(() => !document.body.dataset.beforeReload && !!document.querySelector('main input[type=file]')));
    await waitText('Có lần gửi cần đối chiếu');
    await fill('Mô tả khiếu nại', description);
    await attach('phieu-gui-test.pdf');
    await waitText('1/5 tệp');
    await capture('selected');
    await click('Gửi khiếu nại');
    await waitText('Đã lưu khiếu nại');
    assert.match(await read(() => document.querySelector('main [role=status]').innerText), /Đã tải lên: phieu-gui-test.pdf/);
    assert.ok(responses.some((item) => item.url === `${application.base}/complaints` && item.status === 200));
    assert.equal(await application.db.complaintTickets.count({ where: { description } }), 1);
    assert.equal(await application.db.complaintHistory.count({ where: { complaint_id: ticket.complaint_id, event_type: 'CREATED' } }), 1);
  });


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
    await waitText('Bạn chưa có khiếu nại nào');
    await capture('empty');
    const denied = await read(async (url, token) => (await fetch(url, { headers: { Authorization: `Bearer ${token}` } })).status,
      `${application.base}/complaints/${ticket.complaint_id}/evidence/${evidence.evidence_id}`, application.stranger);
    assert.equal(denied, 404);
    assert.equal(await read(async (url, token) => (await fetch(url, { headers: { Authorization: 'Bearer ' + token } })).status,
      application.base + '/admin/complaints', application.stranger), 403);
  });

  await stage('ADMIN accepts and requests information, then USER supplements with history', async () => {
    await open('complaints', '-13', application.admin, 'Quản lý khiếu nại');
    await waitText('complaint-track-12');
    await capture('admin-list');
    await fill('Tìm khiếu nại hoặc Shop', '#-11');
    await read(() => document.querySelector('main form[role=search]').requestSubmit());
    await waitFor('Shop filter', () => read(() =>
      new URLSearchParams(location.search).get('q') === '#-11' &&
      new URLSearchParams(document.querySelector('main tbody a')?.search).get('q') === '#-11'));
    await waitText('complaint-track-12');
    await capture('admin-filter');
    await chooseTicket(ticket.complaint_id);
    await waitDetail('Nội dung khiếu nại');
    await read(() => { document.body.dataset.beforeReload = 'yes'; });
    await send('Page.reload');
    await waitFor('fresh detail', () => read(() => !document.body.dataset.beforeReload));
    await waitDetail('Nội dung khiếu nại');
    await waitFor('filtered back link', () => read(() => {
      const back = document.querySelector('main a[href="/admin/khieu-nai?q=%23-11"]');
      if (!back || document.readyState !== 'complete') return false;
      back.click();
      return true;
    }));
    await waitText('complaint-track-12');
    assert.equal(await read(() => location.search), '?q=%23-11');
    await chooseTicket(ticket.complaint_id);
    await fill('Thao tác', 'ASSIGN');
    await click('Xác nhận thao tác');
    await waitText('Yêu cầu Shop bổ sung');
    assert.equal((await application.db.complaintTickets.findUniqueOrThrow({ where: { complaint_id: ticket.complaint_id } })).assigned_to_user_id, -13n);
    await waitDetail('Đang xem xét');
    await fill('Thao tác', 'REQUEST_INFORMATION');
    await fill('Thông tin cần Shop bổ sung', 'Cần bổ sung thông tin vận đơn');
    await click('Xác nhận thao tác');
    await waitText('Cần bổ sung thông tin vận đơn');
    await open('shop', '-11', application.owner, 'Khiếu nại');
    await waitText('complaint-track-12');
    await capture('shop-list');
    await chooseTicket(ticket.complaint_id);
    await waitDetail('Cần bổ sung thông tin vận đơn');
    await capture('shop');
    await capture('shop-mobile', true);
    await attach('bo-sung-test.pdf');
    await click('Tải chứng từ lên');
    await waitText('bo-sung-test.pdf');
    await fill('Nội dung bổ sung', 'Bổ sung E2E từ người gửi');
    await click('Gửi bổ sung');
    await waitText('Đã ghi nhận nội dung bổ sung');
    await waitText('Bổ sung E2E từ người gửi');
    assert.equal((await application.db.complaintTickets.findUniqueOrThrow({ where: { complaint_id: ticket.complaint_id } })).status, 'WAITING_CUSTOMER');
  });

  await stage('ADMIN records verified carrier evidence, resolves and closes the ticket', async () => {
    await open('complaints', '-13', application.admin, 'Quản lý khiếu nại');
    await chooseTicket(ticket.complaint_id);
    await fill('Thao tác', 'RESUME');
    await click('Xác nhận thao tác');
    await click('Chuyển tiếp hãng vận chuyển');
    await waitText('Chuyển tiếp qua kênh hỗ trợ');
    await waitText('Chưa kết nối hoặc chưa xác minh quyền GHN Ticket API.');
    assert.equal(await read(() => document.querySelector('button[aria-describedby="ghn-availability"]')?.disabled), true);
    await capture('admin');
    await capture('admin-mobile', true);
    assert.equal(await read(() => !!document.querySelector('main form select')), false);
    await fill('Kênh liên hệ', 'Hotline GHN DEMO');
    await fill('Nội dung chuyển tiếp', 'TEST fixture E2E');
    await click('Xác nhận chuyển tiếp');
    await click('Xác nhận kết quả chuyển tiếp');
    await fill('Kết quả chuyển tiếp', 'SENT');
    await fill('Căn cứ xác nhận', 'DEMO hãng đã nhận');
    await click('Xác nhận kết quả chuyển tiếp');
    await waitText('Kênh thực tế: Hotline GHN DEMO');
    assert.equal(await read(() => [...document.querySelectorAll('main button')].some(el => el.textContent.includes('Giải quyết khiếu nại'))), false);
    assert.equal(await read(() => !!document.querySelector('main input[type=file],main input[type=datetime-local],main button[aria-describedby="ghn-availability"]')), false);
    await click('Cập nhật kết quả từ hãng');
    await waitFor('prefilled source', () => read(() => [...document.querySelectorAll('main input')].some(i => i.value === 'Hotline GHN DEMO')));
    assert.ok(await read(() => document.querySelector('main input[type=datetime-local]').value));
    await fill('Kết quả xác minh', 'interim');
    await fill('Nội dung phản hồi đã xác minh', 'DEMO hãng đang kiểm tra');
    await click('Lưu phản hồi hãng');
    await waitText('DEMO hãng đang kiểm tra');
    await click('Cập nhật kết quả từ hãng');
    await fill('Kết quả xác minh', 'final');
    await fill('Nội dung phản hồi đã xác minh', 'Hãng xác nhận kết quả E2E');
    await click('Lưu phản hồi hãng');
    await waitText('Hãng xác nhận kết quả E2E');
    await waitText('Giải quyết khiếu nại');
    await send('Page.reload');
    await sleep(700);
    await waitText('Hãng xác nhận kết quả E2E');
    await waitText('Giải quyết khiếu nại');
    await capture('forwarded');
    await fill('Thao tác', 'MARK_RESOLVED');
    await fill('Kết quả giải quyết và căn cứ', 'Đã đối chiếu phản hồi có căn cứ');
    await click('Xác nhận thao tác');
    await click('Xác nhận lưu');
    await waitDetail('Đã giải quyết');
    await waitText('Đang chờ Shop xác nhận');
    await open('shop', '-11', application.owner, 'Khiếu nại');
    await chooseTicket(ticket.complaint_id);
    await click('Đã được giải quyết');
    await click('Xác nhận hoàn tất');
    await waitText('Shop đã xác nhận hoàn tất');
    await open('complaints', '-13', application.admin, 'Quản lý khiếu nại');
    await chooseTicket(ticket.complaint_id);
    await fill('Thao tác', 'CLOSE');
    await fill('Ghi chú đóng hồ sơ', 'DEMO đã hoàn tất');
    await read(() => document.querySelector('main input[type=checkbox]').click());
    await click('Xác nhận thao tác');
    await click('Xác nhận lưu');
    await waitDetail('Đã đóng');
    const closed = await application.db.complaintTickets.findUniqueOrThrow({ where: { complaint_id: ticket.complaint_id } });
    assert.equal(closed.status, 'CLOSED');
    assert.ok(closed.resolved_at && closed.closed_at);
    await open('shop', '-11', application.owner, 'Khiếu nại');
    await chooseTicket(ticket.complaint_id);
    await waitDetail('Đã đóng');
    await waitDetail('Đã đối chiếu phản hồi có căn cứ');
    await capture('closed');
  });

  await stage('ADMIN dashboard, shipments and integration monitoring read real database totals', async () => {
    await open('dashboard', '-13', application.admin, 'Tổng quan vận hành');
    await waitText('Lỗi tích hợp đã ghi nhận');
    await capture('dashboard');
    assert.deepEqual(await read(() => [...document.querySelectorAll('main section[aria-label="Chỉ số toàn thời gian"] a')].map(a => a.getAttribute('href'))),
      ['/admin/van-don', '/admin/van-don?bookingStatus=PENDING', '/admin/van-don?bookingStatus=UNKNOWN', '/admin/tich-hop?type=ERROR']);
    assert.equal(await read(() => document.querySelectorAll('main a[href^="/admin/khieu-nai?status="]').length), 3);
    const metrics = await read(() => [...document.querySelectorAll('main section[aria-label="Chỉ số toàn thời gian"] > a')]
      .map((card) => card.querySelector('.font-bold')?.textContent));
    assert.deepEqual(metrics, ['2', '0', '1', '2']);
    await read(() => document.querySelector('main a[href$="bookingStatus=PENDING"]').click());
    await waitText('Không có vận đơn');
    await capture('pending');
    await click('Xem tất cả vận đơn');
    await waitText('complaint-track-12');
    assert.equal(await read(() => location.search), '');
    await send('Page.navigate', { url: origin + '/admin' });
    await waitText('Lỗi tích hợp đã ghi nhận');
    await read(() => document.querySelector('main a[href$="bookingStatus=UNKNOWN"]').click());
    await waitText('complaint-track-11');
    assert.equal(await read(() => location.search), '?bookingStatus=UNKNOWN');
    await capture('unknown');
    await capture('mobile', true);
    await read(() => document.querySelector('main table a').click());
    await waitText('Xác minh booking UNKNOWN');
    await waitText('Bằng chứng xác minh');
    await capture('detail');
    await capture('detail-mobile', true);
    {
      const before = await read(() => performance.timeOrigin);
      await send('Page.reload');
      await waitFor('new document', () => read(time => performance.timeOrigin !== time, before));
      await waitText('Bằng chứng xác minh');
    }
    await read(() => [...document.querySelectorAll('main a')].find(a => a.innerText.includes('Quay lại danh sách')).click());
    await waitText('complaint-track-11');
    assert.equal(await read(() => location.pathname + location.search), '/admin/van-don?bookingStatus=UNKNOWN');
    await open('integration', '-13', application.admin, 'Giám sát tích hợp');
    await waitText('BOOKING_UNKNOWN');
    await waitText('CARRIER_TIMEOUT');
    await capture('issues');
    await fill('Tìm trong nhật ký', 'TIMEOUT');
    await waitFor('search narrows issues', () => read(() => document.querySelectorAll('main tbody tr').length === 1 && document.querySelector('main tbody').innerText.includes('CARRIER_TIMEOUT')));
    await click('Xóa bộ lọc');
    await waitText('BOOKING_UNKNOWN');
    await fill('Nghiệp vụ', 'QUOTE');
    await waitFor('quote filter', () => read(() => document.querySelectorAll('main tbody tr').length === 1));
    assert.equal(await read(() => !!document.querySelector('main tbody a')), false);
    await click('Chi tiết');
    await waitFor('issue details', () => read(() => !!document.querySelector('dialog[open]')));
    assert.equal(await read(() => document.body.innerText.includes('internal test token')), false);
    await open('shipments', '-13', application.admin, 'Giám sát vận đơn');
    await waitText('complaint-track-11');
    await capture('shipments');
    await read(() => [...document.querySelectorAll('main table a')].find(a => a.innerText === 'complaint-track-11').click());
    await fill('Phương thức xác minh', 'MANUAL_EVIDENCE');
    await fill('Kết quả đã xác minh', 'FAILED');
    await fill('Nguồn và căn cứ xác minh', 'TEST fixture E2E confirmed not created');
    await click('Gửi xác minh');
    await waitFor('booking verification', () => responses.some(r => r.url.endsWith('/booking-verifications') && r.status === 200));
    await waitText('TEST fixture E2E confirmed not created');
    {
      const before = await read(() => performance.timeOrigin);
      await send('Page.reload');
      await waitFor('new document', () => read(time => performance.timeOrigin !== time, before));
      await waitText('TEST fixture E2E confirmed not created');
    }
    const verified = await application.db.shipments.findUniqueOrThrow({ where: { shipment_id: -11n } });
    assert.equal(verified.booking_status, 'FAILED');
    const delivered = await application.db.shipments.findUniqueOrThrow({ where: { shipment_id: -12n } });
    assert.deepEqual([delivered.booking_status, delivered.shipment_status, delivered.cod_amount], ['SUCCESS', 'DELIVERED', 0n]);
    assert.equal(await application.db.bookingAttempts.count(), 1);
    assert.equal(await application.db.shipments.count(), 2);
    assert.ok(!requests.some(r => r.method === 'POST' && r.url.endsWith('/shipments')));
  });
  if (phase) {
    await read(() => {
      const original = window.fetch;
      window.fetch = async (url, init) => {
        if (!String(url).includes('/admin/shipments?')) return original(url, init);
        await new Promise(resolve => { window.finishTestRequest = resolve; });
        return Response.json({}, { status: 503 });
      };
      [...document.querySelectorAll('main a')].find(a => a.textContent.includes('Quay lại danh sách')).click();
    });
    await waitFor('paused list', () => read(() => !!window.finishTestRequest));
    await capture('loading');
    await read(() => window.finishTestRequest());
    await waitText('Không thể tải dữ liệu');
    await capture('error');
  }
  }
  console.log('Browser diagnostics', diagnostics, 'HTTP errors', responses.filter(r => r.status >= 400).map(r => [new URL(r.url).pathname, r.status]));
  const unexpected = responses.filter(r => r.status >= 400 && !(
    (r.status === 403 && r.url.endsWith('/admin/complaints')) ||
    (r.status === 404 && /\/(?:repeatbox\/plans|shipments\/-(?:12|14)\/tracking(?:\/events)?|complaints\/\d+\/evidence\/\d+)$/.test(new URL(r.url).pathname))
  ));
  assert.equal(unexpected.length, 0);
  assert.deepEqual(diagnostics, { exceptions: 0, consoleErrors: 0 });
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

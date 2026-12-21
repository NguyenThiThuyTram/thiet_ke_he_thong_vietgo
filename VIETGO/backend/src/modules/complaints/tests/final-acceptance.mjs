import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

// Only invoked by complaint.browser.mjs after the disposable DB and browser guards.
export async function finalAcceptance({ application, open, send, waitFor, read, waitText, waitDetail, fill, chooseTicket, stage }) {
  const { db, owner, admin, base } = application;
  const dir = new URL(process.env.UC06_CAPTURE === 'tablet' ? '../acceptance/refine/tablet/' : '../acceptance/final/', import.meta.url);
  await mkdir(dir, { recursive: true });
  const tablet = () => send('Emulation.setDeviceMetricsOverride', { width: 820, height: 1180, mobile: true, deviceScaleFactor: 1 });
  async function capture(name) {
    await read(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
    await sleep(250);
    const { cssContentSize } = await send('Page.getLayoutMetrics');
    assert.ok(cssContentSize.width <= 820);
    if (process.env.UC06_SKIP_SCREENSHOTS === '1') return;
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...cssContentSize, scale: 1 } });
    await writeFile(new URL(name + '.png', dir), Buffer.from(data, 'base64'));
  }
  async function key(key) {
    const windowsVirtualKeyCode = { Tab: 9, Enter: 13, Escape: 27 }[key];
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key, text: type === 'keyDown' && key === 'Enter' ? '\r' : '', windowsVirtualKeyCode });
  }
  async function activate(label) {
    await waitFor(label, () => read(text => [...document.querySelectorAll('button,a')].some(el =>
      !el.disabled && el.getClientRects().length && el.textContent.trim() === text), label));
    for (let i = 0; i < 65; i++) {
      if (await read(text => document.activeElement.matches('button,a') && document.activeElement.textContent.trim() === text, label)) {
        await key('Enter');
        return;
      }
      await key('Tab');
    }
    assert.fail('Not keyboard reachable: ' + label);
  }
  async function checkLabels() {
    const result = await read(() => {
      const fields = [...document.querySelectorAll('main input,main select,main textarea')].filter(el => el.getClientRects().length);
      return fields.length > 0 && fields.every(el => el.labels?.length && [...el.labels].some(label => label.textContent.trim())
        && (el.disabled || el.tabIndex >= 0));
    });
    assert.ok(result, 'Visible fields must be labelled and enabled controls keyboard reachable');
  }
  async function request(path, body, expected, bearer = admin) {
    const response = await fetch(base + path, { method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json', 'Idempotency-Key': 'fixture-invalid' },
      body: JSON.stringify(body) });
    assert.equal(response.status, expected, path);
    return response.json();
  }

  const { carrier_id } = await db.carriers.create({ data: { carrier_code: 'GHTK', carrier_name: 'GHTK TEST' } });
  const { service_id } = await db.carrierServices.create({ data: { carrier_id, service_code: 'TEST', service_name: 'TEST' } });
  const template = await db.shipments.findUniqueOrThrow({ where: { shipment_id: -12n } });
  for (const [shipment_id, booking_status] of [[-14n, 'SUCCESS'], [-15n, 'FAILED']]) {
    const { quote_attempt_id } = await db.quoteAttempts.create({ data: { carrier_id, rate_request_id: -11n, request_status: 'SUCCESS', is_mock: true } });
    const { rate_id } = await db.rates.create({ data: { carrier_id, service_id, quote_attempt_id } });
    await db.shipments.create({ data: { ...template, user_id: -11n, shipment_id, carrier_id, rate_id, booking_status,
      vietgo_tracking_code: 'QA-GHTK' + shipment_id, booking_key: 'QA-GHTK' + shipment_id,
      shipment_status: shipment_id === -14n ? 'DELIVERED' : null, carrier_tracking_code: shipment_id === -14n ? 'TEST-GHTK' : null } });
  }
  const getShipment = () => db.shipments.findUniqueOrThrow({ where: { shipment_id: -14n } });
  const original = await getShipment();
  let id;
  await stage('ValidationPipe HTTP rejects type, missing field, enum and length before insert', async () => {
    const valid = { shipmentId: '-14', category: 'OTHER', description: 'TEST' };
    for (const change of [{ shipmentId: -14 }, { description: undefined }, { category: 'BAD' }, { subject: 'a'.repeat(201) }]) {
      const result = await request('/complaints', { ...valid, ...change }, 400, owner);
      assert.equal(result.error.code, 'VALIDATION_ERROR');
    }
    assert.equal(await db.complaintTickets.count(), 0);
  });
  await stage('Tablet GHTK Shop creation, Admin manual verification, carrier reply and resolution', async () => {
    await open('ghtk', '-11', owner, 'Tạo khiếu nại');
    await tablet();
    await activate('Tạo khiếu nại');
    await waitText('Mô tả khiếu nại');
    await fill('Mô tả khiếu nại', 'TEST GHTK · đối chiếu giao hàng');
    await checkLabels();
    if (process.env.UC06_CAPTURE === 'tablet') await capture('shop-create');
    await activate('Gửi khiếu nại');
    await waitText('Đã lưu khiếu nại');
    await read(() => document.querySelector('main details summary').click());
    await waitDetail('Chuyển đến hãng');
    await checkLabels();
    const ticket = await db.complaintTickets.findFirstOrThrow({ where: { shipment_id: -14n } });
    id = ticket.complaint_id;
    const path = '/admin/complaints/' + id;
    await open('complaints', '-13', admin, 'Quản lý khiếu nại');
    await tablet();
    await chooseTicket(ticket.complaint_id);
    await fill('Thao tác', 'ASSIGN');
    await activate('Xác nhận thao tác');
    await activate('Chuyển tiếp hãng vận chuyển');
    await waitText('Chuyển tiếp qua kênh hỗ trợ');
    if (process.env.UC06_CAPTURE === 'tablet') await capture('admin-actions');
    await checkLabels();
    const log = outcome => ({ outcome, channel: 'GHTK TEST', contactedAt: new Date().toISOString(), message: 'TEST ' + outcome });
    const failed = log('FAILED');
    await request(path + '/manual-forward', failed, 200);
    await request(path + '/manual-forward', failed, 409);
    await request(path + '/manual-forward', log('UNKNOWN'), 200);
    await request(path + '/manual-forward', log('SENT'), 409);
    const verified = { ...log('SENT'), verification: true };
    await request(path + '/manual-forward', verified, 200);
    await request(path + '/manual-forward', verified, 409);
    await open('complaints', '-13', admin, 'Quản lý khiếu nại');
    await tablet();
    await chooseTicket(ticket.complaint_id);
    await activate('Cập nhật kết quả từ hãng');
    await waitText('Nguồn phản hồi');
    await checkLabels();
    await sleep(1100); // UI time has second precision, manual-forward retains milliseconds.
    await fill('Nguồn phản hồi', 'GHTK TEST');
    await fill('Thời điểm phản hồi (giờ Việt Nam)', new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 19).replace(/:00$/, ''));
    await fill('Kết quả xác minh', 'final');
    await fill('Nội dung phản hồi đã xác minh', 'Phản hồi GHTK bằng fixture');
    await activate('Lưu phản hồi hãng');
    await waitText('Phản hồi GHTK bằng fixture');
    await fill('Thao tác', 'MARK_RESOLVED');
    await fill('Kết quả giải quyết và căn cứ', 'TEST đối chiếu phản hồi');
    await activate('Xác nhận thao tác');
    await waitFor('dialog focus', () => read(() => !!document.activeElement.closest('dialog[open]')));
    // Native Escape removes the open attribute before the asynchronous close event.
    await read(() => {
      document.querySelector('dialog[open]').addEventListener('close', () => {
        requestAnimationFrame(() => { document.body.dataset.cancelled = 'yes'; });
      }, { once: true });
    });
    await key('Escape');
    await waitFor('cancel', () => read(() => document.body.dataset.cancelled && !document.querySelector('dialog[open]')));
    assert.equal(await read(() => document.activeElement.textContent.trim()), 'Xác nhận thao tác');
    await key('Enter');
    await activate('Xác nhận lưu');
    await waitDetail('Đã giải quyết');
    await open('shop', '-11', owner, 'Khiếu nại');
    await tablet();
    await chooseTicket(id);
    await activate('Đã được giải quyết');
    await activate('Xác nhận hoàn tất');
    await waitText('Shop đã xác nhận hoàn tất');
    await open('complaints', '-13', admin, 'Quản lý khiếu nại');
    await tablet();
    await chooseTicket(id);
    await fill('Thao tác', 'CLOSE');
    await fill('Ghi chú đóng hồ sơ', 'DEMO hoàn tất');
    await read(() => document.querySelector('main input[type=checkbox]').click());
    await activate('Xác nhận thao tác');
    await activate('Xác nhận lưu');
    await waitDetail('Đã đóng');
    const detail = await request('/complaints/' + id, undefined, 200, owner);
    assert.deepEqual([detail.ticket.status, detail.ticket.forwardingMethod, detail.ticket.forwardingStatus, detail.ticket.carrierTicketId],
      ['CLOSED', 'GHTK_MANUAL', 'SENT', null]);
    const history = await db.complaintHistory.findMany({ where: { complaint_id: id }, orderBy: { history_id: 'asc' } });
    assert.deepEqual(history.map(e => e.event_type), ['CREATED', 'ACCEPTED_ASSIGNED', 'FORWARD_FAILED', 'FORWARD_UNKNOWN', 'FORWARDED_MANUAL', 'CARRIER_RESPONSE', 'RESOLVED', 'SHOP_CONFIRMED', 'CLOSED']);
    assert.deepEqual(history.slice(2, 5).map(e => e.event_metadata.outcome), ['FAILED', 'UNKNOWN', 'SENT']);
    assert.ok(history.every(e => e.actor_user_id && Number.isFinite(e.occurred_at.getTime())));
    assert.deepEqual(await getShipment(), original);
    await capture('ghtk-closed');
  });
  await stage('Four booking states, keyboard navigation and persisted verification evidence', async () => {
    const filters = { PENDING: 1, UNKNOWN: 1, SUCCESS: 1, FAILED: 1 };
    const dashboard = await request('/admin/dashboard', undefined, 200);
    assert.deepEqual([dashboard.shipmentCount, dashboard.pendingBookingCount, dashboard.unknownBookingCount], [4, 1, 1]);
    for (const code of Object.keys(filters)) {
      const list = await request('/admin/shipments?bookingStatus=' + code, undefined, 200);
      assert.deepEqual(list.bookingCounts, filters);
      assert.equal(list.total, 1);
      assert.equal(list.items[0].bookingStatus, code);
    }
    await open('dashboard', '-13', admin, 'Tổng quan vận hành');
    await tablet();
    await waitText('Booking chưa xác định');
    await capture('dashboard');
    await read(() => document.querySelector('main a[href$="bookingStatus=UNKNOWN"]').focus());
    await key('Enter');
    await waitText('complaint-track-11');
    await checkLabels();
    await capture('four-states');
    await activate('complaint-track-11');
    await waitText('Xác minh booking UNKNOWN');
    await activate('Quay lại danh sách');
    await waitText('complaint-track-11');
    assert.equal(await read(() => location.search), '?bookingStatus=UNKNOWN');
    await activate('complaint-track-11');
    await fill('Phương thức xác minh', 'MANUAL_EVIDENCE');
    await fill('Kết quả đã xác minh', 'FAILED');
    await fill('Nguồn và căn cứ xác minh', 'QA-UC06-VERIFY');
    await checkLabels();
    const attempts = () => db.bookingAttempts.findMany({ select: { attempt_id: true, shipment_id: true } });
    const before = await attempts();
    await activate('Gửi xác minh');
    await waitText('QA-UC06-VERIFY');
    const audit = await request('/admin/shipments/-11/monitoring', undefined, 200);
    assert.equal(audit.verifications.length, 1);
    const v = audit.verifications[0];
    assert.deepEqual([v.adminUserId, v.note, v.result], ['-13', 'QA-UC06-VERIFY', 'CONFIRMED_NOT_CREATED']);
    assert.ok(Number.isFinite(Date.parse(v.verifiedAt)));
    assert.deepEqual(await attempts(), before);
    assert.equal(await db.shipments.count(), 4);
    await capture('verified');
    await open('integration', '-13', admin, 'Giám sát tích hợp');
    await tablet();
    await waitText('CARRIER_TIMEOUT');
    await checkLabels();
    await activate('Chi tiết');
    await waitFor('drawer focus', () => read(() => !!document.activeElement.closest('dialog[open]')));
    await key('Escape');
    await waitFor('drawer closed', () => read(() => !document.querySelector('dialog[open]')));
    await capture('integration');
  });
}

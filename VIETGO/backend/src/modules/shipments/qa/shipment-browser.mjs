import assert from 'node:assert/strict';
import { agePending } from '../tests/shipment-fixtures.ts';
import { eventually, withEdge } from './edge-driver.mjs';

const bookings = '/api/v1/shipments/bookings';
const list = '/app/van-don';
const create = '/app/tao-van-don';
const unknown = 'Đang xác minh kết quả tạo vận đơn';

async function expectHttp(response, status) {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
}

export async function runShipmentBrowser({ api, qa, entry }) {
  const passed = new Set();
  function pass(ids, title) {
    for (const id of ids) { assert.ok(!passed.has(id)); passed.add(id); }
    console.log(`PASS ${ids.map((id) => `G04-${String(id).padStart(2, '0')}`).join(', ')} ${title}`);
  }

  await withEdge(async (browser) => {
    const bookingRequests = () => browser.requests.filter(({ path, method }) => path === bookings && method === 'POST');
    const callsFor = (key) => api.controls.creates.filter(({ input }) => input.bookingKey === key);
    const admin = (id, body) => api.request(`/admin/shipments/${id}${body ? '/booking-verifications' : ''}`, 'admin', body);

    async function open(route, actor = 'owner') {
      const location = `${entry}${actor === 'other' ? '?user=other' : ''}#${route}`;
      await browser.send('Page.navigate', { url: location });
      await eventually(route, () => browser.js(`location.href===${JSON.stringify(location)} && Boolean(document.querySelector('main'))`));
    }

    async function selectQuote(scenario, slot, carrier = 'GHN', actor = 'owner') {
      const fixture = await qa.fixture(actor, scenario, slot);
      const rate = fixture.result.rates.find((value) => value.carrier === carrier);
      await open(`${create}?${new URLSearchParams({ case: scenario, slot })}`, actor);
      await browser.click(`Chọn ${carrier} ${rate.serviceName}`);
      await browser.has('Xác nhận tạo vận đơn');
      return { fixture, rate };
    }

    async function saved(rateId) {
      const record = await browser.js(`Object.entries(sessionStorage).filter(([k])=>k.startsWith('vietgo:shipment-confirmation:')).map(([k,v])=>({storageKey:k,value:JSON.parse(v)})).find(({value})=>value.input.rateId===${JSON.stringify(rateId)})`);
      assert.ok(record, 'Confirmation stored with rate');
      return record;
    }

    async function dbBooking(key, status, calls = 1) {
      const row = await eventually(`DB status ${status}`, async () => {
        const shipment = await api.db.shipments.findUnique({ where: { booking_key: key }, include: { booking_attempts_shipment_id: true } });
        return shipment?.booking_status === status ? shipment : false;
      });
      assert.equal(await api.db.shipments.count({ where: { booking_key: key } }), 1);
      assert.equal(row.booking_attempts_shipment_id.length, 1);
      assert.equal(row.booking_attempts_shipment_id[0].attempt_status, status);
      assert.equal(callsFor(key).length, calls);
      return row;
    }

    function evidence(label, row) {
      console.log(`DB ${label} ${JSON.stringify({ id: String(row.shipment_id), carrierCode: row.carrier_tracking_code, booking: row.booking_status,
        transport: row.shipment_status, attempts: row.booking_attempts_shipment_id.map(({ attempt_status }) => attempt_status),
        carrierCalls: callsFor(row.booking_key).length, confirmedTotalFee: row.confirmed_total_fee?.toString() ?? null, cod: row.cod_amount.toString() })}`);
    }

    async function refreshOrObserve(text) {
      await eventually(`Refresh booking to ${text}`, () => browser.js(`(()=>{
        if (document.body.innerText.includes(${JSON.stringify(text)})) return true;
        const b=${browser.button('Tải lại trạng thái')}; if (!b || b.disabled) return false; b.click(); return true;
      })()`));
      await browser.has(text);
    }

    // Prime the list in the same React session to exercise cache invalidation on mutation.
    await open(list);
    await browser.has('25 vận đơn');
    await browser.js('window.__shipmentQaSameDocument = true');
    const gh = await selectQuote('success', 'ghn');
    assert.equal(await browser.js('window.__shipmentQaSameDocument'), true);
    const ghInput = (await saved(gh.rate.id)).value.input;
    assert.match(ghInput.bookingKey, /^[\da-f-]{36}$/);
    const originalPosts = bookingRequests().length;
    await browser.click('Xác nhận tạo vận đơn', true);
    await browser.has('Hãng vận chuyển đã xác nhận tạo đơn');
    const ghn = await dbBooking(ghInput.bookingKey, 'SUCCESS');
    assert.equal(callsFor(ghInput.bookingKey)[0].carrier, 'GHN');
    assert.equal(bookingRequests().length, originalPosts + 1);
    assert.equal(bookingRequests().at(-1).status, 201);
    evidence('GHN', ghn);
    pass([1, 8], 'GHN 201 và double-click chỉ gửi một POST, một attempt, một lượt carrier');

    await browser.click('Danh sách vận đơn');
    await browser.has('26 vận đơn');
    await browser.has(ghn.vietgo_tracking_code);
    pass([11], 'Danh sách cache trước đó đọc lại total và bản ghi mới ngay sau booking');

    await browser.click(`Xem chi tiết ${ghn.vietgo_tracking_code}`);
    await browser.has('Chi tiết vận đơn');
    await browser.has('Điểm gửi giả lập');
    await browser.has('Cà phê');
    await browser.has('Lịch sử đặt vận đơn');
    await browser.send('Page.reload');
    await browser.has(ghn.vietgo_tracking_code);
    assert.match(await browser.js('Array.from(document.links).find(a=>a.textContent.includes("Tạo khiếu nại")).getAttribute("href")'), new RegExp(`shipmentId=${ghn.shipment_id}$`));
    assert.equal(ghn.confirmed_total_fee, 35000n);
    assert.equal(ghn.cod_amount, 180000n);
    await browser.has('35.000 ₫');
    await browser.has('180.000 ₫');
    pass([13], 'Chi tiết, snapshot, attempt, phí/COD, link Khiếu nại và reload từ PostgreSQL');

    await open(`${list}?shipmentId=${ghn.shipment_id}`, 'other');
    await browser.has('Bạn không có quyền truy cập dữ liệu này.');
    assert.ok(browser.requests.some(({ path, status }) => path === `/api/v1/shipments/${ghn.shipment_id}` && status === 403));
    await open(list, 'other');
    await browser.has('Chưa có vận đơn');
    pass([14], 'JWT USER thứ hai bị 403 khi đọc chi tiết và danh sách cách ly');

    const ghtk = await selectQuote('success', 'ghtk', 'GHTK');
    const gtkSaved = await saved(ghtk.rate.id);
    const countBeforeReload = bookingRequests().length;
    await browser.send('Page.reload');
    await browser.has('Xác nhận tạo vận đơn');
    assert.deepEqual((await saved(ghtk.rate.id)).value.input, gtkSaved.value.input);
    assert.equal(bookingRequests().length, countBeforeReload);
    await browser.click('Xác nhận tạo vận đơn');
    await browser.has('Hãng vận chuyển đã xác nhận tạo đơn');
    const ghtkRow = await dbBooking(gtkSaved.value.input.bookingKey, 'SUCCESS');
    assert.equal(callsFor(gtkSaved.value.input.bookingKey)[0].carrier, 'GHTK');
    assert.equal(bookingRequests().at(-1).status, 201);
    evidence('GHTK', ghtkRow);
    pass([2], 'GHTK 201 và chi tiết lưu cùng một lượt carrier');

    const alternateActor = await selectQuote('success', 'ghtk', 'GHTK', 'other');
    const otherSaved = await saved(alternateActor.rate.id);
    assert.notEqual(otherSaved.storageKey, gtkSaved.storageKey);
    assert.notEqual(otherSaved.value.input.bookingKey, gtkSaved.value.input.bookingKey);

    await open(list);
    await browser.has('27 vận đơn');
    await browser.click('Sau');
    await browser.has('Trang 2 / 2');
    await browser.has('VG-LEGACY');
    await browser.select('shipment-carrier', 'GHTK');
    await browser.has('13 vận đơn');
    await browser.select('shipment-status', 'DELIVERED');
    await browser.has('4 vận đơn');
    assert.ok(browser.requests.some(({ path, status }) => path.includes('page=2&pageSize=20') && status === 200));
    assert.ok(browser.requests.some(({ path, status }) => path.includes('carrier=GHTK&shipmentStatus=DELIVERED') && status === 200));
    pass([12], 'Trang thứ hai, hai bộ lọc, total và query đúng D08');

    await open(`${create}?case=expired&slot=invalid`);
    await browser.has('Hết hạn');
    assert.equal(await browser.js(`${browser.button('Chọn GHN Tiêu chuẩn')}.disabled`), true);
    const expired = await selectQuote('success', 'expiry-on-server');
    const expiryKey = (await saved(expired.rate.id)).value.input.bookingKey;
    await api.db.rates.update({ where: { rate_id: BigInt(expired.rate.id) }, data: { expires_at: new Date(0) } });
    await browser.click('Xác nhận tạo vận đơn');
    await browser.has('Báo giá đã hết hạn. Vui lòng lấy báo giá mới.');
    assert.equal(bookingRequests().at(-1).status, 422);
    assert.equal(await api.db.shipments.count({ where: { booking_key: expiryKey } }), 0);
    assert.equal(callsFor(expiryKey).length, 0);
    const expiredPosts = bookingRequests().length;
    await browser.send('Page.reload');
    await browser.has('Báo giá đã hết hạn. Vui lòng lấy báo giá mới.');
    assert.equal(await browser.js(`Boolean(${browser.button('Về báo giá')})`), true);
    assert.equal(await browser.js(`Boolean(${browser.button('Gửi lại cùng yêu cầu')})`), false);
    assert.equal(bookingRequests().length, expiredPosts);
    pass([3], 'Rate hết hạn khóa chọn, backend trả 422 và reload giữ hướng dẫn về báo giá');

    const rejected = await selectQuote('rejected', 'reject');
    const rejectedKey = (await saved(rejected.rate.id)).value.input.bookingKey;
    await browser.click('Xác nhận tạo vận đơn');
    await browser.has('Yêu cầu chưa tạo được vận đơn');
    const failed = await dbBooking(rejectedKey, 'FAILED');
    assert.equal(failed.shipment_status, null);
    assert.equal(bookingRequests().at(-1).status, 200);
    pass([4], 'Carrier từ chối rõ ràng lưu FAILED và trả 200');

    const slow = await selectQuote('browser-timeout', 'timeout-browser');
    const slowInput = (await saved(slow.rate.id)).value.input;
    const previousPosts = bookingRequests().length;
    await browser.click('Xác nhận tạo vận đơn');
    await browser.has('Chưa nhận được kết quả tạo vận đơn');
    assert.equal(await browser.js('document.body.innerText.includes("Tạo vận đơn thất bại")'), false);
    const slowRow = await dbBooking(slowInput.bookingKey, 'SUCCESS');
    assert.equal(bookingRequests().length, previousPosts + 1);
    await browser.send('Page.reload');
    await browser.has('Gửi lại cùng yêu cầu');
    assert.deepEqual((await saved(slow.rate.id)).value.input, slowInput);
    assert.equal(bookingRequests().length, previousPosts + 1);
    await browser.click('Gửi lại cùng yêu cầu');
    await browser.has(slowRow.vietgo_tracking_code);
    assert.deepEqual(JSON.parse(bookingRequests().at(-1).body), slowInput);
    assert.equal(bookingRequests().at(-1).status, 200);
    await dbBooking(slowInput.bookingKey, 'SUCCESS');
    pass([9], 'UUID theo tài khoản/lần xác nhận, reload trước/sau gửi và timeout browser thực 300 ms');

    const loss = await selectQuote('success', 'drop-response');
    const lossInput = (await saved(loss.rate.id)).value.input;
    let discarded;
    browser.on('Fetch.requestPaused', async ({ requestId, responseStatusCode }) => {
      if (!discarded && responseStatusCode === 201) {
        discarded = responseStatusCode;
        await browser.send('Fetch.failRequest', { requestId, errorReason: 'Aborted' });
      } else await browser.send('Fetch.continueRequest', { requestId });
    });
    await browser.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/v1/shipments/bookings', requestStage: 'Response' }] });
    try {
      await browser.click('Xác nhận tạo vận đơn');
      await browser.has('Chưa nhận được kết quả tạo vận đơn');
      assert.equal(discarded, 201);
    } finally {
      await browser.send('Fetch.disable');
      browser.off('Fetch.requestPaused');
    }
    const committed = await dbBooking(lossInput.bookingKey, 'SUCCESS');
    await browser.click('Gửi lại cùng yêu cầu');
    await browser.has(committed.vietgo_tracking_code);
    assert.deepEqual(JSON.parse(bookingRequests().at(-1).body), lossInput);
    assert.equal(bookingRequests().at(-1).status, 200);
    evidence('DROP-201', await dbBooking(lossInput.bookingKey, 'SUCCESS'));
    pass([10], 'Edge bỏ response 201 sau commit, người dùng phát lại cùng payload và nhận 200');

    const live = await selectQuote('active', 'active');
    const liveInput = (await saved(live.rate.id)).value.input;
    await browser.click('Xác nhận tạo vận đơn');
    const liveRow = await dbBooking(liveInput.bookingKey, 'PENDING');
    await agePending(api.db, String(liveRow.shipment_id), 31_000);
    try {
      await browser.send('Page.reload');
      await browser.click('Gửi lại cùng yêu cầu');
      await browser.has('Đang xử lý yêu cầu');
      assert.equal(bookingRequests().at(-1).status, 202);
      const posts = bookingRequests().length;
      const detailPath = `/api/v1/shipments/${liveRow.shipment_id}`;
      const completedReads = () => browser.requests.filter(({ path, method, status }) => path === detailPath && method === 'GET' && status === 200).length;
      const before = completedReads();
      await browser.click('Tải lại trạng thái');
      await eventually('GET for live PENDING', () => completedReads() > before);
      await dbBooking(liveInput.bookingKey, 'PENDING');
      assert.equal(bookingRequests().length, posts);
    } finally { qa.release(live.rate.id); }
    await dbBooking(liveInput.bookingKey, 'SUCCESS');
    await refreshOrObserve('Hãng vận chuyển đã xác nhận tạo đơn');
    pass([6], 'Replay PENDING 202 khi worker còn sống dù tuổi hồ sơ đã quá 30 giây');

    const stopped = await selectQuote('interrupted', 'recovery');
    const stoppedInput = (await saved(stopped.rate.id)).value.input;
    await browser.click('Xác nhận tạo vận đơn');
    await browser.has('Đang xử lý yêu cầu');
    const stoppedRow = await dbBooking(stoppedInput.bookingKey, 'PENDING');
    await agePending(api.db, String(stoppedRow.shipment_id), 31_000);
    await browser.click('Tải lại trạng thái');
    await browser.has(unknown);
    const recovered = await dbBooking(stoppedInput.bookingKey, 'UNKNOWN');
    assert.equal(recovered.booking_attempts_shipment_id[0].error_code, 'BOOKING_INTERRUPTED');
    evidence('RECOVERY', recovered);
    pass([7], 'GET phục hồi PENDING đã quá ngưỡng khi không còn worker, giữ 1 attempt');

    const stoppedId = String(stoppedRow.shipment_id);
    const noOrder = await expectHttp(await admin(stoppedId, { method: 'MANUAL_EVIDENCE', confirmedOutcome: 'FAILED',
      evidenceNote: 'QA: hãng xác nhận chưa tạo vận đơn' }), 200);
    assert.equal(noOrder.verificationStatus, 'CONFIRMED_NOT_CREATED');
    assert.equal(noOrder.shipment.bookingAttempts.length, 1);
    await browser.click('Tải lại trạng thái');
    await browser.has('Yêu cầu chưa tạo được vận đơn');
    await dbBooking(stoppedInput.bookingKey, 'FAILED');
    pass([16], 'Admin HTTP xác minh có bằng chứng chưa tạo đơn, USER đọc FAILED');

    const timed = await selectQuote('timeout', 'time-carrier');
    const timedKey = (await saved(timed.rate.id)).value.input.bookingKey;
    await browser.click('Xác nhận tạo vận đơn');
    await browser.has(unknown);
    const timedRow = await dbBooking(timedKey, 'UNKNOWN');
    const timedId = String(timedRow.shipment_id);
    assert.equal(timedRow.booking_attempts_shipment_id[0].error_code, 'CARRIER_TIMEOUT');
    assert.equal(bookingRequests().at(-1).status, 202);
    assert.equal(await browser.js(`Boolean(${browser.button('Gửi lại cùng yêu cầu')})`), false);
    pass([5], 'Carrier timeout xác lập UNKNOWN, chỉ có thao tác GET trạng thái');

    assert.equal((await expectHttp(await admin(timedId), 200)).bookingStatus, 'UNKNOWN');
    const beforeLookup = api.controls.lookups.length;
    const lookup = await expectHttp(await admin(timedId, { method: 'CARRIER_LOOKUP' }), 202);
    assert.equal(lookup.verificationStatus, 'UNRESOLVED');
    assert.equal(lookup.shipment.bookingStatus, 'UNKNOWN');
    assert.equal(api.controls.lookups.length, beforeLookup + 1);
    await dbBooking(timedKey, 'UNKNOWN');
    pass([17], 'Admin CARRIER_LOOKUP trả 202 UNRESOLVED với đúng shape Draft PR #4');

    const created = await expectHttp(await admin(timedId, { method: 'MANUAL_EVIDENCE', confirmedOutcome: 'SUCCESS',
      evidenceNote: 'QA: hãng xác nhận đã tạo vận đơn', carrierTrackingCode: 'GHN-QA-VERIFIED', carrierReference: 'QA-VERIFY-REF' }), 200);
    assert.equal(created.verificationStatus, 'CONFIRMED_CREATED');
    assert.equal(created.shipment.bookingAttempts.length, 1);
    assert.equal(created.evidenceReference, 'QA-VERIFY-REF');
    assert.ok(!JSON.stringify(created).includes('hãng xác nhận đã tạo vận đơn'));
    const afterVerify = await dbBooking(timedKey, 'SUCCESS');
    const audit = JSON.parse(afterVerify.booking_attempts_shipment_id[0].error_message);
    assert.deepEqual(audit.verifications.map(({ result }) => result), ['UNRESOLVED', 'CONFIRMED_CREATED']);
    evidence('VERIFY-SUCCESS', afterVerify);
    pass([15], 'Admin HTTP xác minh SUCCESS, giữ attempt và lịch sử nội bộ');
    const beforeRefresh = bookingRequests().length;
    await browser.click('Tải lại trạng thái');
    await browser.has('GHN-QA-VERIFIED');
    assert.equal(bookingRequests().length, beforeRefresh);
    await browser.click('Danh sách vận đơn');
    await browser.has('GHN-QA-VERIFIED');
    pass([18], 'USER đọc lại GET sau quyết định Admin và danh sách hiển thị kết quả đã lưu');

    const repeat = await selectQuote('repeatbox', 'occurrence');
    const repeatInput = (await saved(repeat.rate.id)).value.input;
    assert.equal(repeatInput.occurrenceId, repeat.fixture.input.occurrenceId);
    const occurrenceId = BigInt(repeatInput.occurrenceId);
    assert.equal((await api.db.repeatOccurrences.findUniqueOrThrow({ where: { occurrence_id: occurrenceId } })).shipment_id, null);
    await browser.click('Xác nhận tạo vận đơn');
    await browser.has('Hãng vận chuyển đã xác nhận tạo đơn');
    const linked = await dbBooking(repeatInput.bookingKey, 'SUCCESS');
    const occurrence = await api.db.repeatOccurrences.findUniqueOrThrow({ where: { occurrence_id: occurrenceId } });
    assert.equal(occurrence.shipment_id, linked.shipment_id);
    assert.equal(occurrence.occurrence_status, 'SHIPMENT_CREATED');
    pass([19], `Booking RepeatBox gắn occurrence ${occurrenceId} với shipment ${linked.shipment_id} sau SUCCESS`);

    const alternateRate = repeat.fixture.result.rates.find(({ id }) => id !== repeat.rate.id);
    const prior = await saved(repeat.rate.id);
    // Simulate opening the same RepeatBox quote in a fresh browser tab without the prior tab's confirmation.
    await browser.js(`sessionStorage.removeItem(${JSON.stringify(prior.storageKey)})`);
    await browser.send('Page.reload');
    await browser.click(`Chọn ${alternateRate.carrier} ${alternateRate.serviceName}`);
    const duplicate = (await saved(alternateRate.id)).value.input;
    assert.notEqual(duplicate.bookingKey, repeatInput.bookingKey);
    assert.equal(duplicate.occurrenceId, repeatInput.occurrenceId);
    await browser.click('Xác nhận tạo vận đơn');
    await browser.has('Kỳ gửi đã có yêu cầu đặt vận đơn.');
    assert.equal(bookingRequests().at(-1).status, 409);
    assert.equal(await api.db.shipments.count({ where: { booking_key: duplicate.bookingKey } }), 0);
    assert.equal(callsFor(duplicate.bookingKey).length, 0);
    await dbBooking(repeatInput.bookingKey, 'SUCCESS');
    pass([20], 'UI nhận 409 khi phiên mới chọn key/Rate khác cùng kỳ, không tạo shipment/attempt hoặc gọi carrier');

    assert.ok(browser.requests.length > 20);
    assert.ok(browser.requests.every(({ authorized }) => authorized), 'All Shipment requests send bearer JWT');
    assert.equal(await browser.js('document.body.innerText.includes("Kịch bản xem trước") || document.body.innerText.includes("Đặt lại lượt thử")'), false);
  });
  assert.equal(passed.size, 20);
  console.log('Browser Full-stack QA: 20/20 tình huống PASS (hai API ADMIN kiểm qua HTTP trong cùng luồng).');
}

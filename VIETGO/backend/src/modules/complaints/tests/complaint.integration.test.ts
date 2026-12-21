import assert from 'node:assert/strict';
import { mkdtemp, readdir, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ComplaintService } from '../application/complaint.service.js';
import { ComplaintRepository } from '../infrastructure/complaint.repository.js';
import { startComplaintTestApp } from './complaint-test-app.js';

const databaseUrl = process.env.COMPLAINT_TEST_DATABASE_URL;

test('Complaint, Admin and Dashboard HTTP against PostgreSQL', { skip: !databaseUrl }, async (t) => {
  const storage = await mkdtemp(join(tmpdir(), 'vietgo-complaint-test-'));
  const originalStorage = process.env.COMPLAINT_EVIDENCE_DIR;
  process.env.COMPLAINT_EVIDENCE_DIR = storage;
  t.after(async () => {
    if (originalStorage === undefined) delete process.env.COMPLAINT_EVIDENCE_DIR;
    else process.env.COMPLAINT_EVIDENCE_DIR = originalStorage;
    for (const name of await readdir(storage)) await unlink(join(storage, name));
    await rmdir(storage);
  });

  const { app, db, base, owner, stranger, admin } = await startComplaintTestApp(databaseUrl!);
  t.after(() => app.close());

  function request(path: string, bearer?: string, body?: object, key?: string) {
    const headers = new Headers();
    if (bearer) headers.set('Authorization', `Bearer ${bearer}`);
    if (key) headers.set('Idempotency-Key', key);
    if (body && !(body instanceof FormData)) headers.set('Content-Type', 'application/json');
    return fetch(`${base}${path}`, {
      headers, method: body ? 'POST' : 'GET', body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    });
  }

  const payload = { shipmentId: '-11', category: 'DELAYED', description: 'Integration complaint' };
  let complaintId = '';

  await t.test('returns 401/403/400 with shared guards and rejects out-of-range IDs', async () => {
    assert.equal((await request('/complaints')).status, 401);
    assert.equal((await request('/admin/complaints', owner)).status, 403);
    assert.equal((await request('/complaints', admin, payload, 'admin-create')).status, 403);
    assert.equal((await request('/complaints', owner, { ...payload, category: 'BAD' }, 'invalid')).status, 400);
    assert.equal((await request('/complaints', owner, { ...payload, shipmentId: '9223372036854775808' }, 'invalid')).status, 400);
    assert.equal((await request('/admin/shipments?bookingStatus=OTHER', admin)).status, 400);
    assert.equal((await request('/admin/shipments/abc/monitoring', admin)).status, 400);
    assert.equal((await request('/admin/complaints/1/actions', admin, { action: 'CLOSE', status: 'CLOSED' })).status, 400);
    assert.equal((await request('/admin/shipments?pageSize=101', admin)).status, 400);
    assert.equal((await request('/complaints', stranger, payload, 'unauthorized-shipment')).status, 403);
  });

  await t.test('rolls back ticket when the initial history insert fails', async () => {
    await db.$executeRaw`ALTER TABLE complaint_history ADD CONSTRAINT test_reject_created CHECK (event_type <> 'CREATED') NOT VALID`;
    try {
      assert.equal((await request('/complaints', owner, payload, 'integration-rollback')).status, 500);
      assert.equal(await db.complaintTickets.count({ where: { idempotency_key: 'integration-rollback' } }), 0);
    } finally {
      await db.$executeRaw`ALTER TABLE complaint_history DROP CONSTRAINT test_reject_created`;
    }
  });

  await t.test('concurrent idempotency yields 201 and 200, and rejects other payloads and owners', async () => {
    const key = 'integration-concurrent-create';
    const responses = await Promise.all([
      request('/complaints', owner, payload, key), request('/complaints', owner, { ...payload, description: ` ${payload.description} ` }, key),
    ]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 201]);
    const [first, second] = await Promise.all(responses.map((response) => response.json()));
    assert.deepEqual(first, second);
    assert.equal(first.status, 'OPEN');
    assert.equal(first.forwardingStatus, 'NOT_SENT');
    assert.equal(first.shipmentId, '-11');
    complaintId = first.id;
    assert.equal(await db.complaintHistory.count({ where: { complaint_id: BigInt(complaintId), event_type: 'CREATED' } }), 1);
    for (const response of [await request('/complaints', owner, { ...payload, description: 'different' }, key),
      await request('/complaints', stranger, { ...payload, shipmentId: '-12' }, key),
      await request('/complaints', stranger, payload, key)]) {
      assert.equal(response.status, 409);
      assert.equal((await response.json()).error.code, 'IDEMPOTENCY_KEY_CONFLICT');
    }
  });

  await t.test('isolates USER detail and list and permits ADMIN scopes', async () => {
    assert.equal((await request(`/complaints/${complaintId}`, stranger)).status, 404);
    assert.equal((await (await request('/complaints', stranger)).json()).total, 0);
    assert.equal((await (await request('/complaints', owner)).json()).total, 1);
    assert.equal((await request(`/complaints/${complaintId}`, admin)).status, 200);
    assert.equal((await (await request('/admin/complaints?status=OPEN', admin)).json()).total, 1);
    assert.equal((await request('/admin/complaints?status=INVALID', admin)).status, 400);
  });

  await t.test('checks evidence bytes and ownership and limits concurrent uploads to five', async () => {
    const pdf = '%PDF-1.4\nxref\n0 1\n0000000000 65535 f\nstartxref\n9\n%%EOF\n';
    function form(contents = pdf) {
      const data = new FormData();
      data.append('file', new Blob([contents], { type: 'application/pdf' }), 'claim.pdf');
      return data;
    }
    const path = `/complaints/${complaintId}/evidence`;
    assert.equal((await request(path, owner, form('not a PDF'))).status, 400);
    assert.equal((await request(path, owner, form(pdf.padEnd(5_000_001, ' ')))).status, 400);
    assert.equal((await request(path, stranger, form())).status, 404);
    process.env.COMPLAINT_EVIDENCE_DIR = '';
    try {
      assert.equal((await request(path, owner, form())).status, 503);
      assert.equal((await request('/complaints/' + complaintId, owner)).status, 200);
    } finally { process.env.COMPLAINT_EVIDENCE_DIR = storage; }
    // Force failure after metadata insert on the isolated DB to verify compensation and the exact byte boundary.
    const padding = 5_000_000 - pdf.length - 6;
    const maxPdf = pdf.replace('\nxref', `\n${' '.repeat(padding)}xref`).replace('startxref\n9', `startxref\n${padding + 9}`);
    assert.equal(Buffer.byteLength(maxPdf), 5_000_000);
    await db.$executeRaw`ALTER TABLE complaint_history ADD CONSTRAINT test_reject_evidence CHECK (event_type <> 'EVIDENCE_ADDED') NOT VALID`;
    try {
      assert.equal((await request(path, owner, form(maxPdf))).status, 500);
      assert.equal((await readdir(storage)).length, 0);
      assert.equal(await db.complaintEvidence.count({ where: { complaint_id: BigInt(complaintId) } }), 0);
    } finally {
      await db.$executeRaw`ALTER TABLE complaint_history DROP CONSTRAINT test_reject_evidence`;
    }
    const responses = await Promise.all(Array.from({ length: 6 }, () => request(path, owner, form())));
    assert.deepEqual(responses.map((response) => response.status).sort(), [201, 201, 201, 201, 201, 422]);
    assert.equal((await readdir(storage)).length, 5);
    const evidence = await responses.find((response) => response.status === 201)!.json();
    assert.equal(evidence.storage_key, undefined);
    const downloadUrl = `${path}/${evidence.id}`;
    assert.equal((await request(downloadUrl, stranger)).status, 404);
    assert.equal((await request(downloadUrl, admin)).status, 200);
    const download = await request(downloadUrl, owner);
    assert.equal(download.headers.get('content-type'), 'application/octet-stream');
    assert.equal(await download.text(), pdf);
    const evidenceId = BigInt(evidence.id);
    const saved = await db.complaintEvidence.findUniqueOrThrow({ where: { evidence_id: evidenceId } });
    try {
      await db.complaintEvidence.update({ where: { evidence_id: evidenceId }, data: { checksum_sha256: '0'.repeat(64) } });
      assert.equal((await request(downloadUrl, owner)).status, 503);
      await db.complaintEvidence.update({ where: { evidence_id: evidenceId }, data: { storage_key: 'legacy/unavailable.pdf' } });
      assert.equal((await request(downloadUrl, owner)).status, 404);
    } finally {
      await db.complaintEvidence.update({ where: { evidence_id: evidenceId }, data: { storage_key: saved.storage_key, checksum_sha256: saved.checksum_sha256 } });
    }
  });

  await t.test('serializes ADMIN transitions and accepts customer updates only when requested', async () => {
    const actions = `/admin/complaints/${complaintId}/actions`;
    const updates = `/complaints/${complaintId}/updates`;
    assert.equal((await request(updates, owner, { message: 'early update' })).status, 422);
    assert.equal((await request(actions, admin, { action: 'ASSIGN', assignedToUserId: '-11' })).status, 400);
    assert.equal((await request(actions, admin, { action: 'ASSIGN', assignedToUserId: '-13' })).status, 200);
    assert.equal((await request(actions, admin, { action: 'CLOSE' })).status, 422);
    const started = await Promise.all([request(actions, admin, { action: 'START_REVIEW' }), request(actions, admin, { action: 'START_REVIEW' })]);
    assert.deepEqual(started.map((response) => response.status).sort(), [200, 422]);
    assert.equal(await db.complaintHistory.count({ where: { complaint_id: BigInt(complaintId), to_status: 'IN_REVIEW' } }), 1);
    assert.equal((await request(actions, admin, { action: 'REQUEST_INFORMATION', message: 'Cần thêm chứng từ' })).status, 200);
    assert.equal((await request(actions, admin, { action: 'START_REVIEW' })).status, 422);
    const update = await request(updates, owner, { message: 'Nội dung bổ sung' });
    assert.equal(update.status, 201);
    const savedUpdate = await update.json();
    assert.equal(savedUpdate.toStatus, null);
    const retry = await request(updates, owner, { message: 'Nội dung bổ sung' });
    assert.deepEqual(await retry.json(), savedUpdate);
    assert.equal((await request(actions, admin, { action: 'START_REVIEW' })).status, 200);
  });

  await t.test('deduplicates carrier responses and requires evidence of outcome before closing', async () => {
    const actions = `/admin/complaints/${complaintId}/actions`;
    const updates = `/admin/complaints/${complaintId}/carrier-updates`;
    const path = `/admin/complaints/${complaintId}`;
    const detail = '/complaints/' + complaintId;
    const { apiForwarding } = await (await request(detail, admin)).json();
    assert.equal(apiForwarding.available, false);
    assert.match(apiForwarding.reasons.join(' '), /GHN Ticket API/);
    assert.equal((await (await request(detail, owner)).json()).apiForwarding, undefined);
    assert.equal((await request(path + '/forward', owner, {})).status, 403);
    assert.equal((await request(path + '/forward', admin, {})).status, 422);
    const manual = { outcome: 'SENT', channel: 'TEST fixture', reference: 'TEST-1', message: 'TEST confirmed', contactedAt: new Date().toISOString() };
    assert.equal((await request(path + '/manual-forward', admin, manual)).status, 409);
    const pending = await request(path + '/manual-forward', admin, { ...manual, outcome: 'UNKNOWN' });
    assert.equal((await pending.json()).ticket.forwardingStatus, 'UNKNOWN');
    const unsure = { ...manual, outcome: 'UNKNOWN', verification: true, contactedAt: new Date().toISOString() };
    assert.equal((await request(path + '/manual-forward', admin, unsure)).status, 200);
    assert.equal((await request(path + '/manual-forward', admin, unsure)).status, 409);
    const sends = await Promise.all([1, 2].map(() => request(path + '/manual-forward', admin, { ...manual, verification: true, contactedAt: new Date().toISOString() })));
    assert.deepEqual(sends.map(r => r.status).sort(), [200, 409]);
    const forwarded = await sends.find(r => r.ok)!.json();
    assert.equal(forwarded.ticket.forwardingMethod, 'GHN_API');
    assert.equal(forwarded.ticket.forwardingStatus, 'SENT');
    assert.equal(forwarded.history.at(-1).actorUserId, '-13');
    assert.ok(Number.isFinite(Date.parse(forwarded.history.at(-1).occurredAt)));
    assert.equal(forwarded.ticket.assignedToName, 'Complaint integration');
    assert.equal(forwarded.history.at(-1).actualForwardingChannel, manual.channel);
    assert.equal((await request(actions, admin, { action: 'MARK_RESOLVED', message: 'Căn cứ' })).status, 422);
    const interim = { sufficient: false, source: 'DEMO', message: 'DEMO đang xử lý', occurredAt: new Date().toISOString() };
    assert.equal((await request(updates, admin, { ...interim, sufficient: undefined })).status, 400);
    assert.equal((await request(updates, admin, interim)).status, 201);
    assert.equal((await request(updates, admin, interim)).status, 409);
    assert.equal((await request(actions, admin, { action: 'MARK_REJECTED', message: 'DEMO' })).status, 422);
    const update = { sufficient: true, source: 'TEST fixture support', reference: 'integration-1', message: 'Kết quả đã xác minh', occurredAt: new Date().toISOString() };
    assert.equal((await request(updates, admin, { ...update, occurredAt: new Date(0).toISOString() })).status, 400);
    assert.equal((await request(updates, admin, { ...update, occurredAt: new Date(Date.now() + 60000).toISOString() })).status, 400);
    assert.equal((await request(actions, admin, { action: 'MARK_RESOLVED', message: 'Phản hồi từ trước khi gửi' })).status, 422);
    const responses = await Promise.all([request(updates, admin, update), request(updates, admin, update)]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
    assert.equal((await request(actions, admin, { action: 'MARK_RESOLVED', message: 'Đã đối chiếu kết quả' })).status, 200);
    const current = await (await request('/complaints/' + complaintId, owner)).json();
    assert.equal(current.history.at(-2).message, null);
    assert.equal(current.history.at(-1).message, 'Đã đối chiếu kết quả');
    const resolutionId = current.history.at(-1).id;
    const close = { action: 'CLOSE', message: 'DEMO hoàn tất', resolutionId, completed: true };
    assert.equal((await request(actions, admin, close)).status, 422);
    assert.equal((await request('/complaints/' + complaintId + '/resolution-decisions', owner, { resolutionId, decision: 'CONFIRM' })).status, 201);
    assert.equal((await request(actions, admin, close)).status, 200);
    const record = await db.complaintTickets.findUniqueOrThrow({ where: { complaint_id: BigInt(complaintId) } });
    assert.ok(record.resolved_at && record.closed_at);
    assert.equal(record.status, 'CLOSED');
  });

  await t.test('lists monitoring records, hides raw error text, and aggregates the dashboard from DB', async () => {
    await db.complaintHistory.create({ data: { complaint_id: BigInt(complaintId), actor_type: 'SYSTEM', event_type: 'TIMEOUT' } });
    const shipments = await (await request('/admin/shipments?pageSize=2', admin)).json();
    assert.equal(shipments.total, 2);
    assert.deepEqual(shipments.bookingCounts, { PENDING: 1, UNKNOWN: 1, SUCCESS: 0, FAILED: 0 });
    assert.ok(shipments.items.some((item: { bookingStatus: string; shipmentStatus: unknown }) => item.bookingStatus === 'UNKNOWN' && item.shipmentStatus === null));
    const issues = await (await request('/admin/integration-issues', admin)).json();
    assert.equal(issues.total, 4);
    assert.deepEqual([issues.errorCount, issues.timeoutCount], [3, 2]);
    const get = async (url: string) => (await request('/admin/' + url, admin)).json();
    assert.equal((await get('shipments?q=TRACK-11&carrier=GHN&bookingStatus=UNKNOWN&pageSize=1')).total, 1);
    assert.equal((await get('shipments?page=2&pageSize=1')).items.length, 1);
    assert.equal((await get('shipments?shipmentStatus=DELIVERED')).total, 0);
    await db.bookingAttempts.updateMany({ where: { shipment_id: -11n }, data: { error_code: 'ROUTE_NOT_FOUND_SERVICE' } });
    const booking = await get('integration-issues?operation=BOOKING');
    assert.equal(booking.items[0].originalCode, 'ROUTE_NOT_FOUND_SERVICE');
    await db.bookingAttempts.updateMany({ where: { shipment_id: -11n }, data: { error_code: null } });
    assert.equal((await get('shipments/-11/monitoring')).ownerName, 'Complaint integration');
    assert.equal((await request('/admin/shipments/-11/monitoring', owner)).status, 403);
    assert.equal((await get('integration-issues?q=TIMEOUT')).total, 2);
    assert.equal((await get('integration-issues?q=internal')).total, 0);
    assert.equal((await get('integration-issues?type=ERROR&pageSize=1')).total, 3);
    assert.equal((await get('integration-issues?type=TIMEOUT&carrier=GHN&operation=QUOTE&sort=asc&from=2020-01-01&to=2099-01-01')).total, 1);
    assert.equal((await request('/admin/integration-issues?from=2026-02-30', admin)).status, 400);
    assert.equal((await get('complaints?q=track-11&status=CLOSED')).total, 1);
    assert.equal((await (await request('/complaints?q=track-11&status=CLOSED', stranger)).json()).total, 0);
    assert.ok(!JSON.stringify(issues).includes('internal test token'));
    assert.deepEqual(await (await request('/admin/dashboard', admin)).json(), {
      openComplaintCount: 0, reviewComplaintCount: 0, waitingCarrierCount: 0, mockQuoteShipmentCount: 0, shipmentCount: 2, pendingBookingCount: 1, unknownBookingCount: 1, integrationErrorCount: 3,
    });
  });

  await t.test('TEST gateway fixture: atomic claim, timeout, no UNKNOWN retry, rejection and verified acceptance', async () => {
    await db.shipments.update({ where: { shipment_id: -12n }, data: {
      booking_status: 'SUCCESS', carrier_tracking_code: 'FIXTURE12',
    } });
    async function review(key: string) {
      const res = await request('/complaints', stranger, { ...payload, shipmentId: '-12' }, key);
      assert.equal(res.status, 201);
      const id = (await res.json()).id;
      assert.equal((await request('/admin/complaints/' + id + '/actions', admin, { action: 'ASSIGN', assignedToUserId: '-13' })).status, 200);
      assert.equal((await request('/admin/complaints/' + id + '/actions', admin, { action: 'START_REVIEW' })).status, 200);
      return BigInt(id);
    }
    const repository = app.get(ComplaintRepository);
    const timeoutId = await review('TEST-timeout');
    let calls = 0;
    let signalStarted!: () => void, signalFinish!: () => void;
    const started = new Promise<void>(resolve => { signalStarted = resolve; });
    const finish = new Promise<void>(resolve => { signalFinish = resolve; });
    const timeout = new ComplaintService(repository, { ticketPermissionVerified: true, async submitGHNTicket() {
      calls++; signalStarted(); await finish; throw new Error('TEST timeout');
    } });
    const ready = await repository.findDetailForAdmin(timeoutId);
    assert.ok(ready);
    assert.equal(timeout.apiForwarding(ready).available, true);
    const shipment = ready.relation_shipment_id;
    for (const code of [null, ' ', 'DEMO-GHN', 'X'.repeat(33)]) {
      assert.equal(timeout.apiForwarding({ ...ready, relation_shipment_id: { ...shipment, carrier_tracking_code: code } }).available, false);
    }
    const unverified = new ComplaintService(repository, { ticketPermissionVerified: false, submitGHNTicket: async () => assert.fail('blocked') });
    await assert.rejects(unverified.forward(timeoutId, -13n), { status: 422 });
    const pending = timeout.forward(timeoutId, -13n);
    await Promise.race([started, pending]);
    try {
      await assert.rejects(timeout.forward(timeoutId, -13n), { status: 409 });
    } finally { signalFinish(); }
    assert.equal((await pending).forwarding_status, 'UNKNOWN');
    await assert.rejects(timeout.forward(timeoutId, -13n), { status: 422 });
    assert.equal(calls, 1);
    await assert.rejects(timeout.recordManualForward(timeoutId, -13n, {
      outcome: 'SENT', channel: 'DEMO', message: 'DEMO', contactedAt: new Date(),
    }), { status: 409 });
    await assert.rejects(timeout.act(timeoutId, -13n, { action: 'MARK_RESOLVED', message: 'DEMO' }), { status: 422 });
    const verifiedFailure = await timeout.recordManualForward(timeoutId, -13n, {
      outcome: 'FAILED', verification: true, channel: 'TEST GHN', message: 'Not received', contactedAt: new Date(),
    });
    assert.deepEqual([verifiedFailure.status, verifiedFailure.forwarding_status, calls], ['IN_REVIEW', 'FAILED', 1]);
    const fallback = await review('DEMO-fallback');
    const rejected = new ComplaintService(repository, { ticketPermissionVerified: true, async submitGHNTicket() {
      return { status: 'FAILED', carrierTicketId: null, carrierReference: null, rawStatus: null };
    } });
    await assert.rejects(rejected.forward(fallback, -13n), { status: 502 });
    const contact = { outcome: 'SENT' as const, channel: 'Hotline GHN DEMO', message: 'DEMO', contactedAt: new Date() };
    await rejected.recordManualForward(fallback, -13n, { ...contact, outcome: 'UNKNOWN' });
    const manual = await rejected.recordManualForward(fallback, -13n, { ...contact, verification: true, contactedAt: new Date() });
    assert.equal(manual.status, 'WAITING_CARRIER');
    await assert.rejects(rejected.recordManualForward(fallback, -13n, contact), { status: 409 });
    await assert.rejects(rejected.act(fallback, -13n, { action: 'START_REVIEW' }), { status: 422 });
    await rejected.recordCarrierUpdate(fallback, -13n, {
      sufficient: true, source: contact.channel, occurredAt: new Date(), message: 'DEMO cần xác minh thêm',
    });
    assert.equal((await rejected.act(fallback, -13n, { action: 'START_REVIEW' })).status, 'IN_REVIEW');
    await assert.rejects(rejected.forward(fallback, -13n), { status: 422 });
    assert.equal((await rejected.act(fallback, -13n, { action: 'MARK_RESOLVED', message: 'DEMO xác minh' })).status, 'RESOLVED');
    const id = await review('TEST-reject');
    const service = new ComplaintService(repository, { ticketPermissionVerified: true, async submitGHNTicket() {
      const sent = ++calls === 3;
      return { status: sent ? 'SENT' : 'FAILED', carrierTicketId: sent ? 'TEST-ID' : null,
        carrierReference: 'TEST-REF', rawStatus: null };
    } });
    await assert.rejects(service.forward(id, -13n), { status: 502 });
    assert.equal((await repository.findById(id))?.forwarding_status, 'FAILED');
    const accepted = await service.forward(id, -13n);
    assert.equal(accepted.status, 'WAITING_CARRIER');
    assert.equal(accepted.carrier_ticket_id, 'TEST-ID');
    await assert.rejects(service.forward(id, -13n), { status: 422 });
    await service.recordCarrierUpdate(id, -13n, { sufficient: true, source: 'TEST gateway', message: 'TEST denied', occurredAt: new Date() });
    await service.act(id, -13n, { action: 'REQUEST_INFORMATION', message: 'TEST supplement' });
    await service.addCustomerUpdate(id, -12n, 'TEST supplement');
    assert.equal((await service.act(id, -13n, { action: 'START_REVIEW' })).status, 'WAITING_CARRIER');
    assert.equal(calls, 3);
    await assert.rejects(service.act(id, -13n, { action: 'MARK_REJECTED', message: 'TEST stale' }), { status: 422 });
    await service.recordCarrierUpdate(id, -13n, { sufficient: true, source: 'TEST gateway', message: 'TEST final', occurredAt: new Date() });
    await service.act(id, -13n, { action: 'MARK_REJECTED', message: 'TEST denied' });
    await assert.rejects(service.act(id, -13n, { action: 'CLOSE' }), { status: 422 });
    await assert.rejects(service.act(id, -13n, { action: 'START_REVIEW' }), { status: 422 });
  });

  await t.test('TEST GHTK fixture uses only manual contact, without a carrier ticket ID', async () => {
    const { carrier_id } = await db.carriers.create({ data: { carrier_code: 'GHTK', carrier_name: 'TEST GHTK' } });
    const { service_id } = await db.carrierServices.create({ data: { carrier_id, service_code: 'TEST', service_name: 'TEST' } });
    const { quote_attempt_id } = await db.quoteAttempts.create({ data: { carrier_id, rate_request_id: -12n, request_status: 'SUCCESS' } });
    const { rate_id } = await db.rates.create({ data: { carrier_id, service_id, quote_attempt_id } });
    const row = await db.shipments.findUniqueOrThrow({ where: { shipment_id: -12n } });
    await db.shipments.create({ data: { ...row, shipment_id: -14n, carrier_id, rate_id, booking_key: 'TEST-GHTK',
      carrier_tracking_code: 'TEST-GHTK', vietgo_tracking_code: 'TEST-VG-GHTK', parcel_snapshot: { weightGrams: 500 } } });
    const created = await request('/complaints', stranger, { ...payload, shipmentId: '-14' }, 'TEST-GHTK');
    assert.equal(created.status, 201);
    const path = '/admin/complaints/' + (await created.json()).id;
    assert.equal((await request(path + '/actions', admin, { action: 'ASSIGN', assignedToUserId: '-13' })).status, 200);
    assert.equal((await request(path + '/actions', admin, { action: 'START_REVIEW' })).status, 200);
    assert.equal((await request(path + '/forward', admin, {})).status, 422);
    const contact = { channel: 'TEST hotline', message: 'TEST receipt', contactedAt: new Date().toISOString() };
    assert.equal((await request(path + '/manual-forward', admin, { ...contact, status: 'UNKNOWN' })).status, 400);
    const send = (body: object) => request(path + '/manual-forward', admin, { ...contact, ...body });
    assert.equal((await send({})).status, 400);
    assert.equal((await send({ outcome: 'BAD' })).status, 400);
    assert.equal((await request(path + '/manual-forward', owner, { ...contact, outcome: 'SENT' })).status, 403);
    const failed = await (await send({ outcome: 'FAILED' })).json();
    assert.deepEqual([failed.ticket.status, failed.ticket.forwardingStatus, failed.history.at(-1).eventType],
      ['IN_REVIEW', 'FAILED', 'FORWARD_FAILED']);
    assert.equal((await send({ outcome: 'FAILED' })).status, 409);
    const unknown = await (await send({ outcome: 'UNKNOWN', contactedAt: new Date().toISOString() })).json();
    assert.deepEqual([unknown.ticket.status, unknown.ticket.forwardingStatus, unknown.history.at(-1).eventType],
      ['IN_REVIEW', 'UNKNOWN', 'FORWARD_UNKNOWN']);
    assert.equal((await send({ outcome: 'SENT', contactedAt: new Date().toISOString() })).status, 409);
    const result = await send({ outcome: 'SENT', verification: true, contactedAt: new Date().toISOString() });
    assert.equal(result.status, 200);
    const { ticket, history } = await result.json();
    assert.equal(history.at(-1).verification, true);
    const byCode = await request('/admin/shipments?q=TEST-GHTK&carrier=GHTK', admin);
    assert.equal((await byCode.json()).total, 1);
    assert.deepEqual([ticket.forwardingMethod, ticket.forwardingStatus, ticket.carrierTicketId], ['GHTK_MANUAL', 'SENT', null]);
    assert.equal((await request(path + '/carrier-updates', admin, {
      sufficient: true, source: 'TEST hotline', message: 'TEST reply', occurredAt: new Date().toISOString(),
    })).status, 201);
    assert.equal((await request(path + '/actions', admin, { action: 'MARK_REJECTED', message: 'TEST evidence' })).status, 200);
    assert.equal((await request(path + '/actions', admin, { action: 'CLOSE' })).status, 422);
    const denied = await (await request(path.replace('/admin', ''), stranger)).json();
    assert.equal(denied.ticket.status, 'CLOSED');
    assert.deepEqual(denied.history.slice(-2).map((e: { eventType: string }) => e.eventType), ['REJECTED', 'CLOSED']);
    assert.equal(denied.history.at(-2).message, 'TEST evidence');
    assert.equal((await request(path + '/actions', admin, { action: 'MARK_REJECTED', message: 'duplicate' })).status, 422);
    assert.equal((await request(path + '/actions', admin, { action: 'ASSIGN', assignedToUserId: '-13' })).status, 422);
    assert.equal((await send({ outcome: 'SENT' })).status, 409);
  });
  await t.test('accept and assign once, reject directly with evidence and close atomically', async () => {
    const created = await (await request('/complaints', owner, payload, 'DEMO-direct-denial')).json();
    const path = '/complaints/' + created.id;
    const act = (body: object) => request('/admin' + path + '/actions', admin, body);
    const accept = { action: 'ASSIGN', assignedToUserId: '-13', startReview: true };
    assert.equal((await act(accept)).status, 200);
    assert.equal((await act(accept)).status, 422);
    assert.equal((await act({ action: 'MARK_REJECTED', message: ' ' })).status, 422);
    const reject = () => act({ action: 'MARK_REJECTED', message: 'DEMO đối chiếu thiếu căn cứ' });
    assert.deepEqual((await Promise.all([reject(), reject()])).map(r => r.status).sort(), [200, 422]);
    const closed = await (await request(path, owner)).json();
    assert.equal(closed.ticket.status, 'CLOSED');
    assert.deepEqual(closed.history.map((e: {eventType: string}) => e.eventType),
      ['CREATED', 'ACCEPTED_ASSIGNED', 'REJECTED', 'CLOSED']);
    assert.equal(closed.history[2].message, 'DEMO đối chiếu thiếu căn cứ');
    assert.equal(closed.history[3].fromStatus, 'REJECTED');
  });

  await t.test('TC04/10–19: direct resolution, owner decision bound to the current round and guarded closure', async () => {
    const initial = await (await request('/complaints', owner, payload, 'DEMO-rounds')).json();
    const path = '/complaints/' + initial.id;
    const act = (action: string, fields = {}) => request('/admin' + path + '/actions', admin, { action, ...fields });
    const decide = (resolutionId: string, decision: string, reason?: string, actor = owner) =>
      request(path + '/resolution-decisions', actor, { resolutionId, decision, reason });
    assert.equal((await act('START_REVIEW')).status, 422);
    assert.equal((await act('ASSIGN', { assignedToUserId: '-13' })).status, 200);
    assert.equal((await act('START_REVIEW')).status, 200);
    const service = app.get(ComplaintService);
    await assert.rejects(service.act(BigInt(initial.id), -12n, { action: 'MARK_RESOLVED', message: 'DEMO' }), { status: 403 });
    assert.equal((await act('MARK_RESOLVED', { message: '  ' })).status, 422);
    const result = async (message: string) => {
      assert.equal((await act('MARK_RESOLVED', { message })).status, 200);
      const detail = await (await request(path, owner)).json();
      assert.equal(detail.ticket.status, 'RESOLVED');
      assert.equal(detail.history.at(-1).message, message);
      return detail.history.at(-1).id;
    };
    const first = await result('DEMO lần 1');
    const close = { resolutionId: first, completed: true, message: 'DEMO đóng' };
    assert.equal((await act('CLOSE', close)).status, 422);
    assert.equal((await act('START_REVIEW')).status, 422);
    assert.equal((await decide(first, 'CONFIRM', undefined, stranger)).status, 404);
    assert.equal((await decide(first, 'CONFIRM', undefined, admin)).status, 403);
    assert.equal((await decide(first, 'REOPEN')).status, 400);
    assert.equal((await (await decide(first, 'REOPEN', 'DEMO còn thiếu')).json()).ticket.status, 'IN_REVIEW');
    const second = await result('DEMO lần 2');
    assert.equal((await decide(first, 'CONFIRM')).status, 409);
    const double = await Promise.all([decide(second, 'CONFIRM'), decide(second, 'CONFIRM')]);
    assert.deepEqual(double.map(r => r.status).sort(), [201, 409]);
    assert.equal((await act('CLOSE', close)).status, 422);
    close.resolutionId = second;
    assert.equal((await act('CLOSE', { ...close, message: ' ' })).status, 422);
    assert.equal((await act('CLOSE', { ...close, completed: undefined })).status, 422);
    assert.equal((await act('CLOSE', close)).status, 200);
    assert.equal((await act('CLOSE', close)).status, 422);
    assert.equal((await decide(second, 'REOPEN', 'DEMO')).status, 409);
    const final = await (await request(path, owner)).json();
    assert.equal(final.ticket.status, 'CLOSED');
    assert.deepEqual(final.history.slice(-5).map((h: {eventType: string}) => h.eventType),
      ['RESOLVED', 'SHOP_REOPENED', 'RESOLVED', 'SHOP_CONFIRMED', 'CLOSED']);
  });
});

import assert from 'node:assert/strict';
import { mkdtemp, readdir, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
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
      await db.complaintEvidence.update({ where: { evidence_id: evidenceId }, data: { storage_key: 'legacy/unavailable.pdf' } });
      assert.equal((await request(downloadUrl, owner)).status, 404);
    } finally {
      await db.complaintEvidence.update({ where: { evidence_id: evidenceId }, data: { storage_key: saved.storage_key } });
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
    const update = await request(updates, owner, { message: 'Nội dung bổ sung' });
    assert.equal(update.status, 201);
    assert.equal((await update.json()).toStatus, null);
    assert.equal((await request(actions, admin, { action: 'START_REVIEW' })).status, 200);
  });

  await t.test('deduplicates carrier responses and requires evidence of outcome before closing', async () => {
    const actions = `/admin/complaints/${complaintId}/actions`;
    const updates = `/admin/complaints/${complaintId}/carrier-updates`;
    // A test fixture models prior confirmed forwarding without calling or simulating a production carrier.
    await db.complaintTickets.update({ where: { complaint_id: BigInt(complaintId) }, data: {
      status: 'WAITING_CARRIER', forwarding_status: 'SENT', last_forwarded_at: new Date('2026-12-09T11:00:00Z'),
    } });
    assert.equal((await request(actions, admin, { action: 'MARK_RESOLVED', message: 'Căn cứ' })).status, 422);
    const update = { source: 'Verified support', reference: 'integration-1', message: 'Kết quả đã xác minh', occurredAt: '2026-12-09T12:00:00Z' };
    assert.equal((await request(updates, admin, { ...update, occurredAt: '2026-12-09T10:59:00Z' })).status, 201);
    assert.equal((await request(actions, admin, { action: 'MARK_RESOLVED', message: 'Phản hồi từ trước khi gửi' })).status, 422);
    const responses = await Promise.all([request(updates, admin, update), request(updates, admin, update)]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
    assert.equal((await request(actions, admin, { action: 'MARK_RESOLVED', message: 'Đã đối chiếu kết quả' })).status, 200);
    assert.equal((await request(actions, admin, { action: 'CLOSE' })).status, 200);
    const record = await db.complaintTickets.findUniqueOrThrow({ where: { complaint_id: BigInt(complaintId) } });
    assert.ok(record.resolved_at && record.closed_at);
    assert.equal(record.status, 'CLOSED');
  });

  await t.test('lists monitoring records, hides raw error text, and aggregates the dashboard from DB', async () => {
    await db.complaintHistory.create({ data: { complaint_id: BigInt(complaintId), actor_type: 'SYSTEM', event_type: 'TIMEOUT' } });
    const shipments = await (await request('/admin/shipments?pageSize=2', admin)).json();
    assert.equal(shipments.total, 2);
    assert.ok(shipments.items.some((item: { bookingStatus: string; shipmentStatus: unknown }) => item.bookingStatus === 'UNKNOWN' && item.shipmentStatus === null));
    const issues = await (await request('/admin/integration-issues', admin)).json();
    assert.equal(issues.total, 4);
    assert.ok(!JSON.stringify(issues).includes('internal test token'));
    assert.deepEqual(await (await request('/admin/dashboard', admin)).json(), {
      shipmentCount: 2, pendingBookingCount: 1, unknownBookingCount: 1, integrationErrorCount: 3,
    });
  });
});

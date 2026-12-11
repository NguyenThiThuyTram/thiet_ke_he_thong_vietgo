import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CarrierTransportError } from '../../../integrations/carriers/carrier-http.client.js';
import { CarrierOperationUnavailableError } from '../../../integrations/carriers/unavailable-carrier.adapter.js';
import { readBookingAudit } from '../domain/booking-audit.js';
import type { shipmentDetail, shipmentSummary } from '../infrastructure/shipment-data.js';
import { assertShipmentContract } from './shipment-contract.js';
import { agePending, createOccurrence, createQuote, createRate, legacyShipment, seedShipmentTests } from './shipment-fixtures.js';
import { adminId, carrierResult, otherId, ownerId, startShipmentTestApp } from './shipment-test-app.js';

type Detail = ReturnType<typeof shipmentDetail>;
type Verification = { verificationStatus: string; shipment: Detail; evidenceReference: string | null };
type Page = { items: ReturnType<typeof shipmentSummary>[]; page: number; pageSize: number; total: number };

const bookingPath = '/shipments/bookings';
const userDetail = (id: string) => `/shipments/${id}`;
const adminDetail = (id: string) => `/admin/shipments/${id}`;
const verificationPath = (id: string) => `${adminDetail(id)}/booking-verifications`;
const input = (rateId: bigint, occurrenceId?: bigint) => ({ rateId: rateId.toString(), bookingKey: randomUUID(),
  ...(occurrenceId === undefined ? {} : { occurrenceId: occurrenceId.toString() }) });

function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}

async function json<T>(response: Response, status: number): Promise<T> {
  const payload = await response.json();
  assert.equal(response.status, status, JSON.stringify(payload));
  return payload as T;
}

async function expectError(response: Response, status: number, code: string): Promise<void> {
  const payload = await json<{ error: { code: string; requestId: string } }>(response, status);
  assert.equal(payload.error.code, code);
  assert.equal(response.headers.get('x-request-id'), payload.error.requestId);
}

const url = process.env.SHIPMENTS_TEST_DATABASE_URL;

test('Shipment HTTP integration on PostgreSQL 16', { skip: !url && 'Set SHIPMENTS_TEST_DATABASE_URL for an isolated migrated database', timeout: 90_000 }, async (t) => {
  let api = await startShipmentTestApp(url!);
  t.after(() => api.close());
  await seedShipmentTests(api.db);
  let successful: Detail;

  await t.test('HTTP auth, ownership, validation and not-found responses', async () => {
    await expectError(await api.request('/shipments', null), 401, 'UNAUTHENTICATED');
    await expectError(await api.request('/shipments', 'admin'), 403, 'FORBIDDEN');
    await expectError(await api.request(adminDetail('1'), 'owner'), 403, 'FORBIDDEN');
    await expectError(await api.request(verificationPath('1'), 'other', { method: 'CARRIER_LOOKUP' }), 403, 'FORBIDDEN');
    await expectError(await api.request('/shipments?page=1.5&carrier=UNKNOWN'), 400, 'VALIDATION_ERROR');
    await expectError(await api.request('/shipments?search=unexpected'), 400, 'VALIDATION_ERROR');
    await expectError(await api.request('/shipments?pageSize=101'), 400, 'VALIDATION_ERROR');
    await expectError(await api.request(userDetail('9223372036854775808')), 400, 'VALIDATION_ERROR');
    await expectError(await api.request(userDetail('abc')), 400, 'VALIDATION_ERROR');
    await expectError(await api.request(userDetail('-5001')), 404, 'NOT_FOUND');
    await expectError(await api.request(bookingPath, 'owner', { rateId: '1', bookingKey: 'invalid' }), 400, 'VALIDATION_ERROR');
    await expectError(await api.request(bookingPath, 'owner', { rateId: '1', bookingKey: randomUUID(), occurrenceId: null }), 400, 'VALIDATION_ERROR');
    const strangerRate = await createRate(api.db, { owner: otherId });
    await expectError(await api.request(bookingPath, 'owner', input(strangerRate.rate_id)), 403, 'FORBIDDEN');
    await expectError(await api.request(bookingPath, 'owner', input(-5001n)), 404, 'NOT_FOUND');
    assert.equal(api.controls.creates.length, 0);
  });

  await t.test('new SUCCESS commits PENDING before carrier and replays after expiry without another attempt', async () => {
    const rate = await createRate(api.db);
    const command = input(rate.rate_id);
    const normal = api.controls.onCreate;
    api.controls.onCreate = async (request) => {
      const persisted = await api.db.shipments.findUniqueOrThrow({ where: { booking_key: request.bookingKey }, include: { booking_attempts_shipment_id: true } });
      assert.equal(persisted.booking_status, 'PENDING');
      assert.equal(persisted.shipment_status, null);
      assert.deepEqual(persisted.booking_attempts_shipment_id.map((attempt) => attempt.attempt_status), ['PENDING']);
      assert.equal(request.snapshot.codAmountVnd, '180000');
      return carrierResult('SUCCESS', { carrierTrackingCode: 'GHN-CONFIRMED', carrierReference: 'GHN-REF', confirmedShippingFeeVnd: '9007199254740993' });
    };
    try {
      successful = await json<Detail>(await api.request(bookingPath, 'owner', command), 201);
      assertShipmentContract('ShipmentDetail', successful);
      assert.equal(successful.bookingStatus, 'SUCCESS');
      assert.equal(successful.shipmentStatus, 'WAITING_PICKUP');
      assert.equal(successful.vietgoTrackingCode.startsWith('VG-'), true);
      assert.equal(successful.confirmedShippingFee, '9007199254740993');
      assert.equal(successful.confirmedTotalFee, null);
      assert.equal(successful.selectedRate.totalFee, '35000');
      assert.equal(successful.cod.status, null);
      assert.equal(successful.cod.dataStatus, 'PENDING');
      assert.equal(successful.parcel.items[0]?.price, '90000');
      assert.equal(successful.parcel.lengthCm, 24.5);
      await api.db.rates.update({ where: { rate_id: rate.rate_id }, data: { expires_at: new Date(0) } });
      const replay = await json<Detail>(await api.request(bookingPath, 'owner', command), 200);
      assert.equal(replay.id, successful.id);
      assert.equal(replay.bookingAttempts.length, 1);
      assert.equal(api.controls.creates.length, 1);
      await expectError(await api.request(bookingPath, 'other', command), 403, 'FORBIDDEN');
      await expectError(await api.request(bookingPath, 'owner', { ...command, occurrenceId: '1' }), 409, 'BOOKING_KEY_CONFLICT');
      await expectError(await api.request(bookingPath, 'owner', { ...command, rateId: '-5' }), 409, 'BOOKING_KEY_CONFLICT');
    } finally { api.controls.onCreate = normal; }
  });

  await t.test('guards and mappers for USER/ADMIN detail and filtered, paged lists including legacy rows', async () => {
    const legacyId = '-9007199254740993';
    await legacyShipment(api.db, BigInt(legacyId));
    const otherRate = await createRate(api.db, { owner: otherId });
    const ghtk = await createRate(api.db, { carrier: 'GHTK' });
    const other = await json<Detail>(await api.request(bookingPath, 'other', input(otherRate.rate_id)), 201);
    const second = await json<Detail>(await api.request(bookingPath, 'owner', input(ghtk.rate_id)), 201);
    assert.equal(second.carrier, 'GHTK');
    await expectError(await api.request(userDetail(successful.id), 'other'), 403, 'FORBIDDEN');
    await expectError(await api.request(userDetail(successful.id), 'admin'), 403, 'FORBIDDEN');
    const owner = await json<Detail>(await api.request(userDetail(successful.id)), 200);
    const admin = await json<Detail>(await api.request(adminDetail(successful.id), 'admin'), 200);
    assert.deepEqual(admin, owner);
    assertShipmentContract('ShipmentDetail', admin);
    assert.ok(!JSON.stringify(admin).includes('originalError'));
    const old = await json<Detail>(await api.request(userDetail(legacyId)), 200);
    assertShipmentContract('ShipmentDetail', old);
    assert.equal(old.id, legacyId);
    assert.equal(old.confirmedTotalFee, null);
    assert.equal(old.bookingKey, 'LEGACY-BOOKING-KEY');
    assert.equal(old.parcel.weightGrams, 500);
    assert.equal(old.parcel.items[0]?.name, 'Kiện cũ');
    const list = await json<Page>(await api.request('/shipments'), 200);
    assertShipmentContract('PageShipments', list);
    assert.deepEqual({ page: list.page, pageSize: list.pageSize, total: list.total }, { page: 1, pageSize: 20, total: 3 });
    assert.ok(list.items.every((row) => row.id !== other.id && !Object.hasOwn(row, 'sender')));
    const filtered = await json<Page>(await api.request('/shipments?page=1&pageSize=1&carrier=GHN&shipmentStatus=DELIVERED'), 200);
    assert.equal(filtered.total, 1);
    assert.equal(filtered.items[0]?.id, legacyId);
    const empty = await json<Page>(await api.request('/shipments?page=5&pageSize=1&carrier=GHN&shipmentStatus=DELIVERED'), 200);
    assert.deepEqual(empty.items, []);
    assert.equal(empty.total, 1);
  });

  await t.test('rate validity and one booking per Rate under simultaneous different keys', async () => {
    const count = api.controls.creates.length;
    for (const rate of [await createRate(api.db, { available: false }), await createRate(api.db, { mock: true })]) {
      await expectError(await api.request(bookingPath, 'owner', input(rate.rate_id)), 422, 'RATE_NOT_BOOKABLE');
    }
    for (const expiresAt of [null, new Date(Date.now() + 60_000), new Date(0)]) {
      const expired = await createRate(api.db, { quotedAt: new Date(Date.now() - 16 * 60_000), expiresAt });
      await expectError(await api.request(bookingPath, 'owner', input(expired.rate_id)), 422, 'QUOTE_EXPIRED');
    }
    assert.equal(api.controls.creates.length, count);
    const validLegacy = await createRate(api.db, { expiresAt: null });
    const results = await Promise.all([api.request(bookingPath, 'owner', input(validLegacy.rate_id)), api.request(bookingPath, 'owner', input(validLegacy.rate_id))]);
    assert.deepEqual(results.map((value) => value.status).sort(), [201, 422]);
    await expectError(results.find((value) => value.status === 422)!, 422, 'RATE_NOT_BOOKABLE');
    assert.equal(api.controls.creates.length, count + 1);
  });

  await t.test('simultaneous first requests with the same UUID share one shipment, attempt and carrier call', async () => {
    const rate = await createRate(api.db);
    const command = input(rate.rate_id);
    const count = api.controls.creates.length;
    const replies = await Promise.all(Array.from({ length: 8 }, () => api.request(bookingPath, 'owner', command)));
    assert.equal(replies.filter((reply) => reply.status === 201).length, 1);
    assert.ok(replies.every((reply) => [200, 201, 202].includes(reply.status)));
    const rows = await Promise.all(replies.map((reply) => reply.json() as Promise<Detail>));
    assert.equal(new Set(rows.map((row) => row.id)).size, 1);
    assert.ok(rows.every((row) => row.bookingAttempts.length === 1));
    assert.equal(api.controls.creates.length, count + 1);
  });

  await t.test('new/replayed FAILED, timeout/ambiguous UNKNOWN, and unavailable adapter fail closed', async () => {
    const normal = api.controls.onCreate;
    try {
      for (const [status, handler] of [
        ['FAILED', async () => carrierResult('FAILED', { errorCode: 'REJECTED_BY_CARRIER' })],
        ['UNKNOWN', async () => { throw new CarrierTransportError('TIMEOUT'); }],
        ['UNKNOWN', async () => carrierResult('SUCCESS')],
        ['UNKNOWN', async () => { throw new CarrierOperationUnavailableError('GHN', 'booking'); }],
      ] as const) {
        const rate = await createRate(api.db);
        const command = input(rate.rate_id);
        const count = api.controls.creates.length;
        api.controls.onCreate = handler;
        const expected = status === 'FAILED' ? 200 : 202;
        const first = await json<Detail>(await api.request(bookingPath, 'owner', command), expected);
        assert.equal(first.bookingStatus, status);
        assert.equal(first.shipmentStatus, null);
        assert.equal(first.carrierTrackingCode, null);
        const replay = await json<Detail>(await api.request(bookingPath, 'owner', command), expected);
        assert.equal(replay.id, first.id);
        assert.equal(replay.bookingAttempts.length, 1);
        assert.equal(api.controls.creates.length, count + 1);
      }
    } finally { api.controls.onCreate = normal; }
  });

  await t.test('PENDING first response and replay remain 202 before threshold, then recover exactly once', async () => {
    const rate = await createRate(api.db);
    const command = input(rate.rate_id);
    const normal = api.controls.onCreate;
    const count = api.controls.creates.length;
    api.controls.onCreate = async () => carrierResult('PENDING');
    try {
      const first = await json<Detail>(await api.request(bookingPath, 'owner', command), 202);
      await agePending(api.db, first.id, 5_000);
      const young = await json<Detail>(await api.request(bookingPath, 'owner', command), 202);
      assert.equal(young.bookingStatus, 'PENDING');
      await agePending(api.db, first.id, 31_000);
      const aged = await Promise.all([
        api.request(bookingPath, 'owner', command).then((response) => json<Detail>(response, 202)),
        api.request(adminDetail(first.id), 'admin').then((response) => json<Detail>(response, 200)),
      ]);
      assert.ok(aged.every((row) => row.bookingStatus === 'UNKNOWN' && row.bookingAttempts[0]?.status === 'UNKNOWN'));
      assert.equal(aged[0]?.bookingAttempts[0]?.id, first.bookingAttempts[0]?.id);
      await assert.rejects(api.db.bookingAttempts.create({ data: { shipment_id: BigInt(first.id), attempt_no: 2, attempt_status: 'PENDING' } }), { code: 'P2002' });
      assert.equal(await api.db.bookingAttempts.count({ where: { shipment_id: BigInt(first.id) } }), 1);
      assert.equal(api.controls.creates.length, count + 1);
    } finally { api.controls.onCreate = normal; }
  });

  await t.test('live PENDING over 30s is protected while replays, recovery, and carrier completion race', async () => {
    const rate = await createRate(api.db);
    const command = input(rate.rate_id);
    const normal = api.controls.onCreate;
    const count = api.controls.creates.length;
    const entered = gate();
    const finish = gate();
    api.controls.onCreate = async (...args) => { entered.release(); await finish.promise; return normal(...args); };
    const first = api.request(bookingPath, 'owner', command);
    try {
      await entered.promise;
      const pending = await api.db.shipments.findUniqueOrThrow({ where: { booking_key: command.bookingKey } });
      const id = pending.shipment_id.toString();
      await agePending(api.db, id, 31_000);
      const replays = await Promise.all(Array.from({ length: 4 }, () => api.request(bookingPath, 'owner', command).then((response) => json<Detail>(response, 202))));
      assert.ok(replays.every((item) => item.bookingStatus === 'PENDING' && item.id === id && item.bookingAttempts.length === 1));
      let read!: Promise<Detail>;
      await api.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT shipment_id FROM shipments WHERE shipment_id = ${pending.shipment_id} FOR UPDATE`;
        read = api.request(userDetail(id)).then((response) => json<Detail>(response, 200));
        finish.release();
        for (let attempt = 0; attempt < 50; attempt += 1) {
          await tx.$queryRaw`SELECT 1 AS cleared FROM pg_stat_clear_snapshot()`;
          const [row] = await tx.$queryRaw<{ waiting: number }[]>`SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE wait_event_type = 'Lock' AND query LIKE 'SELECT shipment_id FROM shipments WHERE shipment_id = % FOR UPDATE'`;
          if ((row?.waiting ?? 0) >= 2) return;
          await delay(20);
        }
        assert.fail('Recovery and carrier completion did not contend for the same row');
      });
      assert.notEqual((await read).bookingStatus, 'UNKNOWN');
      const committed = await json<Detail>(await first, 201);
      assert.equal(committed.bookingStatus, 'SUCCESS');
      assert.equal(committed.bookingAttempts.length, 1);
      assert.equal(api.controls.creates.length, count + 1);
    } finally { finish.release(); api.controls.onCreate = normal; }
  });

  await t.test('backend restart after interrupted dispatch reconciles existing rows without sending again', async () => {
    const rate = await createRate(api.db);
    const command = input(rate.rate_id);
    const entered = gate();
    api.controls.onCreate = () => { entered.release(); return new Promise(() => {}); };
    const flight = api.request(bookingPath, 'owner', command).catch((error: unknown) => error);
    await entered.promise;
    const pending = await api.db.shipments.findUniqueOrThrow({ where: { booking_key: command.bookingKey } });
    assert.equal(pending.booking_status, 'PENDING');
    await agePending(api.db, String(pending.shipment_id), 31_000);
    await api.close();
    assert.ok(await flight instanceof Error);
    api = await startShipmentTestApp(url!);
    const result = await json<Detail>(await api.request(userDetail(String(pending.shipment_id))), 200);
    assert.equal(result.bookingStatus, 'UNKNOWN');
    assert.equal(result.bookingAttempts.length, 1);
    assert.equal(result.bookingAttempts[0]?.errorCode, 'BOOKING_INTERRUPTED');
    const replay = await json<Detail>(await api.request(bookingPath, 'owner', command), 202);
    assert.equal(replay.id, result.id);
    assert.equal(api.controls.creates.length, 0);
  });

  async function createUnknown(errorMessage?: string | null): Promise<Detail> {
    const normal = api.controls.onCreate;
    const rate = await createRate(api.db);
    api.controls.onCreate = async () => carrierResult('UNKNOWN', { carrierReference: 'REF-UNKNOWN', errorCode: 'CARRIER_TIMEOUT' });
    try {
      const shipment = await json<Detail>(await api.request(bookingPath, 'owner', input(rate.rate_id)), 202);
      if (errorMessage !== undefined) await api.db.bookingAttempts.updateMany({ where: { shipment_id: BigInt(shipment.id) }, data: { error_message: errorMessage } });
      return shipment;
    } finally { api.controls.onCreate = normal; }
  }

  function verification(id: string, body: object) {
    return api.request(verificationPath(id), 'admin', body);
  }

  async function storedAttempt(id: string) {
    return api.db.bookingAttempts.findUniqueOrThrow({ where: { shipment_id_attempt_no: { shipment_id: BigInt(id), attempt_no: 1 } } });
  }

  await t.test('several unresolved verifications preserve plain legacy error and then confirm SUCCESS atomically', async () => {
    const legacy = 'Lỗi cũ chỉ dùng nội bộ';
    const shipment = await createUnknown(legacy);
    const count = api.controls.creates.length;
    const note = 'Đối chiếu phiếu xác nhận nội bộ của hãng';
    await expectError(await verification(shipment.id, { method: 'MANUAL_EVIDENCE', confirmedOutcome: 'SUCCESS' }), 422, 'BOOKING_EVIDENCE_REQUIRED');
    await expectError(await verification(shipment.id, { method: 'MANUAL_EVIDENCE', confirmedOutcome: 'FAILED', evidenceNote: '' }), 422, 'BOOKING_EVIDENCE_REQUIRED');
    await expectError(await verification(shipment.id, { method: 'CARRIER_LOOKUP', confirmedOutcome: 'SUCCESS' }), 400, 'VALIDATION_ERROR');
    const beforeMalformedLookup = api.controls.lookups.length;
    await expectError(await verification(shipment.id, { method: 'CARRIER_LOOKUP', evidenceNote: '' }), 400, 'VALIDATION_ERROR');
    assert.equal(api.controls.lookups.length, beforeMalformedLookup);
    assert.equal((await storedAttempt(shipment.id)).error_message, legacy);
    await expectError(await verification(successful.id, { method: 'CARRIER_LOOKUP' }), 409, 'BOOKING_VERIFICATION_NOT_ALLOWED');
    await expectError(await verification('-999', { method: 'CARRIER_LOOKUP' }), 404, 'NOT_FOUND');
    for (const handler of [async () => null, async () => { throw new CarrierOperationUnavailableError('GHN', 'lookup'); },
      async () => carrierResult('PENDING')] as const) {
      api.controls.onLookup = handler;
      const unresolved = await json<Verification>(await verification(shipment.id, { method: 'CARRIER_LOOKUP' }), 202);
      assert.equal(unresolved.verificationStatus, 'UNRESOLVED');
      assert.equal(unresolved.shipment.bookingStatus, 'UNKNOWN');
    }
    const result = await json<Verification>(await verification(shipment.id, { method: 'MANUAL_EVIDENCE', confirmedOutcome: 'SUCCESS', evidenceNote: note,
      carrierTrackingCode: 'MANUAL-CONFIRMED', carrierReference: 'EVIDENCE-REF' }), 200);
    assertShipmentContract('BookingVerificationResult', result);
    assert.equal(result.verificationStatus, 'CONFIRMED_CREATED');
    assert.equal(result.evidenceReference, 'EVIDENCE-REF');
    assert.equal(result.shipment.bookingStatus, 'SUCCESS');
    assert.equal(result.shipment.shipmentStatus, 'WAITING_PICKUP');
    assert.equal(result.shipment.bookingAttempts[0]?.status, 'SUCCESS');
    const persisted = await storedAttempt(shipment.id);
    const audit = readBookingAudit(persisted.error_message);
    assert.equal(audit.originalError, legacy);
    assert.equal(persisted.error_code, 'CARRIER_TIMEOUT');
    assert.equal(persisted.carrier_reference, 'EVIDENCE-REF');
    assert.deepEqual(audit.verifications.map(({ result: status }) => status), ['UNRESOLVED', 'UNRESOLVED', 'UNRESOLVED', 'CONFIRMED_CREATED']);
    assert.ok(audit.verifications.every((entry) => entry.adminUserId === String(adminId) && !!Date.parse(entry.verifiedAt) && entry.source === 'GHN'));
    assert.equal(audit.verifications.at(-1)?.evidence, note);
    assert.equal(audit.verifications.at(-1)?.carrierTrackingCode, 'MANUAL-CONFIRMED');
    assert.ok(api.controls.lookups.every((entry) => entry.reference === 'REF-UNKNOWN'));
    assert.ok(!JSON.stringify(result).includes(note));
    assert.ok(!JSON.stringify(result).includes(legacy));
    assert.equal(await api.db.bookingAttempts.count({ where: { shipment_id: BigInt(shipment.id) } }), 1);
    assert.equal(api.controls.creates.length, count);
  });

  await t.test('concurrent unresolved lookups retain history before one terminal FAILED confirmation', async () => {
    const shipment = await createUnknown(null);
    const creates = api.controls.creates.length;
    api.controls.onLookup = async () => null;
    const lookup = { method: 'CARRIER_LOOKUP' };
    const misses = await Promise.all([verification(shipment.id, lookup), verification(shipment.id, lookup)]);
    assert.deepEqual(misses.map((reply) => reply.status), [202, 202]);
    api.controls.onLookup = async () => carrierResult('FAILED', { carrierReference: 'REF-ABSENCE', rawStatus: 'confirmed_not_created' });
    const replies = await Promise.all([verification(shipment.id, lookup), verification(shipment.id, lookup)]);
    assert.deepEqual(replies.map((reply) => reply.status).sort(), [200, 409]);
    const result = await json<Verification>(replies.find((reply) => reply.status === 200)!, 200);
    assert.equal(result.shipment.bookingStatus, 'FAILED');
    assert.equal(result.shipment.shipmentStatus, null);
    assert.equal(result.verificationStatus, 'CONFIRMED_NOT_CREATED');
    const audit = readBookingAudit((await storedAttempt(shipment.id)).error_message);
    assert.equal(audit.originalError, null);
    assert.deepEqual(audit.verifications.map((entry) => entry.result), ['UNRESOLVED', 'UNRESOLVED', 'CONFIRMED_NOT_CREATED']);
    assert.equal(api.controls.creates.length, creates);
  });

  await t.test('terminal verification leaves no visible half-updated shipment while the attempt write is locked', async () => {
    const shipment = await createUnknown();
    const id = BigInt(shipment.id);
    const attemptsBefore = await storedAttempt(shipment.id);
    let verifying!: Promise<Response>;
    await api.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT attempt_id FROM booking_attempts WHERE attempt_id = ${attemptsBefore.attempt_id} FOR UPDATE`;
      verifying = verification(shipment.id, { method: 'MANUAL_EVIDENCE', confirmedOutcome: 'SUCCESS',
        evidenceNote: 'QA: carrier xác nhận có đơn', carrierTrackingCode: 'ATOMIC-VERIFY' });
      for (let iteration = 0; iteration < 50; iteration += 1) {
        await tx.$queryRaw`SELECT 1 AS cleared FROM pg_stat_clear_snapshot()`;
        const [row] = await tx.$queryRaw<{ waiting: number }[]>`SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE wait_event_type = 'Lock' AND query LIKE 'UPDATE %booking_attempts% SET %'`;
        if ((row?.waiting ?? 0) > 0) {
          const visible = await api.db.shipments.findUniqueOrThrow({ where: { shipment_id: id }, include: { booking_attempts_shipment_id: true } });
          assert.equal(visible.booking_status, 'UNKNOWN');
          assert.equal(visible.booking_attempts_shipment_id[0]?.attempt_status, 'UNKNOWN');
          return;
        }
        await delay(20);
      }
      assert.fail('Verification did not wait for the attempt row');
    });
    const result = await json<Verification>(await verifying, 200);
    assert.equal(result.shipment.bookingStatus, 'SUCCESS');
    assert.equal((await storedAttempt(shipment.id)).attempt_status, 'SUCCESS');
    assert.equal(await api.db.bookingAttempts.count({ where: { shipment_id: id } }), 1);
  });

  await t.test('carrier tracking code collision keeps booking UNKNOWN and evidence can be corrected later', async () => {
    const rate = await createRate(api.db);
    const normal = api.controls.onCreate;
    api.controls.onCreate = async () => carrierResult('SUCCESS', { carrierTrackingCode: successful.carrierTrackingCode });
    let shipment: Detail;
    try { shipment = await json<Detail>(await api.request(bookingPath, 'owner', input(rate.rate_id)), 202); }
    finally { api.controls.onCreate = normal; }
    assert.equal(shipment.bookingStatus, 'UNKNOWN');
    const evidence = { method: 'MANUAL_EVIDENCE', confirmedOutcome: 'SUCCESS', evidenceNote: 'Mã hãng được cung cấp để đối chiếu' };
    await json<Verification>(await verification(shipment.id, { ...evidence, carrierTrackingCode: successful.carrierTrackingCode }), 202);
    const fixed = await json<Verification>(await verification(shipment.id, { ...evidence, carrierTrackingCode: 'CORRECTED-CODE' }), 200);
    assert.equal(fixed.shipment.carrierTrackingCode, 'CORRECTED-CODE');
    assert.deepEqual(readBookingAudit((await storedAttempt(shipment.id)).error_message).verifications.map((entry) => entry.result), ['UNRESOLVED', 'CONFIRMED_CREATED']);
  });

  await t.test('RepeatBox guards occurrence ownership, immutable request and a single booking across Rates', async () => {
    const quote = await createQuote(api.db);
    const rateOne = await createRate(api.db, { quoteId: quote.rate_request_id });
    const rateTwo = await createRate(api.db, { quoteId: quote.rate_request_id, carrier: 'GHTK' });
    const occurrence = await createOccurrence(api.db, quote.rate_request_id);
    const unrelated = await createRate(api.db);
    await expectError(await api.request(bookingPath, 'owner', input(unrelated.rate_id, occurrence.occurrence_id)), 422, 'RATE_NOT_BOOKABLE');
    await expectError(await api.request(bookingPath, 'owner', input(rateOne.rate_id)), 422, 'RATE_NOT_BOOKABLE');
    const otherQuote = await createQuote(api.db, otherId);
    const other = await createOccurrence(api.db, otherQuote.rate_request_id, { owner: otherId });
    await expectError(await api.request(bookingPath, 'owner', input(rateOne.rate_id, other.occurrence_id)), 403, 'FORBIDDEN');
    const changedQuote = await createQuote(api.db, ownerId);
    const changedRate = await createRate(api.db, { quoteId: changedQuote.rate_request_id });
    const changed = await createOccurrence(api.db, changedQuote.rate_request_id, { changeDraft: true });
    await expectError(await api.request(bookingPath, 'owner', input(changedRate.rate_id, changed.occurrence_id)), 422, 'RATE_NOT_BOOKABLE');
    const normal = api.controls.onCreate;
    const count = api.controls.creates.length;
    api.controls.onCreate = async () => carrierResult('UNKNOWN', { carrierReference: 'REPEAT-REF' });
    const commands = [input(rateOne.rate_id, occurrence.occurrence_id), input(rateTwo.rate_id, occurrence.occurrence_id)];
    let winner: Detail;
    try {
      const results = await Promise.all(commands.map((command) => api.request(bookingPath, 'owner', command)));
      assert.deepEqual(results.map((reply) => reply.status).sort(), [202, 409]);
      winner = await json<Detail>(results.find((reply) => reply.status === 202)!, 202);
      await expectError(results.find((reply) => reply.status === 409)!, 409, 'CONFLICT');
    } finally { api.controls.onCreate = normal; }
    assert.equal(api.controls.creates.length, count + 1);
    const getOccurrence = () => api.db.repeatOccurrences.findUniqueOrThrow({ where: { occurrence_id: occurrence.occurrence_id } });
    assert.equal((await getOccurrence()).shipment_id, null);
    const winning = commands.find((command) => command.bookingKey === winner.bookingKey)!;
    await expectError(await api.request(bookingPath, 'owner', { rateId: winning.rateId, bookingKey: winning.bookingKey }), 409, 'BOOKING_KEY_CONFLICT');
    const same = await json<Detail>(await api.request(bookingPath, 'owner', winning), 202);
    assert.equal(same.id, winner.id);
    api.controls.onLookup = async () => carrierResult('SUCCESS', { carrierTrackingCode: 'RECOVERED-REPEAT', carrierReference: 'REPEAT-REF' });
    const verified = await json<Verification>(await verification(winner.id, { method: 'CARRIER_LOOKUP' }), 200);
    assert.equal(verified.shipment.bookingStatus, 'SUCCESS');
    assert.equal((await getOccurrence()).shipment_id?.toString(), winner.id);
    assert.equal((await getOccurrence()).occurrence_status, 'SHIPMENT_CREATED');
    assert.equal(api.controls.creates.length, count + 1);

    const directQuote = await createQuote(api.db);
    const directRate = await createRate(api.db, { quoteId: directQuote.rate_request_id });
    const directOccurrence = await createOccurrence(api.db, directQuote.rate_request_id);
    const direct = await json<Detail>(await api.request(bookingPath, 'owner', input(directRate.rate_id, directOccurrence.occurrence_id)), 201);
    const linked = await api.db.repeatOccurrences.findUniqueOrThrow({ where: { occurrence_id: directOccurrence.occurrence_id } });
    assert.equal(linked.shipment_id?.toString(), direct.id);
    assert.equal(linked.occurrence_status, 'SHIPMENT_CREATED');
  });
});

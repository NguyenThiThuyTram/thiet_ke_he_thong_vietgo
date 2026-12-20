import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import type { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient, CarrierTransportError } from '../../../integrations/carriers/carrier-http.client.js';
import { GhnAdapter } from '../../../integrations/carriers/ghn/ghn.adapter.js';
import { CarrierQuoteCatalog } from '../../../integrations/carriers/quote-catalog.js';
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

  await t.test('Admin verifies UNKNOWN through GHN Sandbox GET and updates only the existing attempt', async subtest => {
    const shipment = await createUnknown('Original timeout');
    const attempt = await storedAttempt(shipment.id);
    const reference = attempt.carrier_reference;
    assert.ok(reference);
    assert.notEqual(reference, shipment.bookingKey);
    const creates = api.controls.creates.length;
    const env = { ghnBaseUrl: 'https://dev-online-gateway.ghn.vn', ghnToken: 'synthetic-test-token', ghnShopId: '123',
      carrierRequestTimeoutMs: 500 } as EnvService;
    const ghn = new GhnAdapter(env, new CarrierHttpClient(env), new CarrierQuoteCatalog(env));
    const originalLookup = api.controls.onLookup;
    api.controls.onLookup = (key, carrier) => {
      assert.equal(carrier, 'GHN');
      return ghn.findBooking(key);
    };
    subtest.after(() => { api.controls.onLookup = originalLookup; });
    const localFetch = globalThis.fetch;
    const carrierCalls: RequestInit[] = [];
    subtest.mock.method(globalThis, 'fetch', async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      if (String(url).startsWith(`${api.base}/`)) return localFetch(url, init);
      assert.equal(String(url), `${env.ghnBaseUrl}/shiip/public-api/v2/shipping-order/detail-by-client-code?client_order_code=${reference}`);
      assert.equal(init?.method, 'GET');
      carrierCalls.push(init);
      if (carrierCalls.length === 1) return Response.json({ code: 400, message: 'Đơn hàng không tồn tại', data: null }, { status: 400 });
      return Response.json({ code: 200, data: { client_order_code: reference, order_code: 'GHN-LOOKUP-01', shop_id: 123, status: 'ready_to_pick' } });
    });

    const lookup = { method: 'CARRIER_LOOKUP' };
    const unresolved = await json<Verification>(await verification(shipment.id, lookup), 202);
    assert.equal(unresolved.verificationStatus, 'UNRESOLVED');
    assert.equal(unresolved.shipment.bookingStatus, 'UNKNOWN');
    const verified = await json<Verification>(await verification(shipment.id, lookup), 200);
    assertShipmentContract('BookingVerificationResult', verified);
    assert.equal(verified.verificationStatus, 'CONFIRMED_CREATED');
    assert.equal(verified.evidenceReference, reference);
    assert.equal(verified.shipment.carrierTrackingCode, 'GHN-LOOKUP-01');
    assert.equal(verified.shipment.bookingStatus, 'SUCCESS');
    assert.equal(verified.shipment.shipmentStatus, 'WAITING_PICKUP');

    const persisted = await storedAttempt(shipment.id);
    assert.equal(persisted.attempt_id, attempt.attempt_id);
    assert.equal(persisted.attempt_status, 'SUCCESS');
    assert.equal(persisted.error_code, 'CARRIER_TIMEOUT');
    const history = readBookingAudit(persisted.error_message);
    assert.equal(history.originalError, 'Original timeout');
    assert.deepEqual(history.verifications.map(item => item.result), ['UNRESOLVED', 'CONFIRMED_CREATED']);
    assert.match(history.verifications[0].evidence, /BOOKING_LOOKUP_NOT_FOUND/);
    assert.equal(history.verifications[1].carrierTrackingCode, 'GHN-LOOKUP-01');
    assert.equal(await api.db.bookingAttempts.count({ where: { shipment_id: BigInt(shipment.id) } }), 1);
    assert.equal(api.controls.creates.length, creates);
    assert.equal(carrierCalls.length, 2);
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

  await t.test('Booking through the real GHN Sandbox capability with HTTP doubles', async suite => {
    const directory = await mkdtemp(join(tmpdir(), 'vietgo-ghn-booking-'));
    const catalogPath = join(directory, 'catalog.json');
    const catalog = { version: 1, addresses: [
      { provinceCode: '79', wardCode: '1', provinceName: 'Test New Province', wardName: 'Test New Ward', evidence: 'TEST ONLY', ghn: { wardId: 1 } },
      { provinceCode: '48', wardCode: '2', provinceName: 'Test Old Province', wardName: 'Test Old Ward', districtName: 'Test Old District',
        evidence: 'TEST ONLY', ghn: { districtId: 2, wardCode: 'W2' } },
    ], services: [{ carrier: 'GHN', serviceCode: 'STANDARD', serviceName: 'Test GHN service', serviceTypeId: 2, evidence: 'TEST ONLY' }] };
    await writeFile(catalogPath, JSON.stringify(catalog));
    suite.after(async () => { await unlink(catalogPath); await rmdir(directory); });

    const origin = 'https://dev-online-gateway.ghn.vn';
    const sandbox = await startShipmentTestApp(url!, { ghnBaseUrl: origin, ghnToken: 'synthetic-test-token', ghnShopId: '123',
      carrierQuoteCatalogPath: catalogPath, carrierRequestTimeoutMs: 150 });
    suite.after(() => sandbox.close());
    const { db, settings } = sandbox;
    const sandboxBook = (command: ReturnType<typeof input>, actor: 'owner' | 'other' = 'owner') => sandbox.request(bookingPath, actor, command);
    const verify = (id: string) => sandbox.request(verificationPath(id), 'admin', { method: 'CARRIER_LOOKUP' });
    const newRate = async (options: Parameters<typeof createRate>[1] = {}) => {
      const quote = await createQuote(db, options.owner);
      await db.parcels.update({ where: { rate_request_id: quote.rate_request_id }, data: { width_cm: 20, height_cm: 10 } });
      return { quote, rate: await createRate(db, { ...options, quoteId: quote.rate_request_id }) };
    };
    const counts = () => Promise.all([db.shipments.count(), db.bookingAttempts.count()]);
    const creates: Array<Record<string, unknown>> = [];
    const lookups: string[] = [];
    const feeLookups: string[] = [];
    let carrierRequests = 0;
    const success = (reference: string) => Response.json({ code: 200, data: {
      order_code: `TEST-${reference}`, fee: { main_service: 20_900 }, total_fee: 22_000,
      expected_delivery_time: '2033-05-06T17:00:00+07:00',
    } });
    let onPost: (reference: string, signal?: AbortSignal | null) => Response | Promise<Response> = success;
    let feeLookupFails = false;
    const localFetch = globalThis.fetch;
    suite.mock.method(globalThis, 'fetch', async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      if (String(url).startsWith(`${sandbox.base}/`)) return localFetch(url, init);
      carrierRequests++;
      const target = new URL(String(url));
      assert.equal(target.origin, origin);
      assert.equal(init?.redirect, 'error');
      assert.equal(new Headers(init?.headers).get('ShopId'), '123');
      if (target.pathname.endsWith('/detail-by-client-code')) {
        assert.equal(init?.method, 'GET');
        const reference = target.searchParams.get('client_order_code');
        assert.ok(reference);
        lookups.push(reference);
        return Response.json({ code: 200, data: { order_code: `LOOKUP-${reference}`, client_order_code: reference, shop_id: 123 } });
      }
      if (target.pathname.endsWith('/shipping-order/soc')) {
        assert.equal(init?.method, 'GET');
        assert.equal(init?.body, undefined);
        const code = target.searchParams.get('order_code');
        assert.ok(code);
        feeLookups.push(code);
        if (feeLookupFails) return Response.json({ code: 500 }, { status: 500 });
        return Response.json({ code: 200, data: { order_code: code, detail: {
          main_service: 31_000, total: 32_000, insurance: 0, cod_fee: 1000, return: null, double_check: 'invalid', coupon: 0,
        } } });
      }
      assert.equal(target.pathname, '/shiip/public-api/v2/shipping-order/create');
      assert.equal(init?.method, 'POST');
      const body = JSON.parse(String(init?.body));
      creates.push(body);
      const persisted = await db.shipments.findUniqueOrThrow({ where: { booking_key: body.client_order_code }, include: { booking_attempts_shipment_id: true } });
      assert.equal(persisted.booking_status, 'PENDING');
      assert.deepEqual(persisted.booking_attempts_shipment_id.map(attempt => attempt.attempt_status), ['PENDING']);
      return onPost(body.client_order_code, init?.signal);
    });

    await suite.test('blocks disabled capability, Production, GHTK, missing credentials and invalid catalog without writes', async () => {
      const before = await counts();
      const command = input((await newRate()).rate.rate_id);
      await expectError(await sandboxBook(command), 503, 'BOOKING_UNAVAILABLE');
      settings.ghnSandboxBookingEnabled = true;
      settings.ghnBaseUrl = 'https://online-gateway.ghn.vn';
      await expectError(await sandboxBook(command), 503, 'BOOKING_UNAVAILABLE');
      settings.ghnBaseUrl = origin;
      await expectError(await sandboxBook(input((await newRate({ carrier: 'GHTK' })).rate.rate_id)), 503, 'BOOKING_UNAVAILABLE');
      settings.ghnToken = '';
      await expectError(await sandboxBook(command), 503, 'BOOKING_UNAVAILABLE');
      settings.ghnToken = 'synthetic-test-token';
      settings.ghnShopId = '';
      await expectError(await sandboxBook(command), 503, 'BOOKING_UNAVAILABLE');
      settings.ghnShopId = '123';
      settings.carrierQuoteCatalogPath = join(directory, 'absent.json');
      await expectError(await sandboxBook(command), 503, 'BOOKING_UNAVAILABLE');
      settings.carrierQuoteCatalogPath = catalogPath;
      assert.deepEqual(await counts(), before);
      assert.equal(carrierRequests, 0);
    });

    await suite.test('preflight rejects expired, mock, foreign or otherwise unusable snapshots before persistence', async () => {
      const before = await counts();
      await expectError(await sandboxBook(input((await newRate({ expiresAt: new Date(0) })).rate.rate_id)), 422, 'QUOTE_EXPIRED');
      await expectError(await sandboxBook(input((await newRate({ mock: true })).rate.rate_id)), 422, 'RATE_NOT_BOOKABLE');
      await expectError(await sandboxBook(input((await newRate({ owner: otherId })).rate.rate_id)), 403, 'FORBIDDEN');
      await expectError(await sandboxBook(input((await newRate({ available: false })).rate.rate_id)), 422, 'RATE_NOT_BOOKABLE');
      const missingDimensions = await createRate(db);
      await expectError(await sandboxBook(input(missingDimensions.rate_id)), 422, 'RATE_NOT_BOOKABLE');
      const unmapped = await newRate();
      await db.rateRequests.update({ where: { rate_request_id: unmapped.quote.rate_request_id }, data: { receiver_ward_code: 'UNMAPPED' } });
      await expectError(await sandboxBook(input(unmapped.rate.rate_id)), 422, 'RATE_NOT_BOOKABLE');
      assert.deepEqual(await counts(), before);
      assert.equal(carrierRequests, 0);
    });

    await suite.test('creates from the committed snapshot and replays across expiry and capability shutdown', async () => {
      const { rate } = await newRate();
      const quoteEta = '2033-05-07T10:00:00.000Z';
      await db.rates.update({ where: { rate_id: rate.rate_id }, data: { eta_expected_at: new Date(quoteEta) } });
      const command = input(rate.rate_id);
      const before = await counts();
      const created = await json<Detail>(await sandboxBook(command), 201);
      assertShipmentContract('ShipmentDetail', created);
      assert.equal(created.bookingStatus, 'SUCCESS');
      assert.equal(created.shipmentStatus, 'WAITING_PICKUP');
      assert.equal(created.carrierTrackingCode, `TEST-${command.bookingKey}`);
      assert.equal(created.bookingAttempts[0]?.carrierReference, command.bookingKey);
      assert.equal(created.confirmedShippingFee, '20900');
      assert.equal(created.confirmedTotalFee, '22000');
      assert.equal(created.confirmedEtaExpectedAt, '2033-05-06T10:00:00.000Z');
      assert.equal(created.selectedRate.etaExpectedAt, quoteEta);
      const detail = await json<Detail>(await sandbox.request(userDetail(created.id), 'owner'), 200);
      assert.equal(detail.confirmedEtaExpectedAt, created.confirmedEtaExpectedAt);
      assert.equal(detail.selectedRate.etaExpectedAt, quoteEta);
      assert.deepEqual([creates[0].client_order_code, creates[0].length, creates[0].width, creates[0].height], [command.bookingKey, 25, 20, 10]);
      assert.equal(creates[0].is_new_from_address, true);
      assert.equal(creates[0].to_district_name, 'Test Old District');

      assert.equal((await json<Detail>(await sandboxBook(command), 200)).id, created.id);
      await db.rates.update({ where: { rate_id: rate.rate_id }, data: { expires_at: new Date(0) } });
      assert.equal((await json<Detail>(await sandboxBook(command), 200)).id, created.id);
      settings.ghnSandboxBookingEnabled = false;
      try {
        assert.equal((await json<Detail>(await sandboxBook(command), 200)).id, created.id);
        await expectError(await sandboxBook(command, 'other'), 403, 'FORBIDDEN');
        await expectError(await sandboxBook({ ...command, rateId: (await newRate()).rate.rate_id.toString() }), 409, 'BOOKING_KEY_CONFLICT');
      } finally { settings.ghnSandboxBookingEnabled = true; }
      assert.deepEqual(await counts(), before.map(count => count + 1));
      assert.equal(creates.length, 1);
    });

    await suite.test('concurrent replay and competing keys cannot dispatch a second POST', async () => {
      const command = input((await newRate()).rate.rate_id);
      const before = await counts();
      const posts = creates.length;
      const first = gate();
      const release = gate();
      onPost = async reference => {
        first.release();
        await release.promise;
        return success(reference);
      };
      const original = sandboxBook(command);
      try {
        await Promise.race([first.promise, original.then(() => assert.fail('Booking responded before its carrier POST'))]);
        const replies = await Promise.all([sandboxBook(command), sandboxBook({ ...command, bookingKey: randomUUID() })]);
        const replay = await json<Detail>(replies[0], 202);
        assert.equal(replay.bookingStatus, 'PENDING');
        await expectError(replies[1], 422, 'RATE_NOT_BOOKABLE');
        assert.equal(creates.length, posts + 1);
        release.release();
        assert.equal((await json<Detail>(await original, 201)).id, replay.id);
        assert.deepEqual(await counts(), before.map(count => count + 1));
      } finally { release.release(); onPost = success; }
    });

    await suite.test('a deferred commit failure rolls back PENDING and never dispatches', async () => {
      const command: ReturnType<typeof input> = { ...input((await newRate()).rate.rate_id), bookingKey: '69a01175-623a-4f50-93f5-71424f488c98' };
      const before = await counts();
      const posts = creates.length;
      await db.$executeRaw`CREATE FUNCTION fail_sandbox_booking_commit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'G06.4 test commit failure'; END; $$`;
      try {
        await db.$executeRaw`CREATE CONSTRAINT TRIGGER fail_sandbox_booking_commit AFTER INSERT ON shipments
          DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.booking_key = '69a01175-623a-4f50-93f5-71424f488c98')
          EXECUTE FUNCTION fail_sandbox_booking_commit()`;
        await expectError(await sandboxBook(command), 500, 'INTERNAL_ERROR');
        assert.deepEqual(await counts(), before);
        assert.equal(creates.length, posts);
      } finally {
        await db.$executeRaw`DROP TRIGGER IF EXISTS fail_sandbox_booking_commit ON shipments`;
        await db.$executeRaw`DROP FUNCTION fail_sandbox_booking_commit()`;
      }
    });

    await suite.test('documented GHN refusal is FAILED and ambiguous POST is UNKNOWN until Admin lookup', async () => {
      const rejected = input((await newRate()).rate.rate_id);
      const posts = creates.length;
      onPost = () => Response.json({ code: 400, data: null, code_message: 'PHONE_INVALID' }, { status: 400 });
      try {
        const failed = await json<Detail>(await sandboxBook(rejected), 200);
        assert.equal(failed.bookingStatus, 'FAILED');
        assert.equal(failed.bookingAttempts[0]?.errorCode, 'PHONE_INVALID');
        assert.deepEqual(failed.bookingAttempts[0]?.apiDiagnostic, { httpStatus: 400, responseCode: 400 });
        assertShipmentContract('ShipmentDetail', failed);
        assert.equal((await json<Detail>(await sandboxBook(rejected), 200)).id, failed.id);
        assert.equal(creates.length, posts + 1);

        const ambiguous = [
          { code: 'RECEIVER_WARD_BLOCKED', httpStatus: 400, respond: () => Response.json({
            code: 400, code_message: 'RECEIVER_WARD_BLOCKED', data: null, message: 'synthetic-private-address',
          }, { status: 400 }) },
          { code: 'SERVER_ERROR_COMMON', httpStatus: 500, respond: () => Response.json({
            code: 500, code_message: 'SERVER_ERROR_COMMON', data: null, message: 'synthetic-private-server-details',
          }, { status: 500 }) },
          { code: 'CARRIER_NETWORK_ERROR', respond: () => { throw new TypeError('test network failure'); } },
          { code: 'CARRIER_TIMEOUT', respond: async (_: string, signal?: AbortSignal | null) => {
            await delay(2_000, undefined, { signal: signal ?? undefined });
            assert.fail('Carrier timeout was not enforced');
          } },
        ];
        settings.ghnSandboxBookingEnabled = true;
        for (const { code, httpStatus, respond } of ambiguous) {
          const command = input((await newRate()).rate.rate_id);
          onPost = respond;
          const unknown = await json<Detail>(await sandboxBook(command), 202);
          assert.equal(unknown.bookingStatus, 'UNKNOWN');
          assert.equal(unknown.bookingAttempts[0]?.errorCode, code);
          assert.deepEqual(unknown.bookingAttempts[0]?.apiDiagnostic, httpStatus === undefined ? undefined : { httpStatus, responseCode: httpStatus });
          assert.equal(JSON.stringify(unknown).includes('synthetic-private-'), false);
          assertShipmentContract('ShipmentDetail', unknown);
          const dispatched = creates.length;
          const replay = await json<Detail>(await sandboxBook(command), 202);
          assert.equal(replay.id, unknown.id);
          assert.equal(replay.bookingKey, command.bookingKey);
          assert.deepEqual(replay.bookingAttempts, unknown.bookingAttempts);
          settings.ghnSandboxBookingEnabled = false;
          const found = await json<Verification>(await verify(unknown.id), 200);
          settings.ghnSandboxBookingEnabled = true;
          assert.equal(found.verificationStatus, 'CONFIRMED_CREATED');
          assert.equal(found.shipment.carrierTrackingCode, `LOOKUP-${command.bookingKey}`);
          assert.equal(found.shipment.bookingAttempts.length, 1);
          assert.equal(found.shipment.bookingAttempts[0]?.id, unknown.bookingAttempts[0]?.id);
          assert.equal(lookups.at(-1), command.bookingKey);
          assert.equal(creates.length, dispatched);
        }
        assert.equal(creates.length, posts + 1 + ambiguous.length);
        assert.equal(lookups.length, ambiguous.length);
        assert.equal(carrierRequests, creates.length + lookups.length);
      } finally { onPost = success; settings.ghnSandboxBookingEnabled = true; }
    });

    await suite.test('reads authenticated GHN fees independently and preserves stored amounts and booking state', async () => {
      const createdResponse = await sandboxBook(input((await newRate()).rate.rate_id));
      assert.equal(createdResponse.status, 201);
      const created = await createdResponse.json();
      const path = `/shipments/${created.id}/ghn-fees`;
      const stored = () => db.shipments.findUniqueOrThrow({ where: { shipment_id: BigInt(created.id) } });
      const before = await stored();
      assert.deepEqual(feeLookups, []);
      await expectError(await sandbox.request(path, 'other'), 403, 'FORBIDDEN');
      assert.deepEqual(feeLookups, []);

      const response = await sandbox.request(path);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { shippingFee: '20900', totalFee: '22000', breakdown: { insurance: '0', cod_fee: '1000' } });
      assert.deepEqual(feeLookups, [created.carrierTrackingCode]);

      feeLookupFails = true;
      try {
        const fallback = await sandbox.request(path);
        assert.equal(fallback.status, 200);
        assert.deepEqual(await fallback.json(), { shippingFee: '20900', totalFee: '22000' });
      } finally { feeLookupFails = false; }
      assert.deepEqual(await stored(), before);

      onPost = () => Response.json({});
      try {
        const unresolved = await (await sandboxBook(input((await newRate()).rate.rate_id))).json();
        assert.equal(unresolved.bookingStatus, 'UNKNOWN');
        const unresolvedPath = `/shipments/${unresolved.id}/ghn-fees`;
        assert.deepEqual(await (await sandbox.request(unresolvedPath)).json(), { shippingFee: null, totalFee: null });
        assert.equal(feeLookups.length, 2);
        assert.equal((await verify(unresolved.id)).status, 200);
        assert.deepEqual(await (await sandbox.request(unresolvedPath)).json(), {
          shippingFee: '31000', totalFee: '32000', breakdown: { insurance: '0', cod_fee: '1000' },
        });
        const reconciled = await db.shipments.findUniqueOrThrow({ where: { shipment_id: BigInt(unresolved.id) } });
        assert.equal(reconciled.booking_status, 'SUCCESS');
        assert.equal(reconciled.confirmed_total_fee, null);
      } finally { onPost = success; }
    });
  });
});

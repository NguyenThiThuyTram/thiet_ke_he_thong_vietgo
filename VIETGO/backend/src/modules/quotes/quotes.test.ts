import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { QuotesService } from './quotes.service.js';
import { QuoteInputDto } from './quote-input.dto.js';
import { dbId, expiresAt, feeStatus, isTransactionConflict, normalizeResult } from './quote-rules.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { CarrierAdapter, CarrierRate, CarrierRateResult } from '../../integrations/carriers/interfaces/carrier-adapter.js';

const input = (): QuoteInputDto => ({ sender: { name: 'Sender', phone: '0900000001', address: 'Test A', provinceCode: '79', wardCode: '26734' },
  receiver: { name: 'Receiver', phone: '0900000002', address: 'Test B', provinceCode: '01', wardCode: '00001' },
  parcel: { weightGrams: 500, items: [{ name: 'Book', quantity: 1, price: '9007199254740993' }] }, payer: 'SHOP', codAmount: '9007199254740993' });
test('phone validation accepts supported Vietnamese mobile formats and rejects whitespace/invalid prefixes without rewriting snapshot text', async () => {
  for (const phone of ['0900000001', '+84900000001']) {
    const body = input(); body.sender.phone = phone;
    assert.equal((await validate(plainToInstance(QuoteInputDto, body))).length, 0);
    assert.equal(body.sender.phone, phone);
  }
  for (const phone of ['0000000001', '02412345678', '090 000 0001', 'NaN', '+840900000001']) {
    const body = input(); body.sender.phone = phone;
    assert.ok((await validate(plainToInstance(QuoteInputDto, body))).length > 0);
  }
});
const rate = (): CarrierRate => ({ serviceCode: 'TEST', serviceName: 'Test service', shippingFeeVnd: '30000', surchargeFeeVnd: null,
  serviceFeeVnd: null, totalFeeVnd: '30000', etaMinDays: null, etaMaxDays: null, etaExpectedAt: null,
  available: true, carrierRateId: null, carrierExpiresAt: null });
const success = (): CarrierRateResult => ({ status: 'SUCCESS', rates: [rate()], errorCode: null, rawReference: null });
const adapter = (carrier: 'GHN' | 'GHTK', result: CarrierRateResult | Error): CarrierAdapter => ({ carrier,
  getRates: async () => { if (result instanceof Error) throw result; return result; },
  createBooking: async () => { throw new Error('Booking must not be called'); }, findBooking: async () => null,
  getTracking: async () => { throw new Error('Tracking must not be called'); } });

/** Behavioral persistence double, not a PostgreSQL integration test. */
function harness(ghn = success() as CarrierRateResult | Error, ghtk = success() as CarrierRateResult | Error) {
  const carriers = [{ carrier_id: 1n, carrier_code: 'GHN', is_active: true }, { carrier_id: 2n, carrier_code: 'GHTK', is_active: true }];
  const attempts = carriers.map((c, i) => ({ quote_attempt_id: BigInt(i + 1), carrier_id: c.carrier_id, request_status: 'PENDING', error_code: null as string | null,
    is_mock: false, relation_carrier_id: c, rates_quote_attempt_id_carrier_id: [] as Record<string, unknown>[] }));
  const row = { rate_request_id: 21n, user_id: 7n, created_at: new Date(), quote_attempts_rate_request_id: attempts };
  let created: unknown;
  let occurrence: Record<string, unknown> | null = null;
  let booking: unknown = null;
  let linked = false;
  let locked = false;
  let invalidatedQuoteId: bigint | undefined;
  const db = {
    carriers: { findMany: async () => carriers },
    rateRequests: { create: async ({ data }: { data: unknown }) => { created = data; return row; }, findUnique: async () => row },
    carrierServices: { findMany: async ({ where }: { where: { carrier_id: bigint } }) => [{ carrier_id: where.carrier_id, service_code: 'TEST', service_name: 'Test', service_id: where.carrier_id, is_active: true }] },
    rates: { updateMany: async ({ where }: { where: { relation_quote_attempt_id_carrier_id: { rate_request_id: bigint } } }) => {
      invalidatedQuoteId = where.relation_quote_attempt_id_carrier_id.rate_request_id;
    }, create: async ({ data }: { data: Record<string, unknown> }) => {
      const a = attempts.find(a => a.quote_attempt_id === data.quote_attempt_id)!;
      a.rates_quote_attempt_id_carrier_id.push({ ...data, rate_id: BigInt(a.rates_quote_attempt_id_carrier_id.length + 1), relation_service_id_carrier_id: { service_code: 'TEST', service_name: 'Test', is_active: true } });
    } },
    quoteAttempts: { update: async ({ where, data }: { where: { quote_attempt_id: bigint }; data: Record<string, unknown> }) => Object.assign(attempts.find(a => a.quote_attempt_id === where.quote_attempt_id)!, data) },
    repeatOccurrences: { findUnique: async () => occurrence, update: async ({ data }: { data: Record<string, unknown> }) => {
      linked = true;
      Object.assign(occurrence!, data);
    } },
    shipments: { findFirst: async () => booking },
    $queryRaw: async () => { locked = true; return []; },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(db),
  };
  return { service: new QuotesService(db as unknown as PrismaService, adapter('GHN', ghn), adapter('GHTK', ghtk)), attempts, row,
    get created() { return created as Record<string, unknown>; }, get linked() { return linked; }, get locked() { return locked; },
    get invalidatedQuoteId() { return invalidatedQuoteId; },
    setOccurrence: (value: Record<string, unknown> | null) => { occurrence = value; }, setBooking: (value: unknown) => { booking = value; } };
}
test('DTO valid input, nested validation and unknown fields', async () => {
  assert.equal((await validate(plainToInstance(QuoteInputDto, input()), { whitelist: true, forbidNonWhitelisted: true })).length, 0);
  for (const bad of [{ ...input(), userId: '9' }, { ...input(), parcel: { weightGrams: 0 } }, { ...input(), sender: {} }, { ...input(), sender: [] }, { ...input(), occurrenceId: null }, { ...input(), parcel: { weightGrams: 1, items: null } }, { ...input(), payer: 'ADMIN' }, { ...input(), codAmount: 1 }]) {
    assert.ok((await validate(plainToInstance(QuoteInputDto, bad), { whitelist: true, forbidNonWhitelisted: true })).length > 0);
  }
});
test('bigint IDs include negative demo IDs; reject invalid/overflow', () => {
  assert.equal(dbId('-9007199254740993'), -9007199254740993n);
  assert.throws(() => dbId('1x')); assert.throws(() => dbId('9223372036854775808'));
});
test('required contact/item fields reject whitespace without trimming meaningful data', async () => {
  for (const side of ['sender', 'receiver'] as const) for (const key of ['name', 'phone', 'address', 'provinceCode', 'wardCode'] as const) {
    const value = input(); value[side][key] = ' \t\n\u00a0';
    assert.ok((await validate(plainToInstance(QuoteInputDto, value))).length > 0, `${side}.${key}`);
  }
  const blankItem = input(); blankItem.parcel.items![0].name = ' \t';
  assert.ok((await validate(plainToInstance(QuoteInputDto, blankItem))).length > 0);
  const padded = input(); padded.sender.name = ' Sender ';
  const dto = plainToInstance(QuoteInputDto, padded); assert.equal((await validate(dto)).length, 0); assert.equal(dto.sender.name, ' Sender ');
});
test('normalized safe carrier error codes survive API mapping and persistence double', async () => {
  for (const [status, code, expected] of [
    ['TIMEOUT', 'CARRIER_TIMEOUT', 'CARRIER_TIMEOUT'], ['FAILED', 'CARRIER_INACTIVE', 'CARRIER_INACTIVE'],
    ['FAILED', null, 'CARRIER_ERROR'], ['TIMEOUT', null, 'CARRIER_TIMEOUT'],
    ['INVALID_RESPONSE', null, 'INVALID_RESPONSE'], ['FAILED', 'unsafe token=fixture', 'CARRIER_ERROR'],
  ] as const) {
    const h = harness({ status, errorCode: code, rates: [], rawReference: null }, success());
    const q = await h.service.create('7', input()); assert.equal(q.attempts[0].errorCode, expected); assert.equal(h.attempts[0].error_code, expected);
  }
});
test('fees preserve missing data; expiry capped at 15 minutes or shorter', () => {
  assert.equal(feeStatus([null, null, null, null]), 'UNAVAILABLE');
  assert.equal(feeStatus(['1', null, null, '1']), 'PARTIAL'); assert.equal(feeStatus(['1', '0', '0', '1']), 'COMPLETE');
  const now = new Date(); assert.equal(+expiresAt(now, null) - +now, 900000);
  assert.equal(+expiresAt(now, new Date(+now + 1000)) - +now, 1000);
  assert.equal(+expiresAt(now, new Date(+now + 9999999)) - +now, 900000);
});
test('invalid carrier fields rejected; valid siblings retained', () => {
  assert.equal(normalizeResult({ ...success(), rates: [{ ...rate(), totalFeeVnd: '-1' }] }).status, 'INVALID_RESPONSE');
  assert.equal(normalizeResult({ ...success(), rates: [{ ...rate(), etaMinDays: -1 }] }).status, 'INVALID_RESPONSE');
  assert.equal(normalizeResult({ ...success(), rates: [rate(), { ...rate(), serviceCode: 'bad', totalFeeVnd: 'invalid' }] }).rates.length, 1);
  assert.equal(normalizeResult({ ...success(), rates: [] }).status, 'NO_SERVICE');
});
for (const [label, ghn, ghtk] of [
  ['both succeed', success(), success()], ['GHN fails', new Error('secret'), success()], ['GHTK fails', success(), new Error('secret')],
] as const) test(label, async () => {
  const h = harness(ghn, ghtk); const result = await h.service.create('7', input());
  assert.equal(result.rates.length, label === 'both succeed' ? 2 : 1);
  assert.equal(h.created.cod_amount, 9007199254740993n);
  assert.ok(h.attempts.every(a => a.request_status !== 'PENDING'));
  assert.ok(result.rates.every(r => r.etaMinDays === null && r.surchargeFee === null && r.isAvailable));
});
test('both failures persist attempts before 503 without leaking error text', async () => {
  const h = harness(new Error('secret'), new Error('secret'));
  await assert.rejects(h.service.create('7', input()), (error: unknown) => (error as { getStatus(): number }).getStatus() === 503);
  assert.ok(h.created); assert.ok(h.attempts.every(a => a.request_status === 'FAILED' && a.error_code === 'CARRIER_ERROR'));
});
test('no service is successful empty result', async () => {
  const none: CarrierRateResult = { status: 'NO_SERVICE', rates: [], rawReference: null, errorCode: null };
  const h = harness(none, none); assert.equal((await h.service.create('7', input())).rates.length, 0);
});
test('both hanging adapters time out independently at 10 seconds and persist attempts', async () => {
  const h = harness();
  const hanging = adapter('GHN', success()); hanging.getRates = () => new Promise(() => {});
  const timed = new QuotesService((h.service as unknown as { db: PrismaService }).db, hanging, { ...hanging, carrier: 'GHTK' });
  const started = Date.now();
  await assert.rejects(timed.create('7', input()), (e: unknown) => (e as { getStatus(): number }).getStatus() === 503);
  assert.ok(Date.now() - started >= 9900 && Date.now() - started < 15000);
  assert.ok(h.attempts.every(a => a.request_status === 'TIMEOUT'));
});
test('serializable conflict maps to 409 without retrying carriers', async () => {
  const h = harness();
  const db = (h.service as unknown as { db: PrismaService }).db;
  db.$transaction = async () => { throw { code: 'P2034' }; };
  await assert.rejects(h.service.create('7', input()), (e: unknown) => (e as { getStatus(): number }).getStatus() === 409);
});
test('Prisma adapter-pg raw-query serialization/deadlock map to conflict; other DB errors do not', () => {
  for (const originalCode of ['40001', '40P01']) assert.ok(isTransactionConflict({ code: 'P2010', meta: { driverAdapterError: { cause: { originalCode } } } }));
  assert.equal(isTransactionConflict({ code: 'P2010', meta: { code: '23503' } }), false);
  assert.equal(isTransactionConflict(new Error('other')), false);
});
test('ownership and expired legacy rates on GET', async () => {
  const h = harness(); await h.service.create('7', input());
  await assert.rejects(h.service.get('8', '21'), (e: unknown) => (e as { getStatus(): number }).getStatus() === 403);
  const r = h.attempts[0].rates_quote_attempt_id_carrier_id[0]; r.quoted_at = new Date(Date.now() - 901000); r.expires_at = null;
  assert.equal((await h.service.get('7', '21')).rates[0].isAvailable, false);
});
const occurrence = () => ({ occurrence_id: 9n, relation_repeat_plan_id: { user_id: 7n }, relation_shipment_id: null,
  shipment_id: null, rate_request_id: 20n, occurrence_status: 'DRAFT_READY', draft_snapshot: input() });
test('RepeatBox locks, checks draft, links request', async () => {
  const h = harness();
  h.setOccurrence(occurrence());
  const quote = await h.service.create('7', plainToInstance(QuoteInputDto, { ...input(), occurrenceId: '9' }));
  assert.ok(h.locked && h.linked);
  assert.equal(h.invalidatedQuoteId, 20n);
  assert.ok(quote.rates.every(rate => rate.isAvailable));
});
for (const state of ['PENDING', 'UNKNOWN', 'SUCCESS']) test(`RepeatBox rejects ${state}`, async () => {
  const h = harness(); h.setOccurrence(occurrence()); h.setBooking({ booking_status: state });
  await assert.rejects(h.service.create('7', { ...input(), occurrenceId: '9' }), (e: unknown) => (e as { getStatus(): number }).getStatus() === 409);
  assert.equal(h.created, undefined);
});
for (const [label, value, status] of [
  ['missing', null, 404], ['foreign', { ...occurrence(), relation_repeat_plan_id: { user_id: 8n } }, 403],
  ['draft changed', { ...occurrence(), draft_snapshot: { ...input(), codAmount: '0' } }, 422],
] as const) test(`RepeatBox ${label}`, async () => {
  const h = harness(); h.setOccurrence(value); await assert.rejects(h.service.create('7', { ...input(), occurrenceId: '9' }), (e: unknown) => (e as { getStatus(): number }).getStatus() === status);
});

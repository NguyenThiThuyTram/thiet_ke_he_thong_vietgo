import 'reflect-metadata';
import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Client } from 'pg';
import { Module, ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service.js';
import { EnvService } from '../../config/env.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ApiExceptionFilter } from '../../common/filters/api-exception.filter.js';
import { QuotesController } from './quotes.controller.js';
import { QuotesService } from './quotes.service.js';
import { GhnAdapter } from '../../integrations/carriers/ghn/ghn.adapter.js';
import { GhtkAdapter } from '../../integrations/carriers/ghtk/ghtk.adapter.js';
import { CarrierHttpClient } from '../../integrations/carriers/carrier-http.client.js';
import { CarrierQuoteCatalog } from '../../integrations/carriers/quote-catalog.js';
import type { QuoteInputDto } from './quote-input.dto.js';
import type { CarrierAdapter, CarrierCode, CarrierRateResult } from '../../integrations/carriers/interfaces/carrier-adapter.js';

const input: QuoteInputDto = { sender: { name: 'Quotes Test Sender', phone: '0900000001', address: 'Test pickup', provinceCode: '79', wardCode: '26734' },
  receiver: { name: 'Quotes Test Receiver', phone: '0900000002', address: 'Test delivery', provinceCode: '01', wardCode: '00001' },
  parcel: { description: 'Test books', weightGrams: 501, lengthCm: 12.34, items: [{ name: 'Book', quantity: 2, price: '9007199254740993', code: 'TEST' }], declaredValue: '9007199254740993' },
  payer: 'SHOP', codAmount: '9007199254740993' };
function address() { return { sender_name: input.sender.name, sender_phone: input.sender.phone, sender_address: input.sender.address,
  sender_province_code: input.sender.provinceCode, sender_ward_code: input.sender.wardCode, receiver_name: input.receiver.name,
  receiver_phone: input.receiver.phone, receiver_address: input.receiver.address, receiver_province_code: input.receiver.provinceCode, receiver_ward_code: input.receiver.wardCode }; }
function success(): CarrierRateResult { return { status: 'SUCCESS', errorCode: null, rawReference: null, rates: [{ serviceCode: 'QUOTES-ACCEPTANCE', serviceName: 'Acceptance fixture (not live carrier)',
  shippingFeeVnd: '30000', surchargeFeeVnd: null, serviceFeeVnd: null, totalFeeVnd: '9007199254740993', etaMinDays: null, etaMaxDays: null,
  etaExpectedAt: null, available: true, carrierRateId: null, carrierExpiresAt: null }] }; }
const modes: Record<CarrierCode, 'success' | 'fail' | 'none' | 'invalid' | 'timeout' | 'short' | 'missing-total' | 'foundation' | 'wire' | 'unknown-service' | 'normalized-timeout' | 'unsafe-error' | 'missing-error'> = { GHN: 'success', GHTK: 'success' };
function adapter(carrier: CarrierCode): CarrierAdapter { return { carrier, getRates: async request => {
  const mode = modes[carrier];
  if (mode === 'wire') {
    const env = Object.assign(new EnvService(), { ghnBaseUrl: 'https://online-gateway.ghn.vn', ghnToken: 'synthetic-test-only', ghnShopId: '123',
      ghtkBaseUrl: 'https://services.giaohangtietkiem.vn', ghtkToken: 'synthetic-test-only', ghtkPartnerCode: 'synthetic-test-only' });
    const http = new CarrierHttpClient(env), catalog = new CarrierQuoteCatalog(env);
    catalog.load = () => ({ version: 1, addresses: [input.sender, input.receiver].map((c, i) => ({ provinceCode: c.provinceCode, wardCode: c.wardCode,
      provinceName: 'Synthetic province', wardName: 'Synthetic ward', evidence: 'TEST DOUBLE ONLY', ghn: { wardId: 101 + i },
      ghtk: { province: 'Synthetic province', ward: 'Synthetic ward' } })),
      services: [{ carrier: 'GHN', serviceTypeId: 2, serviceCode: 'QUOTES-ACCEPTANCE', serviceName: 'TEST ONLY', evidence: 'TEST ONLY' },
        { carrier: 'GHTK', transport: 'road', serviceCode: 'QUOTES-ACCEPTANCE', serviceName: 'TEST ONLY', evidence: 'TEST ONLY' }] });
    return (carrier === 'GHN' ? new GhnAdapter(env, http, catalog) : new GhtkAdapter(env, http, catalog)).getRates(request);
  }
  if (mode === 'foundation') {
    const env = Object.assign(new EnvService(), { ghnBaseUrl: '', ghtkBaseUrl: '' });
    const http = new CarrierHttpClient(env), catalog = new CarrierQuoteCatalog(env);
    return (carrier === 'GHN' ? new GhnAdapter(env, http, catalog) : new GhtkAdapter(env, http, catalog)).getRates(request);
  }
  if (mode === 'fail') throw new Error('carrier error - do not expose');
  if (mode === 'timeout') return new Promise(() => {});
  if (mode === 'normalized-timeout') return { status: 'TIMEOUT', rates: [], errorCode: 'CARRIER_TIMEOUT', rawReference: null };
  if (mode === 'unsafe-error' || mode === 'missing-error') return { status: 'FAILED', rates: [], errorCode: mode === 'unsafe-error' ? 'unsafe token=fixture' : null, rawReference: null };
  if (mode === 'none') return { status: 'NO_SERVICE', rates: [], errorCode: null, rawReference: null };
  const result = success();
  if (carrier === 'GHN') result.rates[0].ghnFeeBreakdown = { insurance: '0', cod_fee: '1250' };
  if (mode === 'invalid') result.rates[0].totalFeeVnd = '-1';
  if (mode === 'missing-total') result.rates[0].totalFeeVnd = null;
  if (mode === 'short') result.rates[0].carrierExpiresAt = new Date(Date.now() + 60000).toISOString();
  if (mode === 'unknown-service') result.rates[0].serviceCode = 'UNCONFIGURED';
  return result;
}, createBooking: async () => { throw new Error('Not part of Quotes'); }, findBooking: async () => null,
  getTracking: async () => { throw new Error('Not part of Quotes'); } }; }

// Explicit opt-in: creates and drops ONLY a uniquely named quotes_test_* database.
// Persistence, JWT user lookup, service, controller, validation and HTTP are real.
// Carrier responses are controlled test doubles; this is NOT a carrier API test.
test('PostgreSQL 16 + real Quotes HTTP acceptance', { skip: process.env.QUOTES_INTEGRATION !== '1' }, async t => {
  assert.ok(process.env.DATABASE_URL, 'Set development DATABASE_URL first');
  const originalUrl = process.env.DATABASE_URL!;
  const name = `quotes_test_${Date.now()}`;
  const admin = new Client({ connectionString: originalUrl }); await admin.connect();
  const version = (await admin.query<{ server_version: string }>('SHOW server_version')).rows[0].server_version;
  assert.match(version, /^16\./);
  assert.match(name, /^quotes_test_\d+$/);
  await admin.query(`CREATE DATABASE "${name}"`);
  const url = new URL(originalUrl); url.pathname = `/${name}`;
  let db: PrismaService | undefined;
  let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
  try {
    execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env: { ...process.env, DATABASE_URL: url.toString() }, stdio: 'pipe' });
    process.env.DATABASE_URL = url.toString();
    db = new PrismaService(new EnvService()); await db.$connect();
    const store = db;
    const users = await Promise.all(['USER', 'USER', 'ADMIN'].map((role, i) => store.users.create({ data: { email: `quotes-${i}@example.invalid`, full_name: 'Quotes fixture', password_hash: 'disabled-test-fixture', role } })));
    const [owner, foreign, adminUser] = users;
    for (const carrier of ['GHN', 'GHTK']) await store.carriers.create({ data: { carrier_code: carrier, carrier_name: carrier,
      carrier_services_carrier_id: { create: { service_code: 'QUOTES-ACCEPTANCE', service_name: 'Acceptance fixture (not live carrier)' } } } });
    const service = new QuotesService(store, adapter('GHN'), adapter('GHTK'));
    @Module({ controllers: [QuotesController], providers: [{ provide: QuotesService, useValue: service }] })
    class AcceptanceModule {}
    app = await NestFactory.create(AcceptanceModule, { logger: false });
    const jwt = new JwtService({ secret: randomUUID() + randomUUID(), signOptions: { issuer: 'vietgo', audience: 'vietgo-api', expiresIn: '1h' } });
    const token = (id = owner.user_id) => jwt.sign({ sub: id.toString() });
    const reflector = new Reflector();
    app.useGlobalGuards(new JwtAuthGuard(reflector, jwt, store), new RolesGuard(reflector));
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    app.useGlobalFilters(new ApiExceptionFilter()); app.setGlobalPrefix('api/v1'); await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/api/v1`;
    const post = (body: unknown = input, access: string | null = token()) => fetch(`${base}/quotes`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(access ? { Authorization: `Bearer ${access}` } : {}) }, body: JSON.stringify(body) });
    const get = (id: string, access = token()) => fetch(`${base}/quotes/${id}`, { headers: { Authorization: `Bearer ${access}` } });
    type Result = Awaited<ReturnType<QuotesService['get']>>;
    const read = async (response: Response, status = 201): Promise<Result> => { assert.equal(response.status, status); return await response.json() as Result; };
    let quote: Result;
    await t.test('HTTP 201/GET 200 and all six tables persist exact input and BigInt', async () => {
      quote = await read(await post()); assert.equal(typeof quote.id, 'string'); assert.equal(quote.rates.length, 2);
      const stored = await store.rateRequests.findUniqueOrThrow({ where: { rate_request_id: BigInt(quote.id) }, include: { parcels_rate_request_id: { include: { parcel_items_parcel_id: true } }, quote_attempts_rate_request_id: { include: { rates_quote_attempt_id_carrier_id: true } } } });
      assert.equal(stored.user_id, owner.user_id); assert.equal(stored.cod_amount, 9007199254740993n);
      const parcel = stored.parcels_rate_request_id!; assert.equal(parcel.weight_grams, 501); assert.equal(parcel.length_cm!.toString(), '12.34');
      assert.equal(parcel.declared_value, 9007199254740993n); assert.equal(parcel.parcel_items_parcel_id[0].item_price, 9007199254740993n);
      assert.equal(parcel.parcel_items_parcel_id[0].quantity, 2); assert.equal(parcel.parcel_items_parcel_id[0].item_code, 'TEST');
      assert.equal(stored.quote_attempts_rate_request_id.length, 2);
      for (const attempt of stored.quote_attempts_rate_request_id) {
        assert.equal(attempt.request_status, 'SUCCESS'); assert.ok(attempt.completed_at);
        const rate = attempt.rates_quote_attempt_id_carrier_id[0]; assert.equal(rate.carrier_id, attempt.carrier_id);
        assert.equal(rate.total_fee, 9007199254740993n); assert.equal(rate.surcharge_fee, null); assert.equal(rate.eta_min_days, null);
        assert.equal(rate.fee_data_status, 'PARTIAL'); assert.ok(rate.expires_at!.getTime() - rate.quoted_at.getTime() <= 900000);
      }
      const loaded = await read(await get(quote.id), 200); assert.deepEqual(loaded, quote);
      assert.equal(loaded.rates[0].totalFee, '9007199254740993'); assert.equal(loaded.rates[0].isAvailable, true);
      assert.deepEqual(quote.rates.find(rate => rate.carrier === 'GHN')?.ghnFeeBreakdown, { insurance: '0', cod_fee: '1250' });
      assert.deepEqual(loaded.rates.find(rate => rate.carrier === 'GHN')?.ghnFeeBreakdown, { insurance: '0', cod_fee: '1250' });
      assert.equal(loaded.rates.find(rate => rate.carrier === 'GHTK')?.ghnFeeBreakdown, undefined);
      t.diagnostic(`PostgreSQL ${version}: request=${quote.id}; parcels=1; items=1; attempts=2; rates=2; BigInt exact; fee/ETA null preserved`);
    });
    await t.test('JWT, USER role, ownership, invalid/missing ID and request validation over HTTP', async () => {
      assert.equal((await post(input, null)).status, 401); assert.equal((await post(input, 'invalid')).status, 401);
      assert.equal((await post(input, token(adminUser.user_id))).status, 403);
      assert.equal((await get(quote.id, token(foreign.user_id))).status, 403);
      assert.equal((await get('9223372036854775807')).status, 404); assert.equal((await get('abc')).status, 400);
      const count = await store.rateRequests.count();
      for (const invalid of [{ ...input, userId: '99' }, { ...input, parcel: { weightGrams: 0 } }, { ...input, sender: [] }, { ...input, codAmount: '9223372036854775808' }]) assert.equal((await post(invalid)).status, 400);
      assert.equal(await store.rateRequests.count(), count);
    });
    for (const carrier of ['GHN', 'GHTK'] as const) await t.test(`${carrier} failure keeps the other carrier rate and persists both attempts`, async () => {
      modes[carrier] = 'fail'; const q = await read(await post()); assert.equal(q.rates.length, 1);
      assert.equal(q.attempts.find(a => a.carrier === carrier)!.status, 'FAILED'); assert.equal(q.rates[0].isAvailable, true); modes[carrier] = 'success';
    });
    await t.test('safe error codes retained in POST, GET and real DB; unsafe/missing codes replaced', async () => {
      for (const [mode, expected] of [['normalized-timeout', 'CARRIER_TIMEOUT'], ['unsafe-error', 'CARRIER_ERROR'], ['missing-error', 'CARRIER_ERROR']] as const) {
        modes.GHN = mode; const q = await read(await post());
        assert.equal(q.attempts.find(a => a.carrier === 'GHN')!.errorCode, expected);
        const loaded = await read(await get(q.id), 200); assert.equal(loaded.attempts.find(a => a.carrier === 'GHN')!.errorCode, expected);
        const attempts = await store.quoteAttempts.findMany({ where: { rate_request_id: BigInt(q.id) }, include: { relation_carrier_id: true } });
        assert.equal(attempts.find(a => a.relation_carrier_id.carrier_code === 'GHN')!.error_code, expected);
      }
      modes.GHN = 'success';
    });
    await t.test('HTTP whitespace validation rejects all required fields without creating records', async () => {
      const count = await store.rateRequests.count();
      for (const side of ['sender', 'receiver'] as const) for (const key of ['name', 'phone', 'address', 'provinceCode', 'wardCode'] as const) {
        assert.equal((await post({ ...input, [side]: { ...input[side], [key]: ' \t\u00a0' } })).status, 400);
      }
      assert.equal((await post({ ...input, parcel: { ...input.parcel, items: [{ name: ' \t', quantity: 1 }] } })).status, 400);
      assert.equal(await store.rateRequests.count(), count);
    });
    await t.test('two failures →503, request/parcel/items/two FAILED attempts remain committed', async () => {
      modes.GHN = modes.GHTK = 'fail'; const response = await post(); assert.equal(response.status, 503);
      assert.equal((await response.json() as { error: { code: string } }).error.code, 'CARRIERS_UNAVAILABLE');
      const row = await store.rateRequests.findFirstOrThrow({ orderBy: { rate_request_id: 'desc' }, include: { quote_attempts_rate_request_id: true, parcels_rate_request_id: { include: { parcel_items_parcel_id: true } } } });
      assert.equal(row.quote_attempts_rate_request_id.length, 2); assert.ok(row.quote_attempts_rate_request_id.every(a => a.request_status === 'FAILED'));
      assert.equal(row.parcels_rate_request_id!.parcel_items_parcel_id.length, 1);
      assert.equal(await store.rates.count({ where: { relation_quote_attempt_id_carrier_id: { rate_request_id: row.rate_request_id } } }), 0);
      modes.GHN = modes.GHTK = 'success';
    });
    await t.test('NO_SERVICE →201 rates=[]; invalid carrier response does not become no-service', async () => {
      modes.GHN = modes.GHTK = 'none'; const q = await read(await post()); assert.equal(q.rates.length, 0); assert.ok(q.attempts.every(a => a.status === 'NO_SERVICE'));
      modes.GHN = 'invalid'; modes.GHTK = 'success'; const partial = await read(await post());
      assert.equal(partial.rates.length, 1); assert.equal(partial.attempts.find(a => a.carrier === 'GHN')!.status, 'INVALID_RESPONSE'); modes.GHN = 'success';
    });
    await t.test('expired legacy database rows are not revived by GET', async () => {
      await store.rates.updateMany({ where: { relation_quote_attempt_id_carrier_id: { rate_request_id: BigInt(quote.id) } }, data: { quoted_at: new Date(Date.now() - 901000), expires_at: null } });
      const q = await read(await get(quote.id), 200); assert.ok(q.rates.every(r => !r.isAvailable));
    });
    await t.test('short carrier validity is preserved; missing total is not synthesized or selectable', async () => {
      modes.GHN = 'short'; modes.GHTK = 'missing-total'; const q = await read(await post());
      const short = q.rates.find(r => r.carrier === 'GHN')!; const missing = q.rates.find(r => r.carrier === 'GHTK')!;
      assert.ok(Date.parse(short.expiresAt!) - Date.parse(short.quotedAt) <= 60000);
      assert.ok(Date.parse(short.expiresAt!) > Date.now()); assert.equal(short.isAvailable, true);
      assert.equal(missing.totalFee, null); assert.equal(missing.feeDataStatus, 'PARTIAL'); assert.equal(missing.isAvailable, false);
      modes.GHN = modes.GHTK = 'success';
    });
    await t.test('unknown service is rejected without writing the shared carrier catalogue', async () => {
      const before = await store.carrierServices.count(); modes.GHN = 'unknown-service'; const q = await read(await post());
      assert.equal(q.attempts.find(a => a.carrier === 'GHN')!.status, 'INVALID_RESPONSE'); assert.equal(q.rates.length, 1);
      assert.equal(await store.carrierServices.count(), before); modes.GHN = 'success';
    });
    await t.test('real adapters and CarrierHttpClient → real HTTP/PostgreSQL with explicit carrier transport doubles', async () => {
      const originalFetch = globalThis.fetch; const carrierPaths: string[] = [];
      modes.GHN = modes.GHTK = 'wire';
      globalThis.fetch = async (url, init) => {
        const target = new URL(String(url));
        if (!['online-gateway.ghn.vn', 'services.giaohangtietkiem.vn'].includes(target.hostname)) return originalFetch(url, init);
        carrierPaths.push(target.pathname);
        const body = target.pathname.endsWith('available-services') ? { code: 200, data: [{ service_type_id: 2, short_name: 'TEST ONLY' }] }
          : target.hostname === 'online-gateway.ghn.vn' ? { code: 200, data: { total: 35000, service_fee: 30000 } }
          : target.pathname.endsWith('parse-address') ? { success: true, data: { province: { name: 'Synthetic province', type: 0 }, district: { name: 'Synthetic ward', type: 3 }, ward: { name: 'Synthetic ward', type: 1 }, hamlet: { name: 'Synthetic street', type: 21 } } }
          : { success: true, fee: { fee: 28000, insurance_fee: 5000, delivery: true } };
        return new Response(JSON.stringify(body), { status: 200 });
      };
      try {
        const body = { ...input, codAmount: '0', parcel: { ...input.parcel, declaredValue: '100000' } };
        const q = await read(await post(body)); assert.equal(q.rates.length, 2);
        const ghn = q.rates.find(r => r.carrier === 'GHN')!, ghtk = q.rates.find(r => r.carrier === 'GHTK')!;
        assert.equal(ghn.totalFee, '35000'); assert.equal(ghn.isAvailable, true);
        assert.equal(ghtk.shippingFee, '28000'); assert.equal(ghtk.totalFee, null); assert.equal(ghtk.isAvailable, false);
        assert.ok(q.attempts.every(a => a.status === 'SUCCESS' && !a.isMock));
        const rows = await store.rates.findMany({ where: { rate_id: { in: q.rates.map(r => BigInt(r.id)) } } });
        assert.equal(rows.find(r => r.rate_id.toString() === ghn.id)!.total_fee, 35000n);
        assert.equal(rows.find(r => r.rate_id.toString() === ghtk.id)!.total_fee, null);
        assert.deepEqual(await read(await get(q.id), 200), q);
        assert.equal(carrierPaths.filter(path => path.endsWith('parse-address')).length, 2);
        assert.equal(carrierPaths.length, 5); // two GHN reads, two GHTK address resolutions and one GHTK fee.
      } finally { globalThis.fetch = originalFetch; modes.GHN = modes.GHTK = 'success'; }
    });
    await t.test('resolver mismatch remains INVALID_ADDRESS in real API and PostgreSQL without calling fee', async () => {
      const originalFetch = globalThis.fetch; let fees = 0;
      modes.GHTK = 'wire';
      globalThis.fetch = async (url, init) => {
        const target = new URL(String(url));
        if (target.hostname !== 'services.giaohangtietkiem.vn') return originalFetch(url, init);
        if (target.pathname.endsWith('/fee')) { fees++; throw new Error('fee must not be called'); }
        return new Response(JSON.stringify({ success: true, data: { province: { name: 'Wrong province', type: 0 }, district: { name: 'Synthetic ward', type: 3 }, ward: { name: 'Synthetic ward', type: 1 }, hamlet: { name: 'Synthetic street', type: 21 } } }));
      };
      try {
        const q = await read(await post(input));
        assert.equal(q.attempts.find(a => a.carrier === 'GHTK')!.errorCode, 'INVALID_ADDRESS');
        const attempts = await store.quoteAttempts.findMany({ where: { rate_request_id: BigInt(q.id) }, include: { relation_carrier_id: true } });
        assert.equal(attempts.find(a => a.relation_carrier_id.carrier_code === 'GHTK')!.error_code, 'INVALID_ADDRESS');
        assert.equal(fees, 0); assert.equal(q.rates.filter(r => r.carrier === 'GHN').length, 1);
      } finally { globalThis.fetch = originalFetch; modes.GHTK = 'success'; }
    });
    await t.test('two genuinely pending carrier calls time out around 10 seconds; HTTP 503 and persisted TIMEOUT rows', async () => {
      modes.GHN = modes.GHTK = 'timeout'; const started = Date.now(); const response = await post();
      assert.equal(response.status, 503); const elapsed = Date.now() - started; assert.ok(elapsed >= 9900 && elapsed < 15000);
      const row = await store.rateRequests.findFirstOrThrow({ orderBy: { rate_request_id: 'desc' }, include: { quote_attempts_rate_request_id: true } });
      assert.ok(row.quote_attempts_rate_request_id.every(a => a.request_status === 'TIMEOUT' && a.error_code === 'CARRIER_TIMEOUT' && a.completed_at !== null));
      const loaded = await read(await get(row.rate_request_id.toString()), 200);
      assert.ok(loaded.attempts.every(a => a.errorCode === 'CARRIER_TIMEOUT'));
      t.diagnostic(`Parallel carrier timeout over real HTTP/PostgreSQL: ${elapsed}ms; two TIMEOUT attempts committed`);
      modes.GHN = modes.GHTK = 'success';
    });
    await t.test('real GHN/GHTK adapters without configuration fail closed over real HTTP', async () => {
      modes.GHN = modes.GHTK = 'foundation'; assert.equal((await post()).status, 503);
      const row = await store.rateRequests.findFirstOrThrow({ orderBy: { rate_request_id: 'desc' }, include: { quote_attempts_rate_request_id: true } });
      assert.ok(row.quote_attempts_rate_request_id.every(a => a.request_status === 'FAILED' && !a.is_mock));
      modes.GHN = modes.GHTK = 'success';
    });
    const template = await store.shipmentTemplates.create({ data: { ...address(), user_id: owner.user_id, template_name: 'Quotes test', weight_grams: 501, items_snapshot: [] } });
    const plan = await store.repeatPlans.create({ data: { user_id: owner.user_id, template_id: template.template_id, plan_name: 'Quotes test', frequency: 'WEEKLY', day_of_week: 1, start_date: new Date() } });
    let day = 1;
    const occurrence = () => store.repeatOccurrences.create({ data: { repeat_plan_id: plan.repeat_plan_id, scheduled_for: new Date(`2026-12-${String(day++).padStart(2, '0')}T00:00:00Z`), draft_snapshot: JSON.parse(JSON.stringify(input)) } });
    await t.test('RepeatBox ownership, draft mismatch and atomic rate_request_id linkage', async () => {
      const occ = await occurrence(); const body = { ...input, occurrenceId: occ.occurrence_id.toString() };
      assert.equal((await post(body, token(foreign.user_id))).status, 403);
      assert.equal((await post({ ...body, codAmount: '1' })).status, 422);
      const q = await read(await post(body)); const stored = await store.repeatOccurrences.findUniqueOrThrow({ where: { occurrence_id: occ.occurrence_id } });
      assert.equal(stored.rate_request_id!.toString(), q.id); assert.equal(stored.shipment_id, null);
    });
    await t.test('RepeatBox carrier failures still commit request link; missing/skipped occurrence denied', async () => {
      const occ = await occurrence(); const body = { ...input, occurrenceId: occ.occurrence_id.toString() };
      modes.GHN = modes.GHTK = 'fail'; assert.equal((await post(body)).status, 503);
      assert.ok((await store.repeatOccurrences.findUniqueOrThrow({ where: { occurrence_id: occ.occurrence_id } })).rate_request_id);
      modes.GHN = modes.GHTK = 'success';
      assert.equal((await post({ ...input, occurrenceId: '9223372036854775807' })).status, 404);
      await store.repeatOccurrences.update({ where: { occurrence_id: occ.occurrence_id }, data: { occurrence_status: 'SKIPPED' } });
      assert.equal((await post(body)).status, 409);
    });
    await t.test('RepeatBox padded valid text remains exact; no automatic trimming or snapshot migration', async () => {
      const occ = await occurrence(); const padded = { ...input, sender: { ...input.sender, name: ' Quotes Test Sender ' } };
      await store.repeatOccurrences.update({ where: { occurrence_id: occ.occurrence_id }, data: { draft_snapshot: JSON.parse(JSON.stringify(padded)) } });
      const q = await read(await post({ ...padded, occurrenceId: occ.occurrence_id.toString() }));
      assert.equal((await store.rateRequests.findUniqueOrThrow({ where: { rate_request_id: BigInt(q.id) } })).sender_name, padded.sender.name);
      assert.equal((await post({ ...input, occurrenceId: occ.occurrence_id.toString() })).status, 422);
      assert.deepEqual((await store.repeatOccurrences.findUniqueOrThrow({ where: { occurrence_id: occ.occurrence_id } })).draft_snapshot, padded);
    });
    for (const status of ['PENDING', 'UNKNOWN', 'SUCCESS']) await t.test(`RepeatBox booking ${status} blocks relinking even without shipment_id`, async () => {
      const occ = await occurrence(); const body = { ...input, occurrenceId: occ.occurrence_id.toString() }; const q = await read(await post(body));
      const r = await store.rates.findUniqueOrThrow({ where: { rate_id: BigInt(q.rates[0].id) } });
      await store.shipments.create({ data: { ...address(), user_id: owner.user_id, rate_id: r.rate_id, carrier_id: r.carrier_id, booking_key: randomUUID(), vietgo_tracking_code: randomUUID(), booking_status: status, payer: 'SHOP', parcel_snapshot: {} } });
      assert.equal((await post(body)).status, 409);
      assert.equal((await store.repeatOccurrences.findUniqueOrThrow({ where: { occurrence_id: occ.occurrence_id } })).rate_request_id!.toString(), q.id);
    });
    await t.test('real concurrent quote transactions: row lock and serialization produce one 201 and one 409', async () => {
      const occ = await occurrence(); const body = { ...input, occurrenceId: occ.occurrence_id.toString() };
      const lock = new Client({ connectionString: url.toString() }); await lock.connect(); await lock.query('BEGIN');
      try {
        await lock.query('SELECT occurrence_id FROM repeat_occurrences WHERE occurrence_id=$1 FOR UPDATE', [occ.occurrence_id.toString()]);
        const pending = [post(body), post(body)];
        let waiting = 0;
        for (let i = 0; i < 100; i++) {
          const row = await admin.query<{ count: string }>("SELECT count(*) FROM pg_stat_activity WHERE datname=$1 AND wait_event_type='Lock' AND query LIKE '%SELECT occurrence_id%'", [name]);
          waiting = Number(row.rows[0].count); if (waiting >= 2) break; await new Promise(resolve => setTimeout(resolve, 25));
        }
        assert.equal(waiting, 2, 'Both real transactions must be observed waiting on the occurrence row lock');
        await lock.query('COMMIT'); const responses = await Promise.all(pending); assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
        const winner = await responses.find(r => r.status === 201)!.json() as Result;
        assert.equal((await store.repeatOccurrences.findUniqueOrThrow({ where: { occurrence_id: occ.occurrence_id } })).rate_request_id!.toString(), winner.id);
        t.diagnostic('pg_stat_activity observed 2 lock waiters; concurrent outcomes=[201,409]; occurrence links only committed winner');
      } finally { await lock.query('ROLLBACK'); await lock.end(); }
    });
    await t.test('real FK and unique constraints reject inconsistent rates, with no duplicate rows', async () => {
      const r = await store.rates.findFirstOrThrow();
      const { rate_id: _id, ghn_fee_breakdown: _breakdown, ...data } = r;
      await assert.rejects(store.rates.create({ data }), (e: unknown) => (e as { code?: string }).code === 'P2002');
      await assert.rejects(store.rates.create({ data: { ...data, service_id: 9223372036854775807n } }), (e: unknown) => (e as { code?: string }).code === 'P2003');
    });
  } finally {
    await app?.close(); await db?.$disconnect(); process.env.DATABASE_URL = originalUrl;
    // The name is generated locally above and cannot designate the development database.
    await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); await admin.end();
  }
});

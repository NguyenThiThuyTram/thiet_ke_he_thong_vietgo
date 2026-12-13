import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { Client } from 'pg';
import { parse } from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';

// Isolated REAL HTTP/Auth/Quotes/Booking/PostgreSQL. Carrier=existing DEMO adapter,
// never Sandbox/live verification. External HTTP is denied before any request.
if (!process.argv.includes('--run') && !process.argv.includes('--serve')) throw new Error('Explicit isolated test opt-in required');
if (process.env.NODE_ENV === 'production') throw new Error('Development only');
const config = parse(readFileSync('.env'));
const originalUrl = new URL(config.DATABASE_URL);
if (!['127.0.0.1', 'localhost'].includes(originalUrl.hostname)) throw new Error('Local development PostgreSQL required');
const name = `quotes_ni_${Date.now()}`;
assert.match(name, /^quotes_ni_\d+$/);
const admin = new Client({ connectionString: originalUrl.toString(), connectionTimeoutMillis: 5000 });
try { await admin.connect(); await admin.query(`CREATE DATABASE "${name}"`); }
catch { await admin.end(); console.error('NI_POSTGRES_UNAVAILABLE_OR_DATABASE_CREATE_DENIED'); process.exit(2); }
const isolated = new URL(originalUrl); isolated.pathname = '/' + name;
Object.assign(process.env, { DATABASE_URL: isolated.toString(), JWT_SECRET: randomBytes(40).toString('hex'), NODE_ENV: 'development',
  CARRIER_MODE: 'demo', GHN_TOKEN: '', GHN_SHOP_ID: '', GHN_BASE_URL: '', GHTK_TOKEN: '', GHTK_PARTNER_CODE: '', GHTK_BASE_URL: '',
  CARRIER_QUOTE_CATALOG_PATH: '', DEMO_ADMIN_EMAIL: '', DEMO_ADMIN_PASSWORD: '', CORS_ORIGINS: 'http://127.0.0.1:5184' });
const originalFetch = globalThis.fetch;
let externalRequests = 0;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)) { externalRequests++; throw new Error('External HTTP forbidden in NI isolated demo'); }
  return originalFetch(input, { ...init, redirect: 'error' });
};
let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
let closed = false;
let stage = 'bootstrap/migrations/seed';
async function close() {
  if (closed) return; closed = true;
  if (app) { app.getHttpServer().closeAllConnections(); await app.close(); }
  await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  await admin.end(); globalThis.fetch = originalFetch;
}
try {
  for (const args of [['node_modules/prisma/build/index.js', 'migrate', 'deploy'], ['--import', 'tsx', 'prisma/seed.ts'], ['--import', 'tsx', 'prisma/demo-seed.ts']]) {
    execFileSync(process.execPath, args, { env: process.env, stdio: 'pipe' });
  }
  const { AppModule } = await import('../../../app.module.js');
  const { PrismaService } = await import('../../../database/prisma.service.js');
  const { GhnAdapter } = await import('../../../integrations/carriers/ghn/ghn.adapter.js');
  const { GhtkAdapter } = await import('../../../integrations/carriers/ghtk/ghtk.adapter.js');
  app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  app.setGlobalPrefix('api/v1'); app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  app.enableCors({ origin: 'http://127.0.0.1:5184' });
  await app.listen(process.argv.includes('--serve') ? 3024 : 0, '127.0.0.1');
  const base = (await app.getUrl()) + '/api/v1', db = app.get(PrismaService);
  const request = (path: string, token?: string, body?: object) => fetch(base + path, {
    method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const read = async (r: Response, status: number) => { assert.equal(r.status, status); return r.json(); };
  const user = async () => {
    const input = { email: `ni-${randomUUID()}@example.invalid`, password: randomBytes(20).toString('hex'), fullName: 'NI synthetic test USER' };
    await read(await request('/auth/register', undefined, input), 201);
    return read(await request('/auth/login', undefined, { email: input.email, password: input.password }), 200);
  };
  const owner = await user(), other = await user();
  const token: string = owner.accessToken;
  const input = { sender: { name: 'NI sender fixture', phone: '0000000001', address: 'Synthetic pickup', provinceCode: 'NI-TEST', wardCode: 'NI-A' },
    receiver: { name: 'NI receiver fixture', phone: '0000000002', address: 'Synthetic delivery', provinceCode: 'NI-TEST', wardCode: 'NI-B' },
    parcel: { description: 'Clothes fixture', weightGrams: 500, lengthCm: 20, widthCm: 15, heightCm: 10, declaredValue: '200000', items: [{ name: 'Clothes fixture', quantity: 1 }] },
    payer: 'SHOP', codAmount: '0' };
  const checks: string[] = [], ids: string[] = [];
  const check = async (label: string, fn: () => Promise<void>) => { stage = label; await fn(); checks.push(label); };
  const quote = async (body = input) => read(await request('/quotes', token, body), 201);
  const initial = await quote();
  await check('Auth register/login + USER JWT + real Quote POST/GET; carriers explicitly mock', async () => {
    assert.ok(initial.attempts.every((a: { isMock: boolean }) => a.isMock)); assert.equal(initial.rates.length, 2);
    assert.deepEqual(await read(await request('/quotes/' + initial.id, token), 200), initial);
    assert.equal((await request('/quotes', undefined, input)).status, 401);
    assert.equal((await request('/quotes/' + initial.id, other.accessToken)).status, 403);
  });
  for (const carrier of ['GHN', 'GHTK']) await check(`${carrier}: persisted quote/rate -> Booking -> Shipment; exact snapshot and idempotent replay`, async () => {
    const rate = initial.rates.find((r: { carrier: string }) => r.carrier === carrier)!;
    const body = { rateId: rate.id, bookingKey: randomUUID() };
    assert.equal((await request('/shipments/bookings', other.accessToken, body)).status, 403);
    const shipment = await read(await request('/shipments/bookings', token, body), 201);
    ids.push(shipment.id); assert.equal(shipment.quoteRequestId, initial.id); assert.equal(shipment.rateId, rate.id);
    assert.equal(shipment.bookingStatus, 'SUCCESS'); assert.match(shipment.carrierTrackingCode, /^DEMO-/);
    assert.equal(shipment.selectedRate.serviceCode, rate.serviceCode); assert.equal(shipment.parcel.weightGrams, input.parcel.weightGrams);
    assert.equal(shipment.sender.address, input.sender.address); assert.equal(shipment.codAmount, input.codAmount);
    const replay = await read(await request('/shipments/bookings', token, body), 200); assert.equal(replay.id, shipment.id);
    assert.equal(await db.shipments.count({ where: { rate_id: BigInt(rate.id) } }), 1);
    assert.equal(await db.bookingAttempts.count({ where: { shipment_id: BigInt(shipment.id) } }), 1);
    assert.equal((await request('/shipments/' + shipment.id, other.accessToken)).status, 403);
  });
  await check('four synthetic routes/parcel profiles exercise input preservation (DEMO, not carrier coverage)', async () => {
    for (const [weight, length] of [[1, 1], [500, 20], [1500, 35], [19999, 50]]) {
      const body = { ...input, receiver: { ...input.receiver, address: `Synthetic route ${weight}` }, parcel: { ...input.parcel, weightGrams: weight, lengthCm: length } };
      const q = await quote(body); const row = await db.rateRequests.findUniqueOrThrow({ where: { rate_request_id: BigInt(q.id) }, include: { parcels_rate_request_id: true } });
      assert.equal(row.receiver_address, body.receiver.address); assert.equal(row.parcels_rate_request_id!.weight_grams, weight);
    }
  });
  await check('expired persisted rate rejected by GET and Booking before carrier creation', async () => {
    const q = await quote(), id = BigInt(q.rates[0].id);
    await db.rates.update({ where: { rate_id: id }, data: { expires_at: new Date(Date.now() - 1000) } });
    const get = await read(await request('/quotes/' + q.id, token), 200); assert.equal(get.rates[0].isAvailable, false);
    const rejected = await read(await request('/shipments/bookings', token, { rateId: id.toString(), bookingKey: randomUUID() }), 422);
    assert.equal(rejected.error.code, 'QUOTE_EXPIRED'); assert.equal(await db.shipments.count({ where: { rate_id: id } }), 0);
  });
  const ghn = app.get(GhnAdapter), ghtk = app.get(GhtkAdapter), originalGhn = ghn.getRates.bind(ghn), originalGhtk = ghtk.getRates.bind(ghtk);
  try {
    await check('missing total/ETA stay null; missing total cannot be booked', async () => {
      ghtk.getRates = async r => { const result = await originalGhtk(r); Object.assign(result.rates[0], { totalFeeVnd: null, etaMinDays: null, etaMaxDays: null }); return result; };
      const q = await quote(), rate = q.rates.find((r: { carrier: string }) => r.carrier === 'GHTK');
      assert.equal(rate.totalFee, null); assert.equal(rate.etaExpectedAt, null); assert.equal(rate.etaMinDays, null); assert.equal(rate.isAvailable, false);
      const rejected = await read(await request('/shipments/bookings', token, { rateId: rate.id, bookingKey: randomUUID() }), 422);
      assert.equal(rejected.error.code, 'RATE_NOT_BOOKABLE'); ghtk.getRates = originalGhtk;
    });
    await check('one carrier error keeps sibling; two errors503; no service returns empty201 without fallback', async () => {
      ghn.getRates = async () => { throw new Error('Synthetic controlled failure'); };
      const q = await quote(); assert.equal(q.rates.length, 1); assert.equal(q.rates[0].carrier, 'GHTK');
      ghtk.getRates = ghn.getRates; assert.equal((await request('/quotes', token, input)).status, 503);
      ghn.getRates = ghtk.getRates = async () => ({ status: 'NO_SERVICE', rates: [], errorCode: null, rawReference: null });
      assert.deepEqual((await quote()).rates, []);
    });
  } finally { ghn.getRates = originalGhn; ghtk.getRates = originalGhtk; }
  assert.equal(externalRequests, 0);
  const proof = { checkedAt: new Date().toISOString(), sourceMain: '1839143', environment: 'ISOLATED_DEMO_NOT_SANDBOX',
    auth: 'real register/login JWT USER; no local session broker', database: 'unique quotes_ni_* PostgreSQL16 with existing migrations/seed',
    checks, passed: checks.length, initialQuoteId: initial.id, shipmentIds: ids, carrierBookings: 'DEMO- only', externalRequests,
    productionCredentialsPresentInApp: false, productionOrdersCreated: 0, sandboxCarrierVerified: false };
  writeFileSync('src/modules/quotes/evidence/ni-handoff-http.json', JSON.stringify(proof, null, 2)); console.log(JSON.stringify(proof));
  if (process.argv.includes('--serve')) {
    console.log(JSON.stringify({ status: 'ISOLATED_DEMO_READY', url: base, databaseCleanup: 'shutdown handler', ttlMinutes: 30 }));
    const shutdown = () => { void close().then(() => process.exit(0)); };
    process.once('SIGINT', shutdown); process.once('SIGTERM', shutdown); setTimeout(shutdown, 1800000);
  } else await close();
} catch (error) {
  const assertion = error as { actual?: unknown; expected?: unknown };
  console.error(JSON.stringify({ status: 'NI_HANDOFF_FAILED', stage,
    actual: typeof assertion.actual === 'number' ? assertion.actual : undefined,
    expected: typeof assertion.expected === 'number' ? assertion.expected : undefined }));
  await close(); process.exitCode = 1;
}

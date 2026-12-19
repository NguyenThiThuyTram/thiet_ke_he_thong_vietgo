import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module.js';
import { PrismaService } from '../../database/prisma.service.js';
import { CarrierHttpClient } from '../../integrations/carriers/carrier-http.client.js';

test('UC04 HTTP + PostgreSQL + carrier double; no real carrier requests', async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.pathname, '/vietgo_uc04');
  assert.notEqual(url.port, '5434');
  process.env.JWT_SECRET = 'isolated-UC04-test-secret-not-for-production-2026';
  process.env.GHN_BASE_URL = 'https://dev-online-gateway.ghn.vn';
  process.env.GHN_TOKEN = 'test-not-a-real-token';
  process.env.GHN_SHOP_ID = '42';
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  try {
    const base = await app.getUrl() + '/api/v1';
    const db = app.get(PrismaService);
    const carrier = app.get(CarrierHttpClient);
    let calls = 0;
    let payload: unknown;
    let fail = false;
    carrier.requestJson = (async () => {
      calls++;
      if (fail) throw Error('carrier offline');
      return payload;
    }) as CarrierHttpClient['requestJson'];
    const account = async () => {
      const email = 'uc04-' + randomUUID() + '@example.invalid';
      const password = randomUUID();
      const post = async (path: string, body: unknown) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const register = await post('/auth/register', { email, password, fullName: 'COD test' });
      assert.equal(register.status, 201);
      const login = await post('/auth/login', { email, password });
      assert.equal(login.status, 200);
      const data = await login.json() as { accessToken: string; user: { id: string } };
      return { email, token: data.accessToken, id: BigInt(data.user.id) };
    };
    const owner = await account(), other = await account();
    const seed = () => execFileSync(process.execPath, ['--import', 'tsx', 'prisma/seed-cod-demo.ts'],
      { env: { ...process.env, COD_DEMO_OWNER_EMAIL: owner.email } });
    seed(); seed();
    const rows = await db.shipments.findMany({ where: { user_id: owner.id } });
    assert.equal(rows.length, 6);
    const get = (id: bigint, token?: string) => fetch(base + '/shipments/' + id + '/cod',
      { headers: token ? { Authorization: 'Bearer ' + token } : {} });
    const response = async (id: bigint, token = owner.token) => {
      const r = await get(id, token);
      assert.equal(r.status, 200);
      return await r.json() as { amount: string; dataStatus: string; status: string | null; source: string | null; updatedAt: string | null };
    };
    for (const row of rows) {
      const data = await response(row.shipment_id);
      assert.equal(data.amount, row.cod_amount.toString());
      assert.equal(data.dataStatus, row.cod_data_status);
      assert.equal(data.status, row.cod_status);
    }
    assert.equal(calls, 0, 'Never look up synthetic orders at a carrier');
    assert.equal((await get(rows[0].shipment_id)).status, 401);
    assert.equal((await get(rows[0].shipment_id, other.token)).status, 403);
    assert.equal((await get(-999999999n, owner.token)).status, 404);
    const pending = rows.find(r => r.cod_data_status === 'PENDING')!;
    // Switch only this synthetic row in the isolated test database to exercise a live-path double.
    const rate = await db.rates.findUniqueOrThrow({ where: { rate_id: pending.rate_id } });
    await db.quoteAttempts.update({ where: { quote_attempt_id: rate.quote_attempt_id }, data: { is_mock: false } });
    await db.shipments.update({ where: { shipment_id: pending.shipment_id }, data: { cod_source: null, carrier_tracking_code: 'UC04-TEST-ORDER' } });
    payload = { code: 200, data: { order_code: 'UC04-TEST-ORDER', shop_id: 42, cod_amount: 180000, status: 'delivered' } };
    assert.equal((await response(pending.shipment_id)).dataStatus, 'PENDING');
    payload = { code: 200, data: { order_code: 'UC04-TEST-ORDER', shop_id: 42, cod_amount: 180000, is_cod_collected: true } };
    const collected = await response(pending.shipment_id);
    assert.equal(collected.dataStatus, 'AVAILABLE');
    assert.equal(collected.status, 'COLLECTED');
    assert.equal(collected.source, 'GHN_SANDBOX');
    assert.equal((await db.shipments.findUniqueOrThrow({ where: { shipment_id: pending.shipment_id } })).cod_status, 'COLLECTED');
    fail = true;
    const fallback = await response(pending.shipment_id);
    assert.equal(fallback.dataStatus, 'ERROR');
    assert.equal(fallback.status, 'COLLECTED');
    assert.equal(fallback.updatedAt, collected.updatedAt);
    assert.equal(fallback.amount, '180000');
    assert.equal(calls, 3);
    assert.equal((await db.shipments.findUniqueOrThrow({ where: { shipment_id: pending.shipment_id } })).shipment_status, 'DELIVERED');
  } finally { await app.close(); }
});

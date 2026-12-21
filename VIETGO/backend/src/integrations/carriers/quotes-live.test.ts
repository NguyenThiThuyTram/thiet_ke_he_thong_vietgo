import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { Logger } from '@nestjs/common';
import { EnvService } from '../../config/env.service.js';
import { CarrierHttpClient, CarrierTransportError } from './carrier-http.client.js';
import { CarrierQuoteCatalog, validateCatalog, type QuoteCatalog } from './quote-catalog.js';
import { GhnAdapter } from './ghn/ghn.adapter.js';
import { GhtkAdapter, pickupAddressHash } from './ghtk/ghtk.adapter.js';
import type { NormalizedRateRequest } from './interfaces/carrier-adapter.js';

// Deliberate contract doubles, NOT captured live responses or proof of account readiness.
const input: NormalizedRateRequest = {
  sender: { name: 'Synthetic sender', phone: '0000000001', address: 'Synthetic pickup', provinceCode: 'P1', wardCode: 'W1' },
  receiver: { name: 'Synthetic receiver', phone: '0000000002', address: 'Synthetic delivery', provinceCode: 'P2', wardCode: 'W2' },
  parcel: { description: 'Synthetic parcel', weightGrams: 501, lengthCm: 12.34, widthCm: null, heightCm: null, declaredValueVnd: '100000', items: [] },
  payer: 'RECEIVER', codAmountVnd: '200000',
};
function fixture(): QuoteCatalog { return { version: 1, addresses: [
  { provinceCode: 'P1', wardCode: 'W1', provinceName: 'Synthetic Province A', wardName: 'Synthetic Ward A', evidence: 'TEST ONLY', ghn: { districtId: 11, wardCode: 'GA' }, ghtk: { province: 'Synthetic Province A', ward: 'Synthetic Ward A', district: 'Synthetic District A' } },
  { provinceCode: 'P2', wardCode: 'W2', provinceName: 'Synthetic Province B', wardName: 'Synthetic Ward B', evidence: 'TEST ONLY', ghn: { districtId: 22, wardCode: 'GB' }, ghtk: { province: 'Synthetic Province B', ward: 'Synthetic Ward B' } },
], services: [
  { carrier: 'GHN', serviceCode: 'TEST-GHN', serviceName: 'Synthetic GHN', serviceTypeId: 2, evidence: 'TEST ONLY' },
  { carrier: 'GHTK', serviceCode: 'TEST-GHTK', serviceName: 'Synthetic GHTK', transport: 'road', evidence: 'TEST ONLY' },
] }; }
const env = { ghnBaseUrl: 'https://online-gateway.ghn.vn', ghnToken: 'test-canary-do-not-log', ghnShopId: '123',
  ghtkBaseUrl: 'https://services.giaohangtietkiem.vn', ghtkToken: 'test-canary-do-not-log', ghtkPartnerCode: 'test-partner', carrierRequestTimeoutMs: 500 } as EnvService;
function setup(config = fixture(), configEnv = env) {
  const http = new CarrierHttpClient(configEnv), catalog = new CarrierQuoteCatalog(configEnv);
  catalog.load = () => validateCatalog(config);
  return { ghn: new GhnAdapter(configEnv, http, catalog), ghtk: new GhtkAdapter(configEnv, http, catalog) };
}
function json(value: unknown, status = 200) { return new Response(JSON.stringify(value), { status }); }
async function withFetch(run: () => Promise<void>, handler: typeof fetch) {
  const original = globalThis.fetch; globalThis.fetch = handler;
  try { await run(); } finally { globalThis.fetch = original; }
}

test('GHN request mapping, fee total and official ETA units', async () => {
  const calls: { path: string; body: Record<string, unknown>; signal: AbortSignal | null | undefined }[] = [];
  await withFetch(async () => {
    const r = await setup().ghn.getRates(input);
    assert.equal(r.status, 'SUCCESS'); assert.equal(r.rates[0].totalFeeVnd, '35000');
    assert.equal(r.rates[0].shippingFeeVnd, '30000'); assert.equal(r.rates[0].surchargeFeeVnd, null);
    assert.deepEqual(r.rates[0].ghnFeeBreakdown, { insurance: '0', station_pu: '5000' });
    assert.equal(r.rates[0].etaExpectedAt, new Date(2000000000 * 1000).toISOString());
  }, async (url, init) => {
    const path = new URL(String(url)).pathname; const body = JSON.parse(String(init?.body));
    calls.push({ path, body, signal: init?.signal });
    assert.equal(new Headers(init?.headers).get('Token'), env.ghnToken);
    assert.equal(init?.method, 'POST'); assert.equal(init?.redirect, 'error');
    if (path.endsWith('available-services')) return json({ code: 200, data: [{ service_type_id: 2, short_name: 'Synthetic' }] });
    if (path.endsWith('fee')) return json({ code: 200, data: {
      total: 35000, service_fee: 30000, insurance_fee: 0, pick_station_fee: 5000, cod_fee: null, double_check: 'invalid',
    } });
    return json({ code: 200, data: { leadtime: 2000000000 } });
  });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].body.from_district, 11); assert.equal(calls[1].body.to_ward_code, 'GB');
  assert.equal(calls[1].body.weight, 501); assert.equal(calls[1].body.length, 13);
  assert.equal(calls[1].body.cod_value, 200000); assert.equal(calls[1].body.insurance_value, 100000);
  assert.equal(calls[1].body.payment_type_id, undefined);
});
test('GHN sends the verified legacy and new address fields to leadtime and reads the end of the ISO window', async () => {
  const catalog = fixture();
  catalog.addresses[1].ghn = { wardId: 102 };
  const endpoints: string[] = [];
  await withFetch(async () => {
    const config = { ...env, carrierRequestTimeoutMs: 5000 } as EnvService;
    const r = await setup(catalog, config).ghn.getRates(input);
    assert.equal(r.rates[0].etaExpectedAt, '2033-05-06T10:00:00.000Z');
    assert.equal(r.rates[0].totalFeeVnd, '35000');
  }, async (url, init) => {
    const endpoint = new URL(String(url)).pathname.split('/').at(-1)!;
    endpoints.push(endpoint);
    const body = JSON.parse(String(init?.body));
    assert.equal(body.to_ward_id_v2, 102); assert.equal(body.to_ward_code, undefined);
    if (endpoint === 'available-services') return json({ code: 200, data: [{ service_type_id: 2, short_name: 'Synthetic' }] });
    if (endpoint === 'fee') return json({ code: 200, data: { total: 35000 } });
    assert.equal(body.from_district_id, 11);
    assert.equal(body.from_ward_code, 'GA');
    assert.equal(body.is_new_to_address, true);
    assert.equal(body.to_address_v2, 'Synthetic delivery, Synthetic Ward B, Synthetic Province B');
    await delay(1100, undefined, { signal: init?.signal ?? undefined });
    return json({ code: 200, data: { leadtime: 0, leadtime_order: { to_estimate_date: '2033-05-06T17:00:00+07:00' } } });
  });
  assert.deepEqual(endpoints, ['available-services', 'fee', 'leadtime']);
});
test('GHN preserves a successful fee if leadtime rejects a new address or returns an empty estimate', async t => {
  t.mock.method(Logger.prototype, 'warn', () => {});
  const catalog = fixture();
  catalog.addresses.forEach((address, i) => { address.ghn = { wardId: 101 + i }; });
  for (const response of [
    json({ code: 400, data: null }, 400),
    json({ code: 200, data: { leadtime: 0, leadtime_order: {} } }),
    json({ code: 200, data: { leadtime: null, leadtime_order: { to_estimate_date: '' } } }),
  ]) {
    await withFetch(async () => {
      const r = await setup(catalog).ghn.getRates(input);
      assert.equal(r.status, 'SUCCESS');
      assert.equal(r.rates[0].etaExpectedAt, null);
      assert.equal(r.rates[0].totalFeeVnd, '35000');
    }, async url => {
      const endpoint = new URL(String(url)).pathname.split('/').at(-1);
      if (endpoint === 'available-services') return json({ code: 200, data: [{ service_type_id: 2, short_name: 'Synthetic' }] });
      if (endpoint === 'fee') return json({ code: 200, data: { total: 35000 } });
      assert.equal(endpoint, 'leadtime');
      return response;
    });
  }
});
test('GHN keeps the real fee when optional leadtime exhausts its own budget', async t => {
  const warn = t.mock.method(Logger.prototype, 'warn', () => {});
  const paths: string[] = [];
  const config = { ...env, carrierRequestTimeoutMs: 5000 } as EnvService;
  await withFetch(async () => {
    const response = await setup(fixture(), config).ghn.getRates(input);
    assert.equal(response.status, 'SUCCESS');
    assert.equal(response.rates[0].totalFeeVnd, '35000');
    assert.equal(response.rates[0].etaExpectedAt, null);
  }, async (url, init) => {
    const endpoint = new URL(String(url)).pathname.split('/').at(-1)!;
    paths.push(endpoint);
    if (endpoint === 'available-services') return json({ code: 200, data: [{ service_type_id: 2, short_name: 'Synthetic' }] });
    if (endpoint === 'fee') return json({ code: 200, data: { total: 35000 } });
    return new Promise((_resolve, reject) => {
      const guard = setTimeout(() => reject(new Error('test guard elapsed')), 4500);
      init?.signal?.addEventListener('abort', () => {
        clearTimeout(guard);
        reject(init.signal?.reason);
      }, { once: true });
    });
  });
  assert.deepEqual(paths, ['available-services', 'fee', 'leadtime']);
  assert.equal(warn.mock.callCount(), 1);
  const message = JSON.parse(String(warn.mock.calls[0].arguments[0]));
  assert.deepEqual({ ...message, elapsedMs: 0 }, {
    elapsedMs: 0, event: 'ghn_quote_endpoint_failed', endpoint: 'leadtime', reason: 'TIMEOUT',
    fromAddressModel: 'legacy', toAddressModel: 'legacy',
  });
});
test('GHTK uses names and grams; preserves missing total and ETA, never sums fee components', async () => {
  await withFetch(async () => {
    const r = await setup().ghtk.getRates(input); assert.equal(r.status, 'SUCCESS');
    assert.equal(r.rates[0].shippingFeeVnd, '30000'); assert.equal(r.rates[0].serviceFeeVnd, '5000');
    assert.equal(r.rates[0].totalFeeVnd, null); assert.equal(r.rates[0].etaExpectedAt, null);
  }, async (url, init) => {
    const u = new URL(String(url)); assert.equal(init?.method, 'GET');
    assert.equal(u.searchParams.get('weight'), '501'); assert.equal(u.searchParams.get('province'), 'Synthetic Province B');
    assert.equal(u.searchParams.get('ward'), 'Synthetic Ward B'); assert.equal(u.searchParams.get('transport'), 'road');
    assert.equal(u.searchParams.get('value'), '100000'); assert.equal(u.searchParams.has('pick_money'), false);
    assert.equal(new Headers(init?.headers).get('X-Client-Source'), 'test-partner');
    return json({ success: true, fee: { fee: 30000, insurance_fee: 5000, extFees: [{ amount: 7000 }], delivery: true } });
  });
});
test('explicit verified GHTK inclusive-fee evidence permits direct total, not a sum', async () => {
  const config = fixture(); config.ghtkInclusiveFeeEvidence = 'TEST ONLY: synthetic inclusive-fee contract';
  await withFetch(async () => assert.equal((await setup(config).ghtk.getRates(input)).rates[0].totalFeeVnd, '30000'),
    async () => json({ success: true, fee: { fee: 30000, insurance_fee: 5000, delivery: true } }));
});
test('GHTK delivery false is NO_SERVICE', async () => {
  await withFetch(async () => assert.equal((await setup().ghtk.getRates(input)).status, 'NO_SERVICE'), async () => json({ success: true, fee: { delivery: false } }));
});
test('documented pro response maps authoritative total directly without adding extFees twice', async () => {
  await withFetch(async () => {
    const r = await setup().ghtk.getRates(input);
    assert.equal(r.rates[0].shippingFeeVnd, '22000'); assert.equal(r.rates[0].totalFeeVnd, '23210');
    assert.equal(r.rates[0].serviceFeeVnd, '0'); assert.equal(r.rates[0].surchargeFeeVnd, '1210');
  }, async () => json({ success: true, fee: { fee: 23210, ship_fee_only: 22000, insurance_fee: 0, delivery: true, extFees: [{ amount: 1210, type: 'short_exp' }] } }));
});
test('pro response preserves missing freight and insurance; never derives totals or ETA', async () => {
  await withFetch(async () => {
    const r = await setup().ghtk.getRates(input);
    assert.equal(r.rates[0].shippingFeeVnd, null); assert.equal(r.rates[0].serviceFeeVnd, null);
    assert.equal(r.rates[0].totalFeeVnd, '9007199254740993'); assert.equal(r.rates[0].etaExpectedAt, null);
  }, async () => json({ success: true, fee: { fee: '9007199254740993', ship_fee_only: null, delivery: true } }));
});
test('registered pickup ID only applies to exact normalized sender address and matching area', async () => {
  const config = fixture(); config.ghtkRegisteredPickups = [{ provinceCode: 'P1', wardCode: 'W1', addressSha256: pickupAddressHash(input.sender.address), pickAddressId: 'synthetic-private-id', evidence: 'TEST ONLY' }];
  let requests = 0;
  await withFetch(async () => {
    await setup(config).ghtk.getRates(input);
    await setup(config).ghtk.getRates({ ...input, sender: { ...input.sender, address: 'Different pickup' } });
  }, async url => {
    const q = new URL(String(url)).searchParams;
    assert.equal(q.get('pick_address_id'), requests++ === 0 ? 'synthetic-private-id' : null);
    return json({ success: true, fee: { delivery: false } });
  });
});
test('verified street is sent separately while full address remains intact', async () => {
  const config = fixture(); config.addresses[0].ghtk!.streets = ['Synthetic pickup']; config.addresses[1].ghtk!.streets = ['Synthetic delivery'];
  await withFetch(async () => { await setup(config).ghtk.getRates(input); }, async url => {
    const q = new URL(String(url)).searchParams;
    assert.equal(q.get('pick_street'), input.sender.address); assert.equal(q.get('street'), input.receiver.address);
    assert.equal(q.get('pick_address'), input.sender.address); assert.equal(q.get('address'), input.receiver.address);
    return json({ success: true, fee: { delivery: false } });
  });
});
test('GHTK token-only account does not require or fabricate a partner header', async () => {
  await withFetch(async () => assert.equal((await setup(fixture(), { ...env, ghtkPartnerCode: '' } as EnvService).ghtk.getRates(input)).status, 'NO_SERVICE'),
    async (_url, init) => {
      assert.equal(new Headers(init?.headers).has('X-Client-Source'), false);
      return json({ success: true, fee: { delivery: false } });
    });
});
test('GHN genuine empty service array is NO_SERVICE', async () => {
  await withFetch(async () => assert.equal((await setup().ghn.getRates(input)).status, 'NO_SERVICE'), async () => json({ code: 200, data: [] }));
});
test('authentication and business failures never leak message or fall back to mock', async () => {
  for (const status of [401, 403, 500, 200]) await withFetch(async () => {
    const r = await setup().ghtk.getRates(input); assert.equal(r.status, 'FAILED'); assert.deepEqual(r.rates, []);
    assert.equal(JSON.stringify(r).includes('private-canary'), false); assert.equal(r.errorCode, status === 401 || status === 403 ? 'CARRIER_CONFIG_ERROR' : 'CARRIER_ERROR');
  }, async () => json({ success: false, message: 'private-canary' }, status));
});
test('invalid JSON, malformed response and unsafe numeric fees fail closed', async () => {
  for (const response of [() => new Response('not json'), () => json({ success: true }), () => json({ success: true, fee: { delivery: true, fee: 9007199254740992 } })]) {
    await withFetch(async () => assert.equal((await setup().ghtk.getRates(input)).status, 'INVALID_RESPONSE'), async () => response());
  }
});
test('string BigInt fees preserved exactly', async () => {
  await withFetch(async () => assert.equal((await setup().ghtk.getRates(input)).rates[0].shippingFeeVnd, '9007199254740993'),
    async () => json({ success: true, fee: { delivery: true, fee: '9007199254740993' } }));
});
test('unknown address, service mapping or credential never sends a carrier request', async () => {
  await withFetch(async () => {
    const config = fixture(); config.addresses = [];
    assert.equal((await setup(config).ghn.getRates(input)).status, 'FAILED');
    assert.equal((await setup(fixture(), { ...env, ghtkToken: '' } as EnvService).ghtk.getRates(input)).status, 'FAILED');
    assert.equal((await setup(fixture(), { ...env, ghnBaseUrl: 'https://untrusted.invalid' } as EnvService).ghn.getRates(input)).status, 'FAILED');
  }, async () => { assert.fail('No external request permitted'); });
});
test('unmapped service does not invent or upsert a service code', async () => {
  const catalog = fixture(); catalog.services = [];
  await withFetch(async () => assert.equal((await setup(catalog).ghn.getRates(input)).status, 'FAILED'),
    async () => json({ code: 200, data: [{ service_type_id: 2, short_name: 'Synthetic' }] }));
});
test('absolute carrier deadline includes service discovery and fee, no retry', async () => {
  let calls = 0; const began = Date.now();
  await withFetch(async () => {
    const r = await setup(fixture(), { ...env, carrierRequestTimeoutMs: 60 } as EnvService).ghn.getRates(input);
    assert.equal(r.status, 'TIMEOUT'); assert.equal(r.errorCode, 'CARRIER_TIMEOUT');
  }, async (_url, init) => {
    calls++;
    if (calls === 1) { await new Promise(r => setTimeout(r, 35)); return json({ code: 200, data: [{ service_type_id: 2, short_name: 'Synthetic' }] }); }
    return new Promise((_resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('test guard')), 500);
      init?.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('aborted')); }, { once: true });
    });
  }); assert.equal(calls, 2); assert.ok(Date.now() - began < 300);
});
test('catalog rejects ambiguous duplicate mappings and missing provenance', () => {
  const c = fixture(); c.addresses.push(c.addresses[0]); assert.throws(() => validateCatalog(c));
  const d = fixture(); d.services[0].evidence = ''; assert.throws(() => validateCatalog(d));
});
test('GHTK booking lookup remains unavailable and tracking requires a token', async t => {
  assert.throws(() => setup().ghtk.findBooking('test'));
  const request = t.mock.method(globalThis, 'fetch', async () => json({ success: true, order: { label_id: 'test', status: 3 } }));
  await assert.rejects(setup(fixture(), { ...env, ghtkToken: '' }).ghtk.getTracking('test'), /tracking unavailable/);
  assert.equal(request.mock.callCount(), 0);
  assert.equal((await setup().ghtk.getTracking('test')).rawStatus, '3');
  assert.equal(request.mock.callCount(), 1);
});

test('HTTP status opt-in keeps default quote behavior for success, non-JSON error and structured rejection', async t => {
  const http = new CarrierHttpClient(env);
  const fetchDouble = t.mock.method(globalThis, 'fetch', async () => json({ code: 200, data: {} }));
  assert.deepEqual(await http.requestJson('https://example.invalid'), { code: 200, data: {} });

  fetchDouble.mock.mockImplementation(async () => new Response('gateway failure', { status: 503 }));
  await assert.rejects(http.requestJson('https://example.invalid'),
    error => error instanceof CarrierTransportError && error.kind === 'HTTP' && error.status === 503);

  const rejection = { code: 400, data: null };
  fetchDouble.mock.mockImplementation(async () => json(rejection, 400));
  assert.deepEqual(await http.requestJson('https://example.invalid', {}, { includeHttpStatus: true }), { status: 400, body: rejection });
  assert.equal(fetchDouble.mock.callCount(), 3);
});

test('GHN and GHTK quote requests keep their existing HTTP rejection behavior', async () => {
  let calls = 0;
  await withFetch(async () => {
    const { ghn, ghtk } = setup();
    const ghnQuote = await ghn.getRates(input);
    const ghtkQuote = await ghtk.getRates(input);
    assert.deepEqual([ghnQuote.status, ghnQuote.errorCode, ghnQuote.rates], ['FAILED', 'CARRIER_ERROR', []]);
    assert.deepEqual([ghtkQuote.status, ghtkQuote.errorCode, ghtkQuote.rates], ['FAILED', 'CARRIER_CONFIG_ERROR', []]);
  }, async () => {
    calls++;
    return new Response('non-JSON authorization failure', { status: 403 });
  });
  assert.equal(calls, 2);
});

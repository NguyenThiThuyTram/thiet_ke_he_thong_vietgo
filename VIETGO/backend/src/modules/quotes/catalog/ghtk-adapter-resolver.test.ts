import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient } from '../../../integrations/carriers/carrier-http.client.js';
import { CarrierQuoteCatalog, type QuoteCatalog } from '../../../integrations/carriers/quote-catalog.js';
import { GhtkAdapter } from '../../../integrations/carriers/ghtk/ghtk.adapter.js';
import type { NormalizedRateRequest } from '../../../integrations/carriers/interfaces/carrier-adapter.js';

const catalog: QuoteCatalog = { version: 1, addresses: [
  { provinceCode: 'p', wardCode: 'w', provinceName: 'Hà Nội', wardName: 'Phường Ba Đình', evidence: 'TEST_DOUBLE', ghn: { wardId: 123 } },
], services: [{ carrier: 'GHTK', serviceCode: 'TEST', serviceName: 'TEST', evidence: 'TEST_DOUBLE', transport: 'road' }] };
const contact = { name: 'TEST', phone: '0900000001', address: 'Đường Phan Đình Phùng', provinceCode: 'p', wardCode: 'w' };
const input: NormalizedRateRequest = { sender: contact, receiver: contact, payer: 'SHOP', codAmountVnd: '0', parcel: { description: '', weightGrams: 500, lengthCm: null, widthCm: null, heightCm: null, declaredValueVnd: null, items: [] } };
const parsed = () => ({ success: true, data: { province: { name: 'Hà Nội', type: 0 }, district: { name: 'Phường Ba Đình', type: 3 }, ward: { name: 'Phường Ba Đình', type: 1 }, hamlet: { name: 'Đường Phan Đình Phùng', type: 21 } } });
function setup(timeout = 500, source = catalog) {
  const env = { ghtkBaseUrl: 'https://services.giaohangtietkiem.vn', ghtkToken: 'synthetic-only', carrierRequestTimeoutMs: timeout } as EnvService;
  const provider = new CarrierQuoteCatalog(env); provider.load = () => structuredClone(source);
  return new GhtkAdapter(env, new CarrierHttpClient(env), provider);
}
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
async function run(handler: typeof fetch, test: () => Promise<void>) { const original = globalThis.fetch; globalThis.fetch = handler; try { await test(); } finally { globalThis.fetch = original; } }

test('existing adapter resolves a missing mapping, caches it, and never forwards GHN IDs to GHTK', async () => {
  let resolves = 0, fees = 0;
  await run(async url => {
    const target = new URL(String(url));
    if (target.pathname.endsWith('parse-address')) { resolves++; return json(parsed()); }
    assert.equal(target.pathname, '/services/shipment/fee'); fees++;
    assert.equal(target.searchParams.get('district'), 'Ba Đình'); assert.equal(target.searchParams.get('address'), contact.address);
    assert.equal(target.searchParams.get('provinceCode'), null); assert.equal(target.searchParams.get('wardId'), null);
    return json({ success: true, fee: { delivery: true, fee: 10000, ship_fee_only: 9000, insurance_fee: null } });
  }, async () => {
    const adapter = setup(); const first = await adapter.getRates(input), second = await adapter.getRates(input);
    assert.equal(first.status, 'SUCCESS'); assert.equal(first.rates[0].totalFeeVnd, '10000'); assert.equal(second.status, 'SUCCESS');
    assert.equal(resolves, 1); assert.equal(fees, 2);
  });
});

test('verified whole-ward conversion reaches fee with new names but preserves the original input detail', async () => {
  const source = structuredClone(catalog);
  source.addresses[0] = { provinceCode:'p',wardCode:'w',provinceName:'Hồ Chí Minh',districtName:'Thành Phố Thủ Đức',wardName:'Phường Linh Chiểu',evidence:'TEST_DOUBLE',ghn:{districtId:3695,wardCode:'TEST_ONLY'} };
  const before = structuredClone(input);
  for (const delivery of [true,false]) {
    let fees = 0;
    await run(async url => {
      const target = new URL(String(url));
      if (target.pathname.endsWith('parse-address')) return json({success:true,data:{province:{name:'TP Hồ Chí Minh',type:0},district:{name:'Phường Thủ Đức',type:3},ward:{name:'Phường Thủ Đức',type:1},hamlet:{name:'Recognized synthetic street',type:21}}});
      fees++; assert.equal(target.searchParams.get('district'),'Thủ Đức'); assert.equal(target.searchParams.get('ward'),'Phường Thủ Đức'); assert.equal(target.searchParams.get('address'),input.receiver.address);
      return json({success:true,fee:{delivery,fee:10000,ship_fee_only:9000,insurance_fee:0}});
    },async()=>{const r=await setup(500,source).getRates(input);assert.equal(r.status,delivery?'SUCCESS':'NO_SERVICE');assert.equal(fees,1);if(delivery)assert.equal(r.rates[0].totalFeeVnd,'10000');else assert.deepEqual(r.rates,[]);});
  }
  assert.deepEqual(input,before);
});
test('sender and receiver resolvers start in parallel before either completes', async () => {
  const source = structuredClone(catalog);
  source.addresses.push({ ...source.addresses[0], wardCode: 'w2', wardName: 'Phường Test Hai', ghn: { wardId: 124 } });
  let release!: () => void, count = 0;
  const gate = new Promise<void>(resolve => { release = resolve });
  await run(async url => {
    if (String(url).includes('parse-address')) {
      count++; await gate; const value = parsed();
      if (new URL(String(url)).searchParams.get('address')!.includes('Phường Test Hai')) {
        value.data.ward.name = value.data.district.name = 'Phường Test Hai';
      }
      return json(value);
    }
    return json({ success: true, fee: { delivery: true, fee: 10000, ship_fee_only: 9000 } });
  }, async () => {
    const request = setup(500, source).getRates({ ...input, receiver: { ...contact, wardCode: 'w2' } });
    await new Promise(resolve => setImmediate(resolve));
    try { assert.equal(count, 2); } finally { release(); }
    assert.equal((await request).status, 'SUCCESS');
  });
});
test('parse success without recognized detail is unverified and never calls fee', async () => {
  let calls = 0;
  await run(async url => { calls++; assert.ok(String(url).includes('parse-address')); const value = parsed(); Reflect.deleteProperty(value.data, 'hamlet'); return json(value); }, async () => {
    const result = await setup().getRates(input); assert.equal(result.status, 'FAILED'); assert.equal(result.errorCode, 'CARRIER_MAPPING_MISSING'); assert.equal(calls, 1);
  });
});
test('parsed ward mismatch is INVALID_ADDRESS, not NO_SERVICE or a leaked raw message', async () => {
  await run(async () => { const value = parsed(); value.data.ward.name = 'Phường khác'; return json(value); }, async () => {
    const result = await setup().getRates(input); assert.equal(result.status, 'FAILED'); assert.equal(result.errorCode, 'INVALID_ADDRESS'); assert.deepEqual(result.rates, []);
  });
});
test('recognized address with delivery=false returns NO_SERVICE, without a usable fee', async () => {
  await run(async url => String(url).includes('parse-address') ? json(parsed()) : json({ success: true, fee: { delivery: false, fee: 10000 } }), async () => {
    const result = await setup().getRates(input); assert.equal(result.status, 'NO_SERVICE'); assert.deepEqual(result.rates, []);
  });
});
test('resolver and fee share the same caller deadline; expired fee is TIMEOUT', async () => {
  const signals: AbortSignal[] = [];
  await run(async (url, init) => {
    signals.push(init!.signal!);
    if (String(url).includes('parse-address')) return json(parsed());
    assert.ok(signals[0]);
    await new Promise((_, reject) => { const signal = init!.signal!; if (signal.aborted) reject(signal.reason); else signal.addEventListener('abort', () => reject(signal.reason), { once: true }); });
    throw new Error('unreachable');
  }, async () => {
    const adapter = setup(30); const result = await adapter.getRates(input); assert.equal(result.errorCode, 'CARRIER_TIMEOUT'); assert.equal(result.status, 'TIMEOUT');
    assert.equal(signals.length, 2); assert.equal(signals[0].aborted, true); assert.equal(signals[1].aborted, true);
  });
});
test('resolver authorization rejection is a safe configuration error with no fee dispatch', async () => {
  await run(async () => json({ secret: 'SYNTHETIC_DO_NOT_EXPOSE' }, 403), async () => {
    const result = await setup().getRates(input); assert.equal(result.errorCode, 'CARRIER_CONFIG_ERROR'); assert.equal(JSON.stringify(result).includes('SYNTHETIC'), false);
  });
});

import 'reflect-metadata';
import 'dotenv/config';
import { readFileSync, writeFileSync } from 'node:fs';
import { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient } from '../../../integrations/carriers/carrier-http.client.js';
import { CarrierQuoteCatalog } from '../../../integrations/carriers/quote-catalog.js';
import { GhnAdapter } from '../../../integrations/carriers/ghn/ghn.adapter.js';
import { GhtkAdapter } from '../../../integrations/carriers/ghtk/ghtk.adapter.js';
import type { NormalizedRateRequest } from '../../../integrations/carriers/interfaces/carrier-adapter.js';

// Explicit opt-in: fee endpoints only. Existing verified public route, no Booking import.
if (process.argv[2] !== '--quote-only' || !process.argv[3]) throw new Error('QUOTE_ONLY_OPT_IN_REQUIRED');
const input = JSON.parse(readFileSync(process.argv[3], 'utf8'));
const env = new EnvService(), http = new CarrierHttpClient(env), catalog = new CarrierQuoteCatalog(env);
const mappings = catalog.load();
if (env.ghnBaseUrl !== 'https://online-gateway.ghn.vn' || env.ghtkBaseUrl !== 'https://services.giaohangtietkiem.vn') throw new Error('PRODUCTION_HOSTS_REQUIRED');
const adapters = [new GhnAdapter(env, http, catalog), new GhtkAdapter(env, http, catalog)];
const profiles = process.argv.includes('--interprovince-only') ? [
  { name: 'interprovince-dong-khoi', grams: 500, cm: [20, 15, 10], cod: 0, payer: 'SHOP' as const },
] : [
  { name: 'intracity-small-no-cod-shop', grams: 500, cm: [20, 15, 10], cod: 0, payer: 'SHOP' },
  { name: 'intracity-light-cod-receiver', grams: 1000, cm: [25, 20, 15], cod: 100000, payer: 'RECEIVER' },
  { name: 'intracity-large-shop', grams: 5000, cm: [50, 40, 30], cod: 0, payer: 'SHOP' },
  { name: 'intracity-heavy-no-cod-shop', grams: 20000, cm: [50, 40, 30], cod: 0, payer: 'SHOP' },
];
if (process.argv.includes('--interprovince-only')) {
  const destination = mappings.addresses.find(a => a.wardCode === 'ghn-v3:1006140');
  if (!destination?.ghn || !destination.ghtk) throw new Error('VERIFIED_DESTINATION_REQUIRED');
  input.receiver = { ...input.receiver, provinceCode: destination.provinceCode, wardCode: destination.wardCode, address: 'Đường Đồng Khởi' };
}
const cases = [];
for (const p of profiles) {
  const request: NormalizedRateRequest = { sender: input.sender, receiver: input.receiver, payer: p.payer as 'SHOP' | 'RECEIVER', codAmountVnd: String(p.cod),
    parcel: { description: input.parcel.description ?? '', weightGrams: p.grams, lengthCm: p.cm[0], widthCm: p.cm[1], heightCm: p.cm[2],
      declaredValueVnd: input.parcel.declaredValue ?? null, items: (input.parcel.items ?? []).map((i: { name: string; quantity: number }) => ({ name: i.name, quantity: i.quantity })) } };
  const results = [];
  for (const adapter of adapters) {
    const result = await adapter.getRates(request);
    results.push({ carrier: adapter.carrier, ...result });
  }
  cases.push({ profile: p, results });
}
const proof = { checkedAt: new Date().toISOString(), environment: 'PRODUCTION_QUOTE_ONLY',
  route: { senderProvince: input.sender.provinceCode, senderWard: input.sender.wardCode,
    receiverProvince: input.receiver.provinceCode, receiverWard: input.receiver.wardCode },
  cases, bookingRequests: 0, persistenceVerifiedByThisProbe: false, interprovince: process.argv.includes('--interprovince-only') ? 'TESTED_SEE_CASE_RESULTS' : 'NOT_TESTED_BY_THIS_PROBE',
  warehouseEquivalence: 'NOT_NEWLY_VERIFIED', note: 'Same existing verified local input; no contact details logged; carrier errors remain errors' };
writeFileSync(`src/modules/quotes/evidence/ni-production-${process.argv.includes('--interprovince-only') ? 'interprovince' : 'matrix'}.json`, JSON.stringify(proof, null, 2));
console.log(JSON.stringify(proof));

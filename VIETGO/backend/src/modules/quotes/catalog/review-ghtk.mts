import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout } from 'node:timers/promises';
import { parse } from 'dotenv';
import type { NationwideCatalog } from './catalog-model.js';

// Four explicitly reviewed GHN legacy entries, not a name-matching/crawling algorithm.
// Only documented read-only endpoints. Maximum eight calls, no retries, one at a time.
const profile = parse(readFileSync('.env'));
if (profile.GHTK_BASE_URL !== 'https://services.giaohangtietkiem.vn' || !profile.GHTK_TOKEN) throw new Error('PRODUCTION_PROFILE_REQUIRED');
const catalog = JSON.parse(readFileSync(join(tmpdir(), 'vietgo-quotes-nationwide/catalog-production.json'), 'utf8')) as NationwideCatalog;
const sender = catalog.addresses.find(a => a.wardCode === 'ghn-v3:1003580')!.ghtk!;
const headers = { Token: profile.GHTK_TOKEN, ...(profile.GHTK_PARTNER_CODE ? { 'X-Client-Source': profile.GHTK_PARTNER_CODE } : {}) };
const results: unknown[] = [], accepted: unknown[] = [];
for (const code of ['vg-o-w-3695-90742', 'vg-o-w-1536-480116', 'vg-o-w-1484-1A0103', 'vg-o-w-1526-40103']) {
  const ward = catalog.nationwide.wards.find(w => w.code === code)!;
  const province = catalog.nationwide.provinces.find(p => p.code === ward.provinceCode)!;
  const district = catalog.nationwide.districts.find(d => d.code === ward.districtCode)!;
  const ghtk = { province: province.name, district: district.name, ward: ward.name };
  const request = async (endpoint: string, query: Record<string, string>) => {
    await setTimeout(500);
    try {
      const r = await fetch(profile.GHTK_BASE_URL + endpoint + '?' + new URLSearchParams(query), { headers, signal: AbortSignal.timeout(9500), redirect: 'error' });
      const b = await r.json() as { success?: boolean; data?: unknown[]; fee?: { delivery?: boolean; fee?: number } };
      return { status: r.status, success: b.success === true, delivery: b.fee?.delivery ?? null, fee: b.fee?.fee ?? null, level4Count: Array.isArray(b.data) ? b.data.length : null };
    } catch { return { status: null, success: false, delivery: null, fee: null, level4Count: null }; }
  };
  const level4 = await request('/services/address/getAddressLevel4', { province: province.name, district: district.name, ward_street: ward.name });
  const fee = await request('/services/shipment/fee', { pick_province: sender.province, pick_district: sender.district!, pick_ward: sender.ward!,
    pick_address: sender.streets![0], province: province.name, district: district.name, ward: ward.name, weight: '500', value: '200000', transport: 'road' });
  const verified = fee.status === 200 && fee.success && fee.delivery === true && Number.isSafeInteger(fee.fee) && fee.fee! >= 0;
  results.push({ wardCode: code, ...ghtk, level4, fee, verified });
  if (verified) accepted.push({ provinceCode: ward.provinceCode, wardCode: code, ghtk, checkedAt: new Date().toISOString(),
    evidence: 'Exact GHN official legacy hierarchy; documented GHTK fee delivery=true for Thu Duc sender to this legacy ward, 500g. Not a government crosswalk or guarantee for every street.' });
}
writeFileSync('src/modules/quotes/evidence/final-review-ghtk.json', JSON.stringify({ checkedAt: new Date().toISOString(), maximumRequests: 8, retries: 0,
  source: ['https://api.ghtk.vn/docs/submit-order/api-get-specific-addresses/', 'https://api.ghtk.vn/docs/submit-order/calculate-shipping-fee/'],
  results, newlyVerified: accepted.length, rawLevel4AddressesSaved: false, orderRequests: 0 }, null, 2));
if (accepted.length) writeFileSync('src/modules/quotes/catalog/ghtk-verified.json', JSON.stringify(accepted, null, 2));
console.log(JSON.stringify({ checked: results.length, newlyVerified: accepted.length, orderRequests: 0 }));

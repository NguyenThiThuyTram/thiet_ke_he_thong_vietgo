import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'dotenv';
import type { NationwideCatalog } from './catalog-model.js';

// One explicit public-street probe. No fuzzy matching, no API master-data invented.
const profile = parse(readFileSync('.env'));
if (profile.GHTK_BASE_URL !== 'https://services.giaohangtietkiem.vn' || !profile.GHTK_TOKEN) throw new Error('EXPLICIT_PRODUCTION_PROFILE_REQUIRED');
const catalog = JSON.parse(readFileSync(join(tmpdir(), 'vietgo-quotes-nationwide/catalog-production.json'), 'utf8')) as NationwideCatalog;
const provinces = catalog.nationwide.provinces.filter(p => p.model === 'new' && p.name === 'Đà Nẵng');
const wards = catalog.nationwide.wards.filter(w => w.provinceCode === provinces[0]?.code && w.name === 'Phường Hải Châu');
if (provinces.length !== 1 || wards.length !== 1) throw new Error('AMBIGUOUS_REGION');
const source = 'https://cttdt.danangportal.gov.vn/vi/web/dng/w/dau-tu-xay-dung-cong-vien-tai-khu-dat-so-2-tran-phu-phuong-hai-chau';
try {
  const query = new URLSearchParams({ pick_province: 'Đà Nẵng', pick_ward: 'Phường Hải Châu', pick_address: 'Đường Trần Phú',
    province: 'Đà Nẵng', ward: 'Phường Hải Châu', address: 'Đường Trần Phú', weight: '500', value: '200000', transport: 'road' });
  const response = await fetch(profile.GHTK_BASE_URL + '/services/shipment/fee?' + query, {
    headers: { Token: profile.GHTK_TOKEN, ...(profile.GHTK_PARTNER_CODE ? { 'X-Client-Source': profile.GHTK_PARTNER_CODE } : {}) },
    signal: AbortSignal.timeout(9500), redirect: 'error' });
  const body = await response.json() as { success?: boolean; fee?: { delivery?: boolean; fee?: number; ship_fee_only?: number; insurance_fee?: number } };
  const verified = response.ok && body.success === true && body.fee?.delivery === true && Number.isSafeInteger(body.fee.fee) && body.fee.fee! >= 0;
  const proof = { checkedAt: new Date().toISOString(), carrier: 'GHTK', environment: 'PRODUCTION_QUOTE_ONLY', httpStatus: response.status,
    delivery: body.fee?.delivery ?? null, total: typeof body.fee?.fee === 'number' ? body.fee.fee : null, verified,
    publicStreetSource: source, province: 'Đà Nẵng', ward: 'Phường Hải Châu', street: 'Đường Trần Phú', bookingRequests: 0,
    meaning: verified ? 'Fee accepted for this public-street payload only; not a nationwide master-data crosswalk' : 'Payload not accepted for delivery; any quoted fee is unusable and no mapping is published' };
  writeFileSync('src/modules/quotes/evidence/nationwide-ghtk-central.json', JSON.stringify(proof, null, 2));
  if (verified) writeFileSync('src/modules/quotes/catalog/ghtk-verified.json', JSON.stringify([{ provinceCode: wards[0].provinceCode, wardCode: wards[0].code,
    ghtk: { province: 'Đà Nẵng', ward: 'Phường Hải Châu', streets: ['Đường Trần Phú'] }, checkedAt: proof.checkedAt,
    evidence: `GHTK production fee.delivery=true for public Tran Phu intraward500g; ${source}` }], null, 2));
  console.log(JSON.stringify(proof));
} catch { console.log('GHTK_CENTRAL_NOT_VERIFIED_NO_MAPPING_PUBLISHED'); process.exitCode = 2; }

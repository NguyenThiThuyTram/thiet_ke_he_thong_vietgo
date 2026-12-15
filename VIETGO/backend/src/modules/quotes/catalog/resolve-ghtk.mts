import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { parse } from 'dotenv';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { resolveGhtkAddress } from '../../../integrations/carriers/ghtk/ghtk-address-resolver.js';
import { publishCatalog } from './catalog-store.js';
import type { NationwideCatalog } from './catalog-model.js';

// Explicit public locations. At most12 GETs, serial,500ms pacing, no retries/orders.
const profile = parse(readFileSync('.env'));
if (profile.GHTK_BASE_URL !== 'https://services.giaohangtietkiem.vn' || !profile.GHTK_TOKEN) throw new Error('PRODUCTION_PROFILE_REQUIRED');
const source = 'https://cdn.thuvienphapluat.vn/uploads/Hoidapphapluat/2025/NTKL/09082025/dia-chi-dong-nai.pdf';
const targets = [
  { province: 'Đồng Nai', ward: 'Phường Long Hưng', street: 'Đường Nguyễn Văn Tỏ', address: 'Đường Nguyễn Văn Tỏ, khu phố Thái Hòa', source },
  { province: 'Đồng Nai', ward: 'Phường Trấn Biên', street: 'Đường Võ Thị Sáu', address: '63 Võ Thị Sáu, khu phố 11', source },
  { province: 'Đồng Nai', ward: 'Phường Biên Hòa', street: 'Đường Nguyễn Tri Phương', address: '277 Nguyễn Tri Phương, khu phố 2', source },
  { province: 'Hồ Chí Minh', ward: 'Phường Thủ Đức', street: 'Đường Đặng Văn Bi', address: 'Đường Đặng Văn Bi', source: 'Existing reviewed public Thủ Đức street' },
  { province: 'Hà Nội', ward: 'Phường Ba Đình', street: 'Đường Phan Đình Phùng', address: 'Đường Phan Đình Phùng', source: 'https://datafiles.hanoi.gov.vn/gov-hni/6249/VanBan/2026/1/29/KH-47-2026.pdf' },
  { province: 'Đà Nẵng', ward: 'Phường Hải Châu', street: 'Đường Trần Phú', address: '2 Trần Phú', source: 'https://cttdt.danangportal.gov.vn/vi/web/dng/w/dau-tu-xay-dung-cong-vien-tai-khu-dat-so-2-tran-phu-phuong-hai-chau' },
];
const headers = { Token: profile.GHTK_TOKEN, 'Content-Type': 'application/json', ...(profile.GHTK_PARTNER_CODE ? { 'X-Client-Source': profile.GHTK_PARTNER_CODE } : {}) };
const call = async (endpoint: string, query: Record<string, string>) => {
  await setTimeout(500);
  try {
    const response = await fetch(profile.GHTK_BASE_URL + endpoint + '?' + new URLSearchParams(query), { headers, redirect: 'error', signal: AbortSignal.timeout(9500) });
    const body = await response.json() as Record<string, unknown>;
    return { status: response.status, body };
  } catch { return { status: null, body: {} as Record<string, unknown> }; }
};
const safeAdmin = (value: unknown) => {
  const v = value as { name?: unknown; id?: unknown; type?: unknown } | undefined;
  return v && typeof v.name === 'string' ? { name: v.name, id: typeof v.id === 'number' ? v.id : null, type: typeof v.type === 'number' ? v.type : null } : null;
};
const results = [];
if (process.argv.includes('--candidate-parser')) {
  const cases = [];
  for (const target of [
    { province: 'Hồ Chí Minh', ward: 'Phường Dĩ An', address: '455 Trần Hưng Đạo, khu phố Bình Minh 2', source: 'https://thuvienphapluat.vn/van-ban/Cong-nghe-thong-tin/Quyet-dinh-7421-QD-UBND-2026-ma-dinh-danh-dien-tu-don-vi-hanh-chinh-nha-nuoc-Ho-Chi-Minh-734937.aspx' },
    { province: 'Hồ Chí Minh', ward: 'Phường Sài Gòn', address: '86 Lê Thánh Tôn', source: 'https://hdnd.hochiminhcity.gov.vn/lien-he' },
  ]) {
    const result = await call('/open/api/v1/address/parse-address', { address: `${target.address}, ${target.ward}, ${target.province}` });
    const data = result.body.data as Record<string, unknown> | undefined;
    cases.push({ target, status: result.status, success: result.body.success === true, province: safeAdmin(data?.province), district: safeAdmin(data?.district), ward: safeAdmin(data?.ward), hamlet: safeAdmin(data?.hamlet) });
  }
  writeFileSync('src/modules/quotes/evidence/implementation-candidates.json', JSON.stringify({ checkedAt: new Date().toISOString(), cases, requests: 2, retries: 0, productionOrdersCreated: 0 }, null, 2));
  console.log('PUBLIC_CANDIDATE_PARSE_COMPLETE'); process.exit(0);
}
if (process.argv.includes('--publish-reviewed')) {
  // Offline publication after reviewing the public sources and both-direction fee probes.
  const path = join(tmpdir(), 'vietgo-quotes-nationwide/catalog-production.json');
  const catalog = JSON.parse(readFileSync(path, 'utf8')) as NationwideCatalog;
  if (catalog.nationwide.environment !== 'PRODUCTION') throw new Error('PRODUCTION_CATALOG_REQUIRED');
  const parsed = JSON.parse(readFileSync('src/modules/quotes/evidence/implementation-ghtk-resolver.json', 'utf8')) as {
    results: Array<{ target: typeof targets[number]; parse: { success: boolean; province: { name: string; type: number }; district: { name: string; type: number }; ward: { name: string; type: number }; hamlet: { name: string; type: number } } }> };
  const directional = JSON.parse(readFileSync('src/modules/quotes/evidence/implementation-ghtk-directional.json', 'utf8')) as {
    checkedAt: string; cases: Array<{ ward: string; direction: string; status: number; success: boolean; delivery: boolean; fee: number }> };
  if (Date.now() - Date.parse(directional.checkedAt) > 86_400_000) throw new Error('STALE_FEE_VERIFICATION');
  const normalizedFees = JSON.parse(readFileSync('src/modules/quotes/evidence/implementation-ghtk-normalized-fees.json', 'utf8')) as {
    results: Array<{ target: typeof targets[number]; mapping: { province: string; ward: string; district: string } }> };
  const entries = [];
  for (const ward of catalog.nationwide.wards.filter(w => w.districtCode)) {
    const address = catalog.addresses.find(a => a.provinceCode === ward.provinceCode && a.wardCode === ward.code);
    if (address) address.districtName = catalog.nationwide.districts.find(d => d.code === ward.districtCode)!.name;
  }
  for (const entry of parsed.results.filter(e => ['Phường Long Hưng', 'Phường Biên Hòa', 'Phường Hải Châu'].includes(e.target.ward))) {
    const resolution = resolveGhtkAddress({ province: entry.target.province, ward: entry.target.ward, model: 'new' }, { success: entry.parse.success,
      data: { province: entry.parse.province, district: entry.parse.district, ward: entry.parse.ward, hamlet: entry.parse.hamlet } });
    if (resolution.status !== 'RESOLVED') throw new Error('REVIEWED_ADDRESS_NOT_RESOLVED');
    const accepted = directional.cases.filter(c => c.ward === entry.target.ward && c.status === 200 && c.success === true && c.delivery === true && Number.isSafeInteger(c.fee) && c.fee >= 0);
    const normalizedFee = normalizedFees.results.find(c => c.target.ward === entry.target.ward && c.target.province === entry.target.province);
    if (!accepted.length || !normalizedFee || normalizedFee.target.address !== entry.target.address
      || normalizedFee.mapping.province !== resolution.mapping.province || normalizedFee.mapping.ward !== resolution.mapping.ward
      || normalizedFee.mapping.district !== resolution.mapping.district || !entry.target.source.startsWith('https://')) throw new Error('NO_MATCHING_VERIFIED_FEE_AND_PUBLIC_PROVENANCE');
    const provinces = catalog.nationwide.provinces.filter(p => p.model === 'new' && p.name === entry.target.province);
    const wards = catalog.nationwide.wards.filter(w => w.provinceCode === provinces[0]?.code && w.name === entry.target.ward);
    if (provinces.length !== 1 || wards.length !== 1) throw new Error('AMBIGUOUS_INTERNAL_ADDRESS');
    const ghtk = { ...resolution.mapping, streets: [entry.target.street] };
    const evidence = `${resolution.source}; public street: ${entry.target.source}; parse province/ward agreement and recognized level4; delivery=true only for ${accepted.map(c => c.direction).join(', ')} at ${directional.checkedAt}; other directions may be NO_SERVICE; no physical house verification`;
    wards[0].ghtk = ghtk;
    const address = catalog.addresses.find(a => a.provinceCode === wards[0].provinceCode && a.wardCode === wards[0].code)!;
    address.ghtk = ghtk; address.evidence += '; ' + evidence;
    entries.push({ provinceCode: address.provinceCode, wardCode: address.wardCode, ghtk, evidence, checkedAt: resolution.checkedAt });
  }
  catalog.nationwide.generatedAt = new Date().toISOString();
  publishCatalog(path, resolve('../frontend/src/features/quotes/catalog.snapshot.json'), catalog);
  writeFileSync('src/modules/quotes/catalog/ghtk-verified.json', JSON.stringify(entries, null, 2));
  console.log(JSON.stringify({ newReviewedMappings: entries.length, total: catalog.nationwide.wards.filter(w => w.ghtk).length, networkRequests: 0 })); process.exit(0);
}
if (process.argv.includes('--directional')) {
  const previous = JSON.parse(readFileSync('src/modules/quotes/evidence/implementation-ghtk-normalized-fees.json', 'utf8')) as {
    results: Array<{ target: typeof targets[number]; mapping: { province: string; district: string; ward: string; streets: string[] } }> };
  const cases = [];
  const thuDuc = { province: 'TP Hồ Chí Minh', district: 'Thủ Đức', ward: 'Phường Thủ Đức', street: 'Đường Võ Văn Ngân', address: 'Đường Võ Văn Ngân' };
  for (const entry of previous.results.filter(e => ['Phường Long Hưng', 'Phường Trấn Biên', 'Phường Biên Hòa', 'Phường Hải Châu'].includes(e.target.ward))) {
    const other = { ...entry.mapping, street: entry.target.street, address: entry.target.address };
    for (const reverse of [false, true]) {
      const sender = reverse ? thuDuc : other, receiver = reverse ? other : thuDuc;
      const r = await call('/services/shipment/fee', { pick_province: sender.province, pick_district: sender.district, pick_ward: sender.ward,
        pick_street: sender.street, pick_address: sender.address, province: receiver.province, district: receiver.district,
        ward: receiver.ward, street: receiver.street, address: receiver.address, weight: '500', value: '200000', transport: 'road' });
      const f = r.body.fee as Record<string, unknown> | undefined;
      cases.push({ ward: entry.target.ward, direction: reverse ? 'Thu Duc to target' : 'target to Thu Duc', status: r.status,
        success: r.body.success === true, delivery: f?.delivery ?? null, fee: f?.fee ?? null, shipFee: f?.ship_fee_only ?? null });
    }
  }
  writeFileSync('src/modules/quotes/evidence/implementation-ghtk-directional.json', JSON.stringify({ checkedAt: new Date().toISOString(), requests: cases.length,
    cases, retries: 0, productionOrdersCreated: 0 }, null, 2));
  console.log('GHTK_DIRECTIONAL_PUBLIC_ADDRESS_PROBES_COMPLETE'); process.exit(0);
}
if (process.argv.includes('--resolved-fees') || process.argv.includes('--normalized-fees')) {
  const normalized = process.argv.includes('--normalized-fees');
  const previous = JSON.parse(readFileSync('src/modules/quotes/evidence/implementation-ghtk-resolver.json', 'utf8')) as { results: Array<{ target: typeof targets[number]; parse: { success: boolean; province: { name: string }; ward: { name: string }; district: { name: string } } }> };
  const resolved = [];
  for (const entry of previous.results) {
    if (!entry.parse.success || !entry.parse.province || !entry.parse.ward || !entry.parse.district) continue;
    const districtName = normalized ? entry.parse.district.name.replace(/^(Phường|Xã)\s+/u, '') : entry.parse.district.name;
    const fee = await call('/services/shipment/fee', { pick_province: 'TP Hồ Chí Minh', pick_district: 'Thủ Đức', pick_ward: 'Phường Thủ Đức',
      pick_street: 'Đường Võ Văn Ngân', pick_address: 'Đường Võ Văn Ngân', province: entry.parse.province.name, district: districtName,
      ward: entry.parse.ward.name, street: entry.target.street, address: entry.target.address, weight: '500', value: '200000', transport: 'road' });
    const f = fee.body.fee as Record<string, unknown> | undefined;
    resolved.push({ target: entry.target, mapping: { province: entry.parse.province.name, district: districtName, ward: entry.parse.ward.name, streets: [entry.target.street] },
      fee: { status: fee.status, success: fee.body.success === true, delivery: f?.delivery ?? null, fee: f?.fee ?? null, shipFee: f?.ship_fee_only ?? null } });
  }
  const invalid = await call('/open/api/v1/address/parse-address', { address: 'Đường Đặng Văn Bi, Phường Long Hưng, Đồng Nai' });
  const invalidData = invalid.body.data as Record<string, unknown> | undefined;
  writeFileSync(`src/modules/quotes/evidence/implementation-ghtk-${normalized ? 'normalized' : 'resolved'}-fees.json`, JSON.stringify({ checkedAt: new Date().toISOString(), requests: resolved.length + 1,
    results: resolved, invalidControl: { input: 'Đường Đặng Văn Bi, Phường Long Hưng, Đồng Nai', status: invalid.status, success: invalid.body.success === true,
      province: safeAdmin(invalidData?.province), district: safeAdmin(invalidData?.district), ward: safeAdmin(invalidData?.ward), hamlet: safeAdmin(invalidData?.hamlet) }, productionOrdersCreated: 0 }, null, 2));
  console.log('GHTK_RESOLVER_NAMES_FULL_ADDRESS_FEE_PHASE_COMPLETE');
  process.exit(0);
}
for (const target of targets) {
  const parsed = await call('/open/api/v1/address/parse-address', { address: `${target.address}, ${target.ward}, ${target.province}` });
  const data = parsed.body.data as Record<string, unknown> | undefined;
  const province = safeAdmin(data?.province), district = safeAdmin(data?.district), ward = safeAdmin(data?.ward), hamlet = safeAdmin(data?.hamlet);
  const fee = await call('/services/shipment/fee', { pick_province: 'TP Hồ Chí Minh', pick_district: 'Thủ Đức', pick_ward: 'Phường Thủ Đức',
    pick_street: 'Đường Võ Văn Ngân', pick_address: 'Đường Võ Văn Ngân', province: target.province, ward: target.ward,
    street: target.street, address: target.address, weight: '500', value: '200000', transport: 'road' });
  const f = fee.body.fee as Record<string, unknown> | undefined;
  results.push({ target, parse: { status: parsed.status, success: parsed.body.success === true, province, district, ward, hamlet,
    responseKeys: Object.keys(parsed.body) }, fee: { status: fee.status, success: fee.body.success === true,
    delivery: typeof f?.delivery === 'boolean' ? f.delivery : null, fee: typeof f?.fee === 'number' ? f.fee : null,
    shipFee: typeof f?.ship_fee_only === 'number' ? f.ship_fee_only : null } });
}
writeFileSync('src/modules/quotes/evidence/implementation-ghtk-resolver.json', JSON.stringify({ checkedAt: new Date().toISOString(),
  officialResolver: 'https://pro-docs.ghtk.vn/4_api_services/#49-api-get-parse-address', requests: 12, retries: 0,
  partnerCodeConfigured: !!profile.GHTK_PARTNER_CODE, source: 'public locations only; no personal addresses', results,
  mappingsAutomaticallyPublished: 0, productionOrdersCreated: 0 }, null, 2));
console.log('GHTK_DOCUMENTED_RESOLVER_AND_FULL_ADDRESS_PROBES_COMPLETE');

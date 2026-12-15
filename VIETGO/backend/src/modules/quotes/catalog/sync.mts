import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { parse } from 'dotenv';
import { compileCatalog, validateSnapshot, type NationwideSnapshot } from './catalog-model.js';
import { validateCatalog } from '../../../integrations/carriers/quote-catalog.js';
import { publishCatalog } from './catalog-store.js';

// Official master-data only; no shipment, account addresses or arbitrary URLs.
const profile = parse(readFileSync(process.argv[2] ?? '.env'));
const base = profile.GHN_BASE_URL;
if (base !== 'https://online-gateway.ghn.vn' || !profile.GHN_TOKEN || profile.GHN_SHOP_ID !== '6834640') throw new Error('EXPLICIT_PRODUCTION_MASTER_DATA_PROFILE_REQUIRED');
const directory = join(tmpdir(), 'vietgo-quotes-nationwide'); mkdirSync(directory, { recursive: true });
const cache = join(directory, 'master-cache'); mkdirSync(cache, { recursive: true });
let requests = 0, cacheHits = 0;
let oldestSourceAt = Infinity;
let lastPath = '', lastStatus = 0, lastBusinessCode: unknown;
const unavailable = new Set<string>();
async function read(path: string, allowNull = false): Promise<Record<string, unknown>[]> {
  lastPath = path;
  const file = join(cache, createHash('sha256').update(base + path).digest('hex') + '.json');
  if (existsSync(file)) { const cached = JSON.parse(readFileSync(file, 'utf8')); if (Date.now() - cached.at < (cached.unavailable ? 1_800_000 : 86_400_000) && Array.isArray(cached.data)) { cacheHits++; oldestSourceAt = Math.min(oldestSourceAt, cached.at); if (cached.unavailable) unavailable.add(path); return cached.data; } }
  for (let attempt = 0; attempt < 3; attempt++) {
    await setTimeout(attempt ? 500 * 2 ** attempt : 200);
    try {
      const r = await fetch(base + path, { headers: { Token: profile.GHN_TOKEN, ShopId: profile.GHN_SHOP_ID }, signal: AbortSignal.timeout(9000), redirect: 'error' }); requests++;
      lastStatus = r.status;
      if (!r.ok) { if ((r.status === 429 || r.status >= 500) && attempt < 2) continue; throw new Error('MASTER_DATA_HTTP_REJECTED'); }
      const body = await r.json() as { code?: number; data?: unknown };
      oldestSourceAt = Math.min(oldestSourceAt, Date.now());
      lastBusinessCode = body.code;
      if (allowNull && body.code === 200 && body.data === null) {
        unavailable.add(path); writeFileSync(file + '.tmp', JSON.stringify({ at: Date.now(), data: [], unavailable: true })); renameSync(file + '.tmp', file); return [];
      }
      if (body.code !== 200 || !Array.isArray(body.data)) throw new Error('MASTER_DATA_INVALID_RESPONSE');
      writeFileSync(file + '.tmp', JSON.stringify({ at: Date.now(), data: body.data })); renameSync(file + '.tmp', file);
      return body.data as Record<string, unknown>[];
    } catch (error) { if (attempt === 2 || error instanceof Error && /REJECTED|INVALID_RESPONSE/.test(error.message)) throw new Error('MASTER_DATA_SYNC_FAILED'); }
  }
  throw new Error('MASTER_DATA_SYNC_FAILED');
}
const snapshot: NationwideSnapshot = { version: 2, environment: 'PRODUCTION', generatedAt: new Date().toISOString(),
  source: 'https://developer.ghn.vn/en/docs/master-data/get-province-new', sourceModel: 'GHN official carrier catalogue; new and legacy; VietGo IDs are not government administrative codes',
  provinces: [], districts: [], wards: [] };
try {
  const provinces = await read('/shiip/public-api/v3/master-data/province/all?offset=0&limit=200');
  for (const p of provinces.filter(p => p.status === 1)) {
    const code = `vg-n-p-${p._id}`;
    snapshot.provinces.push({ code, name: String(p.name), model: 'new', carrierId: Number(p._id) });
    for (let offset = 0; ; offset += 200) {
      const wards = await read(`/shiip/public-api/v3/master-data/ward/all-by-province-id?province_id=${p._id}&offset=${offset}&limit=200`);
      for (const w of wards.filter(w => w.status === 1)) {
        if (w.parent_id !== p._id) throw new Error('WRONG_PARENT');
        snapshot.wards.push({ code: `vg-n-w-${w._id}`, provinceCode: code, name: String(w.name), ghn: { wardId: Number(w._id) } });
      }
      if (wards.length < 200) break;
      if (offset > 20000) throw new Error('PAGINATION_LIMIT');
    }
  }
  console.log(JSON.stringify({ stage: 'NEW_MASTER_DATA', provinces: snapshot.provinces.length, wards: snapshot.wards.length, requests }));
  const oldProvinces = await read('/shiip/public-api/master-data/province');
  for (const p of oldProvinces) {
    const provinceCode = `vg-o-p-${p.ProvinceID}`;
    snapshot.provinces.push({ code: provinceCode, name: String(p.ProvinceName), model: 'legacy', carrierId: Number(p.ProvinceID) });
    const districts = await read(`/shiip/public-api/master-data/district?province_id=${p.ProvinceID}`);
    for (const d of districts) {
      const districtCode = `vg-o-d-${d.DistrictID}`;
      snapshot.districts.push({ code: districtCode, provinceCode, name: String(d.DistrictName), carrierId: Number(d.DistrictID) });
      const path = `/shiip/public-api/master-data/ward?district_id=${d.DistrictID}`;
      const wards = await read(path, true);
      if (unavailable.has(path)) { snapshot.districts.at(-1)!.unavailable = true; (snapshot.unresolvedLegacyDistricts ??= []).push(districtCode); }
      for (const w of wards) snapshot.wards.push({ code: `vg-o-w-${d.DistrictID}-${w.WardCode}`, provinceCode, districtCode, name: String(w.WardName), supportType: typeof w.SupportType === 'number' ? w.SupportType : undefined,
        ghn: { districtId: Number(d.DistrictID), wardCode: String(w.WardCode) } });
    }
    console.log(JSON.stringify({ stage: 'LEGACY_MASTER_DATA', provincesDone: snapshot.provinces.filter(p => p.model === 'legacy').length, districts: snapshot.districts.length, wards: snapshot.wards.length }));
  }
  validateSnapshot(snapshot);
  if (provinces.length < 34 || snapshot.wards.filter(w => !w.districtCode).length < 3000 || oldProvinces.length < 63 || snapshot.districts.length < 600) throw new Error('INCOMPLETE_NATIONWIDE_SNAPSHOT');
  snapshot.sourceFetchedAt = new Date(oldestSourceAt).toISOString();
  const previous = validateCatalog(JSON.parse(readFileSync('src/modules/quotes/catalog/verified-production-overlay.json', 'utf8')));
  const overlayPath = 'src/modules/quotes/catalog/ghtk-verified.json';
  if (existsSync(overlayPath)) {
    const overlay = JSON.parse(readFileSync(overlayPath, 'utf8')) as Array<{ provinceCode: string; wardCode: string; ghtk: NonNullable<(typeof snapshot.wards)[number]['ghtk']>; evidence: string; checkedAt: string }>;
    for (const entry of overlay) {
      const ward = snapshot.wards.find(w => w.code === entry.wardCode && w.provinceCode === entry.provinceCode);
      if (!ward || !entry.evidence || !Number.isFinite(Date.parse(entry.checkedAt))) throw new Error('INVALID_VERIFIED_OVERLAY');
      ward.ghtk = entry.ghtk;
    }
  }
  const compiled = compileCatalog(snapshot, previous); validateCatalog(compiled);
  // Commit the backend snapshot atomically. The public view is derived from exactly the same immutable version.
  const target = join(directory, 'catalog-production.json');
  const publicTarget = resolve('../frontend/src/features/quotes/catalog.snapshot.json');
  publishCatalog(target, publicTarget, compiled);
  const proof = { checkedAt: snapshot.generatedAt, sourceFetchedAt: snapshot.sourceFetchedAt, environment: snapshot.environment, source: snapshot.source, requests, cacheHits,
    newProvinces: snapshot.provinces.filter(p => p.model === 'new').length, legacyProvinces: oldProvinces.length, districts: snapshot.districts.length,
    newWards: snapshot.wards.filter(w => !w.districtCode).length, legacyWards: snapshot.wards.filter(w => w.districtCode).length, legacyUnavailableWards: snapshot.wards.filter(w => w.supportType === 0).length,
    unresolvedLegacyDistricts: snapshot.unresolvedLegacyDistricts ?? [], ghnMapped: snapshot.wards.length, ghtkMapped: snapshot.wards.filter(w => w.ghtk).length, sandboxMapped: 0, nationwideDeliveryTested: false, privateWarehouseExposed: false };
  writeFileSync('src/modules/quotes/evidence/nationwide-catalog.json', JSON.stringify(proof, null, 2)); console.log(JSON.stringify(proof));
} catch { console.error(JSON.stringify({ status: 'SYNC_FAILED_LAST_KNOWN_GOOD_RETAINED', requests, cacheHits, lastPath, httpStatus: lastStatus,
  businessCode: typeof lastBusinessCode === 'number' ? lastBusinessCode : undefined })); process.exitCode = 2; }

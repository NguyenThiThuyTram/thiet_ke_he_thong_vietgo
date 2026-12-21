import { publishCatalog } from './catalog-store.ts';
import { CarrierQuoteCatalog, catalogIndex } from '../../../integrations/carriers/quote-catalog.ts';
import { parse } from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const started = performance.now();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '../../../..');
const repoRoot = path.resolve(backendRoot, '..');
const envPath = path.join(repoRoot, '.env.local');

if (!fs.existsSync(envPath)) {
  throw new Error(`Missing ${envPath}. Copy .env.example to .env.local and fill in tokens first.`);
}

const env = parse(fs.readFileSync(envPath));
if (env.GHTK_BASE_URL?.replace(/\/+$/, '') !== 'https://services.giaohangtietkiem.vn') {
  throw new Error('Expected GHTK Production for this hybrid profile');
}
let requests = 0;
const base = (env.GHN_BASE_URL || '').replace(/\/+$/, '');
if (base !== 'https://dev-online-gateway.ghn.vn' || !env.GHN_TOKEN || env.GHN_SHOP_ID !== '246323') {
  throw new Error('GHN_BASE_URL must be https://dev-online-gateway.ghn.vn with valid GHN_TOKEN and GHN_SHOP_ID in .env.local');
}

const headers = { Token: env.GHN_TOKEN, ShopId: env.GHN_SHOP_ID, 'Content-Type': 'application/json' };

async function fetchJson(url, opts = {}, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      if (++requests > 1100) throw new Error('SYNC_BUDGET');
      const res = await fetch(url, { ...opts, redirect: 'error', signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const result = await res.json();
      if (result.code !== 200 || !(Array.isArray(result.data) || (result.data === null && (url.includes('ward?district_id=') || url.endsWith('/district'))))) {
        throw new Error('Invalid GHN master data at ' + new URL(url).pathname + ', code ' + Number(result.code));
      }
      return result;
    } catch (err) {
      if (attempt === retries || /HTTP 4/.test(err.message)) throw err;
      await new Promise(r => setTimeout(r, 300 * attempt));
    }
  }
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

const emptyDistricts = [];
const beAddresses = [];
const seenBeKeys = new Set();
const nowIso = new Date().toISOString();

console.log('Fetching GHN Sandbox v3 (new 34 provinces)...');
const newProvRes = await fetchJson(`${base}/shiip/public-api/v3/master-data/province/all?offset=0&limit=200`, { headers });
const newProvs = (newProvRes.data || []).filter(p => p.status === 1 && p._id && p.name);

const newProvWards = await mapLimit(newProvs, 4, async (p) => {
  const allWards = [];
  for (let offset = 0; ; offset += 200) {
    const wRes = await fetchJson(`${base}/shiip/public-api/v3/master-data/ward/all-by-province-id?province_id=${p._id}&offset=${offset}&limit=200`, { headers });
    const batch = (wRes.data || []).filter(w => w.status === 1 && w._id && w.name);
    allWards.push(...batch);
    if (wRes.data.length < 200) break;
    if (offset > 20000) throw new Error('Unexpected pagination');
  }
  return { province: p, wards: allWards };
});

const ghtkStatic = new Map([
  ['Hồ Chí Minh|Phường Thủ Đức', { province: 'TP Hồ Chí Minh', ward: 'Phường Thủ Đức', district: 'Thủ Đức', streets: ['Đường Võ Văn Ngân', 'Đường Đặng Văn Bi'] }],
  ['Hà Nội|Phường Ba Đình', { province: 'Hà Nội', ward: 'Phường Ba Đình', district: 'Ba Đình' }],
  ['Đồng Nai|Phường Trấn Biên', { province: 'Đồng Nai', ward: 'Phường Trấn Biên', district: 'Biên Hòa' }]
]);

for (const { province, wards } of newProvWards) {
  const pCode = `sb-n-p-${province._id}`;
  const pName = String(province.name).trim();
  for (const w of wards) {
    const wCode = `sb-n-w-${w._id}`;
    const wName = String(w.name).trim();
    const key = `${pCode}\0${wCode}`;
    if (seenBeKeys.has(key)) throw new Error('Duplicate GHN ward code');
    seenBeKeys.add(key);
    const ghtk = ghtkStatic.get(`${pName}|${wName}`);
    beAddresses.push({
      provinceCode: pCode,
      wardCode: wCode,
      provinceName: pName,
      wardName: wName,
      evidence: `GHN Sandbox v3 master-data sync ${nowIso}`,
      ghn: { wardId: Number(w._id) },
      ...(ghtk ? { ghtk } : {})
    });
  }
}

console.log('Fetching GHN Sandbox legacy (63 provinces)...');
const oldProvRes = await fetchJson(`${base}/shiip/public-api/master-data/province`, { headers });
const oldProvs = (oldProvRes.data || []).filter(p => p.ProvinceID && p.ProvinceName && !/test/i.test(p.ProvinceName));

const oldProvDistricts = await mapLimit(oldProvs, 4, async (p) => {
  const dRes = await fetchJson(`${base}/shiip/public-api/master-data/district`, {
    method: 'POST', headers, body: JSON.stringify({ province_id: p.ProvinceID })
  });
  return { province: p, districts: (dRes.data || []).filter(d => d.DistrictID && d.DistrictName) };
});

const validOldProvs = oldProvDistricts.filter(x => x.districts.length > 0);
const allDistrictPairs = validOldProvs.flatMap(x => x.districts.map(d => ({ province: x.province, district: d })));
const districtWards = await mapLimit(allDistrictPairs, 4, async ({ province, district }) => {
  const wRes = await fetchJson(`${base}/shiip/public-api/master-data/ward?district_id=${district.DistrictID}`, { headers });
  return { province, district, wards: (wRes.data || []).filter(w => w.WardCode && w.WardName) };
});

for (const { province, district, wards } of districtWards) {
  const pCode = `sb-o-p-${province.ProvinceID}`;
  const dCode = `sb-o-d-${district.DistrictID}`;
  const pName = String(province.ProvinceName).trim();
  const dName = String(district.DistrictName).trim();
  if (!wards.length) emptyDistricts.push({ code: dCode, name: dName, provinceCode: pCode });
  for (const w of wards) {
    const wCode = `sb-o-w-${district.DistrictID}-${w.WardCode}`;
    const wName = String(w.WardName).trim();
    const key = `${pCode}\0${wCode}`;
    if (seenBeKeys.has(key)) throw new Error('Duplicate GHN ward code');
    seenBeKeys.add(key);
    const ghnUnavailable = w.SupportType === 0;
    beAddresses.push({
      ...(ghnUnavailable ? { ghnUnavailable } : {}),
      provinceCode: pCode,
      wardCode: wCode,
      provinceName: pName,
      districtName: dName,
      wardName: wName,
      evidence: `GHN Sandbox legacy master-data sync ${nowIso}`,
      ghn: { districtId: Number(district.DistrictID), wardCode: String(w.WardCode) }
    });
  }
}

const beCatalogPath = env.CARRIER_QUOTE_CATALOG_PATH
  ? path.resolve(repoRoot, env.CARRIER_QUOTE_CATALOG_PATH)
  : path.join(backendRoot, '.env.hybrid-catalog.json');

const beCatalog = {
  version: 1,
  ghtkEnvironment: 'PRODUCTION',
  emptyDistricts,
  addresses: beAddresses,
  services: [
    { carrier: 'GHN', serviceTypeId: 2, serviceCode: 'GHN-TYPE-2', serviceName: 'Hàng nhẹ', evidence: 'GHN Sandbox available-services service_type_id=2' },
    { carrier: 'GHTK', transport: 'road', serviceCode: 'GHTK-ROAD', serviceName: 'Đường bộ', evidence: 'GHTK fee transport=road' }
  ]
};


if (newProvs.length !== 34 || validOldProvs.length !== 63 || newProvWards.some(p => !p.wards.length)) {
  throw new Error('Incomplete province list, previous catalog preserved');
}
if (fs.existsSync(beCatalogPath)) {
  const previous = new CarrierQuoteCatalog({ carrierQuoteCatalogPath: beCatalogPath }).load();
  const current = catalogIndex(previous);
  if (current.environment !== 'SANDBOX' || current.ghtkEnvironment !== 'PRODUCTION' || previous.nationwide) {
    throw new Error('Refusing to overwrite a different catalog profile');
  }
  const incoming = catalogIndex(beCatalog);
  for (const [key, old] of current.mappings) {
    const next = incoming.mappings.get(key);
    if (!next) throw new Error('Missing previous address, manual review required');
    if (old.ghtk) {
      if (old.wardName !== next.wardName || old.provinceName !== next.provinceName) throw new Error('Review changed crosswalk');
      next.ghtk = old.ghtk;
    }
  }
  Object.assign(beCatalog, { services: previous.services, ghtkRegisteredPickups: previous.ghtkRegisteredPickups,
    ghtkInclusiveFeeEvidence: previous.ghtkInclusiveFeeEvidence });
}
const publishing = performance.now();
publishCatalog(beCatalogPath, beCatalog);
console.log({ requests, wards: beAddresses.length, emptyDistricts: emptyDistricts.length,
  totalMs: Math.round(performance.now() - started), publishMs: Math.round(performance.now() - publishing) });

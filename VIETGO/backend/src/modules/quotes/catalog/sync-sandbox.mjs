import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '../../../..');
const repoRoot = path.resolve(backendRoot, '..');
const envPath = path.join(repoRoot, '.env.local');

if (!fs.existsSync(envPath)) {
  throw new Error(`Missing ${envPath}. Copy .env.example to .env.local and fill in tokens first.`);
}

const env = Object.fromEntries(
  fs.readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .filter(l => /^[A-Za-z_][A-Za-z0-9_]*=/.test(l))
    .map(l => {
      const i = l.indexOf('=');
      return [l.slice(0, i), l.slice(i + 1).replace(/^['"]|['"]$/g, '')];
    })
);

const base = (env.GHN_BASE_URL || '').replace(/\/+$/, '');
if (base !== 'https://dev-online-gateway.ghn.vn' || !env.GHN_TOKEN || !env.GHN_SHOP_ID) {
  throw new Error('GHN_BASE_URL must be https://dev-online-gateway.ghn.vn with valid GHN_TOKEN and GHN_SHOP_ID in .env.local');
}

const headers = { Token: env.GHN_TOKEN, ShopId: env.GHN_SHOP_ID, 'Content-Type': 'application/json' };

async function fetchJson(url, opts = {}, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(10000) });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (attempt === retries) throw err;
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

const feProvinces = [];
const feDistricts = [];
const feWards = [];
const beAddresses = [];
const seenBeKeys = new Set();
const nowIso = new Date().toISOString();

console.log('Fetching GHN Sandbox v3 (new 34 provinces)...');
const newProvRes = await fetchJson(`${base}/shiip/public-api/v3/master-data/province/all?offset=0&limit=200`, { headers });
const newProvs = (newProvRes.data || []).filter(p => p.status === 1 && p._id && p.name);

const newProvWards = await mapLimit(newProvs, 10, async (p) => {
  const allWards = [];
  for (let offset = 0; ; offset += 200) {
    const wRes = await fetchJson(`${base}/shiip/public-api/v3/master-data/ward/all-by-province-id?province_id=${p._id}&offset=${offset}&limit=200`, { headers });
    const batch = (wRes.data || []).filter(w => w.status === 1 && w._id && w.name);
    allWards.push(...batch);
    if ((wRes.data || []).length < 200 || offset > 20000) break;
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
  feProvinces.push({ code: pCode, name: pName, model: 'new' });
  for (const w of wards) {
    const wCode = `sb-n-w-${w._id}`;
    const wName = String(w.name).trim();
    const key = `${pCode}\0${wCode}`;
    if (seenBeKeys.has(key)) continue;
    seenBeKeys.add(key);
    const ghtk = ghtkStatic.get(`${pName}|${wName}`);
    feWards.push({ code: wCode, name: wName, provinceCode: pCode, ghnVerified: true, ghtkVerified: !!ghtk });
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

const oldProvDistricts = await mapLimit(oldProvs, 10, async (p) => {
  const dRes = await fetchJson(`${base}/shiip/public-api/master-data/district`, {
    method: 'POST', headers, body: JSON.stringify({ province_id: p.ProvinceID })
  });
  return { province: p, districts: (dRes.data || []).filter(d => d.DistrictID && d.DistrictName) };
});

const validOldProvs = oldProvDistricts.filter(x => x.districts.length > 0);
const allDistrictPairs = validOldProvs.flatMap(x => x.districts.map(d => ({ province: x.province, district: d })));
const districtWards = await mapLimit(allDistrictPairs, 15, async ({ province, district }) => {
  const wRes = await fetchJson(`${base}/shiip/public-api/master-data/ward?district_id=${district.DistrictID}`, { headers });
  return { province, district, wards: (wRes.data || []).filter(w => w.WardCode && w.WardName) };
});

for (const { province } of validOldProvs) {
  feProvinces.push({ code: `sb-o-p-${province.ProvinceID}`, name: String(province.ProvinceName).trim(), model: 'legacy' });
}

for (const { province, district, wards } of districtWards) {
  const pCode = `sb-o-p-${province.ProvinceID}`;
  const dCode = `sb-o-d-${district.DistrictID}`;
  const pName = String(province.ProvinceName).trim();
  const dName = String(district.DistrictName).trim();
  feDistricts.push({ code: dCode, name: dName, provinceCode: pCode, ...(wards.length === 0 ? { unavailable: true } : {}) });
  for (const w of wards) {
    const wCode = `sb-o-w-${district.DistrictID}-${w.WardCode}`;
    const wName = String(w.WardName).trim();
    const key = `${pCode}\0${wCode}`;
    if (seenBeKeys.has(key)) continue;
    seenBeKeys.add(key);
    const ghnUnavailable = w.SupportType === 0;
    feWards.push({
      code: wCode,
      name: wName,
      provinceCode: pCode,
      districtCode: dCode,
      ghnVerified: !ghnUnavailable,
      ...(ghnUnavailable ? { ghnUnavailable: true } : {}),
      ghtkVerified: false
    });
    beAddresses.push({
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
  addresses: beAddresses,
  services: [
    { carrier: 'GHN', serviceTypeId: 2, serviceCode: 'GHN-TYPE-2', serviceName: 'Hàng nhẹ', evidence: 'GHN Sandbox available-services service_type_id=2' },
    { carrier: 'GHTK', transport: 'road', serviceCode: 'GHTK-ROAD', serviceName: 'Đường bộ', evidence: 'GHTK fee transport=road' }
  ]
};

const feCatalog = {
  version: 2,
  environment: 'SANDBOX',
  generatedAt: nowIso,
  source: base,
  sourceModel: 'GHN Sandbox master-data; new (34) and legacy (63)',
  provinces: feProvinces,
  districts: feDistricts,
  wards: feWards
};

fs.writeFileSync(beCatalogPath, JSON.stringify(beCatalog), 'utf8');
fs.writeFileSync(path.join(repoRoot, 'frontend/src/features/quotes/catalog.snapshot.json'), JSON.stringify(feCatalog), 'utf8');
console.log(`Sync complete! New provinces: ${newProvs.length}, Legacy provinces: ${validOldProvs.length}, Districts: ${feDistricts.length}, Total wards: ${feWards.length}`);

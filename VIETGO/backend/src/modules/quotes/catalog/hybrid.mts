import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { parse } from 'dotenv';
import { Client } from 'pg';
import { ghnAccountProfile } from '../next/sandbox-profile.mts';
import { compileCatalog, type NationwideSnapshot } from './catalog-model.js';
import { publishCatalog } from './catalog-store.js';

// Reproducible hybrid setup. No booking endpoints, no production GHN catalogue import.
const command = process.argv[2] ?? 'sync';
if (!['sync', 'prepare'].includes(command)) throw new Error('READ_ONLY_CARRIER_COMMAND_REQUIRED');
const production = parse(readFileSync('.env')), sandbox = parse(readFileSync('.env.sandbox.local'));
const account = ghnAccountProfile(sandbox, production);
if (production.GHTK_BASE_URL !== 'https://services.giaohangtietkiem.vn' || !production.GHTK_TOKEN) throw new Error('GHTK_PRODUCTION_PROFILE_REQUIRED');
const runtime = '.env.quotes-hybrid.local';
const target = 'src/modules/quotes/catalog/hybrid.snapshot.json', publicTarget = '../frontend/src/features/quotes/hybrid.snapshot.json';
const cache = join(tmpdir(), 'vietgo-quotes-hybrid-master-cache'); mkdirSync(cache, { recursive: true });
let requests = 0, cacheHits = 0, oldestSourceAt = Date.now();
const read = async (path: string, payload?: Record<string, unknown>) => {
  const key = createHash('sha256').update(account.base + path + JSON.stringify(payload ?? '')).digest('hex');
  const file = join(cache, key + '.json');
  if (existsSync(file)) { const entry = JSON.parse(readFileSync(file, 'utf8')); if (Date.now() - entry.at < 86_400_000) { oldestSourceAt = Math.min(oldestSourceAt, entry.at); cacheHits++; return entry.data as Record<string, unknown>[]; } }
  for (let attempt = 0; attempt < 3; attempt++) {
    await setTimeout(attempt ? 500 * 2 ** attempt : 200);
    try {
      requests++;
      const response = await fetch(account.base + path, { method: payload ? 'POST' : 'GET', headers: { Token: account.token, ShopId: account.shopId, 'Content-Type': 'application/json' },
        ...(payload ? { body: JSON.stringify(payload) } : {}), signal: AbortSignal.timeout(9000), redirect: 'error' });
      if (!response.ok) { if ([429,500,502,503,504].includes(response.status) && attempt < 2) continue; throw new Error('SANDBOX_MASTER_HTTP_REJECTED'); }
      const body = await response.json() as { code?: number; data?: unknown };
      if (body.code !== 200 || !Array.isArray(body.data)) throw new Error('SANDBOX_MASTER_INVALID_RESPONSE');
      writeFileSync(file + '.tmp', JSON.stringify({ at: Date.now(), data: body.data })); renameSync(file + '.tmp', file);
      return body.data as Record<string, unknown>[];
    } catch (error) { if (attempt === 2 || error instanceof Error && /REJECTED|INVALID_RESPONSE/.test(error.message)) throw new Error('SANDBOX_MASTER_SYNC_FAILED'); }
  }
  throw new Error('SANDBOX_MASTER_SYNC_FAILED');
};
try {
  if (command === 'sync') {
    const snapshot: NationwideSnapshot = { version: 2, environment: 'SANDBOX', carrierEnvironments: { GHN: 'SANDBOX', GHTK: 'PRODUCTION' },
      generatedAt: new Date().toISOString(), sourceFetchedAt: new Date().toISOString(), source: 'https://developer.ghn.vn/en/docs/master-data/get-province-new',
      sourceModel: 'Independent GHN Sandbox v3 master-data; sb namespace; GHTK Production name resolver. Legacy not synchronized in this profile.', provinces: [], districts: [], wards: [] };
    const provinces = await read('/shiip/public-api/v3/master-data/province/all?offset=0&limit=200');
    for (const province of provinces.filter(p => p.status === 1)) {
      const code = `sb-n-p-${province._id}`;
      snapshot.provinces.push({ code, name: String(province.name), model: 'new', carrierId: Number(province._id) });
      for (let offset = 0; offset <= 20000; offset += 200) {
        const wards = await read(`/shiip/public-api/v3/master-data/ward/all-by-province-id?province_id=${province._id}&offset=${offset}&limit=200`);
        for (const ward of wards.filter(w => w.status === 1)) {
          if (ward.parent_id !== province._id) throw new Error('SANDBOX_PARENT_MISMATCH');
          snapshot.wards.push({ code: `sb-n-w-${ward._id}`, provinceCode: code, name: String(ward.name), ghn: { wardId: Number(ward._id) } });
        }
        if (wards.length < 200) break;
        if (offset === 20000) throw new Error('SANDBOX_PAGINATION_LIMIT');
      }
    }
    if (snapshot.provinces.length !== 34 || snapshot.wards.length < 3000) throw new Error('SANDBOX_INCOMPLETE_NEW_CATALOG');
    const thuduc = snapshot.wards.filter(w => w.name === 'Phường Thủ Đức' && snapshot.provinces.find(p => p.code === w.provinceCode)?.name === 'Hồ Chí Minh');
    if (thuduc.length !== 1) throw new Error('SANDBOX_SERVICE_ROUTE_AMBIGUOUS');
    const wardId = (thuduc[0].ghn as { wardId: number }).wardId;
    const services = await read('/shiip/public-api/v2/shipping-order/available-services', { shop_id: Number(account.shopId), is_new_from_address: true, from_ward_id_v2: wardId, is_new_to_address: true, to_ward_id_v2: wardId });
    const light = services.find(s => s.service_type_id === 2);
    if (!light || !Number.isSafeInteger(light.service_id)) throw new Error('SANDBOX_LIGHT_SERVICE_MISSING');
    snapshot.sourceFetchedAt = new Date(oldestSourceAt).toISOString();
    const compiled = compileCatalog(snapshot, { version: 1, addresses: [], services: [
      { carrier: 'GHN', serviceCode: `GHN-SB-${light.service_id}`, serviceName: String(light.short_name), serviceTypeId: 2, evidence: `${account.base}; Shop246323; Sandbox available-services ID${light.service_id}; ${snapshot.generatedAt}` },
      { carrier: 'GHTK', serviceCode: 'GHTK-PROD-ROAD', serviceName: 'Đường bộ', transport: 'road', evidence: 'https://pro-docs.ghtk.vn/3-shipping_api/#32-calculate-shipping-fee-api; GHTK Production road, no fixed price' },
    ] });
    publishCatalog(target, publicTarget, compiled);
    console.log(JSON.stringify({ profile: 'GHN_SANDBOX_GHTK_PRODUCTION', provinces: snapshot.provinces.length, wards: snapshot.wards.length, service: light.service_id, requests, cacheHits, secretsPrinted: false }));
  } else {
    if (!existsSync(target) || !existsSync(publicTarget)) throw new Error('RUN_HYBRID_SYNC_FIRST');
    execFileSync('git', ['check-ignore', runtime], { stdio: 'pipe' });
    const dbUrl = new URL(production.DATABASE_URL);
    if (!['127.0.0.1','localhost'].includes(dbUrl.hostname)) throw new Error('LOCAL_DATABASE_REQUIRED');
    const admin = new Client({ connectionString: dbUrl.href }); await admin.connect();
    try { if (!(await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', ['vietgo_quotes_hybrid'])).rowCount) await admin.query('CREATE DATABASE vietgo_quotes_hybrid'); } finally { await admin.end(); }
    dbUrl.pathname = '/vietgo_quotes_hybrid';
    const previous = existsSync(runtime) ? parse(readFileSync(runtime)) : {};
    const values = { DATABASE_URL: dbUrl.href, JWT_SECRET: previous.JWT_SECRET || randomBytes(48).toString('hex'), JWT_ACCESS_TTL: '1h', GHN_BASE_URL: account.base, GHN_TOKEN: account.token,
      GHN_SHOP_ID: account.shopId, GHTK_BASE_URL: production.GHTK_BASE_URL, GHTK_TOKEN: production.GHTK_TOKEN, GHTK_PARTNER_CODE: production.GHTK_PARTNER_CODE ?? '',
      CARRIER_REQUEST_TIMEOUT_MS: '9500', CARRIER_QUOTE_CATALOG_PATH: resolve(target) };
    writeFileSync(runtime, Object.entries(values).map(([key,value]) => `${key}=${JSON.stringify(value)}`).join('\n') + '\n');
    execFileSync(process.execPath, ['node_modules/prisma/build/index.js','migrate','deploy'], { env: { ...process.env, DATABASE_URL: dbUrl.href }, stdio: 'pipe' });
    const db = new Client({ connectionString: dbUrl.href }); await db.connect();
    try {
      const catalog = JSON.parse(readFileSync(target, 'utf8'));
      for (const service of catalog.services) {
        const carrier = (await db.query('INSERT INTO carriers(carrier_code,carrier_name,is_active) VALUES($1,$1,true) ON CONFLICT(carrier_code) DO UPDATE SET is_active=true RETURNING carrier_id', [service.carrier])).rows[0].carrier_id;
        await db.query('INSERT INTO carrier_services(carrier_id,service_code,service_name,is_active) VALUES($1,$2,$3,true) ON CONFLICT(carrier_id,service_code) DO UPDATE SET service_name=EXCLUDED.service_name,is_active=true', [carrier,service.serviceCode,service.serviceName]);
      }
    } finally { await db.end(); }
    console.log('HYBRID_LOCAL_PROFILE_AND_DEDICATED_DATABASE_READY_NO_SECRETS_PRINTED');
  }
} catch { console.error(JSON.stringify({ status: 'HYBRID_SETUP_BLOCKED', command, requests, cacheHits, rawErrorOmitted: true, productionFallback: false })); process.exitCode = 2; }

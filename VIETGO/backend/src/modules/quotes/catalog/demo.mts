import 'reflect-metadata';
import { readFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { parse } from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { productionQuoteRequestAllowed } from '../next/acceptance-http-policy.mts';
import { validateSnapshot, type NationwideCatalog } from './catalog-model.js';

let activeApp: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
async function main() {
if (process.argv[2] !== '--quote-only') throw new Error('EXPLICIT_QUOTE_ONLY_REQUIRED');
const profile = parse(readFileSync('.env'));
if (profile.GHN_BASE_URL !== 'https://online-gateway.ghn.vn' || profile.GHTK_BASE_URL !== 'https://services.giaohangtietkiem.vn'
  || profile.GHN_SHOP_ID !== '6834640' || !profile.GHN_TOKEN || !profile.GHTK_TOKEN
  || !['127.0.0.1', 'localhost'].includes(new URL(profile.DATABASE_URL).hostname)) throw new Error('EXPLICIT_LOCAL_PRODUCTION_QUOTE_PROFILE_REQUIRED');
const directory = join(tmpdir(), 'vietgo-quotes-nationwide'); mkdirSync(directory, { recursive: true });
const path = join(directory, 'catalog-production.json');
const catalog = JSON.parse(readFileSync(path, 'utf8')) as NationwideCatalog; validateSnapshot(catalog.nationwide);
const published = JSON.parse(readFileSync('../frontend/src/features/quotes/catalog.snapshot.json', 'utf8'));
if (catalog.nationwide.environment !== 'PRODUCTION' || published.generatedAt !== catalog.nationwide.generatedAt) throw new Error('CATALOG_PROFILE_OR_VERSION_MISMATCH');
Object.assign(process.env, profile, { CARRIER_QUOTE_CATALOG_PATH: path, NODE_ENV: 'development' });
const { AppModule } = await import('../../../app.module.js');
const { CarrierHttpClient } = await import('../../../integrations/carriers/carrier-http.client.js');
console.log('STARTING_QUOTES_ONLY_APP');
const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
activeApp = app;
console.log('QUOTES_ONLY_APP_CREATED');
const { PrismaService } = await import('../../../database/prisma.service.js');
const services = await app.get(PrismaService).carrierServices.findMany({ where: { is_active: true, OR: [
  { service_code: 'GHN-TYPE-2', relation_carrier_id: { carrier_code: 'GHN', is_active: true } },
  { service_code: 'GHTK-ROAD', relation_carrier_id: { carrier_code: 'GHTK', is_active: true } },
] }, select: { service_code: true } });
if (services.length !== 2) { await app.close(); throw new Error('ACTIVE_SERVICE_CATALOG_REQUIRED_CONTACT_INTEGRATION_OWNER'); }
const context = new AsyncLocalStorage<string>();
app.use((req: { method: string; path: string }, res: { setHeader(name: string, value: string): void; status(n: number): { json(v: unknown): void } }, next: () => void) => {
  if (!productionQuoteRequestAllowed(req.method, req.path)) { res.status(403).json({ code: 'LOCAL_QUOTES_ONLY_NO_SHIPMENT_OPERATIONS' }); return; }
  const tag = randomUUID(); res.setHeader('X-Quotes-Demo-Trace', tag); context.run(tag, next);
});
const http = app.get(CarrierHttpClient), original = http.requestJson.bind(http);
http.requestJson = async <T,>(url: string, init: RequestInit = {}): Promise<T> => {
  const target = new URL(url), ghn = target.origin === 'https://online-gateway.ghn.vn';
  if (!(ghn && init.method === 'POST' && ['/shiip/public-api/v2/shipping-order/fee', '/shiip/public-api/v2/shipping-order/available-services', '/shiip/public-api/v2/shipping-order/leadtime'].includes(target.pathname)
    || target.origin === 'https://services.giaohangtietkiem.vn' && (init.method ?? 'GET') === 'GET'
      && ['/services/shipment/fee', '/open/api/v1/address/parse-address'].includes(target.pathname))) throw new Error('CARRIER_OPERATION_FORBIDDEN_IN_QUOTES_DEMO');
  const started = performance.now(); let outcome = 'ERROR';
  let result: T;
  try { result = await original<T>(url, init); outcome = 'OK'; }
  finally {
    appendFileSync(join(directory, 'timings.jsonl'), JSON.stringify({ tag: context.getStore(), carrier: ghn ? 'GHN' : 'GHTK', path: target.pathname,
      elapsedMs: Math.round(performance.now() - started), outcome, rawAddressSaved: false }) + '\n');
  }
  if (target.pathname === '/open/api/v1/address/parse-address') {
    const parsed = result as { success?: boolean; data?: { province?: { name?: unknown }; ward?: { name?: unknown }; hamlet?: { name?: unknown } } };
    appendFileSync(join(directory, 'resolver-responses.jsonl'), JSON.stringify({ at: new Date().toISOString(), tag: context.getStore(), carrier: 'GHTK',
      path: target.pathname, success: parsed.success === true, province: typeof parsed.data?.province?.name === 'string' ? parsed.data.province.name : null,
      ward: typeof parsed.data?.ward?.name === 'string' ? parsed.data.ward.name : null, recognizedDetail: typeof parsed.data?.hamlet?.name === 'string' && !!parsed.data.hamlet.name.trim(), rawAddressSaved: false }) + '\n');
  }
  if (target.pathname.endsWith('/fee')) {
    const body = result as { data?: { total?: unknown; service_fee?: unknown; insurance_fee?: unknown }; fee?: { fee?: unknown; ship_fee_only?: unknown; insurance_fee?: unknown; delivery?: unknown; extFees?: Array<{ amount?: unknown }> } };
    const scalar = (v: unknown) => typeof v === 'number' && Number.isFinite(v) || typeof v === 'boolean' ? v : null;
    appendFileSync(join(directory, 'carrier-responses.jsonl'), JSON.stringify({ at: new Date().toISOString(), tag: context.getStore(), carrier: ghn ? 'GHN' : 'GHTK',
      path: target.pathname, environment: 'PRODUCTION', total: scalar(ghn ? body.data?.total : body.fee?.fee),
      baseFee: scalar(ghn ? body.data?.service_fee : body.fee?.ship_fee_only), insurance: scalar(ghn ? body.data?.insurance_fee : body.fee?.insurance_fee), delivery: scalar(body.fee?.delivery),
      extraFees: !ghn && Array.isArray(body.fee?.extFees) ? body.fee.extFees.map(extra => scalar(extra.amount)) : null }) + '\n');
  }
  return result;
};
app.setGlobalPrefix('api/v1'); app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
app.enableCors({ origin: 'http://127.0.0.1:5187', exposedHeaders: ['X-Quotes-Demo-Trace'] });
await app.listen(3036, '127.0.0.1');
console.log(JSON.stringify({ status: 'PRODUCTION_QUOTES_ONLY_READY', api: 'http://127.0.0.1:3036/api/v1', catalogVersion: catalog.nationwide.generatedAt,
  carriers: ['GHN Production', 'GHTK Production'], auth: 'official Auth/JWT/USER', ttlMinutes: 120, shipmentOperationsAllowed: false, teamGlobalConfigModified: false }));
const close = () => { void app.close().then(() => process.exit(0)); };
process.once('SIGTERM', close); process.once('SIGINT', close); setTimeout(close, 7_200_000);
}
try { await main(); }
catch (error) {
  const allowed = ['EXPLICIT_QUOTE_ONLY_REQUIRED', 'EXPLICIT_LOCAL_PRODUCTION_QUOTE_PROFILE_REQUIRED', 'CATALOG_PROFILE_OR_VERSION_MISMATCH', 'ACTIVE_SERVICE_CATALOG_REQUIRED_CONTACT_INTEGRATION_OWNER'];
  const message = error instanceof Error && allowed.includes(error.message) ? error.message : 'QUOTES_DEMO_STARTUP_FAILED_CHECK_DATABASE_AND_PROFILE';
  console.error(JSON.stringify({ status: 'STARTUP_FAILED', code: message, rawErrorOmitted: true }));
  await activeApp?.close().catch(() => {}); process.exitCode = 1;
}

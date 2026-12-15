import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'dotenv';
import { Client } from 'pg';
import assert from 'node:assert/strict';

type Case = { name: string; quoteId: string; trace: string; input: { parcel: { weightGrams: number }; payer: string; codAmount: string }; attempts: { carrier: string; status: string; errorCode: string | null }[]; rates: { id: string; carrier: string; totalFee: string | null; serviceFee: string | null; shippingFee: string | null; surchargeFee: string | null }[] };
const hybrid = process.argv.includes('--hybrid');
const closeUc01 = process.argv.includes('--close-uc01');
const implementation = process.argv.includes('--implementation') || closeUc01 || hybrid;
const browser = closeUc01 || hybrid ? { cases: [] as Case[] } : JSON.parse(readFileSync(`../frontend/src/features/quotes/evidence/${implementation ? 'implementation' : 'nationwide'}/live-results.json`, 'utf8')) as { cases: Case[] };
const review = process.argv.includes('--final-review');
const uiFile = `../frontend/src/features/quotes/evidence/${hybrid ? 'hybrid' : closeUc01 ? 'uc01-close' : implementation ? 'implementation' : review ? 'final-review' : 'nationwide'}/ui-results.json`;
if (existsSync(uiFile)) {
  const ui = JSON.parse(readFileSync(uiFile, 'utf8')) as { cases: Case[] };
  browser.cases.push(...ui.cases.filter(c => !browser.cases.some(existing => existing.quoteId === c.quoteId)));
}
const directory = join(tmpdir(), hybrid ? 'vietgo-quotes-hybrid' : 'vietgo-quotes-nationwide');
const responses = readFileSync(join(directory, 'carrier-responses.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line)) as { tag: string; carrier: string; environment?: string; total: number | null; delivery: boolean | null; insurance: number | null; baseFee?: number | null; extraFees?: Array<number | null> | null }[];
const profile = parse(readFileSync(hybrid ? '.env.quotes-hybrid.local' : '.env')), target = new URL(profile.DATABASE_URL);
if (hybrid && target.pathname !== '/vietgo_quotes_hybrid') throw new Error('DEDICATED_HYBRID_DATABASE_REQUIRED');
if (!['localhost', '127.0.0.1'].includes(target.hostname)) throw new Error('LOCAL_DATABASE_REQUIRED');
const db = new Client({ connectionString: target.href }); await db.connect();
try {
  await db.query('BEGIN READ ONLY'); const cases = [];
  for (const c of browser.cases) {
    const rates = (await db.query(`SELECT r.rate_id::text AS id,c.carrier_code AS carrier,r.total_fee::text AS "totalFee",r.service_fee::text AS "serviceFee",r.shipping_fee::text AS "shippingFee",r.surcharge_fee::text AS "surchargeFee",
      (EXTRACT(EPOCH FROM(r.expires_at-r.quoted_at))<=900) AS "expiryWithin15Minutes" FROM rates r JOIN quote_attempts a USING(quote_attempt_id,carrier_id)
      JOIN carriers c USING(carrier_id) WHERE a.rate_request_id=$1 ORDER BY r.rate_id`, [c.quoteId])).rows;
    assert.equal(rates.length, c.rates.length);
    const trace = responses.filter(r => r.tag === c.trace);
    for (const rate of rates) {
      const api = c.rates.find(r => r.id === rate.id)!; assert.equal(rate.totalFee, api.totalFee); assert.equal(rate.expiryWithin15Minutes, true);
      assert.equal(rate.shippingFee, api.shippingFee); assert.equal(rate.surchargeFee, api.surchargeFee);
      const carrier = trace.find(r => r.carrier === rate.carrier)!; assert.ok(carrier); assert.equal(String(carrier.total), api.totalFee);
      if (hybrid) assert.equal(carrier.environment, rate.carrier === 'GHN' ? 'SANDBOX' : 'PRODUCTION');
      if (rate.carrier === 'GHTK') { assert.equal(carrier.delivery, true); assert.equal(carrier.insurance === null ? null : String(carrier.insurance), rate.serviceFee); }
      if (implementation && rate.carrier === 'GHTK' && Array.isArray(carrier.extraFees)) {
        const expected = carrier.extraFees.every(value => value !== null) ? carrier.extraFees.reduce<bigint>((sum, value) => sum + BigInt(value!), 0n).toString() : null;
        assert.equal(rate.surchargeFee, expected);
      }
    }
    const attempts = (await db.query(`SELECT c.carrier_code AS carrier,a.request_status AS status,a.error_code AS "errorCode",a.is_mock AS "isMock"
      FROM quote_attempts a JOIN carriers c USING(carrier_id) WHERE a.rate_request_id=$1 ORDER BY a.quote_attempt_id`, [c.quoteId])).rows;
    for (const a of attempts) {
      const expected = c.attempts.find(v => v.carrier === a.carrier)!; assert.equal(a.status, expected.status); assert.equal(a.errorCode, expected.errorCode); assert.equal(a.isMock, false);
      if (a.errorCode === 'CARRIER_MAPPING_MISSING' || a.errorCode === 'CARRIER_UNSUPPORTED_PARCEL') assert.equal(trace.some(r => r.carrier === a.carrier), false);
      if (a.carrier === 'GHTK' && a.status === 'NO_SERVICE') assert.equal(trace.find(r => r.carrier === 'GHTK')?.delivery, false);
    }
    const parcel = (await db.query('SELECT p.weight_grams,r.payer,r.cod_amount::text FROM rate_requests r JOIN parcels p USING(rate_request_id) WHERE rate_request_id=$1', [c.quoteId])).rows[0];
    assert.equal(parcel.weight_grams, c.input.parcel.weightGrams); assert.equal(parcel.payer, c.input.payer); assert.equal(parcel.cod_amount, c.input.codAmount);
    const shipments = (await db.query('SELECT count(*)::int AS n FROM shipments WHERE rate_id=ANY($1::bigint[])', [rates.map(r => r.id)])).rows[0].n; assert.equal(shipments, 0);
    cases.push({ name: c.name, quoteId: c.quoteId, rates, attempts, parcel, shipments });
  }
  const proof = { checkedAt: new Date().toISOString(), environment: hybrid ? 'GHN_SANDBOX_GHTK_PRODUCTION_HTTP_GET_UI_LOCAL_HYBRID_POSTGRESQL' : 'PRODUCTION_CARRIER_RESPONSES_HTTP_POST_GET_UI_LOCAL_POSTGRESQL', readOnly: true,
    cases, matched: cases.length, productionOrdersCreated: 0, sensitiveFieldsSelected: false };
  const prefix = hybrid ? 'hybrid' : closeUc01 ? 'uc01-close' : implementation ? 'implementation' : review ? 'final-review' : 'nationwide';
  writeFileSync(`src/modules/quotes/evidence/${prefix}-postgres.json`, JSON.stringify(proof, null, 2));
  writeFileSync(`src/modules/quotes/evidence/${prefix}-carrier-responses.json`, JSON.stringify(responses.filter(r => browser.cases.some(c => c.trace === r.tag)), null, 2));
  const resolverFile = join(directory, 'resolver-responses.jsonl');
  if (implementation && existsSync(resolverFile)) {
    const parsed = readFileSync(resolverFile, 'utf8').trim().split('\n').map(line => JSON.parse(line) as { tag: string });
    writeFileSync(`src/modules/quotes/evidence/${prefix}-runtime-resolutions.json`, JSON.stringify(parsed.filter(r => browser.cases.some(c => c.trace === r.tag)), null, 2));
  }
  console.log(JSON.stringify({ matchedCases: cases.length, carrierPostGetUiDatabaseMatch: true, productionOrdersCreated: 0 })); await db.query('ROLLBACK');
} finally { await db.end(); }

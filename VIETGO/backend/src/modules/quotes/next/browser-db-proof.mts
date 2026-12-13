import 'dotenv/config';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Client } from 'pg';
const acceptance = process.argv.includes('--acceptance');
const browser = JSON.parse(readFileSync(`../frontend/src/features/quotes/evidence/${acceptance ? 'ni-acceptance' : 'ni-production'}/browser-result.json`, 'utf8'));
const url = new URL(process.env.DATABASE_URL!);
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('LOCAL_DATABASE_REQUIRED');
const db = new Client({ connectionString: url.toString() });
await db.connect();
try {
  await db.query('BEGIN READ ONLY');
  const rates = (await db.query(`SELECT r.rate_id::text AS id, c.carrier_code AS carrier, r.total_fee::text AS "totalFee",
    a.request_status AS status, a.is_mock AS "isMock", r.expires_at::text AS "expiresAtUtcStored",
    EXTRACT(EPOCH FROM (r.expires_at-r.quoted_at)) <= 900 AS "within15Minutes"
    FROM rates r JOIN quote_attempts a USING(quote_attempt_id,carrier_id) JOIN carriers c USING(carrier_id)
    WHERE a.rate_request_id=$1 ORDER BY r.rate_id`, [browser.quoteId])).rows;
  assert.equal(rates.length, 2);
  for (const r of rates) {
    assert.equal(r.totalFee, browser.rates.find((b: { id: string }) => b.id === r.id)?.totalFee);
    assert.equal(r.isMock, false); assert.equal(r.status, 'SUCCESS'); assert.equal(r.within15Minutes, true);
    const storedExpiry = new Date(r.expiresAtUtcStored.replace(' ', 'T') + 'Z').toISOString();
    assert.equal(storedExpiry, browser.rates.find((b: { id: string }) => b.id === r.id)?.expiresAt);
  }
  const shipments = (await db.query('SELECT count(*)::int AS n FROM shipments WHERE rate_id=ANY($1::bigint[])', [rates.map(r => r.id)])).rows[0].n;
  const parcels = (await db.query('SELECT count(*)::int AS n FROM parcels WHERE rate_request_id=$1', [browser.quoteId])).rows[0].n;
  assert.equal(shipments, 0); assert.equal(parcels, 1);
  const proof = { checkedAt: new Date().toISOString(), environment: 'PRODUCTION_QUOTES_LOCAL_POSTGRESQL', readOnly: true,
    quoteId: browser.quoteId, rates, parcels, shipmentsForTheseRates: shipments, browserPostGetDatabaseMatch: true };
  writeFileSync(`src/modules/quotes/evidence/${acceptance ? 'acceptance-scope' : 'ni-production'}-postgres.json`, JSON.stringify(proof, null, 2));
  console.log(JSON.stringify(proof));
  await db.query('ROLLBACK');
} finally { await db.end(); }

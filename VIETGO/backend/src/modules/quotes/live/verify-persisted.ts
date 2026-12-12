import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { EnvService } from '../../../config/env.service.js';
import { PrismaService } from '../../../database/prisma.service.js';
import type { QuotesService } from '../quotes.service.js';

// Read-only verification of one browser-created quote. Never log the session bearer or input PII.
const browserProof = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { quoteId: string; rates: Array<{ id: string; totalFee: string }> };
const db = new PrismaService(new EnvService());
try {
  const sessionResponse = await fetch('http://127.0.0.1:3031/session', { headers: { Origin: 'http://127.0.0.1:5181' } });
  assert.equal(sessionResponse.status, 200);
  const session = await sessionResponse.json() as { token: string; expiresAt: string };
  const response = await fetch(`http://127.0.0.1:3022/api/v1/quotes/${encodeURIComponent(browserProof.quoteId)}`, { headers: { Authorization: `Bearer ${session.token}` } });
  assert.equal(response.status, 200);
  const quote = await response.json() as Awaited<ReturnType<QuotesService['get']>>;
  const claims = JSON.parse(Buffer.from(session.token.split('.')[1], 'base64url').toString('utf8')) as { sub: string };
  const row = await db.rateRequests.findUniqueOrThrow({ where: { rate_request_id: BigInt(quote.id) }, include: {
    parcels_rate_request_id: { include: { parcel_items_parcel_id: true } },
    quote_attempts_rate_request_id: { include: { relation_carrier_id: true, rates_quote_attempt_id_carrier_id: true } },
  } });
  assert.equal(row.user_id.toString(), claims.sub);
  const parcel = row.parcels_rate_request_id!;
  const attempts = row.quote_attempts_rate_request_id.map(a => ({ carrier: a.relation_carrier_id.carrier_code, status: a.request_status,
    isMock: a.is_mock, completed: !!a.completed_at, rates: a.rates_quote_attempt_id_carrier_id.map(r => {
      const api = quote.rates.find(t => t.id === r.rate_id.toString())!;
      assert.equal(api.totalFee, r.total_fee?.toString());
      assert.equal(browserProof.rates.find(t => t.id === api.id)?.totalFee, api.totalFee);
      assert.ok(r.expires_at && r.expires_at.getTime() - r.quoted_at.getTime() <= 900000);
      return { rateId: api.id, shippingFee: r.shipping_fee?.toString() ?? null, serviceFee: r.service_fee?.toString() ?? null,
        surchargeFee: r.surcharge_fee?.toString() ?? null, totalFee: api.totalFee, feeMatchesGetAndBrowser: true,
        selectable: api.isAvailable && api.totalFee !== null, expiresAt: api.expiresAt, expiryWithin15Minutes: true };
    }) }));
  const bookings = await db.shipments.count({ where: { rate_id: { in: quote.rates.map(r => BigInt(r.id)) } } });
  assert.equal(bookings, 0);
  const output = { checkedAt: new Date().toISOString(), quoteId: quote.id, getStatus: response.status, ownershipMatchesSession: true,
    parcel: { weightGrams: parcel.weight_grams, lengthCm: parcel.length_cm?.toString(), widthCm: parcel.width_cm?.toString(), heightCm: parcel.height_cm?.toString(),
      declaredValue: parcel.declared_value?.toString(), itemCount: parcel.parcel_items_parcel_id.length },
    payer: row.payer, codAmount: row.cod_amount.toString(), attempts, bookingsCreated: bookings, sessionExpiresAt: session.expiresAt };
  writeFileSync(process.argv[3], JSON.stringify(output, null, 2)); console.log(JSON.stringify(output));
} finally { await db.$disconnect(); }

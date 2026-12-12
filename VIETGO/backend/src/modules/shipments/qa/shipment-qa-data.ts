import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { CarrierTransportError } from '../../../integrations/carriers/carrier-http.client.js';
import { rateInclude, shipmentRate } from '../infrastructure/shipment-data.js';
import { createOccurrence, createQuote, createRate, legacyShipment, seedShipmentTests, shipmentTestAddress, shipmentTestDraft } from '../tests/shipment-fixtures.js';
import { carrierResult, otherId, ownerId, type startShipmentTestApp } from '../tests/shipment-test-app.js';

type TestApp = Awaited<ReturnType<typeof startShipmentTestApp>>;
const scenarios = ['success', 'rejected', 'timeout', 'active', 'interrupted', 'expired', 'browser-timeout', 'repeatbox'] as const;
type Scenario = typeof scenarios[number];
type Actor = 'owner' | 'other';

export async function prepareShipmentQa(api: TestApp) {
  const db = api.db;
  await seedShipmentTests(db);
  await legacyShipment(db);
  const quote = await createQuote(db);
  for (let index = 1; index <= 24; index += 1) {
    const carrier = index % 2 ? 'GHN' : 'GHTK';
    const rate = await createRate(db, { quoteId: quote.rate_request_id, carrier });
    const id = BigInt(-1000 - index);
    const tracking = `${carrier}-QA-${index}`;
    await db.shipments.create({ data: {
      ...shipmentTestAddress, shipment_id: id, user_id: ownerId, rate_id: rate.rate_id, carrier_id: rate.carrier_id,
      booking_key: randomUUID(), vietgo_tracking_code: `VG-QA-${index}`, carrier_tracking_code: tracking,
      booking_status: 'SUCCESS', shipment_status: index % 3 === 0 ? 'DELIVERED' : 'WAITING_PICKUP',
      payer: 'RECEIVER', cod_amount: 180_000n, cod_data_status: 'PENDING', parcel_snapshot: shipmentTestDraft.parcel,
      booking_attempts_shipment_id: { create: { attempt_no: 1, attempt_status: 'SUCCESS', carrier_reference: tracking } },
    } });
  }

  const ship = api.controls.onCreate;
  const scenarioByRate = new Map<string, Scenario>();
  const releaseActive = new Map<string, () => void>();
  api.controls.onCreate = async (input, carrier) => {
    const scenario = scenarioByRate.get(input.rateId);
    switch (scenario) {
      case 'rejected':
        return carrierResult('FAILED', { errorCode: 'QA_CARRIER_REJECTED' });
      case 'timeout':
        throw new CarrierTransportError('TIMEOUT');
      case 'interrupted':
        return carrierResult('PENDING', { carrierReference: `${carrier}-QA-PENDING-${input.rateId}` });
      case 'browser-timeout':
        await sleep(1_200);
        break;
      case 'active': {
        const timeout = new AbortController();
        try {
          await Promise.race([
            new Promise<void>((resolve) => releaseActive.set(input.rateId, resolve)),
            sleep(9_000, undefined, { signal: timeout.signal }),
          ]);
        } finally {
          timeout.abort();
          releaseActive.delete(input.rateId);
        }
        break;
      }
    }
    return ship(input, carrier);
  };

  async function createFixture(actor: Actor, scenario: Scenario) {
    const userId = actor === 'owner' ? ownerId : otherId;
    const quote = await createQuote(db, userId);
    const now = Date.now();
    const expired = scenario === 'expired';
    const rates = await Promise.all((['GHN', 'GHTK'] as const).map(async (carrier) => {
      const rate = await createRate(db, { quoteId: quote.rate_request_id, carrier,
        quotedAt: new Date(now - (expired ? 16 * 60_000 : 0)), expiresAt: new Date(now + (expired ? -60_000 : 15 * 60_000)) });
      scenarioByRate.set(rate.rate_id.toString(), scenario);
      const record = await db.rates.update({ where: { rate_id: rate.rate_id }, data: carrier === 'GHN'
        ? { eta_min_days: 2, eta_max_days: 3 } : { shipping_fee: 27_000n, surcharge_fee: null, total_fee: 27_000n }, include: rateInclude });
      return shipmentRate(record);
    }));
    const occurrence = scenario === 'repeatbox' ? await createOccurrence(db, quote.rate_request_id, { owner: userId }) : undefined;
    return { input: { ...shipmentTestDraft, ...(occurrence && { occurrenceId: occurrence.occurrence_id.toString() }) },
      result: { id: quote.rate_request_id.toString(), createdAt: quote.created_at.toISOString(), rates,
        attempts: rates.map(({ carrier }) => ({ carrier, status: 'SUCCESS', isMock: false, errorCode: null })) } };
  }

  const fixtures = new Map<string, ReturnType<typeof createFixture>>();
  const runId = randomUUID();
  function fixture(actor: Actor, name: string, slot: string) {
    const scenario = scenarios.find((item) => item === name);
    if (!scenario || !/^[a-zA-Z0-9-]{1,48}$/.test(slot)) return;
    const key = `${actor}:${scenario}:${slot}`;
    let entry = fixtures.get(key);
    if (!entry) {
      entry = createFixture(actor, scenario).catch((error: unknown) => { fixtures.delete(key); throw error; });
      fixtures.set(key, entry);
    }
    return entry;
  }

  function session(actor: Actor) {
    return { userId: (actor === 'owner' ? ownerId : otherId).toString(), sessionKey: runId, token: api.issueToken(actor) };
  }

  return { fixture, session, release: (rateId: string) => releaseActive.get(rateId)?.() };
}

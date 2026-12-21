import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EnvService } from '../../config/env.service.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { TrackingControlService } from './tracking-control.service.js';

const user = { id: '2', email: 'control@example.invalid', role: 'USER' } as const;

test('manual control is disabled unless explicitly enabled', async () => {
  const service = new TrackingControlService({} as PrismaService, { trackingManualEnabled: false } as EnvService);
  await assert.rejects(service.update(user, 1n, 'PICKED_UP'));
});

test('manual changes update the owned shipment and append history once', async () => {
  const row = { user_id: 2n, booking_status: 'SUCCESS', shipment_status: 'WAITING_PICKUP',
    relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: { is_mock: false } } };
  let events = 0;
  const tx = {
    $queryRaw: async () => [],
    shipments: { findUnique: async () => row, update: async ({ data }: { data: { shipment_status: string } }) => {
      row.shipment_status = data.shipment_status;
    } },
    trackingEvents: { create: async () => { events++ } },
  };
  const db = { $transaction: async (fn: (client: typeof tx) => unknown) => fn(tx) };
  const service = new TrackingControlService(db as unknown as PrismaService, { trackingManualEnabled: true } as EnvService);
  await assert.rejects(service.update({ ...user, id: '9' }, 1n, 'PICKED_UP'));
  await assert.rejects(service.update(user, 1n, 'DELIVERED'));
  await service.update(user, 1n, 'PICKED_UP');
  await service.update(user, 1n, 'PICKED_UP');
  assert.equal(row.shipment_status, 'PICKED_UP');
  assert.equal(events, 1);
  row.relation_rate_id_carrier_id.relation_quote_attempt_id_carrier_id.is_mock = true;
  await service.update(user, 1n, 'IN_TRANSIT');
  assert.equal(row.shipment_status, 'IN_TRANSIT');
  assert.equal(events, 2);
});

test('manual COD writes an owned mock snapshot only and keeps delivery independent', async () => {
  const row = { user_id: 2n, booking_status: 'SUCCESS', shipment_status: 'DELIVERED',
    cod_amount: 280000n, cod_source: 'DEMO',
    relation_rate_id_carrier_id: { relation_quote_attempt_id_carrier_id: { is_mock: true } } };
  const changes: Record<string, unknown>[] = [];
  const tx = {
    $queryRaw: async () => [],
    shipments: { findUnique: async () => row, update: async ({ data }: { data: Record<string, unknown> }) => {
      changes.push(data);
    } },
  };
  const db = { $transaction: async (fn: (client: typeof tx) => unknown) => fn(tx) } as unknown as PrismaService;
  const service = new TrackingControlService(db, { trackingManualEnabled: true } as EnvService);
  const disabled = new TrackingControlService(db, { trackingManualEnabled: false } as EnvService);
  await assert.rejects(disabled.updateDemoCod(user, 1n, 'COLLECTED'));
  await assert.rejects(service.updateDemoCod({ ...user, id: '9' }, 1n, 'COLLECTED'));
  await assert.rejects(service.updateDemoCod(user, 1n, 'ERROR'));
  row.relation_rate_id_carrier_id.relation_quote_attempt_id_carrier_id.is_mock = false;
  await assert.rejects(service.updateDemoCod(user, 1n, 'COLLECTED'));
  row.relation_rate_id_carrier_id.relation_quote_attempt_id_carrier_id.is_mock = true;
  row.cod_amount = 0n;
  await assert.rejects(service.updateDemoCod(user, 1n, 'COLLECTED'));
  row.cod_amount = 280000n;
  assert.equal(changes.length, 0);

  await service.updateDemoCod(user, 1n, 'COLLECTED');
  assert.equal(changes[0]?.cod_data_status, 'AVAILABLE');
  assert.equal(changes[0]?.cod_status, 'COLLECTED');
  assert.equal(changes[0]?.cod_carrier_status, 'DEMO_COLLECTED');
  assert.ok(changes[0]?.cod_updated_at instanceof Date);
  assert.equal(changes[0]?.shipment_status, undefined);
  await service.updateDemoCod(user, 1n, 'NOT_COLLECTED');
  assert.equal(changes[1]?.cod_status, 'NOT_COLLECTED');
  await service.updateDemoCod(user, 1n, 'PENDING');
  assert.deepEqual(changes[2], { cod_data_status: 'PENDING', cod_status: null, cod_carrier_status: null, cod_updated_at: null });
});

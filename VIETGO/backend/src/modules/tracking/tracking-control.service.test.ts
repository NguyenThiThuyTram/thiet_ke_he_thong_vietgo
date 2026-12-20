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

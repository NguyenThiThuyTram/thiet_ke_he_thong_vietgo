import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PrismaService } from '../../database/prisma.service.js';
import type { GhnAdapter } from '../../integrations/carriers/ghn/ghn.adapter.js';
import type { GhtkAdapter } from '../../integrations/carriers/ghtk/ghtk.adapter.js';
import { TrackingService } from './tracking.service.js';

function setup() {
  const shipment = {
    shipment_id: 1n, user_id: 2n, carrier_id: 3n, carrier_tracking_code: 'GHN123',
    booking_status: 'SUCCESS', shipment_status: 'WAITING_PICKUP', status_updated_at: null as Date | null,
    tracking_sync_status: null as string | null, tracking_last_checked_at: null as Date | null,
    tracking_last_error: null as string | null,
  };
  const events = new Map<string, unknown>();
  const db = {
    shipments: {
      findUnique: async () => shipment,
      update: async ({ data }: { data: Partial<typeof shipment> }) => Object.assign(shipment, data),
    },
    carriers: { findUnique: async () => ({ carrier_code: 'GHN' }) },
    trackingEvents: {
      findUnique: async ({ where }: { where: { shipment_id_event_fingerprint: { event_fingerprint: string } } }) =>
        events.get(where.shipment_id_event_fingerprint.event_fingerprint),
      create: async ({ data }: { data: { event_fingerprint: string } }) => events.set(data.event_fingerprint, data),
    },
    $queryRaw: async () => [],
    $transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  };
  let rawStatus = 'picked';
  let fail = false;
  const ghn = {
    getTracking: async () => {
      if (fail) throw new Error('offline');
      return { carrierTrackingCode: 'GHN123', rawStatus, events: [
        { carrierEventId: null, rawStatus, eventTime: '2026-12-19T01:00:00Z', description: null },
      ] };
    },
  };
  const service = new TrackingService(db as unknown as PrismaService, ghn as unknown as GhnAdapter, {} as GhtkAdapter);
  return { service, shipment, events, setStatus: (status: string) => { rawStatus = status }, setFail: () => { fail = true } };
}

const user = { id: '2', email: 'tracking@example.invalid', role: 'USER' } as const;

test('refresh saves a transition once and preserves terminal status', async () => {
  const state = setup();
  assert.equal((await state.service.refresh(user, 1n)).shipmentStatus, 'PICKED_UP');
  await state.service.refresh(user, 1n);
  assert.equal(state.events.size, 1);
  state.shipment.shipment_status = 'DELIVERED';
  state.setStatus('transporting');
  assert.equal((await state.service.refresh(user, 1n)).shipmentStatus, 'DELIVERED');
  assert.equal(state.shipment.tracking_sync_status, 'ERROR');
});

test('carrier failure preserves the last status and history', async () => {
  const state = setup();
  await state.service.refresh(user, 1n);
  state.setFail();
  await assert.rejects(state.service.refresh(user, 1n));
  assert.equal(state.shipment.shipment_status, 'PICKED_UP');
  assert.equal(state.events.size, 1);
  assert.equal(state.shipment.tracking_sync_status, 'ERROR');
});

test('refresh checks ownership before contacting the carrier', async () => {
  const state = setup();
  await assert.rejects(state.service.refresh({ ...user, id: '9' }, 1n));
  assert.equal(state.events.size, 0);
});

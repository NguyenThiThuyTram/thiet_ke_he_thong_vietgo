import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canUpdateStatus, mapGhnStatus } from './tracking-status.js';

test('maps known GHN statuses and leaves other codes unmapped', () => {
  assert.equal(mapGhnStatus('picked'), 'PICKED_UP');
  assert.equal(mapGhnStatus('transporting'), 'IN_TRANSIT');
  assert.equal(mapGhnStatus('delivering'), 'OUT_FOR_DELIVERY');
  assert.equal(mapGhnStatus('delivered'), 'DELIVERED');
  assert.equal(mapGhnStatus('returning'), 'RETURNING');
  assert.equal(mapGhnStatus('money_collect_delivering'), null);
  assert.equal(mapGhnStatus('unknown'), null);
  assert.equal(mapGhnStatus('constructor'), null);
});

test('accepts valid transitions and rejects regressions and terminal changes', () => {
  assert.equal(canUpdateStatus('WAITING_PICKUP', 'PICKED_UP'), true);
  assert.equal(canUpdateStatus('OUT_FOR_DELIVERY', 'DELIVERED'), true);
  assert.equal(canUpdateStatus('DELIVERY_FAILED', 'RETURNING'), true);
  assert.equal(canUpdateStatus('DELIVERED', 'IN_TRANSIT'), false);
  assert.equal(canUpdateStatus('WAITING_PICKUP', 'DELIVERED'), false);
  assert.equal(canUpdateStatus('DELIVERED', 'DELIVERED'), true);
  assert.equal(canUpdateStatus(null, 'PICKED_UP'), false);
});

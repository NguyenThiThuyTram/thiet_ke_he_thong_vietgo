import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canUpdateStatus, isGhtkInformational, mapGhnStatus, mapGhtkStatus } from './tracking-status.js';

test('maps known GHN statuses and leaves other codes unmapped', () => {
  assert.equal(mapGhnStatus('picked'), 'PICKED_UP');
  assert.equal(mapGhnStatus('transporting'), 'IN_TRANSIT');
  assert.equal(mapGhnStatus('delivering'), 'OUT_FOR_DELIVERY');
  assert.equal(mapGhnStatus('delivered'), 'DELIVERED');
  assert.equal(mapGhnStatus('returning'), 'RETURNING');
  assert.equal(mapGhnStatus('money_collect_picking'), 'WAITING_PICKUP');
  assert.equal(mapGhnStatus('money_collect_delivering'), 'OUT_FOR_DELIVERY');
  assert.equal(mapGhnStatus('return_fail'), 'RETURNING');
  assert.equal(mapGhnStatus('unknown'), null);
  assert.equal(mapGhnStatus('constructor'), null);
});

test('maps GHTK order statuses without treating financial or shipper events as shipment statuses', () => {
  assert.equal(mapGhtkStatus('3'), 'PICKED_UP');
  assert.equal(mapGhtkStatus('5'), 'DELIVERED');
  assert.equal(mapGhtkStatus('21'), 'RETURNED');
  for (const code of ['6', '11', '123', '127', '128', '45', '49', '410']) {
    assert.equal(mapGhtkStatus(code), null);
    assert.equal(isGhtkInformational(code), true);
  }
  assert.equal(isGhtkInformational('999'), false);
  assert.equal(mapGhtkStatus('999'), null);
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

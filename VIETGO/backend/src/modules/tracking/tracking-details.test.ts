import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trackingDetails } from './tracking-details.js';

test('delivery requires a courier name and valid phone', () => {
  assert.throws(() => trackingDetails('OUT_FOR_DELIVERY', { courierName: 'An' }));
  assert.throws(() => trackingDetails('OUT_FOR_DELIVERY', { courierName: 'An', courierPhone: '123' }));
  assert.deepEqual(trackingDetails('OUT_FOR_DELIVERY', { courierName: ' An ', courierPhone: '0901234567' }),
    { courierName: 'An', courierPhone: '0901234567' });
});

test('failure and cancellation require a reason and reject unrelated fields', () => {
  for (const status of ['DELIVERY_FAILED', 'RETURNING', 'NEEDS_ATTENTION', 'CANCELLED']) {
    assert.throws(() => trackingDetails(status, {}));
    assert.equal(trackingDetails(status, { reason: 'Khách hẹn lại' }).reason, 'Khách hẹn lại');
  }
  assert.throws(() => trackingDetails('IN_TRANSIT', { courierPhone: '0901234567' }));
  assert.deepEqual(trackingDetails('OUT_FOR_DELIVERY', {}, false), {});
});

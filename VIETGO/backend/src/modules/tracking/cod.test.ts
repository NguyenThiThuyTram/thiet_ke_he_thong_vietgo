import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseGhnCod } from './cod.service.js';

const payload = (extra: Record<string, unknown>) => ({ code: 200, data: { order_code: 'ABC', shop_id: 42, cod_amount: 180000, ...extra } });
const parse = (extra: Record<string, unknown>) => parseGhnCod(payload(extra), 'ABC', 42, 180000n);
test('DELIVERED without COD evidence stays pending', () => {
  assert.deepEqual(parse({ status: 'delivered' }), { dataStatus: 'PENDING' });
});
test('explicit true or false is independent of delivery status', () => {
  assert.deepEqual(parse({ is_cod_collected: true }), { dataStatus: 'AVAILABLE', status: 'COLLECTED', carrierStatus: 'is_cod_collected=true' });
  assert.deepEqual(parse({ status: 'delivered', is_cod_collected: false }), { dataStatus: 'AVAILABLE', status: 'NOT_COLLECTED', carrierStatus: 'is_cod_collected=false' });
});
test('reject mismatched shop, shipment, amount and non-boolean flags', () => {
  for (const extra of [{ order_code: 'OTHER' }, { shop_id: 43 }, { cod_amount: 0 }, { cod_amount: null }, { is_cod_collected: 'true' }])
    assert.deepEqual(parse(extra), { dataStatus: 'ERROR' });
});

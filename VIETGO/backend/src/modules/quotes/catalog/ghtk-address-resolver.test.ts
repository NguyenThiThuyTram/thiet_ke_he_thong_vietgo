import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GhtkResolutionCache, resolveGhtkAddress, type ParsedAddress } from '../../../integrations/carriers/ghtk/ghtk-address-resolver.js';

const expected = { province: 'Hồ Chí Minh', ward: 'Phường Thủ Đức', model: 'new' as const };
const parsed = (): ParsedAddress => ({ success: true, data: { province: { name: 'TP Hồ Chí Minh', type: 0 },
  district: { name: 'Phường Thủ Đức', type: 3 }, ward: { name: 'Phường Thủ Đức', type: 1 }, hamlet: { name: 'Đường Đặng Văn Bi', type: 21 } } });
test('resolver requires recognized detailed address, not merely parse success or a fee', () => {
  const missing = parsed(); delete missing.data!.hamlet;
  assert.deepEqual(resolveGhtkAddress(expected, missing), { status: 'UNVERIFIED', errorCode: 'CARRIER_MAPPING_MISSING' });
  const result = resolveGhtkAddress(expected, parsed()); assert.equal(result.status, 'RESOLVED');
  if (result.status === 'RESOLVED') { assert.equal(result.mapping.district, 'Thủ Đức'); assert.equal(result.physicalLocationVerified, false); assert.equal(result.mapping.streets, undefined); }
});
test('resolver rejects wrong or similar province/ward, and preserves legacy hierarchy without guessing a crosswalk', () => {
  for (const changed of [{ ...expected, province: 'Đồng Nai' }, { ...expected, ward: 'Phường Thủ Đức 2' }]) {
    assert.equal(resolveGhtkAddress(changed, parsed()).status, 'MISMATCH');
  }
  assert.equal(resolveGhtkAddress({ ...expected, model: 'legacy', district: 'Quận 1' }, parsed()).status, 'UNVERIFIED');
  const legacy = parsed(); legacy.data!.district = { name: 'Quận Thủ Đức', type: 3 };
  assert.equal(resolveGhtkAddress({ ...expected, model: 'legacy', district: 'Quận 1' }, legacy).status, 'MISMATCH');
  const result = resolveGhtkAddress({ ...expected, model: 'legacy', district: 'Quận Thủ Đức' }, legacy);
  assert.equal(result.status, 'RESOLVED'); if (result.status === 'RESOLVED') assert.equal(result.mapping.district, 'Quận Thủ Đức');
});
test('cache deduplicates concurrent resolution, scopes profile/version, expires and does not cache transport failures', async () => {
  let now = 0, calls = 0; const cache = new GhtkResolutionCache(() => now);
  const load = async () => { calls++; return resolveGhtkAddress(expected, parsed()); };
  const values = await Promise.all([cache.resolve('production:account:v1:p:w', 'public street', load), cache.resolve('production:account:v1:p:w', 'public street', load)]);
  assert.equal(calls, 1); assert.equal(values[0].status, 'RESOLVED');
  if (values[0].status === 'RESOLVED') values[0].mapping.ward = 'mutated';
  assert.notDeepEqual(values[0], await cache.resolve('production:account:v1:p:w', 'public street', load));
  await cache.resolve('sandbox:account:v1:p:w', 'public street', load); assert.equal(calls, 2);
  await cache.resolve('production:account:v2:p:w', 'public street', load); assert.equal(calls, 3);
  now = 86_400_001; await cache.resolve('production:account:v1:p:w', 'public street', load); assert.equal(calls, 4);
  await assert.rejects(cache.resolve('failure', 'public street', async () => { throw new Error('transport'); }));
  await cache.resolve('failure', 'public street', load); assert.equal(calls, 5);
});

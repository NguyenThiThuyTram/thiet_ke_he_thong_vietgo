import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GhtkResolutionCache, resolveGhtkAddress, type ParsedAddress } from '../../../integrations/carriers/ghtk/ghtk-address-resolver.js';

const expected = { province: 'Hồ Chí Minh', ward: 'Phường Thủ Đức', model: 'new' as const };
test('whole wards require matching former district and confirmed current ward', () => {
  for (const [district, ward, target] of [
    ['Quận 1', 'Phường Bến Nghé', 'Phường Sài Gòn'],
    ['Quận 3', 'Phường Võ Thị Sáu', 'Phường Xuân Hòa'],
  ] as const) {
    const input = { ...expected, model: 'legacy' as const, district, ward };
    const result = parsed();
    result.data!.district!.name = result.data!.ward!.name = target;
    assert.equal(resolveGhtkAddress(input, result).status, 'RESOLVED');
    assert.equal(resolveGhtkAddress({ ...input, district: 'Quận 2' }, result).status, 'UNVERIFIED');
    assert.equal(resolveGhtkAddress(input, parsed()).status, 'MISMATCH');
  }
});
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

test('whole-ward evidence permits a recognized legacy address converted by GHTK, without mutating expected input', () => {
  for (const oldWard of ['Phường Bình Thọ', 'Phường Linh Chiểu', 'Phường Trường Thọ', 'Phường Linh Trung', 'Phường Linh Xuân']) {
    const target = oldWard === 'Phường Linh Trung' || oldWard === 'Phường Linh Xuân' ? 'Phường Linh Xuân' : 'Phường Thủ Đức';
    const response = parsed(); response.data!.ward!.name = response.data!.district!.name = target;
    const input = { province: 'Hồ Chí Minh', district: 'Thành Phố Thủ Đức', ward: oldWard, model: 'legacy' as const };
    const before = structuredClone(input), result = resolveGhtkAddress(input, response);
    assert.equal(result.status, 'RESOLVED'); assert.deepEqual(input, before);
    if (result.status === 'RESOLVED') { assert.equal(result.mapping.ward, target); assert.equal(result.mapping.district, target.replace('Phường ', '')); assert.ok(result.source.includes('tp-hcm.pdf')); assert.equal(result.physicalLocationVerified, false); }
  }
});

test('crosswalk never accepts split wards, wrong province/district/new ward, or detail-free carrier echoes', () => {
  const old = { province: 'Hồ Chí Minh', district: 'Thành Phố Thủ Đức', ward: 'Phường Linh Chiểu', model: 'legacy' as const };
  for (const changed of [{...old, ward:'Phường Linh Tây'}, {...old, ward:'Phường Linh Đông'}, {...old, ward:'Phường Linh Chiểu 2'}, {...old, district:'Quận 1'}, {...old, province:'Đồng Nai'}]) assert.notEqual(resolveGhtkAddress(changed, parsed()).status,'RESOLVED');
  const wrong = parsed(); wrong.data!.ward!.name = wrong.data!.district!.name = 'Phường Linh Xuân';
  assert.deepEqual(resolveGhtkAddress(old, wrong), {status:'MISMATCH',errorCode:'INVALID_ADDRESS'});
  const empty = parsed(); delete empty.data!.hamlet;
  assert.deepEqual(resolveGhtkAddress(old, empty), {status:'UNVERIFIED',errorCode:'CARRIER_MAPPING_MISSING'});
});

test('pre-2021 Thu Duc district follows the verified district history only for the five whole-ward rules', () => {
  const result = resolveGhtkAddress({province:'Hồ Chí Minh',district:'Quận Thủ Đức',ward:'Phường Linh Chiểu',model:'legacy'},parsed());
  assert.equal(result.status,'RESOLVED');
  if(result.status==='RESOLVED')assert.ok(result.source.includes('1111-nq-ubtvqh14.pdf'));
});

test('Da Nang whole-ward merges use their own authority, while Hanoi split wards stay unverified', () => {
  const response=parsed();response.data!.province!.name='Đà Nẵng';response.data!.ward!.name=response.data!.district!.name='Phường Hải Châu';
  const r=resolveGhtkAddress({province:'Đà Nẵng',district:'Quận Hải Châu',ward:'Phường Hải Châu',model:'legacy'},response);
  assert.equal(r.status,'RESOLVED');if(r.status==='RESOLVED')assert.ok(r.source.includes('1659'));
  response.data!.province!.name='Hà Nội';response.data!.ward!.name=response.data!.district!.name='Phường Hoàn Kiếm';
  assert.equal(resolveGhtkAddress({province:'Hà Nội',district:'Quận Hoàn Kiếm',ward:'Phường Tràng Tiền',model:'legacy'},response).status,'UNVERIFIED');
});

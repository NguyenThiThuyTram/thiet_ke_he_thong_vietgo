import assert from 'node:assert/strict';
import test from 'node:test';
import type { AddressMapping, QuoteCatalog } from '../quote-catalog.js';
import { legacyQuoteAddress, sandboxConversionFailure } from './ghn-quote-address.js';

test('only a precise Sandbox conversion error permits a second discovery', () => {
  const error = { code: 400, message: "chuyển đổi địa chỉ thất bại: invalid character 'o' in literal null (expecting 'u')" };
  assert.equal(sandboxConversionFailure(400, error), true);
  for (const status of [200, 401, 403, 429, 500]) assert.equal(sandboxConversionFailure(status, error), false);
  assert.equal(sandboxConversionFailure(400, { code: 400, message: 'WARD_IS_INVALID' }), false);
});

test('a new ward alone cannot identify a district or a former ward', () => {
  const current: AddressMapping = { provinceName: 'Hồ Chí Minh', provinceCode: 'sb-n-p-1000001',
    wardName: 'Phường Thủ Đức', wardCode: 'sb-n-w-1003580', ghn: { wardId: 1003580 }, evidence: 'Sandbox' };
  const old: AddressMapping = { provinceName: current.provinceName, provinceCode: 'sb-o-p-202',
    wardName: 'Phường Linh Chiểu', districtName: 'Thành Phố Thủ Đức', wardCode: 'sb-o-w-3695-90742',
    ghn: { districtId: 3695, wardCode: '90742' }, evidence: 'Sandbox' };
  const catalog: QuoteCatalog = { version: 1, addresses: [current, old], services: [] };
  const detail = 'Đường Võ Văn Ngân, Phường Linh Chiểu, Thành phố Thủ Đức';
  assert.equal(legacyQuoteAddress(catalog, current, detail), old);
  assert.equal(legacyQuoteAddress(catalog, old, 'Đường Võ Văn Ngân'), old);
  for (const value of ['Đường Võ Văn Ngân', detail.replace('Linh Chiểu', 'Linh Tây'),
    detail.replace('Thành phố Thủ Đức', 'Quận 3'), 'Phường Linh Chiểu, Thành phố Thủ Đức']) {
    assert.equal(legacyQuoteAddress(catalog, current, value), undefined);
  }
  assert.equal(legacyQuoteAddress(catalog, { ...current, wardName: 'Phường Linh Xuân' }, detail), undefined);
  assert.equal(legacyQuoteAddress(catalog, { ...old, wardCode: 'production' }, detail), undefined);
  assert.equal(legacyQuoteAddress({ ...catalog, addresses: [old, old] }, current, detail), undefined);
});

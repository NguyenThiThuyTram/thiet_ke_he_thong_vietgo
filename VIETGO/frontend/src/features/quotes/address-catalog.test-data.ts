import type { AddressCatalog } from './address-catalog'
// Synthetic fixture, never used by the application or presented as carrier data.
export const testCatalog: AddressCatalog = { version: 2, environment: 'PRODUCTION', generatedAt: '2026-12-13T00:00:00.000Z', source: 'https://developer.ghn.vn/', sourceModel: 'TEST_DOUBLE',
  provinces: [{ code: '79', name: 'Synthetic A', model: 'new' }, { code: '01', name: 'Synthetic B', model: 'new' }, { code: 'old-79', name: 'Synthetic old', model: 'legacy' }],
  districts: [{ code: 'old-d1', provinceCode: 'old-79', name: 'Huyện Một' }, { code: 'old-d2', provinceCode: 'old-79', name: 'Huyện Hai' }],
  wards: [{ code: '26734', provinceCode: '79', name: 'Phường Thủ Đức', ghnVerified: true, ghtkVerified: true },
    { code: '00001', provinceCode: '01', name: 'Phường Thủ Đức', ghnVerified: true, ghtkVerified: false },
    { code: 'old-w1', provinceCode: 'old-79', districtCode: 'old-d1', name: 'Xã Trùng Tên', ghnVerified: true, ghtkVerified: false },
    { code: 'old-w2', provinceCode: 'old-79', districtCode: 'old-d2', name: 'Xã Trùng Tên', ghnVerified: true, ghtkVerified: false }],
}

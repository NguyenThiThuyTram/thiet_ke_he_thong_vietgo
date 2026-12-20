import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileCatalog, publicCatalog, validateSnapshot, type NationwideSnapshot } from './catalog-model.js';
import { AddressCatalogController } from './address-catalog.controller.js';
import { publishCatalog } from './catalog-store.js';
import { QuoteAddressPolicy } from './quote-address-policy.js';
import type { EnvService } from '../../../config/env.service.js';
import type { NormalizedRateRequest } from '../../../integrations/carriers/interfaces/carrier-adapter.js';
import { normalizeResult } from '../quote-rules.js';
import { CarrierQuoteCatalog } from '../../../integrations/carriers/quote-catalog.js';

const snapshot = (): NationwideSnapshot => ({ version: 2, environment: 'PRODUCTION', source: 'https://developer.ghn.vn/', sourceModel: 'TEST_DOUBLE', generatedAt: new Date().toISOString(),
  provinces: [{ code: 'p', name: 'Tỉnh mới', model: 'new', carrierId: 1 }, { code: 'op', name: 'Tỉnh cũ', model: 'legacy', carrierId: 2 }],
  districts: [{ code: 'd', provinceCode: 'op', name: 'Huyện cũ', carrierId: 3 }],
  wards: [{ code: 'w', provinceCode: 'p', name: 'Phường trùng', ghn: { wardId: 4 } }, { code: 'ow', provinceCode: 'op', districtCode: 'd', name: 'Phường trùng', ghn: { districtId: 3, wardCode: '5' } }] });
const previous = () => ({ version: 1 as const, services: [], addresses: [{ provinceCode: 'old-p', wardCode: 'old-w', provinceName: 'Tỉnh mới', wardName: 'Phường trùng', evidence: 'TEST_DOUBLE exact GHN production ID', ghn: { wardId: 4 }, ghtk: { province: 'Tên GHTK riêng', ward: 'Tên GHTK riêng' } }] });
const clean = (directory: string) => { for (const file of readdirSync(directory)) unlinkSync(join(directory, file)); rmdirSync(directory); };

test('catalogue rejects duplicates/orphans/cross-model IDs but permits equal names in different parents', () => {
  assert.equal(validateSnapshot(snapshot()).wards.length, 2);
  const duplicate = snapshot(); duplicate.wards.push({ ...duplicate.wards[0] }); assert.throws(() => validateSnapshot(duplicate), /DUPLICATE/);
  const orphan = snapshot(); orphan.wards[1].districtCode = 'missing'; assert.throws(() => validateSnapshot(orphan), /ORPHAN/);
  const wrongModel = snapshot(); wrongModel.wards[0].ghn = { districtId: 3, wardCode: '5' }; assert.throws(() => validateSnapshot(wrongModel), /CROSSWALK/);
});

test('carrier catalogue reuses a validated revision and invalidates it on file change or removal', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vietgo-catalog-test-')), path = join(directory, 'catalog.json');
  try {
    const value = compileCatalog(snapshot(), previous()); writeFileSync(path, JSON.stringify(value));
    const provider = new CarrierQuoteCatalog({ carrierQuoteCatalogPath: path } as EnvService);
    const first = provider.load(); assert.equal(provider.load(), first);
    value.addresses[0].wardName = 'Updated official test name'; writeFileSync(path, JSON.stringify(value));
    assert.notEqual(provider.load(), first); assert.equal(provider.load().addresses[0].wardName, 'Updated official test name');
    unlinkSync(path); assert.throws(() => provider.load());
  } finally { clean(directory); }
});
test('public catalogue exposes carrier-locked wards as unavailable without leaking carrier/admin fields', () => {
  const source = snapshot(); source.wards[1].supportType = 0;
  Object.assign(source.wards[1], { Token: 'synthetic-not-real', privateAddress: 'synthetic-private', UpdatedEmployee: 'synthetic' });
  const value = publicCatalog(source);
  assert.equal(value.wards.find(w => w.code === 'ow')?.ghnUnavailable, true);
  assert.equal(value.wards.find(w => w.code === 'w')?.ghnUnavailable, false);
  assert.equal(JSON.stringify(value).includes('supportType'), false);
  assert.equal(/Token|privateAddress|UpdatedEmployee/.test(JSON.stringify(value)), false);
});
test('compilation preserves reviewed GHTK names and RepeatBox aliases only by exact IDs, never by equal names', () => {
  const compiled = compileCatalog(snapshot(), previous());
  assert.equal(compiled.addresses.find(a => a.wardCode === 'w')?.ghtk?.province, 'Tên GHTK riêng');
  assert.equal(compiled.addresses.find(a => a.wardCode === 'ow')?.ghtk, undefined);
  assert.equal(compiled.addresses.some(a => a.wardCode === 'old-w'), true);
  const sandbox = snapshot(); sandbox.environment = 'SANDBOX';
  assert.equal(compileCatalog(sandbox, previous()).nationwide.wards[0].ghtk, undefined);
  assert.equal(compileCatalog(sandbox, previous()).addresses.some(a => a.wardCode === 'old-w'), false);
  const serialized = JSON.stringify(publicCatalog(compiled.nationwide));
  assert.equal(/pickAddressId|addressSha256|Token|carrierId|wardId|districtId/.test(serialized), false);
});
test('profile mismatch fails each carrier closed, including sandbox versus production GHTK', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vietgo-catalog-test-')), path = join(directory, 'catalog.json');
  const contact = { name: 'Test', phone: '0900000001', address: 'Test street', provinceCode: 'p', wardCode: 'w' };
  const input: NormalizedRateRequest = { sender: contact, receiver: contact, payer: 'SHOP', codAmountVnd: '0', parcel: { description: '', weightGrams: 500, lengthCm: null, widthCm: null, heightCm: null, declaredValueVnd: null, items: [] } };
  try {
    for (const environment of ['PRODUCTION', 'SANDBOX'] as const) {
      const source = snapshot(); source.environment = environment;
      writeFileSync(path, JSON.stringify({ ...compileCatalog(source, previous()), ghtkEnvironment: environment }));
      const policy = new QuoteAddressPolicy({ carrierQuoteCatalogPath: path, ghnToken: 'synthetic', ghnShopId: '1', ghtkToken: 'synthetic',
        ghnBaseUrl: environment === 'PRODUCTION' ? 'https://dev-online-gateway.ghn.vn' : 'https://online-gateway.ghn.vn',
        ghtkBaseUrl: environment === 'PRODUCTION' ? 'https://services-staging.ghtklab.com' : 'https://services.giaohangtietkiem.vn' } as EnvService);
      assert.equal(policy.preflight('GHN', input)?.errorCode, 'CARRIER_CONFIG_ERROR');
      assert.equal(policy.preflight('GHTK', input)?.errorCode, 'CARRIER_CONFIG_ERROR');
    }
    writeFileSync(path, JSON.stringify(compileCatalog(snapshot(), previous())));
    const hybrid = new QuoteAddressPolicy({ carrierQuoteCatalogPath: path, ghnToken: 'synthetic', ghnShopId: '1', ghtkToken: 'synthetic',
      ghnBaseUrl: 'https://dev-online-gateway.ghn.vn', ghtkBaseUrl: 'https://services.giaohangtietkiem.vn' } as EnvService);
    assert.equal(hybrid.preflight('GHN', input)?.errorCode, 'CARRIER_CONFIG_ERROR');
    assert.equal(hybrid.preflight('GHTK', input), undefined);
  } finally { clean(directory); }
});

test('failed catalogue publication keeps last-known-good backend and rejects empty snapshots', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vietgo-catalog-test-')), backend = join(directory, 'backend.json');
  try {
    writeFileSync(backend, 'backend-last-good');
    assert.throws(() => publishCatalog(backend, compileCatalog(snapshot(), previous()), () => { throw new Error('INJECTED_IO_FAILURE'); }));
    assert.equal(readFileSync(backend, 'utf8'), 'backend-last-good');
    assert.throws(() => publishCatalog(backend, { ...compileCatalog(snapshot(), previous()), nationwide: { ...snapshot(), wards: [] } }));
    assert.equal(readFileSync(backend, 'utf8'), 'backend-last-good');
  } finally { clean(directory); }
});
test('quote policy rejects invalid hierarchy, keeps carrier failures independent, and does not send heavy GHN payloads', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vietgo-catalog-test-')), path = join(directory, 'catalog.json');
  try {
    writeFileSync(path, JSON.stringify(compileCatalog(snapshot(), previous())));
    const policy = new QuoteAddressPolicy({ carrierQuoteCatalogPath: path, ghnToken: 'synthetic', ghnShopId: '1', ghnBaseUrl: 'https://online-gateway.ghn.vn', ghtkToken: 'synthetic', ghtkBaseUrl: 'https://services.giaohangtietkiem.vn' } as EnvService);
    const contact = { name: 'Test', phone: '0900000001', address: 'Test street', provinceCode: 'op', wardCode: 'ow' };
    const input: NormalizedRateRequest = { sender: contact, receiver: contact, payer: 'SHOP', codAmountVnd: '0', parcel: { description: '', weightGrams: 500, lengthCm: null, widthCm: null, heightCm: null, declaredValueVnd: null, items: [] } };
    policy.validate(input); assert.equal(policy.preflight('GHN', input), undefined);
    assert.equal(policy.preflight('GHTK', input), undefined); // Existing adapter resolves or returns a safe unverified code.
    assert.equal(normalizeResult({ status: 'FAILED', rates: [], errorCode: 'INVALID_ADDRESS', rawReference: null }).errorCode, 'INVALID_ADDRESS');
    assert.equal(policy.preflight('GHN', { ...input, parcel: { ...input.parcel, weightGrams: 20000 } })?.errorCode, 'CARRIER_UNSUPPORTED_PARCEL');
    assert.throws(() => policy.validate({ ...input, receiver: { ...contact, provinceCode: 'p' } }));
  } finally { clean(directory); }
});

test('preflight defers unknown street detail to the approved GHTK resolver without dropping GHN', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vietgo-catalog-test-')), path = join(directory, 'catalog.json');
  try {
    const compiled = compileCatalog(snapshot(), previous());
    compiled.addresses.find(a => a.wardCode === 'w')!.ghtk!.streets = ['Đường Nguyễn Văn Tỏ'];
    writeFileSync(path, JSON.stringify(compiled));
    const policy = new QuoteAddressPolicy({ carrierQuoteCatalogPath: path, ghnToken: 'synthetic', ghnShopId: '1', ghnBaseUrl: 'https://online-gateway.ghn.vn', ghtkToken: 'synthetic', ghtkBaseUrl: 'https://services.giaohangtietkiem.vn' } as EnvService);
    const contact = { name: 'Test', phone: '0900000001', address: '188-190 Nguyễn Văn Tỏ, khu phố 2', provinceCode: 'p', wardCode: 'w' };
    const input: NormalizedRateRequest = { sender: contact, receiver: contact, payer: 'SHOP', codAmountVnd: '0', parcel: { description: '', weightGrams: 500, lengthCm: null, widthCm: null, heightCm: null, declaredValueVnd: null, items: [] } };
    assert.equal(policy.preflight('GHTK', input), undefined);
    const wrong = { ...input, sender: { ...contact, address: 'Đường Đặng Văn Bi' } };
    assert.equal(policy.preflight('GHTK', wrong), undefined);
    assert.equal(policy.preflight('GHN', wrong), undefined);
  } finally { clean(directory); }
});

test('catalog API scopes hierarchy, supports aliases and reloads atomic revisions', () => {
  const directory = mkdtempSync(join(tmpdir(), 'uc01-')), path = join(directory, 'catalog.json');
  const provider = new CarrierQuoteCatalog({ carrierQuoteCatalogPath: path } as EnvService);
  const api = new AddressCatalogController(provider);
  try {
    assert.throws(() => api.list('provinces', {}), /Danh mục/);
    const value = compileCatalog(snapshot(), previous());
    publishCatalog(path, value);
    const listWards = (query: Record<string, string>) => {
      const response = api.list('wards', query);
      assert.ok('wards' in response);
      return response;
    };
    const first = api.list('provinces', { model: 'legacy', q: 'tInH cu' });
    assert.deepEqual(first.provinces, [{ code: 'op', name: 'Tỉnh cũ', model: 'legacy' }]);
    assert.equal(api.list('districts', { provinceCode: 'op', q: 'huyen' }).districts?.length, 1);
    assert.equal(listWards({ provinceCode: 'op', districtCode: 'd', q: 'phuong trung' }).wards?.[0]?.code, 'ow');
    assert.equal(listWards({ provinceCode: 'op', wardCode: 'ow' }).wards?.[0]?.districtCode, 'd');
    assert.equal(listWards({ provinceCode: 'p', q: 'unknown' }).wards?.length, 0);
    const alias = listWards({ provinceCode: 'old-p', wardCode: 'old-w' });
    assert.equal(alias.alias?.targetWardCode, 'w');
    assert.doesNotMatch(JSON.stringify(alias), /carrierId|ghtk|evidence|wardId|districtId/);
    const invalidQueries: Record<string, string>[] = [{ provinceCode: 'op' }, { provinceCode: 'p', districtCode: 'd' },
      { provinceCode: 'op', wardCode: 'w' }, { provinceCode: 'op', districtCode: 'missing' }];
    for (const query of invalidQueries) {
      assert.throws(() => api.list('wards', query), /không hợp lệ/);
    }
    const next = snapshot(); next.provinces[1].name = 'Tỉnh B';
    publishCatalog(path, compileCatalog(next, previous()));
    assert.notEqual(api.list('provinces', {}).revision, first.revision);
    assert.throws(() => api.list('districts', { provinceCode: 'op', revision: first.revision }), /thay đổi/);
  } finally { clean(directory); }
});

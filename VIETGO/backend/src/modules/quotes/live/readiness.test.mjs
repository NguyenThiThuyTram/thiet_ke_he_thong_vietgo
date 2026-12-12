import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, runtimeSupported } from './readiness.mjs';

test('README runtime boundaries', () => {
  for (const version of ['24.13.0', '24.14.0', '25.0.0', 'garbage']) assert.equal(runtimeSupported(version), false);
  for (const version of ['24.14.1', 'v24.14.2', '24.15.0']) assert.equal(runtimeSupported(version), true);
});
test('missing and whitespace credentials are unavailable', () => {
  assert.equal(assess({ GHN_TOKEN: '  ' }, '24.14.1').present.GHN_TOKEN, false);
  assert.equal(assess({}, '24.14.1').environments.GHTK, 'MISSING');
});
test('official environments classified independently', () => {
  const result = assess({ GHN_BASE_URL: 'https://dev-online-gateway.ghn.vn', GHTK_BASE_URL: 'https://services.giaohangtietkiem.vn/' }, '24.14.1');
  assert.deepEqual(result.environments, { GHN: 'STAGING', GHTK: 'PRODUCTION' });
});
test('never disclose secret or arbitrary configured URL', () => {
  const result = assess({ GHN_TOKEN: 'private-canary', GHN_BASE_URL: 'https://user:private-canary@example.com/?token=private-canary' }, '24.14.1');
  assert.equal(JSON.stringify(result).includes('private-canary'), false);
  assert.equal(result.environments.GHN, 'UNVERIFIED');
});
test('credentials and supported Node cannot imply live acceptance', () => {
  const result = assess({ GHN_TOKEN: 'canary', GHN_SHOP_ID: '1', GHN_BASE_URL: 'https://online-gateway.ghn.vn', GHTK_TOKEN: 'canary', GHTK_BASE_URL: 'https://services.giaohangtietkiem.vn', GHTK_PARTNER_CODE: 'canary', CARRIER_QUOTE_CATALOG_PATH: 'local.json' }, '24.14.1');
  assert.ok(Object.values(result.present).every(Boolean));
  assert.equal(result.status, 'NOT_LIVE_VERIFIED');
  assert.ok(result.outstanding.includes('VERIFIED_ADDRESS_AND_SERVICE_CATALOG'));
});

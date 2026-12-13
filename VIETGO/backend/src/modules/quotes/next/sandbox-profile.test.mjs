import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sandboxProfile, ghnAccountProfile } from './sandbox-profile.mts';
const profile = () => ({ DATABASE_URL: 'postgresql://localhost/vietgo_quotes_sandbox', JWT_SECRET: 'synthetic-jwt-secret-for-policy-test-only',
  GHN_BASE_URL: 'https://dev-online-gateway.ghn.vn', GHN_TOKEN: 'synthetic-ghn-staging', GHN_SHOP_ID: '123',
  GHTK_BASE_URL: 'https://services-staging.ghtklab.com', GHTK_TOKEN: 'synthetic-ghtk-staging' });
test('sandbox profile requires explicit values and refuses production hosts/tokens', () => {
  assert.throws(() => sandboxProfile({}, profile()), /INCOMPLETE/);
  for (const key of ['GHN_TOKEN', 'GHTK_TOKEN']) assert.throws(() => sandboxProfile(profile(), { [key]: profile()[key] }), /PRODUCTION_TOKEN/);
  assert.throws(() => sandboxProfile({ ...profile(), GHN_BASE_URL: 'https://online-gateway.ghn.vn' }, {}), /HOST/);
  assert.throws(() => sandboxProfile({ ...profile(), GHTK_BASE_URL: 'https://services.giaohangtietkiem.vn' }, {}), /HOST/);
});
test('sandbox profile refuses shared/remote databases and unapproved production crosswalks', () => {
  for (const DATABASE_URL of ['postgresql://localhost/vietgo', 'postgresql://remote.invalid/vietgo_sandbox', 'http://localhost/vietgo_sandbox']) assert.throws(() => sandboxProfile({ ...profile(), DATABASE_URL }, {}), /DATABASE/);
  assert.throws(() => sandboxProfile(profile(), {}, true), /CATALOG/);
  assert.throws(() => sandboxProfile({ ...profile(), CARRIER_QUOTE_CATALOG_PATH: 'same.json' }, { CARRIER_QUOTE_CATALOG_PATH: 'same.json' }), /CATALOG/);
});
test('sandbox child environment has no ambient production/demo/partner fallback', () => {
  const env = sandboxProfile(profile(), { GHTK_PARTNER_CODE: 'production-partner', CARRIER_MODE: 'demo' });
  assert.equal(env.CARRIER_MODE, 'live'); assert.equal(env.GHTK_PARTNER_CODE, ''); assert.equal(env.CARRIER_QUOTE_CATALOG_PATH, '');
  assert.equal(env.GHN_TOKEN, 'synthetic-ghn-staging');
});
test('GHN account preflight is independent of GHTK, rejects ambient token, production host/token and wrong shop', () => {
  const input = { GHN_BASE_URL: 'https://dev-online-gateway.ghn.vn', GHN_SHOP_ID: '246323', GHN_TOKEN: 'synthetic-staging-only' };
  assert.equal(ghnAccountProfile(input, {}).shopId, '246323');
  assert.throws(() => ghnAccountProfile({ ...input, GHN_TOKEN: '' }, { GHN_TOKEN: 'synthetic-production' }), /TOKEN_REQUIRED/);
  assert.throws(() => ghnAccountProfile(input, { GHTK_TOKEN: input.GHN_TOKEN }), /PRODUCTION_TOKEN/);
  assert.throws(() => ghnAccountProfile({ ...input, GHN_SHOP_ID: '6834640' }, {}), /SHOP/);
  assert.throws(() => ghnAccountProfile({ ...input, GHN_BASE_URL: 'https://online-gateway.ghn.vn' }, {}), /HOST/);
});

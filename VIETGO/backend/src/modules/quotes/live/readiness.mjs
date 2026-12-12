import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parse } from 'dotenv';

const keys = ['GHN_BASE_URL', 'GHN_TOKEN', 'GHN_SHOP_ID', 'GHTK_BASE_URL', 'GHTK_TOKEN', 'GHTK_PARTNER_CODE', 'CARRIER_QUOTE_CATALOG_PATH'];
export function runtimeSupported(version) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return !!match && +match[1] === 24 && (+match[2] > 14 || (+match[2] === 14 && +match[3] >= 1));
}
function environment(value, production, staging) {
  if (!value) return 'MISSING';
  // Match an origin only: never print configured URLs, query strings or credentials.
  if (value === production || value === `${production}/`) return 'PRODUCTION';
  if (value === staging || value === `${staging}/`) return 'STAGING';
  return 'UNVERIFIED';
}
export function assess(env, version) {
  const present = Object.fromEntries(keys.map(key => [key, typeof env[key] === 'string' && /\S/u.test(env[key])]));
  return {
    runtimeSupported: runtimeSupported(version), present,
    environments: {
      GHN: environment(env.GHN_BASE_URL, 'https://online-gateway.ghn.vn', 'https://dev-online-gateway.ghn.vn'),
      GHTK: environment(env.GHTK_BASE_URL, 'https://services.giaohangtietkiem.vn', 'https://services-staging.ghtklab.com'),
    },
    status: 'NOT_LIVE_VERIFIED',
    // Configuration presence cannot establish permissions, mapping, integration or API success.
    outstanding: ['VERIFIED_ADDRESS_AND_SERVICE_CATALOG', 'AUTH_SESSION', 'CARRIER_CALLS_AND_DB_BROWSER_EVIDENCE'],
  };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const envPath = fileURLToPath(new URL('../../../../.env', import.meta.url));
  let local = {};
  try { local = parse(readFileSync(envPath)); }
  catch (error) { if (error.code !== 'ENOENT') throw new Error('Cannot read local backend configuration'); }
  const report = assess({ ...local, ...process.env }, process.version);
  console.log(JSON.stringify({ checkedAt: new Date().toISOString(), node: process.version, ...report }, null, 2));
  process.exitCode = 2; // Deliberately blocked until live evidence exists; not an acceptance runner.
}

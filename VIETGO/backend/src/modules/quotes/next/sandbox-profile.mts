import { resolve } from 'node:path';

export const sandboxHosts = { GHN_BASE_URL: 'https://dev-online-gateway.ghn.vn', GHTK_BASE_URL: 'https://services-staging.ghtklab.com' };
export const requiredSandboxKeys = ['DATABASE_URL', 'JWT_SECRET', 'GHN_BASE_URL', 'GHN_TOKEN', 'GHN_SHOP_ID', 'GHTK_BASE_URL', 'GHTK_TOKEN'] as const;
export function ghnAccountProfile(input: Record<string, string>, production: Record<string, string>) {
  if (input.GHN_BASE_URL !== sandboxHosts.GHN_BASE_URL) throw new Error('SANDBOX_HOST_REQUIRED');
  if (!input.GHN_TOKEN?.trim()) throw new Error('SANDBOX_TOKEN_REQUIRED');
  if ([production.GHN_TOKEN, production.GHTK_TOKEN].filter(Boolean).includes(input.GHN_TOKEN)) throw new Error('PRODUCTION_TOKEN_FORBIDDEN');
  if (input.GHN_SHOP_ID !== '246323') throw new Error('EXPECTED_SANDBOX_SHOP_REQUIRED');
  return { base: input.GHN_BASE_URL, token: input.GHN_TOKEN, shopId: input.GHN_SHOP_ID };
}
export function sandboxProfile(input: Record<string, string>, production: Record<string, string>, requireCatalog = false): NodeJS.ProcessEnv {
  if (requiredSandboxKeys.some(k => !input[k]?.trim())) throw new Error('SANDBOX_CONFIGURATION_INCOMPLETE');
  for (const [key, host] of Object.entries(sandboxHosts)) if (input[key] !== host) throw new Error('SANDBOX_HOST_REQUIRED');
  // Never inherit a production credential, even when only one sandbox field is absent.
  const productionTokens = [production.GHN_TOKEN, production.GHTK_TOKEN].filter(Boolean);
  if ([input.GHN_TOKEN, input.GHTK_TOKEN].some(v => productionTokens.includes(v))) throw new Error('PRODUCTION_TOKEN_FORBIDDEN');
  if (!/^\d+$/.test(input.GHN_SHOP_ID) || BigInt(input.GHN_SHOP_ID) < 1n) throw new Error('SANDBOX_SHOP_REQUIRED');
  const db = new URL(input.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(db.protocol) || !['127.0.0.1', 'localhost'].includes(db.hostname) || !/^\/vietgo_[a-z0-9_]*sandbox[a-z0-9_]*$/.test(db.pathname)) throw new Error('DEDICATED_LOCAL_SANDBOX_DATABASE_REQUIRED');
  if (Buffer.byteLength(input.JWT_SECRET) < 32) throw new Error('SANDBOX_JWT_SECRET_REQUIRED');
  const catalog = input.CARRIER_QUOTE_CATALOG_PATH?.trim() ?? '';
  if (requireCatalog && (!catalog || input.SANDBOX_CATALOG_VERIFIED !== '1')) throw new Error('VERIFIED_SANDBOX_CATALOG_REQUIRED');
  if (catalog && production.CARRIER_QUOTE_CATALOG_PATH && resolve(catalog) === resolve(production.CARRIER_QUOTE_CATALOG_PATH)) throw new Error('PRODUCTION_CATALOG_FORBIDDEN');
  // A small, explicit environment: no ambient production tokens or demo-mode fallback.
  return { NODE_ENV: 'development', CARRIER_MODE: 'live', DATABASE_URL: input.DATABASE_URL, JWT_SECRET: input.JWT_SECRET,
    ...Object.fromEntries(['GHN_BASE_URL', 'GHN_TOKEN', 'GHN_SHOP_ID', 'GHTK_BASE_URL', 'GHTK_TOKEN'].map(k => [k, input[k]])),
    GHTK_PARTNER_CODE: input.GHTK_PARTNER_CODE ?? '', CARRIER_QUOTE_CATALOG_PATH: catalog,
    CARRIER_REQUEST_TIMEOUT_MS: '9500', JWT_ACCESS_TTL: '1h' };
}

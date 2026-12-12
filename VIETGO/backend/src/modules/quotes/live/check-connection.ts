import 'reflect-metadata';
import 'dotenv/config';
import { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient } from '../../../integrations/carriers/carrier-http.client.js';
import { baseUrl, object } from '../../../integrations/carriers/quote-transport.js';

// Read-only account checks. Never serialize headers, URLs with queries, response body or errors.
const env = new EnvService(), http = new CarrierHttpClient(env);
for (const carrier of ['GHN', 'GHTK'] as const) {
  const startedAt = new Date().toISOString(), begin = Date.now();
  const configured = carrier === 'GHN' ? !!(env.ghnBaseUrl && env.ghnToken && env.ghnShopId) : !!(env.ghtkBaseUrl && env.ghtkToken);
  if (!configured) { console.log(JSON.stringify({ carrier, startedAt, status: 'MISSING_CONFIGURATION', requestSent: false })); process.exitCode = 2; continue; }
  try {
    const base = carrier === 'GHN' ? baseUrl(env.ghnBaseUrl, ['https://online-gateway.ghn.vn', 'https://dev-online-gateway.ghn.vn'])
      : baseUrl(env.ghtkBaseUrl, ['https://services.giaohangtietkiem.vn', 'https://services-staging.ghtklab.com']);
    const path = carrier === 'GHN' ? '/shiip/public-api/v2/shop/all?offset=0&limit=200' : '/services/shipment/list_pick_add';
    const headers: Record<string, string> = { Token: carrier === 'GHN' ? env.ghnToken : env.ghtkToken };
    if (carrier === 'GHTK' && env.ghtkPartnerCode) headers['X-Client-Source'] = env.ghtkPartnerCode;
    const response = object(await http.requestJson(`${base}${path}`, { method: 'GET', headers }));
    const businessSuccess = carrier === 'GHN' ? response.code === 200 : response.success === true;
    let configuredShopFound: boolean | undefined;
    if (carrier === 'GHN' && businessSuccess) {
      const shops = object(response.data).shops;
      configuredShopFound = Array.isArray(shops) && shops.some(s => String(object(s)._id) === env.ghnShopId && object(s).status === 1);
    }
    console.log(JSON.stringify({ carrier, startedAt, elapsedMs: Date.now() - begin, path: path.split('?')[0],
      status: businessSuccess ? 'ACCOUNT_READ_OK' : 'CARRIER_REJECTED', configuredShopFound,
      note: 'Account read only; fee permission and live quotes are not verified' }));
    if (!businessSuccess || configuredShopFound === false) process.exitCode = 2;
  } catch { console.log(JSON.stringify({ carrier, startedAt, elapsedMs: Date.now() - begin, status: 'CONNECTION_FAILED' })); process.exitCode = 2; }
}

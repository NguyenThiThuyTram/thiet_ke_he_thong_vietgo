import 'reflect-metadata';
import 'dotenv/config';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient } from '../../../integrations/carriers/carrier-http.client.js';
import { CarrierQuoteCatalog, validateCatalog } from '../../../integrations/carriers/quote-catalog.js';
import { pickupAddressHash } from '../../../integrations/carriers/ghtk/ghtk.adapter.js';
import { baseUrl, object } from '../../../integrations/carriers/quote-transport.js';

const env = new EnvService(), http = new CarrierHttpClient(env), catalog = new CarrierQuoteCatalog(env).load();
const base = baseUrl(env.ghtkBaseUrl, ['https://services.giaohangtietkiem.vn', 'https://services-staging.ghtklab.com']);
const headers: Record<string, string> = { Token: env.ghtkToken };
if (env.ghtkPartnerCode) headers['X-Client-Source'] = env.ghtkPartnerCode;
const area = catalog.addresses.find(a => a.wardName === 'Phường Thủ Đức' && a.provinceName === 'Hồ Chí Minh');
if (!area?.ghtk) throw new Error('Verified administrative mapping required');
const query = new URLSearchParams({ province: area.ghtk.province, district: area.ghtk.district!, ward_street: area.ghtk.ward });
const addressResponse = object(await http.requestJson(`${base}/services/address/getAddressLevel4?${query}`, { headers }));
const serialized = JSON.stringify(addressResponse.data ?? []);
if (addressResponse.success !== true || !serialized.includes('Võ Văn Ngân') || !serialized.includes('Đặng Văn Bi')) throw new Error('Public streets not confirmed by GHTK');
area.ghtk.streets = ['Đường Võ Văn Ngân', 'Đường Đặng Văn Bi'];
const warehouseResponse = object(await http.requestJson(`${base}/services/shipment/list_pick_add`, { headers }));
if (warehouseResponse.success !== true || !Array.isArray(warehouseResponse.data)) throw new Error('Warehouse read failed');
const matching = warehouseResponse.data.map(object).filter(w => typeof w.address === 'string' && w.address.includes('Phường Thủ Đức'));
catalog.ghtkRegisteredPickups = matching.map(w => ({ provinceCode: area.provinceCode, wardCode: area.wardCode,
  addressSha256: pickupAddressHash(String(w.address)), pickAddressId: String(w.pick_address_id), evidence: `Own GHTK account list_pick_add ${new Date().toISOString()}; use only exact normalized address match, never transfer to GHN` }));
validateCatalog(catalog); writeFileSync(env.carrierQuoteCatalogPath, JSON.stringify(catalog, null, 2), { mode: 0o600 });
const file = join(tmpdir(), 'vietgo-quotes-live-local', 'requested-input.json');
const input = JSON.parse(readFileSync(file, 'utf8'));
input.sender = { ...input.sender, address: 'Đường Võ Văn Ngân, Phường Thủ Đức, Hồ Chí Minh', provinceCode: area.provinceCode, wardCode: area.wardCode };
input.receiver = { ...input.receiver, address: 'Đường Đặng Văn Bi, Phường Thủ Đức, Hồ Chí Minh', provinceCode: area.provinceCode, wardCode: area.wardCode };
writeFileSync(file, JSON.stringify(input, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: 'GHTK_PUBLIC_STREETS_VERIFIED', streetCount: 2, matchingOwnWarehouses: matching.length,
  warehouseRawAddressPersisted: false, publicRoute: 'Vo Van Ngan → Dang Van Bi', shapeEvidence: 'https://pro-docs.ghtk.vn/3-shipping_api/#32-calculate-shipping-fee-api' }));

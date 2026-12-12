import 'reflect-metadata';
import 'dotenv/config';
import { mkdirSync, writeFileSync, readFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { EnvService } from '../../../config/env.service.js';
import { CarrierHttpClient } from '../../../integrations/carriers/carrier-http.client.js';
import { baseUrl, object } from '../../../integrations/carriers/quote-transport.js';
import { validateCatalog, type QuoteCatalog } from '../../../integrations/carriers/quote-catalog.js';

// Administrative locations only, verified against the carrier catalog. No warehouse street/PII.
// This is a local catalog builder, never called by QuotesService; it does not mutate the DB.
const env = new EnvService(), http = new CarrierHttpClient(env);
const base = baseUrl(env.ghnBaseUrl, ['https://online-gateway.ghn.vn', 'https://dev-online-gateway.ghn.vn']);
const headers = { Token: env.ghnToken, ShopId: env.ghnShopId };
const provinces = object(await http.requestJson(`${base}/shiip/public-api/v3/master-data/province/all?offset=0&limit=200`, { headers })).data;
if (!Array.isArray(provinces)) throw new Error('Invalid carrier province catalog');
const locations = [{ province: 'Hồ Chí Minh', ward: 'Phường Thủ Đức', ghtkProvince: 'TP Hồ Chí Minh', district: 'Thủ Đức' },
  { province: 'Hà Nội', ward: 'Phường Ba Đình', ghtkProvince: 'Hà Nội', district: 'Ba Đình' },
  { province: 'Đồng Nai', ward: 'Phường Trấn Biên', ghtkProvince: 'Đồng Nai', district: 'Biên Hòa' }];
const catalog: QuoteCatalog = { version: 1, addresses: [], services: [
  { carrier: 'GHN', serviceTypeId: 2, serviceCode: 'GHN-TYPE-2', serviceName: 'Hàng nhẹ', evidence: 'Production available-services returned service_type_id=2 on2026-12-12' },
  { carrier: 'GHTK', transport: 'road', serviceCode: 'GHTK-ROAD', serviceName: 'Đường bộ', evidence: 'Production fee transport=road, delivery=true on2026-12-12; fee.name is not service identity' },
] };
for (const location of locations) {
  const province = provinces.map(object).find(p => p.name === location.province && p.status === 1);
  if (!province) throw new Error('Verified province not found');
  const wards = object(await http.requestJson(`${base}/shiip/public-api/v3/master-data/ward/all-by-province-id?province_id=${province._id}&offset=0&limit=200`, { headers })).data;
  if (!Array.isArray(wards)) throw new Error('Invalid carrier ward catalog');
  const ward = wards.map(object).find(w => w.name === location.ward && w.status === 1 && w.parent_id === province._id);
  if (!ward || !Number.isSafeInteger(ward._id)) throw new Error('Verified ward not found');
  catalog.addresses.push({ provinceCode: `ghn-v3:${province._id}`, wardCode: `ghn-v3:${ward._id}`,
    provinceName: location.province, wardName: location.ward,
    evidence: `GHN production v3 catalog ${new Date().toISOString()}; GHTK Ba Dinh route delivery=true, Tran Bien route delivery=false on2026-12-12. Codes explicitly namespaced to GHN source, not national codes.`,
    ghn: { wardId: Number(ward._id) }, ghtk: { province: location.ghtkProvince, ward: location.ward, district: location.district } });
}
validateCatalog(catalog);
const directory = join(tmpdir(), 'vietgo-quotes-live-local'); mkdirSync(directory, { recursive: true, mode: 0o700 });
const file = join(directory, 'verified-catalog.json'); writeFileSync(file, JSON.stringify(catalog, null, 2), { mode: 0o600 });
const sender = catalog.addresses.find(a => a.wardName === 'Phường Thủ Đức')!, receiver = catalog.addresses.find(a => a.wardName === 'Phường Trấn Biên')!;
const contact = (area: typeof sender, name: string, phone: string) => ({ name, phone, address: `${area.wardName}, ${area.provinceName}`,
  provinceCode: area.provinceCode, wardCode: area.wardCode });
writeFileSync(join(directory, 'requested-input.json'), JSON.stringify({ sender: contact(sender, 'Người gửi kiểm thử', '0000000001'),
  receiver: contact(receiver, 'Người nhận kiểm thử', '0000000002'),
  parcel: { description: 'Quần áo', weightGrams: 500, lengthCm: 20, widthCm: 15, heightCm: 10, declaredValue: '200000', items: [{ name: 'Quần áo', quantity: 1 }] },
  payer: 'SHOP', codAmount: '0' }, null, 2), { mode: 0o600 });
const dotenv = readFileSync('.env', 'utf8');
// Retain all existing secret lines byte-for-byte; only append a non-secret catalog location if absent.
if (!/^CARRIER_QUOTE_CATALOG_PATH=.+$/m.test(dotenv)) appendFileSync('.env', `\nCARRIER_QUOTE_CATALOG_PATH=${JSON.stringify(file)}\n`);
console.log(JSON.stringify({ status: 'LOCAL_CATALOG_READY', addresses: catalog.addresses.length, services: catalog.services.length,
  codeNamespace: 'ghn-v3 (explicit source identifiers; not national administrative codes)', databaseMutated: false }));

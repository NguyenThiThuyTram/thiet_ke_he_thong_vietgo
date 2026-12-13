import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { ghnAccountProfile } from './sandbox-profile.mts';

// Read-only, independent of GHTK onboarding and database setup. Never load ambient credentials.
const profile = parse(readFileSync('.env.sandbox.local'));
const production = parse(readFileSync('.env'));
try {
  ghnAccountProfile(profile, production);
  const response = await fetch(`${profile.GHN_BASE_URL}/shiip/public-api/v2/shop/all?offset=0&limit=200`, {
    headers: { Token: profile.GHN_TOKEN }, signal: AbortSignal.timeout(9500), redirect: 'error',
  });
  if (!response.ok) throw new Error('ACCOUNT_HTTP_REJECTED');
  const body = await response.json() as { code?: number; data?: { shops?: Record<string, unknown>[] } };
  const shop = body.data?.shops?.find(s => String(s._id) === profile.GHN_SHOP_ID);
  console.log(JSON.stringify({ environment: 'GHN_SANDBOX', httpStatus: response.status,
    accountRead: body.code === 200, expectedShopFound: !!shop, active: shop?.status === 1,
    warehouseAddressPresent: typeof shop?.address === 'string' && !!shop.address.trim(),
    districtId: typeof shop?.district_id === 'number' ? shop.district_id : null,
    wardCode: typeof shop?.ward_code === 'string' ? shop.ward_code : null,
    wardIdV2: shop?.ward_id_v2 ?? null, feePermissionVerified: false, bookingRequests: 0,
    note: 'Warehouse name/address omitted; administrative IDs still require master-data verification' }));
  if (body.code !== 200 || !shop || shop.status !== 1) process.exitCode = 2;
  if (process.argv.includes('--fee') && body.code === 200 && shop?.status === 1) {
    const call = async (path: string, payload?: Record<string, unknown>) => {
      const r = await fetch(profile.GHN_BASE_URL + path, { method: payload ? 'POST' : 'GET',
        headers: { Token: profile.GHN_TOKEN, ShopId: profile.GHN_SHOP_ID, 'Content-Type': 'application/json' },
        ...(payload ? { body: JSON.stringify(payload) } : {}), signal: AbortSignal.timeout(9500), redirect: 'error' });
      const b = await r.json() as { code?: number; data?: unknown };
      if (!r.ok || b.code !== 200) throw new Error('SANDBOX_MASTER_OR_FEE_REJECTED');
      return b.data;
    };
    const districtId = Number(shop.district_id), wardCode = String(shop.ward_code);
    // The shop response can omit province_id; the all-district catalogue is authoritative.
    const districts = await call('/shiip/public-api/master-data/district') as Record<string, unknown>[];
    const matchedDistrict = districts.find(d => Number(d.DistrictID) === districtId);
    if (!matchedDistrict) throw new Error('WAREHOUSE_DISTRICT_NOT_VERIFIED');
    const wards = await call('/shiip/public-api/master-data/ward', { district_id: districtId }) as Record<string, unknown>[];
    const ward = wards.find(w => String(w.WardCode) === wardCode);
    if (!ward) throw new Error('WAREHOUSE_WARD_NOT_VERIFIED');
    const services = await call('/shiip/public-api/v2/shipping-order/available-services', {
      shop_id: Number(profile.GHN_SHOP_ID), from_district: districtId, to_district: districtId,
    }) as Record<string, unknown>[];
    const service = services.find(s => Number(s.service_type_id) === 2);
    if (!service) throw new Error('SANDBOX_LIGHT_SERVICE_UNAVAILABLE');
    const fee = await call('/shiip/public-api/v2/shipping-order/fee', {
      from_district_id: districtId, from_ward_code: wardCode, to_district_id: districtId, to_ward_code: wardCode,
      service_id: service.service_id, service_type_id: 2, weight: 500, length: 20, width: 15, height: 10,
      insurance_value: 200000, cod_value: 0,
    }) as Record<string, unknown>;
    const proof = { checkedAt: new Date().toISOString(), environment: 'GHN_SANDBOX', shopId: profile.GHN_SHOP_ID,
      accountActive: true, districtId, districtName: matchedDistrict.DistrictName, wardCode, wardName: ward.WardName,
      warehouseAddressPresent: typeof shop.address === 'string' && !!shop.address.trim(),
      uitStreetAddressIndependentlyVerified: false,
      route: 'Registered warehouse ward to same verified ward; not evidence of interprovince coverage',
      serviceId: service.service_id, serviceTypeId: 2, parcel: { grams: 500, cm: [20, 15, 10], declaredValue: 200000, cod: 0 },
      total: typeof fee.total === 'number' ? fee.total : null, serviceFee: typeof fee.service_fee === 'number' ? fee.service_fee : null,
      insuranceFee: typeof fee.insurance_fee === 'number' ? fee.insurance_fee : null,
      eta: null, bookingRequests: 0, databasePersistenceVerified: false, productionFallback: false };
    writeFileSync('src/modules/quotes/evidence/ni-ghn-sandbox.json', JSON.stringify(proof, null, 2));
    console.log(JSON.stringify(proof));
    if (proof.total === null) process.exitCode = 2;
  }
} catch (error) {
  console.log(JSON.stringify({ environment: 'GHN_SANDBOX', status: 'BLOCKED',
    code: error instanceof Error && /^[A-Z_]+$/.test(error.message) ? error.message : 'ACCOUNT_PROBE_FAILED',
    productionFallback: false, bookingRequests: 0 }));
  process.exitCode = 2;
}

import { createHash } from 'node:crypto';
import { validateSnapshot, type NationwideSnapshot } from '../../modules/quotes/catalog/catalog-model.js';
import { Inject, Injectable } from '@nestjs/common';
import { readFileSync, statSync } from 'node:fs';
import { EnvService } from '../../config/env.service.js';
import type { ContactAddress } from './interfaces/carrier-adapter.js';

export type AddressMapping = {
  provinceCode: string; wardCode: string; provinceName: string; wardName: string; evidence: string;
  districtName?: string; ghnUnavailable?: boolean;
  ghn?: { wardId: number } | { districtId: number; wardCode: string };
  ghtk?: { province: string; ward: string; district?: string; streets?: string[] };
};
export type ServiceMapping = { carrier: 'GHN' | 'GHTK'; serviceCode: string; serviceName: string; evidence: string;
  serviceTypeId?: number; transport?: 'road' | 'fly' };
export type QuoteCatalog = { version: 1; addresses: AddressMapping[]; services: ServiceMapping[];
  nationwide?: NationwideSnapshot;
  ghtkEnvironment?: 'PRODUCTION' | 'SANDBOX';
  emptyDistricts?: { code: string; name: string; provinceCode: string }[];
  ghtkRegisteredPickups?: Array<{ provinceCode: string; wardCode: string; addressSha256: string; pickAddressId: string; evidence: string }>;
  // Only use after the account owner has evidence that fee.fee is inclusive, never infer this.
  ghtkInclusiveFeeEvidence?: string };
const text = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
export class QuoteMappingError extends Error { constructor() { super('Carrier quote mapping is missing or invalid'); } }
export function validateCatalog(value: unknown): QuoteCatalog {
  const v = value as QuoteCatalog;
  if (!v || v.version !== 1 || !Array.isArray(v.addresses) || !Array.isArray(v.services)) throw new QuoteMappingError();
  const addresses = new Set<string>(); const services = new Set<string>(); const serviceCodes = new Set<string>();
  for (const a of v.addresses) {
    if (!a || ![a.provinceCode, a.wardCode, a.provinceName, a.wardName, a.evidence].every(text)) throw new QuoteMappingError();
    if (a.districtName !== undefined && !text(a.districtName)) throw new QuoteMappingError();
    const key = JSON.stringify([a.provinceCode, a.wardCode]);
    if (addresses.has(key)) throw new QuoteMappingError(); addresses.add(key);
    if (a.ghn && !('wardId' in a.ghn ? positive(a.ghn.wardId) : positive(a.ghn.districtId) && text(a.ghn.wardCode))) throw new QuoteMappingError();
    if (a.ghtk && (!text(a.ghtk.province) || !text(a.ghtk.ward) || (a.ghtk.district !== undefined && !text(a.ghtk.district)))) throw new QuoteMappingError();
    if (a.ghtk?.streets !== undefined && (!Array.isArray(a.ghtk.streets) || !a.ghtk.streets.every(text))) throw new QuoteMappingError();
  }
  for (const s of v.services) {
    if (!s || ![s.serviceCode, s.serviceName, s.evidence].every(text) || s.serviceCode.length > 60 || s.serviceName.length > 100
      || !['GHN', 'GHTK'].includes(s.carrier) || (s.carrier === 'GHN' ? !positive(s.serviceTypeId) : !['road', 'fly'].includes(s.transport ?? ''))) throw new QuoteMappingError();
    // One approved internal mapping per carrier request service; no duplicate rates.
    const key = `${s.carrier}:${s.serviceTypeId ?? s.transport}`;
    if (services.has(key)) throw new QuoteMappingError(); services.add(key);
    const code = `${s.carrier}:${s.serviceCode}`;
    if (serviceCodes.has(code)) throw new QuoteMappingError(); serviceCodes.add(code);
  }
  if (v.ghtkInclusiveFeeEvidence !== undefined && !text(v.ghtkInclusiveFeeEvidence)) throw new QuoteMappingError();
  if (v.ghtkRegisteredPickups !== undefined && (!Array.isArray(v.ghtkRegisteredPickups) || v.ghtkRegisteredPickups.some(p => !p || ![p.provinceCode, p.wardCode, p.pickAddressId, p.evidence].every(text) || !/^[a-f0-9]{64}$/.test(p.addressSha256)))) throw new QuoteMappingError();
  return v;
}

export const locationKey = (province: string, ward: string) => JSON.stringify([province, ward]);
type Named = { code: string; name: string };
type District = Named & { provinceCode: string; unavailable?: boolean };
type Ward = Named & { provinceCode: string; districtCode?: string; ghnUnavailable?: boolean };
export const normalizedArea = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
export const legacyAreaKey = (province: string, district: string, ward: string) =>
  JSON.stringify([province, normalizedArea(district), normalizedArea(ward)]);
const indexes = new WeakMap<QuoteCatalog, ReturnType<typeof buildIndex>>();

function buildIndex(value: QuoteCatalog) {
  const mappings = new Map(value.addresses.map(a => [locationKey(a.provinceCode, a.wardCode), a]));
  const revision = createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);
  const snapshot = value.nationwide && validateSnapshot(value.nationwide);
  const hybrid = !snapshot && value.addresses.some(a => a.provinceCode.startsWith('sb-'));
  const environment = snapshot?.environment ?? (hybrid ? 'SANDBOX' : undefined);
  // Pre-profile v1 hybrid files carry Sandbox keys and production GHTK mappings.
  const ghtkEnvironment = value.ghtkEnvironment ?? 'PRODUCTION';
  if (!['SANDBOX', 'PRODUCTION'].includes(ghtkEnvironment)) throw new QuoteMappingError();
  const provinces = new Map<string, Named & { model: 'legacy' | 'new' }>();
  const districts = new Map<string, District>();
  const wards = new Map<string, Ward>();
  const byProvince = new Map<string, District[]>(), byParent = new Map<string, Ward[]>();
  const legacyAreas = new Map<string, AddressMapping | null>();
  const unsupported = new Set<string>();
  function district(row: District) {
    const prior = districts.get(row.code);
    if (prior) {
      if (prior.provinceCode !== row.provinceCode || prior.name !== row.name || prior.unavailable !== row.unavailable) throw new QuoteMappingError();
      return;
    }
    if (!text(row.name) || !text(row.code) || provinces.get(row.provinceCode)?.model !== 'legacy') throw new QuoteMappingError();
    districts.set(row.code, row);
    const list = byProvince.get(row.provinceCode) ?? [];
    list.push(row); byProvince.set(row.provinceCode, list);
  }
  function ward(row: Ward) {
    const parent = row.districtCode ?? row.provinceCode;
    if (wards.has(row.code) || !mappings.has(locationKey(row.provinceCode, row.code))) throw new QuoteMappingError();
    wards.set(row.code, row);
    const list = byParent.get(parent) ?? [];
    list.push(row); byParent.set(parent, list);
  }
  if (snapshot) {
    for (const { code, name, model } of snapshot.provinces) provinces.set(code, { code, name, model });
    for (const { code, name, provinceCode, unavailable } of snapshot.districts) district({ code, name, provinceCode, unavailable });
    for (const { code, name, provinceCode, districtCode, supportType } of snapshot.wards) {
      if (supportType === 0) unsupported.add(code);
      ward({ code, name, provinceCode, districtCode, ghnUnavailable: supportType === 0 });
    }
  } else if (hybrid) {
    for (const a of value.addresses) {
      const { provinceCode, provinceName, wardCode, wardName, ghn } = a;
      if (!ghn || !/^sb-[no]-p-[1-9]\d*$/.test(provinceCode)) throw new QuoteMappingError();
      const legacy = 'districtId' in ghn;
      if (legacy !== provinceCode.startsWith('sb-o-') || wardCode !== (legacy ?
        `sb-o-w-${ghn.districtId}-${ghn.wardCode}` : `sb-n-w-${ghn.wardId}`)) throw new QuoteMappingError();
      const prior = provinces.get(provinceCode);
      if (prior && prior.name !== provinceName) throw new QuoteMappingError();
      if (!prior) provinces.set(provinceCode, { code: provinceCode, name: provinceName, model: legacy ? 'legacy' : 'new' });
      const districtCode = legacy ? `sb-o-d-${ghn.districtId}` : undefined;
      if (districtCode) {
        district({ code: districtCode, name: a.districtName ?? '', provinceCode });
        const key = legacyAreaKey(provinceName, a.districtName!, wardName);
        legacyAreas.set(key, legacyAreas.has(key) ? null : a);
      }
      ward({ code: wardCode, name: wardName, provinceCode, districtCode, ghnUnavailable: a.ghnUnavailable || undefined });
    }
    for (const { code, name, provinceCode } of value.emptyDistricts ?? []) district({ code, name, provinceCode, unavailable: true });
  }
  const aliases = new Map<string, Ward>();
  for (const a of snapshot?.aliases ?? []) {
    const target = wards.get(a.targetWardCode);
    const key = locationKey(a.provinceCode, a.wardCode);
    if (!target || target.provinceCode !== a.targetProvinceCode || aliases.has(key)) throw new QuoteMappingError();
    aliases.set(key, target);
    if (!mappings.has(key)) mappings.set(key, mappings.get(locationKey(target.provinceCode, target.code))!);
  }
  return { mappings, legacyAreas, revision, environment, ghtkEnvironment, provinces, districts, wards, byProvince, byParent, aliases, unsupported };
}

export function catalogIndex(value: QuoteCatalog) {
  const cached = indexes.get(value);
  if (cached) return cached;
  const index = buildIndex(value);
  indexes.set(value, index);
  return index;
}

@Injectable()
export class CarrierQuoteCatalog {
  private cached?: { stamp: string; value: QuoteCatalog };
  constructor(@Inject(EnvService) private readonly env: EnvService) {}
  load(): QuoteCatalog {
    try {
      const path = this.env.carrierQuoteCatalogPath, stat = statSync(path, { bigint: true });
      const stamp = [path, stat.ino, stat.mtimeNs, stat.ctimeNs, stat.size].join(':');
      if (this.cached?.stamp === stamp) return this.cached.value;
      const value = validateCatalog(JSON.parse(readFileSync(path, 'utf8')));
      catalogIndex(value);
      this.cached = { stamp, value };
      return value;
    } catch { throw new QuoteMappingError(); }
  }
  index() { return catalogIndex(this.load()); }
  address(catalog: QuoteCatalog, contact: ContactAddress): AddressMapping {
    const result = catalogIndex(catalog).mappings.get(locationKey(contact.provinceCode, contact.wardCode));
    if (!result) throw new QuoteMappingError();
    return result;
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { readFileSync, statSync } from 'node:fs';
import { EnvService } from '../../config/env.service.js';
import type { ContactAddress } from './interfaces/carrier-adapter.js';

export type AddressMapping = {
  provinceCode: string; wardCode: string; provinceName: string; wardName: string; evidence: string;
  districtName?: string;
  ghn?: { wardId: number } | { districtId: number; wardCode: string };
  ghtk?: { province: string; ward: string; district?: string; streets?: string[] };
};
export type ServiceMapping = { carrier: 'GHN' | 'GHTK'; serviceCode: string; serviceName: string; evidence: string;
  serviceTypeId?: number; transport?: 'road' | 'fly' };
export type QuoteCatalog = { version: 1; addresses: AddressMapping[]; services: ServiceMapping[];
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
@Injectable()
export class CarrierQuoteCatalog {
  private cached?: { path: string; modified: number; size: number; value: QuoteCatalog };
  constructor(@Inject(EnvService) private readonly env: EnvService) {}
  load(): QuoteCatalog {
    try {
      const path = this.env.carrierQuoteCatalogPath, stat = statSync(path);
      if (this.cached?.path === path && this.cached.modified === stat.mtimeMs && this.cached.size === stat.size) return this.cached.value;
      const value = validateCatalog(JSON.parse(readFileSync(path, 'utf8')));
      this.cached = { path, modified: stat.mtimeMs, size: stat.size, value }; return value;
    }
    catch { throw new QuoteMappingError(); }
  }
  address(catalog: QuoteCatalog, contact: ContactAddress): AddressMapping {
    const result = catalog.addresses.find(a => a.provinceCode === contact.provinceCode && a.wardCode === contact.wardCode);
    if (!result) throw new QuoteMappingError();
    return result;
  }
}

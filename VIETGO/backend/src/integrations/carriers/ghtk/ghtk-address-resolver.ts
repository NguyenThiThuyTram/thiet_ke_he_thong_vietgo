import { createHash } from 'node:crypto';
import type { AddressMapping } from '../quote-catalog.js';
import { verifiedLegacyTarget } from './ghtk-legacy-crosswalk.js';

type Node = { name: string; type: number };
export type ParsedAddress = { success: boolean; data?: { province?: Node; district?: Node; ward?: Node; hamlet?: Node } };
export type Resolution = { status: 'RESOLVED'; mapping: NonNullable<AddressMapping['ghtk']>; source: string; checkedAt: string; physicalLocationVerified: false }
  | { status: 'UNVERIFIED' | 'MISMATCH'; errorCode: 'CARRIER_MAPPING_MISSING' | 'INVALID_ADDRESS' };
const source = 'https://pro-docs.ghtk.vn/4_api_services/#49-api-get-parse-address';
const name = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
const provinceName = (value: string) => name(value).replace(/^(tp\.?|thành phố|tỉnh)\s+/u, '');

// Parse success is not sufficient: the documented API can echo a ward for an unknown street.
// No old/new fuzzy joins. Administrative agreement does NOT verify a house or a physical pickup.
export function resolveGhtkAddress(expected: { province: string; ward: string; model: 'new' | 'legacy'; district?: string }, response: ParsedAddress): Resolution {
  const data = response.data;
  if (response?.success !== true || !data || [data.province, data.ward, data.district, data.hamlet].some(node => typeof node?.name !== 'string' || !node.name.trim())) {
    return { status: 'UNVERIFIED', errorCode: 'CARRIER_MAPPING_MISSING' };
  }
  if (!data.province || !data.ward || !data.district) return { status: 'UNVERIFIED', errorCode: 'CARRIER_MAPPING_MISSING' };
  let converted = false;
  let evidence = source;
  if (expected.model === 'legacy' && name(data.district.name) === name(data.ward.name)) {
    const target = verifiedLegacyTarget(expected.province, expected.district, expected.ward);
    if (!target) return { status: 'UNVERIFIED', errorCode: 'CARRIER_MAPPING_MISSING' };
    // A provider parse alone never authorizes a cross-model conversion. Require
    // the independently sourced whole-ward merge AND recognized detail above.
    if (provinceName(expected.province) !== provinceName(data.province.name) || name(target.newWard) !== name(data.ward.name)) {
      return { status: 'MISMATCH', errorCode: 'INVALID_ADDRESS' };
    }
    converted = true;
    evidence += `; ${target.source} Article1 clause${target.clause}`;
  }
  if (!converted && (provinceName(expected.province) !== provinceName(data.province.name) || name(expected.ward) !== name(data.ward.name)
    || expected.model === 'legacy' && (!expected.district || name(expected.district) !== name(data.district.name)))) {
    return { status: 'MISMATCH', errorCode: 'INVALID_ADDRESS' };
  }
  // Fee endpoint uses bare current ward names in district for the tested two-tier response.
  // Keep legacy district names untouched. This is syntax normalization, never a crosswalk.
  const district = (expected.model === 'new' || converted) && name(data.district.name) === name(data.ward.name)
    ? data.district.name.replace(/^(Phường|Xã)\s+/u, '') : data.district.name;
  return { status: 'RESOLVED', mapping: { province: data.province.name, ward: data.ward.name, district },
    source: evidence, checkedAt: new Date().toISOString(), physicalLocationVerified: false };
}

// Account/environment/version-scoped, in-memory cache. No raw address or token is persisted.
// The callback must use the shared carrier transport and the carrier's remaining deadline.
export class GhtkResolutionCache {
  private entries = new Map<string, { until: number; value: Resolution }>();
  private pending = new Map<string, Promise<Resolution>>();
  constructor(private readonly now = Date.now) {}
  async resolve(scope: string, address: string, load: () => Promise<Resolution>): Promise<Resolution> {
    const key = createHash('sha256').update(scope + '\0' + address.normalize('NFC')).digest('hex');
    const cached = this.entries.get(key);
    if (cached && cached.until > this.now()) return structuredClone(cached.value);
    const pending = this.pending.get(key); if (pending) return structuredClone(await pending);
    const request = load().then(value => {
      if (this.entries.size >= 500) this.entries.delete(this.entries.keys().next().value!);
      this.entries.set(key, { value: structuredClone(value), until: this.now() + (value.status === 'RESOLVED' ? 86_400_000 : 60_000) });
      return value;
    });
    this.pending.set(key, request);
    try { return structuredClone(await request); } finally { this.pending.delete(key); }
  }
}

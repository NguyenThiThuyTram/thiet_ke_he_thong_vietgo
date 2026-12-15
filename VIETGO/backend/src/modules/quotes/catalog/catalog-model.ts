import type { QuoteCatalog } from '../../../integrations/carriers/quote-catalog.js';

export type Province = { code: string; name: string; model: 'new' | 'legacy'; carrierId: number };
export type District = { code: string; provinceCode: string; name: string; carrierId: number; unavailable?: boolean };
export type Ward = { code: string; provinceCode: string; districtCode?: string; name: string; supportType?: number;
  ghn: { wardId: number } | { districtId: number; wardCode: string }; ghtk?: { province: string; district?: string; ward: string; streets?: string[] } };
export type NationwideSnapshot = { version: 2; environment: 'PRODUCTION' | 'SANDBOX'; generatedAt: string;
  carrierEnvironments?: { GHN: 'PRODUCTION' | 'SANDBOX'; GHTK: 'PRODUCTION' | 'SANDBOX' };
  source: string; sourceModel: string; sourceFetchedAt?: string; provinces: Province[]; districts: District[]; wards: Ward[]; unresolvedLegacyDistricts?: string[];
  aliases?: Array<{ provinceCode: string; wardCode: string; targetProvinceCode: string; targetWardCode: string }> };
export type NationwideCatalog = QuoteCatalog & { nationwide: NationwideSnapshot };

export function validateSnapshot(s: NationwideSnapshot): NationwideSnapshot {
  if (s?.version !== 2 || !['PRODUCTION', 'SANDBOX'].includes(s.environment) || !Number.isFinite(Date.parse(s.generatedAt))
    || !s.source?.startsWith('https://developer.ghn.') || !s.provinces?.length || !s.wards?.length || !Array.isArray(s.districts)) throw new Error('INVALID_CATALOG');
  const all = new Set<string>(), provinces = new Map(s.provinces.map(p => [p.code, p])), districts = new Map(s.districts.map(d => [d.code, d]));
  if (s.carrierEnvironments && (s.carrierEnvironments.GHN !== s.environment || !['PRODUCTION', 'SANDBOX'].includes(s.carrierEnvironments.GHTK))) throw new Error('INVALID_CARRIER_PROFILE');
  for (const item of [...s.provinces, ...s.districts, ...s.wards]) {
    if (!item.code || item.code.length > 40 || !item.name?.trim() || item.name === 'undefined' || all.has(item.code)) throw new Error('DUPLICATE_OR_EMPTY_CATALOG_ENTRY');
    all.add(item.code);
  }
  for (const p of s.provinces) if (!Number.isSafeInteger(p.carrierId) || p.carrierId < 1 || !['new', 'legacy'].includes(p.model)) throw new Error('INVALID_PROVINCE');
  for (const d of s.districts) if (provinces.get(d.provinceCode)?.model !== 'legacy' || !Number.isSafeInteger(d.carrierId) || d.carrierId < 1) throw new Error('ORPHAN_DISTRICT');
  for (const w of s.wards) {
    const p = provinces.get(w.provinceCode), d = w.districtCode ? districts.get(w.districtCode) : undefined;
    if (!p || (p.model === 'legacy' ? !d || d.provinceCode !== p.code : !!w.districtCode)) throw new Error('ORPHAN_WARD');
    if (!w.ghn || ('wardId' in w.ghn ? p.model !== 'new' || !Number.isSafeInteger(w.ghn.wardId) || w.ghn.wardId < 1
      : p.model !== 'legacy' || !Number.isSafeInteger(w.ghn.districtId) || w.ghn.districtId !== d?.carrierId || !w.ghn.wardCode)) throw new Error('INVALID_CROSSWALK');
  }
  for (const a of s.aliases ?? []) if (!s.wards.some(w => w.code === a.targetWardCode && w.provinceCode === a.targetProvinceCode)) throw new Error('INVALID_ALIAS');
  return s;
}

export function compileCatalog(snapshot: NationwideSnapshot, previous: QuoteCatalog): NationwideCatalog {
  validateSnapshot(snapshot);
  const provinces = new Map(snapshot.provinces.map(p => [p.code, p]));
  // Match only exact GHN IDs in the SAME environment, never approximate names or government codes.
  const same = (a: Ward['ghn'], b: Ward['ghn'] | undefined) => b && ('wardId' in a && 'wardId' in b ? a.wardId === b.wardId
    : 'districtId' in a && 'districtId' in b && a.districtId === b.districtId && a.wardCode === b.wardCode);
  const addresses = snapshot.wards.map(w => {
    const old = previous.addresses.find(a => same(w.ghn, a.ghn));
    if (snapshot.environment === 'PRODUCTION' && old?.ghtk) w.ghtk = old.ghtk;
    return { provinceCode: w.provinceCode, wardCode: w.code, provinceName: provinces.get(w.provinceCode)!.name, wardName: w.name,
      ...(w.districtCode ? { districtName: snapshot.districts.find(d => d.code === w.districtCode)!.name } : {}),
      evidence: `${snapshot.source}; ${snapshot.generatedAt}; ${snapshot.environment}; exact carrier IDs`, ghn: w.ghn,
      ...(w.ghtk ? { ghtk: w.ghtk } : {}) };
  });
  // Preserve existing RepeatBox/quote IDs as aliases in this single compiled catalogue.
  const aliases = snapshot.environment === 'PRODUCTION' ? previous.addresses.filter(old => snapshot.wards.some(w => same(w.ghn, old.ghn))) : [];
  snapshot.aliases = aliases.map(old => { const target = snapshot.wards.find(w => same(w.ghn, old.ghn))!;
    return { provinceCode: old.provinceCode, wardCode: old.wardCode, targetProvinceCode: target.provinceCode, targetWardCode: target.code }; });
  return { ...previous, addresses: [...addresses, ...aliases.filter(a => !addresses.some(n => n.provinceCode === a.provinceCode && n.wardCode === a.wardCode))], nationwide: snapshot };
}

export function publicCatalog(snapshot: NationwideSnapshot) {
  validateSnapshot(snapshot);
  return { version: 2, environment: snapshot.environment, generatedAt: snapshot.generatedAt, source: snapshot.source, sourceModel: snapshot.sourceModel,
    ...(snapshot.carrierEnvironments ? { carrierEnvironments: snapshot.carrierEnvironments } : {}),
    sourceFetchedAt: snapshot.sourceFetchedAt,
    aliases: (snapshot.aliases ?? []).map(a => ({ provinceCode: a.provinceCode, wardCode: a.wardCode, targetProvinceCode: a.targetProvinceCode, targetWardCode: a.targetWardCode })),
    unresolvedLegacyDistricts: snapshot.unresolvedLegacyDistricts ?? [],
    provinces: snapshot.provinces.map(p => ({ code: p.code, name: p.name, model: p.model })),
    districts: snapshot.districts.map(d => ({ code: d.code, name: d.name, provinceCode: d.provinceCode, unavailable: d.unavailable })),
    wards: snapshot.wards.map(w => ({ code: w.code, name: w.name, provinceCode: w.provinceCode, districtCode: w.districtCode,
      ghnVerified: true, ghnUnavailable: w.supportType === 0, ghtkVerified: !!w.ghtk })) };
}

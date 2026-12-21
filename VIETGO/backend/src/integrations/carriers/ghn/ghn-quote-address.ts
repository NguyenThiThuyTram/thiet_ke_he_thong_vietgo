import { QuoteMappingError, catalogIndex, legacyAreaKey, normalizedArea as key, type AddressMapping, type QuoteCatalog } from '../quote-catalog.js';
import { verifiedLegacyTarget } from '../ghtk/ghtk-legacy-crosswalk.js';

const isSandboxLegacy = (a: AddressMapping) => a.ghn && 'districtId' in a.ghn &&
  a.wardCode === `sb-o-w-${a.ghn.districtId}-${a.ghn.wardCode}`;

// An explicit old ward and district identify a candidate. Never invert a merger.
export function legacyQuoteAddress(catalog: QuoteCatalog, current: AddressMapping, detail: string) {
  if (!current.ghn || 'districtId' in current.ghn) return isSandboxLegacy(current) ? current : undefined;
  if (current.wardCode !== `sb-n-w-${current.ghn.wardId}`) return undefined;
  const parts = detail.split(',').map(key);
  const district = parts.pop(), ward = parts.pop();
  if (!district || !ward || !parts.some(Boolean)) return undefined;
  const target = verifiedLegacyTarget(current.provinceName, district, ward);
  if (!target || key(target.newWard) !== key(current.wardName)) return undefined;
  try {
    return catalogIndex(catalog).legacyAreas.get(legacyAreaKey(current.provinceName, district, ward)) ?? undefined;
  } catch (error) {
    if (error instanceof QuoteMappingError) return undefined;
    throw error;
  }
}

export function sandboxConversionFailure(status: number, body: unknown): boolean {
  return status === 400 && !!body && typeof body === 'object' && 'code' in body && body.code === 400 &&
    'message' in body && typeof body.message === 'string' &&
    body.message.startsWith("chuyển đổi địa chỉ thất bại: invalid character 'o' in literal null");
}

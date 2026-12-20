import type { AddressMapping, QuoteCatalog } from '../quote-catalog.js';
import { verifiedLegacyTarget } from '../ghtk/ghtk-legacy-crosswalk.js';

const key = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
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
  const matches = catalog.addresses.filter(a => isSandboxLegacy(a) &&
    a.provinceName === current.provinceName && key(a.districtName ?? '') === district && key(a.wardName) === ward);
  return matches.length === 1 ? matches[0] : undefined;
}

export function sandboxConversionFailure(status: number, body: unknown): boolean {
  return status === 400 && !!body && typeof body === 'object' && 'code' in body && body.code === 400 &&
    'message' in body && typeof body.message === 'string' &&
    body.message.startsWith("chuyển đổi địa chỉ thất bại: invalid character 'o' in literal null");
}

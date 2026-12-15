import { z } from 'zod'
const named = z.object({ code: z.string().min(1).max(40), name: z.string().min(1) })
export const addressCatalogSchema = z.object({ version: z.literal(2), environment: z.enum(['PRODUCTION', 'SANDBOX']), generatedAt: z.iso.datetime(), source: z.url(), sourceModel: z.string(),
  carrierEnvironments: z.object({ GHN: z.enum(['PRODUCTION', 'SANDBOX']), GHTK: z.enum(['PRODUCTION', 'SANDBOX']) }).optional(),
  sourceFetchedAt: z.iso.datetime().optional(),
  provinces: z.array(named.extend({ model: z.enum(['new', 'legacy']) })).min(1),
  districts: z.array(named.extend({ provinceCode: z.string(), unavailable: z.boolean().optional() })),
  wards: z.array(named.extend({ provinceCode: z.string(), districtCode: z.string().optional(), ghnVerified: z.boolean(), ghnUnavailable: z.boolean().optional(), ghtkVerified: z.boolean() })).min(1),
  unresolvedLegacyDistricts: z.array(z.string()).optional(),
  aliases: z.array(z.object({ provinceCode: z.string(), wardCode: z.string(), targetProvinceCode: z.string(), targetWardCode: z.string() })).optional(),
}).superRefine((s, context) => {
  const ids = new Set<string>(), provinces = new Map(s.provinces.map(p => [p.code, p])), districts = new Map(s.districts.map(d => [d.code, d]))
  for (const item of [...s.provinces, ...s.districts, ...s.wards]) {
    if (ids.has(item.code)) context.addIssue({ code: 'custom', message: 'Catalog có mã trùng' })
    ids.add(item.code)
  }
  for (const d of s.districts) if (provinces.get(d.provinceCode)?.model !== 'legacy') context.addIssue({ code: 'custom', message: 'Huyện không thuộc tỉnh cũ' })
  for (const w of s.wards) {
    const p = provinces.get(w.provinceCode), d = w.districtCode ? districts.get(w.districtCode) : undefined
    if (!p || (p.model === 'new' ? !!w.districtCode : !d || d.provinceCode !== p.code)) context.addIssue({ code: 'custom', message: 'Phường không thuộc tỉnh/huyện' })
  }
  const aliases = new Set<string>()
  for (const a of s.aliases ?? []) {
    const key = JSON.stringify([a.provinceCode, a.wardCode])
    if (aliases.has(key) || !s.wards.some(w => w.code === a.targetWardCode && w.provinceCode === a.targetProvinceCode)) context.addIssue({ code: 'custom', message: 'Alias địa chỉ không hợp lệ' })
    aliases.add(key)
  }
})
export type AddressCatalog = z.infer<typeof addressCatalogSchema>
export function catalogAddress(catalog: AddressCatalog | undefined, provinceCode?: string, wardCode?: string) {
  const alias = catalog?.aliases?.find(a => a.provinceCode === provinceCode && a.wardCode === wardCode)
  return { provinceCode: alias?.targetProvinceCode ?? provinceCode, wardCode: alias?.targetWardCode ?? wardCode }
}
export function searchText(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLocaleLowerCase('vi').trim() }
let cached: AddressCatalog | undefined, pending: Promise<AddressCatalog> | undefined
export function loadAddressCatalog(refresh = false): Promise<AddressCatalog> {
  if (!refresh && cached) return Promise.resolve(cached)
  if (pending) return pending
  const configured = import.meta.env.VITE_QUOTE_ADDRESS_CATALOG_URL as string | undefined
  const builtin = import.meta.env.VITE_QUOTES_PROFILE === 'hybrid' ? new URL('./hybrid.snapshot.json', import.meta.url) : new URL('./catalog.snapshot.json', import.meta.url)
  const url = configured ? new URL(configured, window.location.origin) : builtin
  if (configured && (url.origin !== window.location.origin || url.username || url.password || url.search || url.hash)) return Promise.reject(new Error('Danh mục phải thuộc cùng website, không chứa credential'))
  pending = fetch(url, { cache: refresh ? 'reload' : 'default', credentials: 'omit', redirect: 'error' })
    .then(async response => { if (!response.ok) throw new Error('Không tải được danh mục địa chỉ'); const value = addressCatalogSchema.parse(await response.json()); cached = value; return value })
    .finally(() => { pending = undefined })
  return pending
}

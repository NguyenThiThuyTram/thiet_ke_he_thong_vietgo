import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient, ApiError } from '@/services/api-client'
import { z } from 'zod'
const named = z.object({ code: z.string().min(1).max(40), name: z.string().min(1) })
export const addressCatalogSchema = z.object({ version: z.literal(2), environment: z.enum(['PRODUCTION', 'SANDBOX']), generatedAt: z.iso.datetime().optional(), source: z.url().optional(), sourceModel: z.string().optional(),
  sourceFetchedAt: z.iso.datetime().optional(),
  provinces: z.array(named.extend({ model: z.enum(['new', 'legacy']) })).min(1),
  districts: z.array(named.extend({ provinceCode: z.string(), unavailable: z.boolean().optional() })),
  wards: z.array(named.extend({ provinceCode: z.string(), districtCode: z.string().optional(), ghnVerified: z.boolean().optional(), ghnUnavailable: z.boolean().optional(), ghtkVerified: z.boolean().optional() })).min(1),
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
export const addressCatalogKey = ['quotes-address-catalog'] as const
export function catalogAddress(catalog: AddressCatalog | undefined, provinceCode?: string, wardCode?: string) {
  const alias = catalog?.aliases?.find(a => a.provinceCode === provinceCode && a.wardCode === wardCode)
  return { provinceCode: alias?.targetProvinceCode ?? provinceCode, wardCode: alias?.targetWardCode ?? wardCode }
}
export function searchText(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLocaleLowerCase('vi').trim() }

const rootKey = [...addressCatalogKey, 'provinces'] as const
const revision = z.string().min(1)
const fields = addressCatalogSchema.shape
const rootSchema = z.object({ revision, environment: fields.environment, provinces: fields.provinces })
const districtSchema = z.object({ revision, districts: fields.districts })
const wardSchema = z.object({ revision, wards: z.array(fields.wards.element), alias: fields.aliases.unwrap().element.optional() })
type Root = z.infer<typeof rootSchema>
type Contact = { provinceCode?: string; wardCode?: string }

export const provinceQuery = {
  queryKey: rootKey, staleTime: 60_000, refetchInterval: 60_000, retry: false,
  queryFn: async ({ signal }: { signal: AbortSignal }) =>
    rootSchema.parse(await apiClient.request('/address-catalog/provinces', { signal })),
}

function useBranch(root: Root | undefined, contact: Contact = {}) {
  const [district, setDistrict] = useState('')
  const provinceCode = contact.provinceCode ?? ''
  const province = root?.provinces.find(p => p.code === provinceCode)
  const version = root?.revision ?? ''
  // A draft carries no district. Resolve its original ward pair without rewriting it.
  const [initial] = useState(contact)
  const isDraft = initial.provinceCode === provinceCode && initial.wardCode === contact.wardCode
  const prefill = !district && (isDraft || province?.model !== 'new') ? contact.wardCode : undefined
  const wards = useQuery({
    queryKey: [...rootKey, version, 'wards', provinceCode, district, prefill],
    enabled: !!root && !!provinceCode && !!(province?.model === 'new' || district || prefill),
    staleTime: 300_000, retry: false,
    queryFn: async ({ signal }) => {
      const args = new URLSearchParams({ revision: version, provinceCode })
      if (district) args.set('districtCode', district)
      if (prefill) args.set('wardCode', prefill)
      const page = wardSchema.parse(await apiClient.request('/address-catalog/wards?' + args, { signal }))
      if (page.revision !== version || page.wards.some(w => w.provinceCode !== (page.alias?.targetProvinceCode ?? provinceCode)
        || (district && w.districtCode !== district))) throw new Error('Invalid ward hierarchy')
      return page
    },
  })
  const canonical = wards.data?.alias?.targetProvinceCode ?? provinceCode
  const legacy = root?.provinces.find(p => p.code === canonical)?.model === 'legacy'
  const districts = useQuery({
    queryKey: [...rootKey, version, 'districts', canonical], enabled: legacy,
    staleTime: 300_000, retry: false,
    queryFn: async ({ signal }) => {
      const args = new URLSearchParams({ revision: version, provinceCode: canonical })
      const page = districtSchema.parse(await apiClient.request('/address-catalog/districts?' + args, { signal }))
      if (page.revision !== version || page.districts.some(d => d.provinceCode !== canonical)) throw new Error('Invalid district hierarchy')
      return page.districts
    },
  })
  return { setDistrict, wards, districts }
}

export function useAddressCatalog(supplied: AddressCatalog | undefined, sender?: Contact, receiver?: Contact) {
  const client = useQueryClient()
  const root = useQuery({ ...provinceQuery, enabled: !supplied })
  const data = supplied ? undefined : root.data
  const from = useBranch(data, sender), to = useBranch(data, receiver)
  const queries = [root, from.wards, from.districts, to.wards, to.districts]
  const conflict = queries.some(q => q.error instanceof ApiError && q.error.status === 409)
  useEffect(() => {
    if (conflict) void client.invalidateQueries({ queryKey: rootKey, exact: true })
  }, [client, conflict])
  const pages = [from, to]
  const unique = <T extends { code: string }>(rows: T[]) => [...new Map(rows.map(r => [r.code, r])).values()]
  const catalog: AddressCatalog | undefined = supplied ?? (data && {
    version: 2, environment: data.environment, provinces: data.provinces,
    districts: unique(pages.flatMap(p => p.districts.data ?? [])),
    wards: unique(pages.flatMap(p => p.wards.data?.wards ?? [])),
    aliases: pages.flatMap(p => p.wards.data?.alias ? [p.wards.data.alias] : []),
  })
  const busy = (branch: typeof from) => branch.wards.isLoading || branch.districts.isLoading
  return { catalog, busy: { sender: busy(from), receiver: busy(to) }, sender: from.setDistrict, receiver: to.setDistrict,
    loading: queries.some(q => q.isLoading), isError: queries.some(q => q.isError),
    retry: () => queries.forEach(q => { if (q.isError) void q.refetch() }),
    // ShipmentRoutes reads the selected labels synchronously during handoff.
    remember: () => client.setQueryData(addressCatalogKey, catalog),
  }
}

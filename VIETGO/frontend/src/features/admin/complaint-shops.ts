import { complaintService } from '../complaints/service'
import type { Complaint, ComplaintStatus } from '../complaints/types'
import { adminService } from './service'

export async function complaintShop(id: string, signal: AbortSignal) {
  const [shipment, context] = await Promise.all([adminService.shipment(id, signal), adminService.context(id, signal)])
  return { id: shipment.ownerUserId, name: context.ownerName, carrier: shipment.carrier }
}

type Shop = Awaited<ReturnType<typeof complaintShop>>
const fold = (value: string) => value.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd')

function matchesShop(owner: Shop, term: string) {
  return /^#?-?\d+$/.test(term) ? owner.id === term.replace(/^#/, '') : fold(owner.name).includes(term)
}

export async function adminComplaints(page: number, status: ComplaintStatus | undefined, q: string, shop: string, signal: AbortSignal) {
  const term = fold(q)
  const legacyShop = fold(shop)
  // Applying q on the server would discard matches by owner and unaccented text.
  const scan = Boolean(term || legacyShop)
  const get = (n: number) => complaintService.list(true, n, status, signal)
  const first = await get(scan ? 1 : page)
  const shops = new Map<string, Shop>()
  const rows: (Complaint & { shop?: Shop })[] = []
  const pages = scan ? Math.ceil(first.total / first.pageSize) : 1
  const seen = new Set<string>()
  for (let i = 1; i <= pages; i++) {
    const batch = i === 1 ? first : await get(i)
    if (scan && batch.total !== first.total) throw new Error('Danh sách vừa thay đổi. Vui lòng tải lại.')
    const ids = [...new Set(batch.items.map(item => item.shipmentId))].filter(id => !shops.has(id))
    for (let start = 0; start < ids.length; start += 4) {
      signal.throwIfAborted()
      await Promise.all(ids.slice(start, start + 4).map(async id => {
        try {
          shops.set(id, await complaintShop(id, signal))
        } catch (error) {
          if (scan || signal.aborted) throw error
        }
      }))
    }
    for (const item of batch.items) {
      seen.add(item.id)
      const owner = shops.get(item.shipmentId)
      if (scan && (!owner?.name || !owner.id)) throw new Error('Thiếu thông tin chủ vận đơn. Không thể lọc chính xác.')
      if (scan) {
        if (!owner || (legacyShop && !matchesShop(owner, legacyShop))) continue
        const text = [item.code, item.vietgoTrackingCode, item.subject]
        const match = text.some(field => field && fold(field).includes(term))
        if (term && !match && (legacyShop || !matchesShop(owner, term))) continue
      }
      rows.push({ ...item, shop: owner })
    }
  }
  if (scan && seen.size !== first.total) throw new Error('Danh sách vừa thay đổi. Vui lòng tải lại.')
  const offset = (page - 1) * first.pageSize
  return { page, pageSize: first.pageSize, total: scan ? rows.length : first.total,
    items: scan ? rows.slice(offset, offset + first.pageSize) : rows }
}

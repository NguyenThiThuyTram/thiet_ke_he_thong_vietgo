import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { ShipmentStatusBadge } from '@/components/domain'
import { Alert, Button, Card, Input, Label, Pagination, Select, Spinner } from '@/components/ui'
import { formatMoney, formatTime } from '@/features/shipments/shipment-display'
import { shipmentApiService } from '@/features/shipments/shipment.service'
import { CodDetailPage } from './CodDetailPage'

const pageSizes = [20, 50, 100]
const localDate = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })
const statusOptions = [
  ['COLLECTED', 'Đã thu hộ'],
  ['NOT_COLLECTED', 'Chưa thu hộ (đã xác nhận)'],
  ['PENDING', 'Chưa có thông tin thu hộ'],
  ['NOT_APPLICABLE', 'Không yêu cầu thu hộ'],
  ['UNSUPPORTED', 'Hãng chưa hỗ trợ'],
  ['ERROR', 'Lỗi truy xuất đã lưu'],
] as const

export function CodWorkspace({ scope }: { scope: string }) {
  const [params] = useSearchParams()
  const id = params.get('shipmentId')
  if (id) {
    const listParams = new URLSearchParams(params)
    listParams.delete('shipmentId')
    const listPath = '/app/cod' + (listParams.size ? '?' + listParams : '')
    return <CodDetailPage key={id} id={id} scope={scope} listPath={listPath} />
  }
  return <CodShipmentList scope={scope} />
}

function CodShipmentList({ scope }: { scope: string }) {
  const searchInput = useRef<HTMLInputElement>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [searchPage, setSearchPage] = useState(1)
  const [params, setParams] = useSearchParams()
  const keyword = params.get('q') ?? ''
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const status = params.get('codStatus') ?? ''
  const search = keyword.trim().toLowerCase()
  const validRange = !from || !to || from <= to
  const filtered = Boolean(search || from || to || status)
  const updateFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setPage(1)
    setSearchPage(1)
    setParams(next, { replace: true })
  }
  const choices = useQuery({
    queryKey: ['tracking-cod', scope, 'choices', page, pageSize],
    queryFn: ({ signal }) => shipmentApiService.list({ page, pageSize }, signal),
  })
  const matches = useQuery({
    queryKey: ['tracking-cod', scope, 'search-index'],
    enabled: filtered && validRange,
    queryFn: async ({ signal }) => {
      const items = []
      let totalPages = 1
      for (let current = 1; current <= totalPages; current++) {
        const result = await shipmentApiService.list({ page: current, pageSize: 100 }, signal)
        items.push(...result.items)
        totalPages = Math.ceil(result.total / result.pageSize)
      }
      return [...new Map(items.map(item => [item.id, item])).values()]
    },
  })
  const candidates = (matches.data ?? choices.data?.items)?.filter(row => {
    const date = Number.isFinite(Date.parse(row.createdAt)) ? localDate.format(new Date(row.createdAt)) : ''
    return validRange && (!(from || to) || !!date && (!from || date >= from) && (!to || date <= to))
      && (!search || [row.vietgoTrackingCode, row.carrierTrackingCode].some(code => code?.toLowerCase().includes(search)))
  })
  // Read the saved COD snapshot from shipment detail without refreshing a carrier for every row.
  const statusMatches = useQuery({
    queryKey: ['tracking-cod', scope, 'saved-status', status, candidates?.map(row => row.id)],
    enabled: !!status && validRange && !!matches.data,
    queryFn: async ({ signal }) => {
      const ids: string[] = []
      for (let offset = 0; offset < (candidates?.length ?? 0); offset += 8) {
        await Promise.all(candidates!.slice(offset, offset + 8).map(async row => {
          if (row.codAmount === '0') {
            if (status === 'NOT_APPLICABLE') ids.push(row.id)
            return
          }
          if (status === 'NOT_APPLICABLE') return
          const { cod } = await shipmentApiService.detail(row.id, signal)
          const saved = cod.dataStatus === 'AVAILABLE' ? cod.status
            : cod.dataStatus === 'NOT_APPLICABLE' ? 'PENDING' : cod.dataStatus
          if (saved === status) ids.push(row.id)
        }))
      }
      return ids
    },
  })
  const matchedIds = new Set(statusMatches.data)
  const results = !filtered ? choices.data?.items : status
    ? statusMatches.data && candidates?.filter(row => matchedIds.has(row.id)) : candidates
  const activeQuery = !filtered ? choices : status && matches.data ? statusMatches : matches
  const isLoading = activeQuery.isFetching || !!status && matches.isFetching
  const total = filtered ? results?.length : choices.data?.total
  const totalPages = Math.ceil((total ?? 0) / pageSize)
  const currentPage = filtered ? Math.min(searchPage, Math.max(1, totalPages)) : page
  const visibleRows = filtered ? results?.slice((currentPage - 1) * pageSize, currentPage * pageSize) : results
  return <div className="space-y-5">
    <PageHeader title="Thông tin COD" description="Chọn vận đơn để xem số tiền yêu cầu thu hộ và trạng thái COD." />
    <div className="space-y-5">
      <Card className="min-w-0 space-y-4" aria-labelledby="cod-shipments">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="cod-shipments" className="font-semibold">Vận đơn của tôi</h2>
          <div className="w-full space-y-2 sm:max-w-sm">
            <Label htmlFor="cod-shipment-search">Tìm theo mã vận đơn</Label>
            <div className="flex gap-2">
              <Input ref={searchInput} id="cod-shipment-search" type="search" value={keyword}
                placeholder="Nhập mã VietGo hoặc mã hãng" className="min-w-0"
                onChange={event => updateFilter('q', event.target.value)} />
              <Button type="button" variant="outline" disabled={!keyword} aria-label="Xóa từ khóa" onClick={() => {
                updateFilter('q', '')
                searchInput.current?.focus()
              }}>Xóa</Button>
            </div>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="cod-date-from">Ngày tạo từ</Label>
            <Input id="cod-date-from" type="date" value={from} onChange={event => updateFilter('from', event.target.value)} />
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="cod-date-to">Ngày tạo đến</Label>
            <Input id="cod-date-to" type="date" value={to} onChange={event => updateFilter('to', event.target.value)} />
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="cod-status">Trạng thái COD đã lưu</Label>
            <Select id="cod-status" value={status} onChange={event => updateFilter('codStatus', event.target.value)}>
              <option value="">Tất cả</option>
              {statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
          </div>
        </div>
        {!validRange && <Alert tone="warning" title="Ngày bắt đầu phải trước hoặc bằng ngày kết thúc" />}
        {validRange && isLoading && <Spinner label={filtered ? 'Đang lọc vận đơn' : 'Đang tải danh sách vận đơn'} />}
        {activeQuery.isError && <Alert title="Không tải được danh sách vận đơn" tone="error">
          <Button variant="outline" onClick={() => void activeQuery.refetch()}>Thử lại</Button>
        </Alert>}
        <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label="Bảng vận đơn" tabIndex={0}>
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Mã vận đơn</th>
                <th scope="col" className="px-4 py-3 font-semibold">Hãng vận chuyển</th>
                <th scope="col" className="px-4 py-3 font-semibold">Trạng thái giao hàng</th>
                <th scope="col" className="px-4 py-3 font-semibold">Ngày tạo</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">COD yêu cầu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleRows?.map(row => <tr key={row.id} className="hover:bg-muted/60">
                <td className="px-4 py-3">
                  <Link to={{ search: '?' + new URLSearchParams({ ...Object.fromEntries(params), shipmentId: row.id }) }}
                    className="break-all font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                    {row.vietgoTrackingCode}
                  </Link>
                  {row.carrierTrackingCode && row.carrierTrackingCode !== row.vietgoTrackingCode &&
                    <div className="break-all text-xs text-muted-foreground">{row.carrierTrackingCode}</div>}
                </td>
                <td className="px-4 py-3">{row.carrier}{row.vietgoTrackingCode.startsWith('DEMO-COD-') && <span className="ml-2 text-xs text-muted-foreground">Mô phỏng</span>}</td>
                <td className="px-4 py-3">{row.shipmentStatus ? <ShipmentStatusBadge status={row.shipmentStatus} /> : '—'}</td>
                <td className="whitespace-nowrap px-4 py-3">{formatTime(row.createdAt)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatMoney(row.codAmount)}</td>
              </tr>)}
              {validRange && visibleRows?.length === 0 && !isLoading && !activeQuery.isError &&
                <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                  <span role="status">{filtered ? 'Không có vận đơn phù hợp với bộ lọc.' : 'Bạn chưa có vận đơn.'}</span>
                </td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="cod-page-size">Số dòng mỗi trang</Label>
            <Select id="cod-page-size" className="w-auto" value={pageSize} onChange={event => {
              setPageSize(Number(event.target.value))
              setPage(1)
              setSearchPage(1)
            }}>
              {pageSizes.map(size => <option key={size} value={size}>{size}</option>)}
            </Select>
            {total != null && <span className="text-sm text-muted-foreground">{total} vận đơn{filtered && ' phù hợp'}</span>}
          </div>
          {totalPages > 1 && <Pagination page={currentPage} totalPages={totalPages}
            onPageChange={filtered ? setSearchPage : setPage} />}
        </div>
      </Card>

    </div>
  </div>
}

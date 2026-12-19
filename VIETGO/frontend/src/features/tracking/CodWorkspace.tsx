import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { ShipmentStatusBadge } from '@/components/domain'
import { Alert, Button, Card, Input, Label, Pagination, Select, Spinner } from '@/components/ui'
import { formatMoney } from '@/features/shipments/shipment-display'
import { shipmentApiService } from '@/features/shipments/shipment.service'
import { CodPanel } from './CodPanel'

const pageSizes = [20, 50, 100]

export function CodWorkspace({ scope }: { scope: string }) {
  const detailHeading = useRef<HTMLHeadingElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [searchPage, setSearchPage] = useState(1)
  const [keyword, setKeyword] = useState('')
  const search = keyword.trim().toLowerCase()
  const [params, setParams] = useSearchParams()
  const id = params.get('shipmentId')
  const choices = useQuery({
    queryKey: ['tracking-cod', scope, 'choices', page, pageSize],
    queryFn: ({ signal }) => shipmentApiService.list({ page, pageSize }, signal),
  })
  const matches = useQuery({
    queryKey: ['tracking-cod', scope, 'search-index'],
    enabled: !!search,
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
  const listed = matches.data?.find(row => row.id === id) ?? choices.data?.items.find(row => row.id === id)
  const detail = useQuery({
    queryKey: ['tracking-cod', scope, id, 'shipment'],
    enabled: !!id && !listed && !choices.isPending,
    queryFn: ({ signal }) => shipmentApiService.detail(id!, signal),
  })
  const selected = listed ?? detail.data
  const results = search
    ? (matches.data ?? choices.data?.items)?.filter(row => [row.vietgoTrackingCode, row.carrierTrackingCode]
      .some(code => code?.toLowerCase().includes(search)))
    : choices.data?.items
  const activeQuery = search ? matches : choices
  const total = search ? results?.length : choices.data?.total
  const totalPages = Math.ceil((total ?? 0) / pageSize)
  const currentPage = search ? Math.min(searchPage, Math.max(1, totalPages)) : page
  const visibleRows = search ? results?.slice((currentPage - 1) * pageSize, currentPage * pageSize) : results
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
                onChange={event => {
                  setKeyword(event.target.value)
                  setSearchPage(1)
                  if (!event.target.value.trim()) setPage(1)
                }} />
              <Button type="button" variant="outline" disabled={!keyword} aria-label="Xóa từ khóa" onClick={() => {
                setKeyword('')
                setPage(1)
                setSearchPage(1)
                searchInput.current?.focus()
              }}>Xóa</Button>
            </div>
          </div>
        </div>
        {activeQuery.isFetching && <Spinner label={search ? 'Đang tìm vận đơn' : 'Đang tải danh sách vận đơn'} />}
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
                <th scope="col" className="px-4 py-3 text-right font-semibold">COD yêu cầu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleRows?.map(row => <tr key={row.id} className={row.id === id ? 'bg-accent' : 'hover:bg-muted/60'}>
                <td className="px-4 py-3">
                  <button type="button" aria-current={row.id === id ? 'true' : undefined}
                    className="break-all text-left font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                    onClick={() => {
                      const next = new URLSearchParams(params)
                      next.set('shipmentId', row.id)
                      setParams(next)
                      detailHeading.current?.focus()
                    }}>{row.vietgoTrackingCode}</button>
                  {row.carrierTrackingCode && row.carrierTrackingCode !== row.vietgoTrackingCode &&
                    <div className="break-all text-xs text-muted-foreground">{row.carrierTrackingCode}</div>}
                </td>
                <td className="px-4 py-3">{row.carrier}{row.vietgoTrackingCode.startsWith('DEMO-COD-') && <span className="ml-2 text-xs text-muted-foreground">Mô phỏng</span>}</td>
                <td className="px-4 py-3">{row.shipmentStatus ? <ShipmentStatusBadge status={row.shipmentStatus} /> : '—'}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatMoney(row.codAmount)}</td>
              </tr>)}
              {visibleRows?.length === 0 && !activeQuery.isFetching && !activeQuery.isError &&
                <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                  <span role="status">{search ? 'Không tìm thấy vận đơn khớp với mã đã nhập.' : 'Bạn chưa có vận đơn.'}</span>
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
            {total != null && <span className="text-sm text-muted-foreground">{total} vận đơn{search && ' phù hợp'}</span>}
          </div>
          {totalPages > 1 && <Pagination page={currentPage} totalPages={totalPages}
            onPageChange={search ? setSearchPage : setPage} />}
        </div>
      </Card>
      <Card className="min-w-0 space-y-4" aria-labelledby="cod-detail">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 ref={detailHeading} tabIndex={-1} id="cod-detail" className="break-all font-semibold">{selected?.vietgoTrackingCode ?? 'Chi tiết COD'}</h2>
          {selected?.shipmentStatus && <ShipmentStatusBadge status={selected.shipmentStatus} />}
        </div>
        {selected && <dl className="flex flex-wrap gap-x-3 rounded-lg bg-muted px-3 py-2 text-sm">
          <dt className="text-muted-foreground">Tổng cước vận chuyển</dt>
          <dd className="font-medium tabular-nums">{formatMoney(selected.confirmedTotalFee)}</dd>
        </dl>}
        {id ? <div className="space-y-3">
          <CodPanel id={id} scope={scope} />
          {!selected && <Button variant="ghost" onClick={() => setParams({})}>Bỏ chọn vận đơn</Button>}
        </div> : <p className="text-sm text-muted-foreground">Chưa chọn vận đơn.</p>}
      </Card>
    </div>
  </div>
}

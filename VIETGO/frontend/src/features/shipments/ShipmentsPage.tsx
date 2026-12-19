import { ArrowUpRight, ListFilter, PackagePlus } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { CarrierBadge } from '@/components/domain'
import { Alert, Button, Card, EmptyState, Input, Label, Pagination, Select, Spinner } from '@/components/ui'
import { formatTime } from './shipment-display'
import { useShipments, type ShipmentContext } from './shipment.queries'
import { shipmentErrorText } from './shipment.service'
import type { CarrierCode, DbId, Shipment, ShipmentFilters } from './shipment.types'

interface ShipmentsPageProps extends ShipmentContext {
  onOpenShipment: (id: DbId) => void
  onCreate: () => void
}

export function ShipmentsPage(props: ShipmentsPageProps) {
  const { onOpenShipment, onCreate } = props
  const [params, setParams] = useSearchParams()
  const pageNumber = Number(params.get('page'))
  const page = Number.isSafeInteger(pageNumber) && pageNumber > 0 ? pageNumber : 1
  const carrier = params.get('carrier')
  const size = Number(params.get('pageSize'))
  const pageSize = [10, 20, 50].includes(size) ? size : 10
  const createdFrom = params.get('createdFrom') || undefined
  const createdTo = params.get('createdTo') || undefined
  const filters: ShipmentFilters = {
    page,
    pageSize, createdFrom, createdTo,
    carrier: carrier === 'GHN' || carrier === 'GHTK' ? carrier : undefined,
  }
  const query = useShipments(props, filters)
  const data = query.data
  const filtered = Boolean(filters.carrier || createdFrom || createdTo)

  function changeFilter(key: 'carrier' | 'createdFrom' | 'createdTo', value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key === 'createdFrom' && value && next.get('createdTo') && value > next.get('createdTo')!) next.delete('createdTo')
    if (key === 'createdTo' && value && next.get('createdFrom') && value < next.get('createdFrom')!) next.delete('createdFrom')
    next.delete('page')
    setParams(next)
  }

  function changePage(nextPage: number) {
    const next = new URLSearchParams(params)
    if (nextPage === 1) next.delete('page')
    else next.set('page', String(nextPage))
    setParams(next)
  }

  function changePageSize(value: string) {
    const next = new URLSearchParams(params)
    next.delete('page')
    if (value === '10') next.delete('pageSize')
    else next.set('pageSize', value)
    setParams(next)
  }

  function clearFilters() {
    const next = new URLSearchParams(params)
    for (const key of ['carrier', 'shipmentStatus', 'createdFrom', 'createdTo', 'page']) next.delete(key)
    setParams(next)
  }

  return <div className="@container space-y-6">
    <PageHeader title="QUẢN LÝ VẬN ĐƠN" action={<Button onClick={onCreate}><PackagePlus size={17} aria-hidden="true" /> Tạo vận đơn</Button>} />
    <Card className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <h2 className="flex items-center gap-2 text-base font-semibold"><ListFilter size={18} aria-hidden="true" className="text-accent-foreground" /> Bộ lọc</h2>
        {filtered && <Button variant="ghost" onClick={clearFilters}>Xóa bộ lọc</Button>}
      </div>
      <div className="grid gap-3 @xl:grid-cols-2">
        <div><Label htmlFor="shipment-carrier">Hãng vận chuyển</Label><Select id="shipment-carrier" value={filters.carrier ?? ''} onChange={(event) => changeFilter('carrier', event.target.value as CarrierCode | '')}>
          <option value="">Tất cả hãng</option><option value="GHN">GHN</option><option value="GHTK">GHTK</option>
        </Select></div>
        <div><Label htmlFor="shipment-from">Ngày tạo từ</Label><Input id="shipment-from" type="date" value={createdFrom ?? ''} max={createdTo} onChange={event => changeFilter('createdFrom', event.target.value)} /></div>
        <div><Label htmlFor="shipment-to">Ngày tạo đến</Label><Input id="shipment-to" type="date" value={createdTo ?? ''} min={createdFrom} onChange={event => changeFilter('createdTo', event.target.value)} /></div>
      </div>
    </Card>

    <section aria-label="Danh sách vận đơn" aria-busy={query.isFetching} className="min-w-0">
      {query.isPending ? <Card><Spinner label="Đang tải danh sách vận đơn" /></Card> : query.isError ? <Card className="space-y-3">
        <Alert title="Không thể tải danh sách vận đơn" tone="error">{shipmentErrorText(query.error)}</Alert>
        <Button variant="outline" onClick={() => void query.refetch()}>Tải lại danh sách</Button>
      </Card> : data && <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
          <h2 className="text-base font-semibold">Danh sách vận đơn</h2>
          <p aria-live="polite" className="text-sm text-muted-foreground">{data.total.toLocaleString('vi-VN')} vận đơn</p>
        </div>
        {data.items.length ? <>
          <div className="hidden @3xl:block overflow-hidden rounded-xl border border-border bg-surface">
            <table className="w-full table-fixed text-left text-sm">
              <thead className="bg-muted text-muted-foreground">
                <tr>
                  <th className="w-[50%] px-4 py-3 font-semibold">Vận đơn</th>
                  <th className="w-[30%] px-3 py-3 font-semibold">Ngày tạo</th>
                  <th className="w-[20%] px-3 py-3 font-semibold"><span className="sr-only">Chi tiết</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map(row => <tr key={row.id} className="align-middle hover:bg-muted/40">
                  <td className="px-4 py-3"><ShipmentReference row={row} /><div className="mt-1"><CarrierBadge name={row.carrier} /></div></td>
                  <td className="px-3 py-3 text-muted-foreground">{formatTime(row.createdAt)}</td>
                  <td className="px-3 py-3"><OpenDetail row={row} onOpen={onOpenShipment} /></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 @xl:grid-cols-2 @3xl:hidden">
            {data.items.map(row => <Card key={row.id} className="min-w-0 space-y-3">
              <ShipmentReference row={row} />
              <div className="flex flex-wrap items-center gap-2">
                <CarrierBadge name={row.carrier} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">{formatTime(row.createdAt)}</span>
                <OpenDetail row={row} onOpen={onOpenShipment} />
              </div>
            </Card>)}
          </div>
        </> : <Card><EmptyState title={data.total ? 'Trang này không có vận đơn' : filtered ? 'Không tìm thấy vận đơn phù hợp' : 'Chưa có vận đơn'}
          description={data.total ? 'Quay lại trang đầu để xem danh sách.' : filtered ? 'Thay đổi bộ lọc hãng hoặc ngày tạo.' : 'Các yêu cầu tạo vận đơn của bạn sẽ xuất hiện ở đây.'}
          action={data.total ? <Button variant="outline" onClick={() => changePage(1)}>Về trang đầu</Button> : filtered ? <Button variant="outline" onClick={clearFilters}>Xóa bộ lọc</Button> : <Button onClick={onCreate}>Tạo vận đơn</Button>} /></Card>}
        <div className="flex flex-wrap items-center justify-between gap-3 py-2">
          <div className="flex items-center gap-2">
            <Label className="mb-0" htmlFor="shipment-page-size">Mỗi trang</Label>
            <Select className="w-auto" id="shipment-page-size" value={pageSize} onChange={event => changePageSize(event.target.value)}>
              {[10, 20, 50].map(value => <option key={value} value={value}>{value}</option>)}
            </Select>
          </div>
          {data.total > data.pageSize && <Pagination page={data.page} totalPages={Math.ceil(data.total / data.pageSize)} onPageChange={changePage} />}
        </div>
      </div>}
    </section>
  </div>
}

function ShipmentReference({ row }: { row: Shipment }) {
  return <div className="min-w-0 [overflow-wrap:anywhere]"><p className="font-semibold text-foreground">{row.vietgoTrackingCode}</p></div>
}

function OpenDetail({ row, onOpen }: { row: Shipment; onOpen: (id: DbId) => void }) {
  return <Button variant="ghost" className="text-accent-foreground" aria-label={`Xem chi tiết ${row.vietgoTrackingCode}`} onClick={() => onOpen(row.id)}>Chi tiết <ArrowUpRight size={15} aria-hidden="true" /></Button>
}

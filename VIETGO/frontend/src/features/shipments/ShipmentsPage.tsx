import { ArrowUpRight, ListFilter, PackagePlus } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { BookingStatusBadge, CarrierBadge } from '@/components/domain'
import { Alert, Button, Card, DataTable, EmptyState, Label, Pagination, Select, Spinner } from '@/components/ui'
import { FieldList, TransportStatus } from './ShipmentFields'
import { formatMoney, formatTime, missing } from './shipment-display'
import { useShipments, type ShipmentContext } from './shipment.queries'
import { shipmentErrorText } from './shipment.service'
import type { CarrierCode, DbId, Shipment, ShipmentFilters, ShipmentStatus } from './shipment.types'

const statusOptions: [ShipmentStatus, string][] = [
  ['WAITING_PICKUP', 'Chờ lấy hàng'], ['PICKED_UP', 'Đã lấy hàng'], ['IN_TRANSIT', 'Đang vận chuyển'],
  ['OUT_FOR_DELIVERY', 'Đang giao hàng'], ['DELIVERY_FAILED', 'Giao không thành công'],
  ['REDELIVERY', 'Đã duyệt giao lại'], ['RETURNING', 'Đang hoàn hàng'],
  ['NEEDS_ATTENTION', 'Cần xác minh'], ['DELIVERED', 'Đã giao hàng'], ['RETURNED', 'Đã hoàn hàng'], ['CANCELLED', 'Đã hủy'],
]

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
  const filters: ShipmentFilters = {
    page,
    pageSize: 20,
    carrier: carrier === 'GHN' || carrier === 'GHTK' ? carrier : undefined,
    shipmentStatus: statusOptions.find(([code]) => code === params.get('shipmentStatus'))?.[0],
  }
  const query = useShipments(props, filters)
  const data = query.data
  const filtered = Boolean(filters.carrier || filters.shipmentStatus)

  function changeFilter(key: 'carrier' | 'shipmentStatus', value: CarrierCode | ShipmentStatus | '') {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    next.delete('page')
    setParams(next)
  }

  function changePage(nextPage: number) {
    const next = new URLSearchParams(params)
    if (nextPage === 1) next.delete('page')
    else next.set('page', String(nextPage))
    setParams(next)
  }

  function clearFilters() {
    const next = new URLSearchParams(params)
    for (const key of ['carrier', 'shipmentStatus', 'page']) next.delete(key)
    setParams(next)
  }

  return <div className="@container space-y-6">
    <PageHeader title="Vận đơn của tôi" description="Xem và lọc các vận đơn thuộc tài khoản của bạn." action={<Button onClick={onCreate}><PackagePlus size={17} aria-hidden="true" /> Tạo vận đơn</Button>} />
    <Card className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <h2 className="flex items-center gap-2 text-base font-semibold"><ListFilter size={18} aria-hidden="true" className="text-accent-foreground" /> Bộ lọc</h2>
        {filtered && <Button variant="ghost" onClick={clearFilters}>Xóa bộ lọc</Button>}
      </div>
      <div className="grid gap-3 @xl:grid-cols-2">
        <div><Label htmlFor="shipment-carrier">Hãng vận chuyển</Label><Select id="shipment-carrier" value={filters.carrier ?? ''} onChange={(event) => changeFilter('carrier', event.target.value as CarrierCode | '')}>
          <option value="">Tất cả hãng</option><option value="GHN">GHN</option><option value="GHTK">GHTK</option>
        </Select></div>
        <div><Label htmlFor="shipment-status">Trạng thái vận chuyển</Label><Select id="shipment-status" value={filters.shipmentStatus ?? ''} onChange={(event) => changeFilter('shipmentStatus', event.target.value as ShipmentStatus | '')}>
          <option value="">Tất cả trạng thái</option>{statusOptions.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </Select></div>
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
          <div className="hidden @5xl:block">
            <DataTable caption="Danh sách vận đơn" headers={['Mã vận đơn', 'Hãng', 'Trạng thái tạo đơn', 'Trạng thái vận chuyển', 'Cước phí đã xác nhận', 'Tiền thu hộ (COD)', 'Ngày tạo', 'Chi tiết']} rows={data.items.map((row) => [
              <ShipmentReference row={row} />,
              <CarrierBadge name={row.carrier} />,
              <BookingStatusBadge status={row.bookingStatus} />,
              <TransportStatus status={row.bookingStatus === 'SUCCESS' ? row.shipmentStatus : null} />,
              <div className="space-y-1"><p className="font-semibold">Tổng {formatMoney(row.confirmedTotalFee)}</p><p className="text-xs text-muted-foreground">Cước {formatMoney(row.confirmedShippingFee)}</p></div>,
              formatMoney(row.codAmount), formatTime(row.createdAt),
              <OpenDetail row={row} onOpen={onOpenShipment} />,
            ])} />
          </div>
          <div className="grid gap-3 @3xl:grid-cols-2 @5xl:hidden">
            {data.items.map((row) => <Card key={row.id} className="min-w-0">
              <div className="mb-2 flex flex-wrap items-start justify-between gap-2"><ShipmentReference row={row} /><OpenDetail row={row} onOpen={onOpenShipment} /></div>
              <FieldList fields={[
                { label: 'Hãng', value: row.carrier },
                { label: 'Trạng thái tạo đơn', value: <BookingStatusBadge status={row.bookingStatus} /> },
                { label: 'Trạng thái vận chuyển', value: <TransportStatus status={row.bookingStatus === 'SUCCESS' ? row.shipmentStatus : null} /> },
                { label: 'Cước phí đã xác nhận', value: formatMoney(row.confirmedShippingFee) },
                { label: 'Tổng cước phí đã xác nhận', value: formatMoney(row.confirmedTotalFee) },
                { label: 'Tiền thu hộ (COD)', value: formatMoney(row.codAmount) },
                { label: 'Ngày tạo', value: formatTime(row.createdAt) },
              ]} />
            </Card>)}
          </div>
        </> : <Card><EmptyState title={data.total ? 'Trang này không có vận đơn' : filtered ? 'Không tìm thấy vận đơn phù hợp' : 'Chưa có vận đơn'}
          description={data.total ? 'Quay lại trang đầu để xem danh sách.' : filtered ? 'Thay đổi bộ lọc hãng hoặc trạng thái vận chuyển.' : 'Các yêu cầu tạo vận đơn của bạn sẽ xuất hiện ở đây.'}
          action={data.total ? <Button variant="outline" onClick={() => changePage(1)}>Về trang đầu</Button> : filtered ? <Button variant="outline" onClick={clearFilters}>Xóa bộ lọc</Button> : <Button onClick={onCreate}>Tạo vận đơn</Button>} /></Card>}
        {data.total > data.pageSize && <div className="flex justify-end py-2"><Pagination page={data.page} totalPages={Math.ceil(data.total / data.pageSize)} onPageChange={changePage} /></div>}
      </div>}
    </section>
  </div>
}

function ShipmentReference({ row }: { row: Shipment }) {
  return <div className="min-w-0 [overflow-wrap:anywhere]"><p className="font-semibold text-foreground">{row.vietgoTrackingCode}</p><p className="mt-1 text-xs text-muted-foreground">Mã vận đơn hãng {row.carrierTrackingCode ?? missing}</p></div>
}

function OpenDetail({ row, onOpen }: { row: Shipment; onOpen: (id: DbId) => void }) {
  return <Button variant="ghost" className="text-accent-foreground" aria-label={`Xem chi tiết ${row.vietgoTrackingCode}`} onClick={() => onOpen(row.id)}>Chi tiết <ArrowUpRight size={15} aria-hidden="true" /></Button>
}

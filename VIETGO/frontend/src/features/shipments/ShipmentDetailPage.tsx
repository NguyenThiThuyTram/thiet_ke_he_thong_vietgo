import { useState, type ReactNode } from 'react'
import { ArrowLeft, CircleHelp, ClipboardList, Package, Truck, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { BookingStatusBadge, CarrierBadge } from '@/components/domain'
import { Alert, Button, Card, Dialog, Spinner } from '@/components/ui'
import { FeeFields, FieldList, ParcelCard, SectionTitle, ShipmentAddresses, TransportStatus } from './ShipmentFields'
import { formatEta, formatMoney, formatTime, missing, payerLabel, unknownBookingMessage, unknownBookingTitle } from './shipment-display'
import { useShipment, type ShipmentContext } from './shipment.queries'
import { shipmentErrorText } from './shipment.service'
import type { BookingAttemptSummary, CodInfo, DbId, ShipmentDetail } from './shipment.types'

interface ShipmentDetailPageProps extends ShipmentContext {
  id: DbId
  onBack: () => void
  defaultHistoryOpen?: boolean
  renderTrackingHistory?: (shipment: ShipmentDetail) => ReactNode
  renderCod?: (shipment: ShipmentDetail) => ReactNode
}

const shipmentComplaintPath = (id: DbId) => `/app/khieu-nai?${new URLSearchParams({ shipmentId: id })}`

const codDataLabel: Record<CodInfo['dataStatus'], string> = {
  NOT_APPLICABLE: 'Không áp dụng', PENDING: 'Đang chờ dữ liệu', AVAILABLE: 'Có dữ liệu',
  UNSUPPORTED: 'Hãng không hỗ trợ', ERROR: 'Lỗi truy xuất dữ liệu',
}

export function ShipmentDetailPage(props: ShipmentDetailPageProps) {
  const query = useShipment(props, props.id)
  return <div className="@container space-y-6">
    <PageHeader title="Chi tiết vận đơn" action={<Button variant="outline" onClick={props.onBack}><ArrowLeft size={16} aria-hidden="true" /> Về danh sách</Button>} />
    {query.isPending ? <Card><Spinner label="Đang tải chi tiết vận đơn" /></Card> : query.isError ? <Card className="space-y-3">
      <Alert title="Không thể tải chi tiết vận đơn" tone="error">{shipmentErrorText(query.error)}</Alert>
      <Button variant="outline" onClick={() => void query.refetch()}>Tải lại chi tiết</Button>
    </Card> : <ShipmentContent key={query.data.id} shipment={query.data} defaultHistoryOpen={props.defaultHistoryOpen} renderTrackingHistory={props.renderTrackingHistory} renderCod={props.renderCod} />}
  </div>
}

function ShipmentContent({ shipment, defaultHistoryOpen = false, renderTrackingHistory, renderCod }: Pick<ShipmentDetailPageProps, 'defaultHistoryOpen' | 'renderTrackingHistory' | 'renderCod'> & { shipment: ShipmentDetail }) {
  const { selectedRate, tracking, cod } = shipment
  const [historyOpen, setHistoryOpen] = useState(defaultHistoryOpen)
  const [attempt, setAttempt] = useState<BookingAttemptSummary>()
  const success = shipment.bookingStatus === 'SUCCESS'

  return <>
    <Card className="space-y-3 border-l-4 border-l-brand">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]"><p className="text-xs font-semibold text-muted-foreground">Mã VietGo</p><h2 className="mt-1 text-xl font-bold">{shipment.vietgoTrackingCode}</h2></div>
        <div className="flex flex-wrap items-center gap-2"><CarrierBadge name={shipment.carrier} />
          {shipment.carrierTrackingCode?.startsWith('DEMO-') && <span className="rounded bg-accent px-2 py-1 text-xs font-semibold">Mô phỏng</span>}</div>
      </div>
      <div className="grid gap-3 @2xl:grid-cols-2">
        <div className="space-y-1.5 rounded-lg bg-muted p-3"><p className="text-xs font-medium text-muted-foreground">Trạng thái tạo đơn</p><BookingStatusBadge status={shipment.bookingStatus} /></div>
        <div className="space-y-1.5 rounded-lg bg-muted p-3"><p className="text-xs font-medium text-muted-foreground">Trạng thái vận chuyển</p><TransportStatus status={success ? shipment.shipmentStatus : null} /></div>
      </div>
      <FieldList fields={[
        { label: 'Mã vận đơn hãng', value: shipment.carrierTrackingCode },
        { label: 'Thời gian tạo', value: formatTime(shipment.createdAt) },
        { label: 'Cập nhật trạng thái vận chuyển', value: formatTime(success ? shipment.statusUpdatedAt : null) },
        { label: 'Cập nhật lần cuối', value: formatTime(shipment.updatedAt) },
      ]} />
    </Card>
    {shipment.bookingStatus === 'UNKNOWN' && <Alert tone="warning" title={unknownBookingTitle}>{unknownBookingMessage}</Alert>}

    <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-4">
        <ShipmentAddresses sender={shipment.sender} receiver={shipment.receiver} />
        <ParcelCard parcel={shipment.parcel} />
        <Card>
          <SectionTitle icon={Truck}>Theo dõi vận chuyển</SectionTitle>
          <FieldList fields={[
            { label: 'Trạng thái gần nhất', value: <TransportStatus status={success ? tracking.shipmentStatus : null} /> },
            { label: 'Cập nhật trạng thái', value: formatTime(success ? tracking.statusUpdatedAt : null) },
            { label: 'Đồng bộ', value: tracking.syncStatus === 'SUCCESS' ? 'Thành công' : tracking.syncStatus === 'NO_UPDATE' ? 'Chưa có cập nhật mới' : tracking.syncStatus === 'ERROR' ? 'Lỗi đồng bộ' : tracking.syncStatus },
            { label: 'Lần kiểm tra gần nhất', value: formatTime(tracking.lastCheckedAt) },
            { label: 'Lỗi đồng bộ gần nhất', value: tracking.lastError },
          ]} />
          {renderTrackingHistory && <>
            <Button variant="outline" className="mt-3" aria-expanded={historyOpen} aria-controls="shipment-tracking-history" onClick={() => setHistoryOpen(!historyOpen)}>{historyOpen ? 'Ẩn lịch sử vận chuyển' : 'Xem lịch sử vận chuyển'}</Button>
            <div id="shipment-tracking-history" hidden={!historyOpen} className="mt-3">{historyOpen && renderTrackingHistory(shipment)}</div>
          </>}
        </Card>
        <Card>
          <SectionTitle icon={ClipboardList}>Lịch sử đặt vận đơn</SectionTitle>
          {shipment.bookingAttempts.length ? <ul className="divide-y divide-border">
            {shipment.bookingAttempts.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0"><p className="text-sm font-semibold">Lần gửi {item.attemptNo}</p><p className="text-xs text-muted-foreground">{formatTime(item.attemptedAt)}</p></div>
              <div className="flex flex-wrap items-center gap-2"><BookingStatusBadge status={item.status} /><Button variant="ghost" aria-label={`Xem lần gửi ${item.attemptNo}`} onClick={() => setAttempt(item)}>Chi tiết</Button></div>
            </li>)}
          </ul> : <p className="text-sm text-muted-foreground">{missing}</p>}
          <Dialog open={Boolean(attempt)} onOpenChange={(open) => { if (!open) setAttempt(undefined) }} title={attempt ? `Lần gửi ${attempt.attemptNo}` : 'Chi tiết lần gửi'}>
            {attempt && <FieldList fields={[
              { label: 'Trạng thái', value: <BookingStatusBadge status={attempt.status} /> },
              { label: 'ID lần gửi', value: attempt.id },
              { label: 'Tham chiếu hãng', value: attempt.carrierReference },
              { label: 'Mã lỗi', value: attempt.errorCode },
              { label: 'Thời gian gửi', value: formatTime(attempt.attemptedAt) },
              { label: 'Thời gian hoàn tất', value: formatTime(attempt.completedAt) },
            ]} />}
          </Dialog>
        </Card>
      </div>
      <aside className="min-w-0 space-y-4" aria-label="Phí, COD và thông tin tham chiếu">
        <Card>
          <SectionTitle icon={Package}>Dịch vụ và cước phí</SectionTitle>
          <p className="text-sm font-semibold">{selectedRate.carrier} · {selectedRate.serviceName}</p>
          <FeeFields rate={selectedRate} />
          <FieldList fields={[
            { label: 'Cước phí đã xác nhận', value: formatMoney(shipment.confirmedShippingFee) },
            { label: 'Tổng cước phí đã xác nhận', value: formatMoney(shipment.confirmedTotalFee) },
            { label: 'Bên trả phí', value: payerLabel(shipment.payer) },
            { label: 'Dữ liệu phí', value: selectedRate.feeDataStatus === 'COMPLETE' ? 'Đầy đủ' : selectedRate.feeDataStatus === 'PARTIAL' ? 'Một phần' : missing },
            { label: 'Dự kiến giao', value: formatEta(selectedRate) },
          ]} />
        </Card>
        <Card>
          <SectionTitle icon={Wallet}>Thông tin COD</SectionTitle>
          <FieldList fields={[
            { label: 'Tiền thu hộ (COD)', value: formatMoney(shipment.codAmount) },
            { label: 'Số tiền trong hồ sơ COD', value: formatMoney(cod.amount) },
            { label: 'Dữ liệu COD', value: codDataLabel[cod.dataStatus] },
            { label: 'Trạng thái COD', value: cod.status },
            { label: 'Mã trạng thái hãng', value: cod.carrierStatus },
            { label: 'Nguồn', value: cod.source },
            { label: 'Cập nhật COD', value: formatTime(cod.updatedAt) },
          ]} />
          {renderCod?.(shipment)}
        </Card>
        <Card>
          <details>
            <summary className="cursor-pointer rounded-sm text-sm font-semibold">Thông tin tham chiếu</summary>
            <div className="mt-2"><FieldList fields={[
              { label: 'ID vận đơn', value: shipment.id },
              { label: 'ID người gửi', value: shipment.ownerUserId },
              { label: 'ID yêu cầu báo giá', value: shipment.quoteRequestId },
              { label: 'ID Rate', value: shipment.rateId },
              { label: 'ID Rate đã chọn', value: selectedRate.id },
              { label: 'Mã dịch vụ', value: selectedRate.serviceCode },
              { label: 'Thời gian báo giá', value: formatTime(selectedRate.quotedAt) },
              { label: 'Hết hạn báo giá', value: formatTime(selectedRate.expiresAt) },
              { label: 'Khi trả báo giá', value: selectedRate.isAvailable ? 'Khả dụng' : 'Không khả dụng' },
              { label: 'Khóa xác nhận', value: shipment.bookingKey },
              { label: 'ID hồ sơ Tracking', value: tracking.shipmentId },
              { label: 'ID hồ sơ COD', value: cod.shipmentId },
            ]} /></div>
          </details>
          <Button asChild variant="outline" className="mt-4 w-full"><Link to={shipmentComplaintPath(shipment.id)}><CircleHelp size={16} aria-hidden="true" /> Tạo khiếu nại</Link></Button>
        </Card>
      </aside>
    </div>
  </>
}

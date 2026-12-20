import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { ShipmentStatusBadge, TrackingTimeline, type ShipmentStatus } from '@/components/domain'
import { Alert, Card, Label, Pagination, Select, Spinner } from '@/components/ui'
import { useSession } from '@/features/auth/session'
import { FieldList } from '@/features/shipments/ShipmentFields'
import { formatMoney, formatTime } from '@/features/shipments/shipment-display'
import { shipmentApiService } from '@/features/shipments/shipment.service'
import type { CodInfo, TrackingSummary } from '@/features/shipments/shipment.types'
import { apiClient } from '@/services/api-client'

type TrackingEvent = { id: string; carrierStatus: string; normalizedStatus: ShipmentStatus | null; description: string | null; eventTime: string | null; receivedAt: string; details?: Record<string, unknown> | null }

function EventDetails({ details }: { details?: Record<string, unknown> | null }) {
  if (!details || typeof details !== 'object') return null
  const text = (key: string) => typeof details[key] === 'string' ? details[key].trim() : ''
  const name = text('courierName'), phone = text('courierPhone'), location = text('location')
  const reason = text('reason'), recipient = text('recipientName')
  if (!name && !phone && !location && !reason && !recipient) return null
  return <div className="mt-2 space-y-1 rounded-lg bg-muted px-3 py-2 text-sm">
    {name && <p>Shipper: <strong>{name}</strong></p>}
    {phone && /^(?:\+84|0)[1-9]\d{8}$/.test(phone) && <p>Liên hệ: <a className="font-medium text-brand-dark underline" href={'tel:' + phone}>{phone}</a></p>}
    {location && <p>Địa điểm: {location}</p>}
    {recipient && <p>Người nhận: {recipient}</p>}
    {reason && <p>Lý do: {reason}</p>}
  </div>
}
const statusLabels: Partial<Record<ShipmentStatus, string>> = {
  WAITING_PICKUP: 'Chờ lấy hàng', PICKED_UP: 'Đã lấy hàng', IN_TRANSIT: 'Đang vận chuyển',
  OUT_FOR_DELIVERY: 'Đang giao', DELIVERED: 'Đã giao', DELIVERY_FAILED: 'Giao không thành công',
  REDELIVERY: 'Đã duyệt giao lại', RETURNING: 'Đang hoàn hàng', RETURNED: 'Đã hoàn hàng',
  NEEDS_ATTENTION: 'Cần xác minh', CANCELLED: 'Đã hủy',
}
const statusDescriptions: Partial<Record<ShipmentStatus, string>> = {
  WAITING_PICKUP: 'Đơn hàng đang chờ đơn vị vận chuyển lấy hàng.',
  PICKED_UP: 'Đơn vị vận chuyển đã nhận kiện hàng.',
  IN_TRANSIT: 'Kiện hàng đang trong quá trình vận chuyển.',
  OUT_FOR_DELIVERY: 'Shipper đang giao kiện hàng đến người nhận.',
  DELIVERED: 'Kiện hàng đã được giao thành công.',
  DELIVERY_FAILED: 'Lần giao hàng này chưa thành công.',
  REDELIVERY: 'Đơn hàng đã được duyệt giao lại.',
  RETURNING: 'Kiện hàng đang được hoàn về người gửi.',
  RETURNED: 'Kiện hàng đã được hoàn về người gửi.',
  NEEDS_ATTENTION: 'Đơn hàng cần được xác minh thêm.',
  CANCELLED: 'Đơn hàng đã bị hủy.',
}
const codLabels: Record<CodInfo['dataStatus'], string> = {
  NOT_APPLICABLE: 'Không áp dụng', PENDING: 'Đang chờ dữ liệu', AVAILABLE: 'Có dữ liệu',
  UNSUPPORTED: 'Hãng không hỗ trợ', ERROR: 'Lỗi truy xuất',
}
const shipmentPath = (id: string) => '/shipments/' + encodeURIComponent(id)
const keyFor = (scope: string, id: string) => ['tracking-cod', scope, id] as const
const steps: Array<{ status: ShipmentStatus; label: string }> = [
  { status: 'WAITING_PICKUP', label: 'Chờ lấy hàng' },
  { status: 'PICKED_UP', label: 'Đã lấy hàng' },
  { status: 'IN_TRANSIT', label: 'Vận chuyển' },
  { status: 'OUT_FOR_DELIVERY', label: 'Đang giao' },
  { status: 'DELIVERED', label: 'Đã giao' },
]

function TrackingProgress({ status }: { status: ShipmentStatus | null }) {
  const current = steps.findIndex(step => step.status === status)
  if (current < 0) return null
  return <ol aria-label="Tiến trình vận chuyển" className="grid grid-cols-1 gap-2 sm:grid-cols-5">
    {steps.map((step, index) => {
      const reached = index <= current
      return <li key={step.status} aria-current={index === current ? 'step' : undefined}
        className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${reached ? 'border-brand-dark/30 bg-accent text-accent-foreground' : 'border-border bg-muted text-muted-foreground'}`}>
        <span className={`flex size-5 shrink-0 items-center justify-center rounded-full ${reached ? 'bg-brand-dark text-white' : 'bg-card text-muted-foreground'}`}>
          {index < current ? <Check size={13} aria-hidden="true" /> : index + 1}
        </span>
        {step.label}
      </li>
    })}
  </ol>
}

export function TrackingPanel({ id, scope }: { id: string; scope: string; demo?: boolean; carrier?: string; previewMode?: boolean }) {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const path = shipmentPath(id) + '/tracking'
  const key = keyFor(scope, id)
  const summary = useQuery({ queryKey: [...key, 'summary'], queryFn: ({ signal }) => apiClient.request<TrackingSummary>(path, { signal }),
    refetchInterval: 5000 })
  const lastStatus = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!summary.data) return
    const version = `${summary.data.shipmentStatus}:${summary.data.statusUpdatedAt}`
    if (lastStatus.current && lastStatus.current !== version) {
      void queryClient.invalidateQueries({ queryKey: ['shop-shipments', scope] })
    }
    lastStatus.current = version
  }, [summary.data, queryClient, scope])
  const events = useQuery({ queryKey: [...key, 'events', page], queryFn: ({ signal }) =>
    apiClient.request<{ items: TrackingEvent[]; total: number; pageSize: number }>(path + '/events?page=' + page, { signal }),
    refetchInterval: 5000 })
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      {summary.data?.shipmentStatus && <ShipmentStatusBadge status={summary.data.shipmentStatus} />}
    </div>
    <TrackingProgress status={summary.data?.shipmentStatus ?? null} />
    {summary.data?.lastError && <Alert title="Thông tin đồng bộ" tone="warning">{summary.data.lastError}</Alert>}
    {(summary.isError || events.isError) && <Alert title="Không tải được dữ liệu theo dõi" tone="error" />}
    {events.isPending ? <Spinner /> : events.data && (events.data.items.length === 0
      ? <p className="text-sm text-muted-foreground">Chưa có cập nhật hành trình.</p>
      : <TrackingTimeline events={events.data.items.map(item => ({
      id: item.id, title: item.normalizedStatus ? statusLabels[item.normalizedStatus] ?? item.normalizedStatus : item.carrierStatus,
      time: item.eventTime ? formatTime(item.eventTime) : `Tiếp nhận ${formatTime(item.receivedAt)}`,
      detail: (item.carrierStatus !== 'MANUAL' ? item.description : null) ?? (item.normalizedStatus ? statusDescriptions[item.normalizedStatus] : undefined),
      extra: <EventDetails details={item.details} />,
    }))} />)}
    {events.data && events.data.total > events.data.pageSize && <Pagination page={page}
      totalPages={Math.ceil(events.data.total / events.data.pageSize)} onPageChange={setPage} />}
  </div>
}

function CodPanel({ id, scope }: { id: string; scope: string }) {
  const query = useQuery({ queryKey: [...keyFor(scope, id), 'cod'], queryFn: ({ signal }) =>
    apiClient.request<CodInfo>(shipmentPath(id) + '/cod', { signal }) })
  if (query.isPending) return <Spinner />
  if (query.isError) return <Alert title="Không tải được thông tin COD" tone="error" />
  const data = query.data
  return <FieldList fields={[
    { label: 'Số tiền yêu cầu thu hộ', value: formatMoney(data.amount) },
    { label: 'Dữ liệu COD', value: codLabels[data.dataStatus] },
    { label: 'Trạng thái', value: data.status === 'COLLECTED' ? 'Đã thu hộ' : data.status },
    { label: 'Cập nhật', value: formatTime(data.updatedAt) },
  ]} />
}

export function TrackingPage({ cod = false }: { cod?: boolean }) {
  const session = useSession()?.session
  const scope = 'api:' + (session?.user.id ?? 'preview')
  const [page, setPage] = useState(1)
  const [params, setParams] = useSearchParams()
  const id = params.get('shipmentId') ?? ''
  const choices = useQuery({ queryKey: ['tracking-cod', scope, 'choices', page],
    queryFn: ({ signal }) => shipmentApiService.list({ page, pageSize: 20 }, signal) })
  const selected = choices.data?.items.find(row => row.id === id)

  return <div className="space-y-5">
    <PageHeader title={cod ? 'Thông tin COD' : 'Theo dõi vận đơn'} />
    <Card className="space-y-4">
      <Label htmlFor="tracking-shipment">Vận đơn</Label>
      <Select id="tracking-shipment" value={id} onChange={event => {
        setParams(event.target.value ? { shipmentId: event.target.value } : {})
      }}>
        <option value="">Chọn vận đơn</option>
        {id && !selected && <option value={id}>Vận đơn {id}</option>}
        {choices.data?.items.map(row => <option key={row.id} value={row.id}>{row.vietgoTrackingCode} · {row.carrier}</option>)}
      </Select>
      {choices.data && choices.data.total > choices.data.pageSize && <Pagination page={page}
        totalPages={Math.ceil(choices.data.total / choices.data.pageSize)} onPageChange={setPage} />}
      {choices.isPending && <Spinner />}
      {choices.isError && <Alert title="Không tải được danh sách vận đơn" tone="error" />}
      {choices.data?.total === 0 && <p>Chưa có vận đơn. <Link to="/app/tao-van-don" className="underline">Tạo vận đơn</Link></p>}
    </Card>
    {id && <Card>{cod ? <CodPanel id={id} scope={scope} /> :
      <TrackingPanel key={id} id={id} scope={scope} carrier={selected?.carrier} demo={Boolean(selected?.carrierTrackingCode?.startsWith('DEMO-'))} />}</Card>}
  </div>
}

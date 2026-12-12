import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { ShipmentStatusBadge, TrackingTimeline, type ShipmentStatus } from '@/components/domain'
import { Alert, Button, Card, Label, Pagination, Select, Spinner } from '@/components/ui'
import { useSession } from '@/features/auth/session'
import { FieldList } from '@/features/shipments/ShipmentFields'
import { formatMoney, formatTime } from '@/features/shipments/shipment-display'
import { shipmentApiService } from '@/features/shipments/shipment.service'
import type { CodInfo, TrackingSummary } from '@/features/shipments/shipment.types'
import { apiClient } from '@/services/api-client'

type TrackingEvent = { id: string; carrierStatus: string; normalizedStatus: ShipmentStatus | null; description: string | null; eventTime: string | null; receivedAt: string }
const statusLabels: Partial<Record<ShipmentStatus, string>> = {
  PICKED_UP: 'Đã lấy hàng', IN_TRANSIT: 'Đang vận chuyển', OUT_FOR_DELIVERY: 'Đang giao', DELIVERED: 'Đã giao',
}
const codLabels: Record<CodInfo['dataStatus'], string> = {
  NOT_APPLICABLE: 'Không áp dụng', PENDING: 'Đang chờ dữ liệu', AVAILABLE: 'Có dữ liệu',
  UNSUPPORTED: 'Hãng không hỗ trợ', ERROR: 'Lỗi truy xuất',
}
const shipmentPath = (id: string) => '/shipments/' + encodeURIComponent(id)
const keyFor = (scope: string, id: string) => ['tracking-cod', scope, id] as const

export function TrackingPanel({ id, scope, demo }: { id: string; scope: string; demo: boolean }) {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const path = shipmentPath(id) + '/tracking'
  const key = keyFor(scope, id)
  const summary = useQuery({ queryKey: [...key, 'summary'], queryFn: ({ signal }) => apiClient.request<TrackingSummary>(path, { signal }) })
  const events = useQuery({ queryKey: [...key, 'events', page], queryFn: ({ signal }) =>
    apiClient.request<{ items: TrackingEvent[]; total: number; pageSize: number }>(path + '/events?page=' + page, { signal }) })
  const refresh = useMutation({
    mutationFn: () => apiClient.request<TrackingSummary>(path + '/refresh', { method: 'POST' }),
    onSuccess: async () => {
      setPage(1)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: key }),
        queryClient.invalidateQueries({ queryKey: ['shop-shipments', scope] }),
      ])
    },
  })

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      {summary.data?.shipmentStatus && <ShipmentStatusBadge status={summary.data.shipmentStatus} />}
      <Button variant="outline" loading={refresh.isPending} onClick={() => refresh.mutate()}>
        {(demo || summary.data?.syncStatus === 'DEMO') ? 'Mô phỏng cập nhật tiếp theo' : 'Làm mới trạng thái'}
      </Button>
    </div>
    {demo && <p className="text-sm text-muted-foreground">Sự kiện mô phỏng được lưu trong lịch sử vận đơn. COD có bản cập nhật riêng sau bước giao hàng.</p>}
    {(summary.isError || events.isError) && <Alert title="Không tải được dữ liệu theo dõi" tone="error" />}
    {refresh.isError && <Alert title="Chưa lấy được cập nhật từ hãng" tone="warning">VietGo giữ trạng thái gần nhất đã lưu.</Alert>}
    {events.isPending ? <Spinner /> : events.data && <TrackingTimeline events={events.data.items.map(item => ({
      id: item.id, title: item.normalizedStatus ? statusLabels[item.normalizedStatus] ?? item.normalizedStatus : item.carrierStatus,
      time: item.eventTime ? formatTime(item.eventTime) : 'Hãng chưa cung cấp thời điểm sự kiện',
      detail: item.description ?? undefined, source: demo ? 'Mô phỏng' : undefined,
    }))} />}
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
    { label: 'Nguồn', value: data.source === 'DEMO' ? 'Mô phỏng' : data.source },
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
      <TrackingPanel key={id} id={id} scope={scope} demo={Boolean(selected?.carrierTrackingCode?.startsWith('DEMO-'))} />}</Card>}
  </div>
}

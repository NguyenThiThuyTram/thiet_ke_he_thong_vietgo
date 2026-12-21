import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { ShipmentStatusBadge, type ShipmentStatus } from '@/components/domain'
import { Alert, Button, Card, Input, Label, Pagination, Select, Spinner, Textarea } from '@/components/ui'
import { useSession } from '@/features/auth/session'
import { apiClient } from '@/services/api-client'
import { TrackingPanel } from '@/features/tracking/TrackingPage'

type ControlShipment = { id: string; code: string; status: ShipmentStatus | null; transitions: ShipmentStatus[]; demoCodStatus: string | null }
type ControlList = { items: ControlShipment[]; total: number; page: number; pageSize: number }
const labels: Record<ShipmentStatus, string> = {
  WAITING_PICKUP: 'Chờ lấy hàng', PICKED_UP: 'Đã lấy hàng', IN_TRANSIT: 'Đang vận chuyển',
  OUT_FOR_DELIVERY: 'Đang giao', DELIVERED: 'Đã giao', DELIVERY_FAILED: 'Giao không thành công',
  REDELIVERY: 'Đã duyệt giao lại', RETURNING: 'Đang hoàn hàng', RETURNED: 'Đã hoàn hàng',
  NEEDS_ATTENTION: 'Cần xác minh', CANCELLED: 'Đã hủy',
}

type DetailKey = 'location' | 'courierName' | 'courierPhone' | 'recipientName' | 'reason'
const fields: Partial<Record<ShipmentStatus, DetailKey[]>> = {
  PICKED_UP: ['location'], IN_TRANSIT: ['location'], OUT_FOR_DELIVERY: ['courierName', 'courierPhone', 'location'],
  DELIVERED: ['recipientName'], DELIVERY_FAILED: ['reason', 'location'], REDELIVERY: ['reason'],
  RETURNING: ['reason', 'location'], RETURNED: ['location'], NEEDS_ATTENTION: ['reason', 'location'], CANCELLED: ['reason'],
}
const fieldLabels: Record<DetailKey, string> = {
  location: 'Địa điểm', courierName: 'Tên shipper', courierPhone: 'Số điện thoại shipper',
  recipientName: 'Người nhận thực tế', reason: 'Lý do',
}
function requiredField(status: ShipmentStatus, field: DetailKey) {
  return (status === 'OUT_FOR_DELIVERY' && (field === 'courierName' || field === 'courierPhone'))
    || (field === 'reason' && ['DELIVERY_FAILED', 'RETURNING', 'NEEDS_ATTENTION', 'CANCELLED'].includes(status))
}

const demoCodOptions = [
  ['PENDING', 'Chưa có thông tin xác nhận thu hộ'],
  ['NOT_COLLECTED', 'Chưa thu hộ'],
  ['COLLECTED', 'Đã thu hộ'],
] as const;

function DemoCodControl({ id, scope, current }: { id: string; scope: string; current: string }) {
  const client = useQueryClient()
  const [status, setStatus] = useState('')
  const update = useMutation({
    mutationFn: (value: string) => apiClient.request<{ shipmentId: string; demoCodStatus: string }>('/shipments/' + encodeURIComponent(id) + '/tracking/manual-cod-status', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: value }),
    }),
    onSuccess: async ({ shipmentId, demoCodStatus }) => {
      client.setQueriesData<ControlList>({ queryKey: ['tracking-control', scope, 'shipments'] }, list => list && ({
        ...list,
        items: list.items.map(row => row.id === shipmentId ? { ...row, demoCodStatus } : row),
      }))
      await Promise.all([
        client.invalidateQueries({ queryKey: ['tracking-control', scope, 'shipments'] }),
        client.invalidateQueries({ queryKey: ['tracking-cod', scope] }),
        client.invalidateQueries({ queryKey: ['shop-shipments', scope] }),
      ])
      setStatus('')
    },
  })
  const currentLabel = demoCodOptions.find(([value]) => value === current)?.[1]
    ?? (current === 'ERROR' ? 'Lỗi truy xuất' : current === 'UNSUPPORTED' ? 'Hãng chưa hỗ trợ' : 'Chưa xác định')

  return <form className="space-y-3 rounded-xl border border-border p-4" onSubmit={event => {
    event.preventDefault()
    if (status && !update.isPending) update.mutate(status)
  }}>
    <h2 className="font-semibold">Cập nhật COD</h2>
    <p className="text-sm text-muted-foreground">Trạng thái hiện tại: <strong>{currentLabel}</strong></p>
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1 space-y-2">
        <Label htmlFor="control-cod-status">Trạng thái COD mới</Label>
        <Select id="control-cod-status" value={status} disabled={update.isPending} onChange={event => {
          setStatus(event.target.value)
          update.reset()
        }}>
          <option value="">Chọn trạng thái</option>
          {demoCodOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
      </div>
      <Button type="submit" loading={update.isPending} disabled={!status}>Lưu trạng thái COD</Button>
    </div>
    {update.isError && <Alert title="Không cập nhật được COD mô phỏng" tone="error" />}
    {update.isSuccess && <p role="status" className="text-sm text-muted-foreground">Đã lưu trạng thái COD mô phỏng.</p>}
    <a className="text-sm font-medium text-brand-dark underline" href={'/app/cod?shipmentId=' + encodeURIComponent(id)}>Mở thông tin COD</a>
  </form>
}

export function TrackingControlPage() {
  const session = useSession()?.session
  const scope = 'api:' + (session?.user.id ?? 'preview')
  const client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [page, setPage] = useState(1)
  const [target, setTarget] = useState<ShipmentStatus | null>(null)
  const [details, setDetails] = useState<Partial<Record<DetailKey, string>>>({})
  const id = params.get('shipmentId') ?? ''
  const access = useQuery({ queryKey: ['tracking-control', scope, 'access'],
    queryFn: ({ signal }) => apiClient.request<{ enabled: boolean }>('/tracking/control', { signal }), retry: false })
  const list = useQuery({ queryKey: ['tracking-control', scope, 'shipments', page],
    queryFn: ({ signal }) => apiClient.request<ControlList>('/tracking/control/shipments?page=' + page + '&pageSize=20', { signal }),
    enabled: access.data?.enabled === true, refetchInterval: 5000 })
  const selected = list.data?.items.find(row => row.id === id)
  const createSample = useMutation({
    mutationFn: () => apiClient.request<{ id: string; code: string }>('/tracking/control/sample', { method: 'POST' }),
    onSuccess: async sample => {
      setPage(1)
      await client.invalidateQueries({ queryKey: ['tracking-control', scope, 'shipments'] })
      await Promise.all([
        client.invalidateQueries({ queryKey: ['shop-shipments', scope] }),
        client.invalidateQueries({ queryKey: ['tracking-cod', scope] }),
      ])
      update.reset()
      setParams({ shipmentId: sample.id })
    },
  })
  const update = useMutation({
    mutationFn: (body: { status: ShipmentStatus; details: Partial<Record<DetailKey, string>> }) => apiClient.request('/shipments/' + encodeURIComponent(id) + '/tracking/manual-status', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['tracking-control', scope, 'shipments'] }),
        client.invalidateQueries({ queryKey: ['tracking-cod', scope] }),
        client.invalidateQueries({ queryKey: ['shop-shipments', scope] }),
      ])
      setTarget(null)
      setDetails({})
    },
  })
  function submit(event: FormEvent) {
    event.preventDefault()
    if (target) update.mutate({ status: target, details })
  }

  return <div className="space-y-5">
    <PageHeader title="Công cụ cập nhật Tracking" description="Chuyển trạng thái thủ công cho vận đơn đã có trong VietGo." />
    {access.isPending && <Spinner />}
    {access.isError && <Alert title="Không tải được công cụ" tone="error" />}
    {access.data && !access.data.enabled && <Alert title="Công cụ đang tắt" tone="warning" />}
    {access.data?.enabled && <Card className="space-y-4">
      <Button loading={createSample.isPending} onClick={() => createSample.mutate()}>Tạo vận đơn mẫu</Button>
      {createSample.isError && <Alert title="Không tạo được vận đơn mẫu" tone="error" />}
      <Label htmlFor="control-shipment">Vận đơn</Label>
      <Select id="control-shipment" value={selected?.id ?? ''} onChange={event => {
        update.reset()
        setTarget(null)
        setDetails({})
        setParams(event.target.value ? { shipmentId: event.target.value } : {})
      }}>
        <option value="">Chọn vận đơn</option>
        {list.data?.items.map(row => <option key={row.id} value={row.id}>{row.code}</option>)}
      </Select>
      {list.isPending && <Spinner />}
      {list.isError && <Alert title="Không tải được danh sách vận đơn" tone="error" />}
      {list.data?.total === 0 && <p className="text-sm text-muted-foreground">Chưa có vận đơn đã tạo thành công.</p>}
      {list.data && list.data.total > list.data.pageSize && <Pagination page={page}
        totalPages={Math.ceil(list.data.total / list.data.pageSize)} onPageChange={next => {
          setPage(next)
          setParams({})
        }} />}
      {selected && <>
        {selected.status && <ShipmentStatusBadge status={selected.status} />}
        <div className="space-y-2">
          <p className="text-sm font-medium">Chuyển sang trạng thái</p>
          <div className="flex flex-wrap gap-2">
            {selected.transitions.map(status => <Button key={status} variant="outline" disabled={update.isPending}
              onClick={() => { update.reset(); setTarget(status); setDetails({}) }}>{labels[status]}</Button>)}
          </div>
          {selected.transitions.length === 0 && <p className="text-sm text-muted-foreground">Không có bước chuyển tiếp hợp lệ.</p>}
        </div>
        {target && selected.transitions.includes(target) && <form className="space-y-3 rounded-xl border border-border p-4" onSubmit={submit}>
          <h2 className="font-semibold">{labels[target]}</h2>
          {(fields[target] ?? []).map(field => {
            const props = { id: 'detail-' + field, value: details[field] ?? '', required: requiredField(target, field),
              maxLength: field === 'reason' ? 300 : 120,
              onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDetails(current => ({ ...current, [field]: event.target.value })) }
            return <div key={field}><Label htmlFor={props.id}>{fieldLabels[field]}{props.required ? ' *' : ''}</Label>
              {field === 'reason' ? <Textarea {...props} /> : <Input {...props} type={field === 'courierPhone' ? 'tel' : 'text'}
                pattern={field === 'courierPhone' ? '(?:\\+84|0)[1-9][0-9]{8}' : undefined} />}</div>
          })}
          <Button type="submit" loading={update.isPending}>Xác nhận cập nhật</Button>
          <Button type="button" variant="outline" onClick={() => { setTarget(null); setDetails({}) }}>Hủy nhập</Button>
        </form>}
        {update.isError && <Alert title="Không cập nhật được trạng thái" tone="warning" />}
        {update.isSuccess && <Alert title="Đã cập nhật trạng thái và lưu thời gian vào lịch sử vận chuyển." />}
        <a className="text-sm font-medium text-brand-dark underline" href={'/app/van-don/' + encodeURIComponent(id)}>Mở chi tiết trên web chính</a>
        {selected.demoCodStatus != null && <DemoCodControl key={'cod:' + id} id={id} scope={scope} current={selected.demoCodStatus} />}
        <TrackingPanel key={'tracking:' + id} id={id} scope={scope} demo={false} previewMode />
      </>}
    </Card>}
  </div>
}

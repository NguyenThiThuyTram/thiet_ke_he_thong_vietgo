import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Alert, Button, Spinner } from '@/components/ui'
import { FieldList } from '@/features/shipments/ShipmentFields'
import { formatMoney, formatTime } from '@/features/shipments/shipment-display'
import { shipmentErrorText } from '@/features/shipments/shipment.service'
import type { CodInfo } from '@/features/shipments/shipment.types'
import { apiClient } from '@/services/api-client'

const codLabels: Record<CodInfo['dataStatus'], string> = {
  NOT_APPLICABLE: 'Không thu hộ COD', PENDING: 'Chưa có dữ liệu trạng thái COD', AVAILABLE: 'Có dữ liệu',
  UNSUPPORTED: 'Hãng chưa hỗ trợ dữ liệu trạng thái COD', ERROR: 'Lỗi truy xuất dữ liệu',
}
function codStatusLabel(value: string | null) {
  return value === 'COLLECTED' ? 'Đã thu hộ' : value === 'NOT_COLLECTED' ? 'Chưa thu hộ' : value
}
function codSourceLabel(value: string | null) {
  return value === 'DEMO' ? 'Dữ liệu mô phỏng' : value === 'GHN_SANDBOX' ? 'GHN Sandbox' : value
}

export function CodFields({ data }: { data: CodInfo }) {
  const stale = data.dataStatus !== 'AVAILABLE' && !!data.status
  return <div className="space-y-3">
    {data.source === 'DEMO' && <Alert tone="info" title="Dữ liệu mô phỏng">Không phải giao dịch hoặc trạng thái từ hãng thật.</Alert>}
    {data.dataStatus === 'ERROR' && <Alert tone="warning" title="Chưa thể xác minh COD mới nhất">Hiển thị thông tin đã lưu, nếu có; không khẳng định đã chuyển tiền.</Alert>}
    {data.dataStatus === 'PENDING' && <Alert title="Chưa có dữ liệu trạng thái COD">Trạng thái đã giao không đồng nghĩa với đã thu hộ.</Alert>}
    {data.dataStatus === 'UNSUPPORTED' && <Alert title="Hãng chưa hỗ trợ dữ liệu trạng thái COD">Số tiền yêu cầu vẫn được lưu riêng với cước vận chuyển.</Alert>}
    <FieldList fields={[
      { label: 'Tiền thu hộ (COD)', value: <strong className="text-lg text-accent-foreground tabular-nums">{formatMoney(data.amount)}</strong> },
      { label: 'Dữ liệu COD', value: codLabels[data.dataStatus] },
      ...(data.dataStatus === 'NOT_APPLICABLE' ? [] : [
        { label: stale ? 'Trạng thái đã lưu' : 'Trạng thái COD', value: codStatusLabel(data.status) },
        { label: 'Mã dữ liệu hãng', value: data.carrierStatus },
      ]),
      { label: 'Nguồn', value: codSourceLabel(data.source) },
      { label: 'Cập nhật COD', value: formatTime(data.updatedAt) },
    ]} />
    <p className="text-sm text-muted-foreground">COD là số tiền yêu cầu thu hộ, không phải cước vận chuyển. VietGo không thực hiện thu, chuyển tiền hoặc đối soát.</p>
  </div>
}

export function CodPanel({ id, scope }: { id: string; scope: string }) {
  const query = useQuery({ queryKey: ['tracking-cod', scope, id, 'cod'], queryFn: ({ signal }) =>
    apiClient.request<CodInfo>('/shipments/' + encodeURIComponent(id) + '/cod', { signal }), retry: false })
  return <div className="space-y-4">
    {query.isPending ? <Spinner label="Đang tải thông tin COD" /> : query.data && <CodFields data={query.data} />}
    {query.isError && <Alert title="Không tải được thông tin COD" tone="error">{shipmentErrorText(query.error)}</Alert>}
    <div className="flex flex-wrap gap-3">
      <Button variant="outline" loading={query.isFetching} onClick={() => void query.refetch()}>Làm mới COD</Button>
      <Button variant="ghost" asChild><Link to={'/app/van-don/' + encodeURIComponent(id)}>Xem chi tiết vận đơn và cước phí</Link></Button>
    </div>
  </div>
}

import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Alert, Button, Spinner } from '@/components/ui'
import { FieldList } from '@/features/shipments/ShipmentFields'
import { formatMoney, formatTime } from '@/features/shipments/shipment-display'
import { shipmentErrorText } from '@/features/shipments/shipment.service'
import type { CodInfo } from '@/features/shipments/shipment.types'
import { apiClient } from '@/services/api-client'

const codLabels: Record<CodInfo['dataStatus'], string> = {
  NOT_APPLICABLE: 'Không thu hộ COD', PENDING: 'Chưa có dữ liệu trạng thái COD', AVAILABLE: 'Có thông tin về việc thu hộ',
  UNSUPPORTED: 'Hãng chưa hỗ trợ dữ liệu trạng thái COD', ERROR: 'Lỗi truy xuất dữ liệu',
}
function codStatusLabel(value: string | null) {
  return value === 'COLLECTED' ? 'Đã thu hộ' : value === 'NOT_COLLECTED' ? 'Chưa thu hộ' : value
}
function codSourceLabel(value: string | null) {
  return value === 'DEMO' ? 'Dữ liệu mô phỏng' : value === 'GHN_SANDBOX' ? 'GHN Sandbox' : value
}

export function CodFields({ data, detailed = false }: { data: CodInfo; detailed?: boolean }) {
  const stale = data.dataStatus !== 'AVAILABLE' && !!data.status
  const status = codStatusLabel(data.status) ?? (detailed ? {
    ...codLabels,
    PENDING: 'Chưa có thông tin xác nhận thu hộ',
    AVAILABLE: 'Chưa có thông tin xác nhận thu hộ',
  }[data.dataStatus] : null)
  return <div className="space-y-3">
    {!detailed && data.source === 'DEMO' && <Alert tone="info" title="Dữ liệu mô phỏng">Không phải giao dịch hoặc trạng thái từ hãng thật.</Alert>}
    {data.dataStatus === 'ERROR' && <Alert tone="warning" title="Chưa thể xác minh COD mới nhất">Hiển thị thông tin đã lưu, nếu có; không khẳng định đã chuyển tiền.</Alert>}
    {!detailed && data.dataStatus === 'PENDING' && <Alert title="Chưa có dữ liệu trạng thái COD">VietGo chưa biết hãng đã thu tiền hay chưa, kể cả khi vận đơn đã giao.</Alert>}
    {!detailed && data.dataStatus === 'UNSUPPORTED' && <Alert title="Hãng chưa hỗ trợ dữ liệu trạng thái COD">Số tiền yêu cầu vẫn được lưu riêng với cước vận chuyển.</Alert>}
    {detailed && <div className="rounded-lg bg-accent p-4 text-accent-foreground">
      <p className="text-sm">Số tiền yêu cầu thu hộ</p>
      <strong className="mt-1 block text-2xl tabular-nums">{formatMoney(data.amount)}</strong>
    </div>}
    <FieldList fields={[
      ...(detailed ? [] : [{ label: 'Số tiền yêu cầu thu hộ', value: <strong className="text-lg text-accent-foreground tabular-nums">{formatMoney(data.amount)}</strong> }]),
      ...(detailed ? [] : [{ label: 'Tình trạng thông tin COD', value: codLabels[data.dataStatus] }]),
      ...(!detailed && data.dataStatus === 'NOT_APPLICABLE' ? [] : [
        { label: stale ? 'Trạng thái đã lưu' : 'Trạng thái COD', value: status },
        ...(detailed ? [] : [{ label: 'Mã dữ liệu hãng', value: data.carrierStatus }]),
      ]),
      { label: 'Nguồn', value: codSourceLabel(data.source) },
      { label: 'Cập nhật COD gần nhất', value: formatTime(data.updatedAt) },
    ]} />
    <p className="text-sm text-muted-foreground">Số tiền yêu cầu do shop nhập khi tạo đơn. Trạng thái thu hộ phản ánh việc hãng thu tiền từ người nhận hàng. Thông tin chi trả cho shop được theo dõi riêng với hãng.</p>
  </div>
}

export function CodPanel({ id, scope, detailed }: { id: string; scope: string; detailed?: boolean }) {
  const query = useQuery({ queryKey: ['tracking-cod', scope, id, 'cod'], queryFn: ({ signal }) =>
    apiClient.request<CodInfo>('/shipments/' + encodeURIComponent(id) + '/cod', { signal }), retry: false })
  return <div className="space-y-4">
    {query.isPending ? <Spinner label="Đang tải thông tin COD" /> : query.data && <CodFields data={query.data} detailed={detailed} />}
    {query.isError && <Alert title="Không tải được thông tin COD" tone="error">{shipmentErrorText(query.error)}</Alert>}
    <div className="flex flex-wrap gap-3">
      <Button variant="outline" loading={query.isFetching} onClick={() => void query.refetch()}>Làm mới COD</Button>
      <Button variant="ghost" asChild><Link to={'/app/van-don/' + encodeURIComponent(id)}>Xem chi tiết vận đơn và cước phí</Link></Button>
    </div>
  </div>
}

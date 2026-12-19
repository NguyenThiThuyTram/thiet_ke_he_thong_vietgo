import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { ShipmentStatusBadge } from '@/components/domain'
import { Alert, Button, Card, Spinner } from '@/components/ui'
import { FieldList } from '@/features/shipments/ShipmentFields'
import { formatMoney, formatTime } from '@/features/shipments/shipment-display'
import { shipmentApiService, shipmentErrorText } from '@/features/shipments/shipment.service'
import { CodPanel } from './CodPanel'

export function CodDetailPage({ id, scope, listPath }: { id: string; scope: string; listPath: string }) {
  const [copyMessage, setCopyMessage] = useState('')
  const shipment = useQuery({
    queryKey: ['tracking-cod', scope, id, 'shipment'],
    queryFn: ({ signal }) => shipmentApiService.detail(id, signal),
  })
  const row = shipment.data
  const shipmentCode = row?.carrierTrackingCode

  return <div className="space-y-5">
    <Link to={listPath} className="inline-flex text-sm font-medium text-primary hover:underline">← Về danh sách COD</Link>
    <PageHeader title={shipmentCode ?? 'Chi tiết COD'} description="Thông tin thu hộ theo vận đơn"
      action={row && <div className="flex flex-wrap items-center gap-3">
        {row.shipmentStatus && <ShipmentStatusBadge status={row.shipmentStatus} />}
        {shipmentCode && <Button variant="outline" onClick={async () => {
          try {
            await navigator.clipboard.writeText(shipmentCode)
            setCopyMessage('Đã sao chép mã')
          } catch {
            setCopyMessage('Chưa sao chép được mã')
          }
        }}>Sao chép mã</Button>}
        <span role="status" className="text-sm text-muted-foreground">{copyMessage}</span>
      </div>} />
    {shipment.isPending && <Spinner label="Đang tải thông tin vận đơn" />}
    {shipment.isError && <Alert tone="error" title="Không tải được vận đơn">{shipmentErrorText(shipment.error)}</Alert>}
    {row && <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Card className="min-w-0 space-y-4">
        <h2 className="font-semibold">Thông tin thu hộ</h2>
        <CodPanel id={id} scope={scope} detailed />
      </Card>
      <Card className="min-w-0 space-y-4">
        <h2 className="font-semibold">Thông tin vận đơn</h2>
        <FieldList fields={[
          { label: 'Mã vận đơn', value: shipmentCode },
          { label: 'Hãng vận chuyển', value: row.carrier },
          { label: 'Trạng thái giao hàng', value: row.shipmentStatus && <ShipmentStatusBadge status={row.shipmentStatus} /> },
          { label: 'Ngày tạo vận đơn', value: formatTime(row.createdAt) },
          { label: 'Cập nhật giao hàng gần nhất', value: formatTime(row.statusUpdatedAt) },
          { label: 'Tổng cước vận chuyển', value: formatMoney(row.confirmedTotalFee) },
        ]} />
      </Card>
    </div>}
  </div>
}

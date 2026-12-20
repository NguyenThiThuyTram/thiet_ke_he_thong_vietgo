import { StatusBar, StatusMark } from '../complaints/status'
import { useQuery } from '@tanstack/react-query'
import { Activity, ArrowUpRight, CircleHelp, Clock3, Headphones, RefreshCw, Truck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Badge, Button, Card, StatCard } from '@/components/ui'
import { FeatureBoundary, LoadState, type FeatureProps, type FeatureScope } from '../complaints/feature-ui'
import { queryPolicy } from '../complaints/feature-utils'
import { adminService } from './service'

const displayCount = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('vi-VN') : 'Chưa xác định'

export function AdminDashboardPage(props: FeatureProps = {}) {
  return <FeatureBoundary {...props}>{(scope) => <Dashboard scope={scope} />}</FeatureBoundary>
}

function Dashboard({ scope }: { scope: FeatureScope }) {
  const summary = useQuery({ ...queryPolicy, queryKey: [...scope.key, 'admin-dashboard'], queryFn: ({ signal }) => adminService.dashboard(signal) })
  const data = summary.data
  return <div className="min-w-0 space-y-5">
    <PageHeader action={<Button variant="outline" disabled={summary.isFetching} onClick={() => void summary.refetch()}><RefreshCw size={16} />Làm mới</Button>} title="Tổng quan vận hành" description="Số liệu toàn thời gian từ vận đơn và nhật ký tích hợp VietGo." />
    <LoadState loading={summary.isPending} error={summary.error} retry={() => void summary.refetch()} />
    {data && <>
      {data.mockQuoteShipmentCount > 0 && <Badge tone="warning">{data.mockQuoteShipmentCount} vận đơn dùng báo giá mô phỏng</Badge>}
      <section aria-label="Chỉ số toàn thời gian" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link className="rounded-xl transition hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring active:opacity-75" to="/admin/van-don"><StatCard label="Tổng vận đơn" value={displayCount(data.shipmentCount)} icon={<Truck className="size-5" />} /></Link>
        <Link className="rounded-xl transition hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring active:opacity-75" to="/admin/van-don?bookingStatus=PENDING"><StatCard label="Booking đang xử lý" value={displayCount(data.pendingBookingCount)} icon={<Clock3 className="size-5" />} /></Link>
        <Link className="rounded-xl transition hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring active:opacity-75" to="/admin/van-don?bookingStatus=UNKNOWN"><StatCard label="Booking chưa xác định" value={displayCount(data.unknownBookingCount)} icon={<CircleHelp className="size-5" />} /></Link>
        <Link className="rounded-xl transition hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring active:opacity-75" to="/admin/tich-hop?type=ERROR"><StatCard label="Lỗi tích hợp đã ghi nhận" value={displayCount(data.integrationErrorCount)} icon={<Activity className="size-5" />} /></Link>
      </section>
      {data.shipmentCount === 0 && data.integrationErrorCount === 0 && <p>Chưa ghi nhận vận đơn hoặc lỗi tích hợp.</p>}
      <section aria-label="Giám sát vận hành" className="grid gap-5 xl:grid-cols-2">
        <Card className="space-y-5">
          <h2 className="flex items-center gap-2 font-bold"><Truck size={19} className="text-brand-dark" />Booking cần theo dõi</h2>
          {[
            { label: 'Đang xử lý', status: 'PENDING' as const, value: data.pendingBookingCount },
            { label: 'Chưa xác định', status: 'UNKNOWN' as const, value: data.unknownBookingCount },
          ].map(item => <Link key={item.status} to={'/admin/van-don?bookingStatus=' + item.status} className="block rounded-lg p-2 text-sm hover:bg-muted focus-visible:ring-2">
            <span className="flex items-center gap-2"><StatusMark status={item.status} label={item.label} /><strong className="ml-auto">{displayCount(item.value)}</strong><ArrowUpRight size={16} /></span>
            {Number.isFinite(item.value) && data.shipmentCount > 0 && <span role="progressbar" aria-label={item.label} aria-valuemin={0} aria-valuenow={item.value} aria-valuemax={data.shipmentCount} className="mt-3 block h-2 overflow-hidden rounded-full bg-muted">
              <StatusBar status={item.status} percent={item.value / data.shipmentCount * 100} />
            </span>}
          </Link>)}
          <p className="text-xs text-muted-foreground">{data.unknownBookingCount > 0 ? 'Ưu tiên xác minh booking chưa có kết quả trước khi xử lý tiếp.' : 'Tỷ lệ được tính trên tổng số vận đơn.'}</p>
        </Card>
        <Card className="space-y-3">
          <h2 className="flex items-center gap-2 font-bold"><Headphones size={19} className="text-brand-dark" />Khiếu nại cần theo dõi</h2>
          {[
            { status: 'OPEN' as const, label: 'Mới tiếp nhận', count: data.openComplaintCount },
            { status: 'IN_REVIEW' as const, label: 'Đang xem xét', count: data.reviewComplaintCount },
            { status: 'WAITING_CARRIER' as const, label: 'Chờ hãng vận chuyển', count: data.waitingCarrierCount },
          ].map(item => <Link key={item.status} to={'/admin/khieu-nai?status=' + item.status} className="flex items-center gap-2 rounded-lg bg-muted/60 p-3 text-sm hover:bg-accent focus-visible:ring-2">
            <StatusMark status={item.status} label={item.label} /><strong className="ml-auto text-brand-dark">{displayCount(item.count)}</strong><ArrowUpRight size={16} />
          </Link>)}
        </Card>
      </section>
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div><h2 className="flex items-center gap-2 font-bold"><Activity size={19} className="text-brand-dark" />Nhật ký tích hợp</h2>
        <p className="mt-2 text-sm text-muted-foreground">Đối chiếu lỗi và thời gian chờ theo hãng, nghiệp vụ và ngày ghi nhận.</p></div>
        <Button asChild variant="outline"><Link to="/admin/tich-hop">Tất cả sự cố<ArrowUpRight size={16} /></Link></Button>
      </Card>
    </>}
  </div>
}

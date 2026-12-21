import { useQuery } from '@tanstack/react-query'
import { Activity, CircleHelp, Clock3, Truck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Card, StatCard } from '@/components/ui'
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
    <PageHeader title="Tổng quan vận hành" description="Số liệu toàn thời gian từ vận đơn và nhật ký tích hợp VietGo." />
    <LoadState loading={summary.isPending} error={summary.error} retry={() => void summary.refetch()} />
    {data && <>
      <section aria-label="Chỉ số toàn thời gian" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Tổng vận đơn" value={displayCount(data.shipmentCount)} icon={<Truck className="size-5" />} />
        <StatCard label="Booking đang xử lý" value={displayCount(data.pendingBookingCount)} icon={<Clock3 className="size-5" />} />
        <StatCard label="Booking chưa xác định" value={displayCount(data.unknownBookingCount)} icon={<CircleHelp className="size-5" />} />
        <StatCard label="Lỗi tích hợp đã ghi nhận" value={displayCount(data.integrationErrorCount)} icon={<Activity className="size-5" />} />
      </section>
      <section aria-label="Giám sát vận hành" className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Booking cần theo dõi</h2><Link className="font-semibold text-brand-dark underline-offset-4 hover:underline" to="/admin/van-don">Xem vận đơn</Link></div>
          <dl className="space-y-4">{[{ label: 'Đang xử lý', value: data.pendingBookingCount, color: 'accent-primary' }, { label: 'Chưa xác định', value: data.unknownBookingCount, color: 'accent-warning-foreground' }].map((item) => <div key={item.label} className="space-y-1">
            <div className="flex justify-between gap-3 text-sm"><dt>{item.label}</dt><dd className="font-semibold">{displayCount(item.value)}</dd></div>
            {typeof item.value === 'number' && Number.isFinite(item.value) && Number.isFinite(data.shipmentCount) && data.shipmentCount > 0 && <progress className={`h-2 w-full ${item.color}`} aria-label={item.label} value={item.value} max={data.shipmentCount} />}
          </div>)}</dl>
        </Card>
        <Card className="flex flex-col items-start gap-3"><h2 className="font-bold">Sự cố tích hợp</h2><p className="text-sm text-muted-foreground">Xem mã lỗi, nghiệp vụ và thời điểm ghi nhận.</p><Link className="font-semibold text-brand-dark underline-offset-4 hover:underline" to="/admin/tich-hop">Xem sự cố</Link></Card>
      </section>
    </>}
  </div>
}

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertCircle, BarChart3, Calendar, CheckCircle2, Eye, LayoutGrid, Package, PackagePlus, Repeat2, Truck, Wallet } from 'lucide-react'
import { BookingStatusBadge, CarrierBadge, ShipmentStatusBadge } from '@/components/domain'
import { Alert, Button, Card, Input, Select, Spinner } from '@/components/ui'
import { useSession } from '@/features/auth/session'
import { complaintService } from '@/features/complaints/service'
import { repeatBoxApi } from '@/features/repeatbox/repeatbox.service'
import { formatMoney } from '@/features/shipments/shipment-display'
import { shipmentApiService } from '@/features/shipments/shipment.service'
import type { Shipment } from '@/features/shipments/shipment.types'

type ViewTab = 'overview' | 'statistics'
type GroupBy = 'day' | 'month'

function toBigInt(value: string | null | undefined): bigint {
  if (!value || !/^-?\d+$/.test(value)) return 0n
  return BigInt(value)
}

function formatDateInput(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function formatDateShort(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(date)
}

function DonutChart({ segments }: { segments: { label: string; count: number; color: string }[] }) {
  const total = segments.reduce((sum, item) => sum + item.count, 0)
  const radius = 52
  const circumference = 2 * Math.PI * radius
  let offset = 0

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:justify-around">
      <div className="relative flex size-40 shrink-0 items-center justify-center">
        <svg viewBox="0 0 140 140" className="size-40 -rotate-90" role="img" aria-label="Biểu đồ tỷ lệ phân bố vận đơn">
          <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--border)" strokeWidth="18" />
          {total > 0 && segments.map(segment => {
            if (segment.count === 0) return null
            const dash = (segment.count / total) * circumference
            const currentOffset = offset
            offset += dash
            return (
              <circle
                key={segment.label}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth="18"
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-currentOffset}
              />
            )
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold text-foreground">{total}</span>
          <span className="text-[11px] text-muted-foreground">vận đơn</span>
        </div>
      </div>
      <ul className="w-full max-w-xs space-y-2 text-sm">
        {segments.map(segment => {
          const pct = total > 0 ? Math.round((segment.count / total) * 100) : 0
          return (
            <li key={segment.label} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-muted-foreground">
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: segment.color }} />
                {segment.label}
              </span>
              <span className="font-semibold text-foreground">{segment.count} ({pct}%)</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function VolumeBarChart({ buckets }: { buckets: { label: string; count: number }[] }) {
  const max = Math.max(1, ...buckets.map(b => b.count))
  if (buckets.length === 0) {
    return (
      <div className="flex h-44 flex-col items-center justify-center text-center text-sm text-muted-foreground">
        <Package size={28} className="mb-2 opacity-50" aria-hidden="true" />
        <span>Chưa có dữ liệu vận đơn trong khoảng thời gian đã chọn.</span>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex h-44 items-end gap-2 border-b border-border pb-2 pt-4">
        {buckets.map(bucket => {
          const heightPct = Math.max(6, Math.round((bucket.count / max) * 100))
          return (
            <div key={bucket.label} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5" title={`${bucket.label}: ${bucket.count} đơn`}>
              <span className="text-xs font-semibold text-foreground">{bucket.count}</span>
              <div className="w-full max-w-10 rounded-t-lg bg-brand transition-all" style={{ height: `${heightPct}%` }} />
            </div>
          )
        })}
      </div>
      <div className="flex gap-2">
        {buckets.map(bucket => (
          <span key={bucket.label} className="min-w-0 flex-1 truncate text-center text-[11px] text-muted-foreground">
            {bucket.label}
          </span>
        ))}
      </div>
    </div>
  )
}

export function ShopOverviewPage() {
  const session = useSession()?.session
  const userId = session?.user.id ?? 'anonymous'
  const [tab, setTab] = useState<ViewTab>('overview')
  const [groupBy, setGroupBy] = useState<GroupBy>('day')
  const [startDate, setStartDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return formatDateInput(d)
  })
  const [endDate, setEndDate] = useState(() => formatDateInput(new Date()))
  const [searchCode, setSearchCode] = useState('')
  const [carrierFilter, setCarrierFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const shipmentsQuery = useQuery({
    queryKey: ['shop-overview', userId, 'shipments'],
    queryFn: ({ signal }) => shipmentApiService.list({ page: 1, pageSize: 100 }, signal),
  })

  const complaintsQuery = useQuery({
    queryKey: ['shop-overview', userId, 'complaints'],
    queryFn: ({ signal }) => complaintService.list(false, 1, undefined, signal),
  })

  const plansQuery = useQuery({
    queryKey: ['shop-overview', userId, 'repeatbox-plans'],
    queryFn: ({ signal }) => repeatBoxApi.plans(1, signal),
  })

  const shipments = useMemo(() => shipmentsQuery.data?.items ?? [], [shipmentsQuery.data])
  const complaints = useMemo(() => complaintsQuery.data?.items ?? [], [complaintsQuery.data])
  const plans = useMemo(() => plansQuery.data?.items ?? [], [plansQuery.data])

  const overviewCounts = useMemo(() => {
    const waitingPickup = shipments.filter(s => s.shipmentStatus === 'WAITING_PICKUP').length
    const inDelivery = shipments.filter(s => ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'REDELIVERY'].includes(s.shipmentStatus ?? '')).length
    const returningOrFailed = shipments.filter(s => ['DELIVERY_FAILED', 'RETURNING', 'RETURNED'].includes(s.shipmentStatus ?? '')).length
    const attentionCount = shipments.filter(s => s.bookingStatus === 'UNKNOWN' || s.bookingStatus === 'FAILED' || ['DELIVERY_FAILED', 'NEEDS_ATTENTION'].includes(s.shipmentStatus ?? '')).length
    const openComplaints = complaints.filter(c => !['RESOLVED', 'REJECTED', 'CLOSED'].includes(c.status)).length
    return { waitingPickup, inDelivery, returningOrFailed, attentionCount, openComplaints }
  }, [shipments, complaints])

  const filteredShipments = useMemo(() => {
    return shipments.filter(item => {
      const createdDay = item.createdAt.slice(0, 10)
      if (startDate && createdDay < startDate) return false
      if (endDate && createdDay > endDate) return false
      if (carrierFilter && item.carrier !== carrierFilter) return false
      if (statusFilter && item.shipmentStatus !== statusFilter) return false
      if (searchCode.trim()) {
        const q = searchCode.trim().toLowerCase()
        const matchVg = item.vietgoTrackingCode.toLowerCase().includes(q)
        const matchCarrier = (item.carrierTrackingCode ?? '').toLowerCase().includes(q)
        if (!matchVg && !matchCarrier) return false
      }
      return true
    })
  }, [shipments, startDate, endDate, carrierFilter, statusFilter, searchCode])

  const stats = useMemo(() => {
    let deliveredCount = 0
    let cancelledCount = 0
    let returnedCount = 0
    let otherCount = 0
    let successBookingCount = 0
    let codDelivered = 0n
    let codInProgress = 0n
    let totalCodRequested = 0n
    let totalShippingFee = 0n

    for (const s of filteredShipments) {
      if (s.bookingStatus === 'SUCCESS') successBookingCount++
      const cod = toBigInt(s.codAmount)
      const fee = toBigInt(s.confirmedTotalFee ?? s.confirmedShippingFee)
      totalCodRequested += cod
      totalShippingFee += fee

      if (s.shipmentStatus === 'DELIVERED') {
        deliveredCount++
        codDelivered += cod
      } else if (s.shipmentStatus === 'CANCELLED') {
        cancelledCount++
      } else if (s.shipmentStatus === 'RETURNING' || s.shipmentStatus === 'RETURNED') {
        returnedCount++
      } else {
        otherCount++
        if (s.bookingStatus === 'SUCCESS') codInProgress += cod
      }
    }

    const bucketMap = new Map<string, number>()
    for (const s of filteredShipments) {
      const key = groupBy === 'month' ? s.createdAt.slice(0, 7) : s.createdAt.slice(5, 10)
      bucketMap.set(key, (bucketMap.get(key) ?? 0) + 1)
    }
    const buckets = Array.from(bucketMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([label, count]) => ({ label, count }))

    return {
      deliveredCount,
      cancelledCount,
      returnedCount,
      otherCount,
      successBookingCount,
      codDelivered: codDelivered.toString(),
      codInProgress: codInProgress.toString(),
      totalCodRequested: totalCodRequested.toString(),
      totalShippingFee: totalShippingFee.toString(),
      buckets,
    }
  }, [filteredShipments, groupBy])

  const donutSegments = [
    { label: 'Đơn thành công', count: stats.deliveredCount, color: '#059669' },
    { label: 'Đơn hủy', count: stats.cancelledCount, color: '#DC2626' },
    { label: 'Đơn chuyển hoàn', count: stats.returnedCount, color: '#7C3AED' },
    { label: 'Đang xử lý / Khác', count: stats.otherCount, color: '#0ABAB5' },
  ]

  const isLoading = shipmentsQuery.isPending || complaintsQuery.isPending || plansQuery.isPending

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div role="tablist" aria-label="Chế độ xem Tổng quan" className="inline-flex rounded-xl border border-border bg-surface p-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'overview'}
            onClick={() => setTab('overview')}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              tab === 'overview' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <LayoutGrid size={16} aria-hidden="true" /> Tổng quan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'statistics'}
            onClick={() => setTab('statistics')}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              tab === 'statistics' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <BarChart3 size={16} aria-hidden="true" /> Thống kê
          </button>
        </div>
        <Button asChild>
          <Link to="/app/tao-van-don"><PackagePlus size={16} aria-hidden="true" /> Tạo vận đơn</Link>
        </Button>
      </div>

      {shipmentsQuery.isError && (
        <Alert tone="error" title="Không tải được dữ liệu vận đơn">
          Vui lòng kiểm tra kết nối máy chủ hoặc thử tải lại trang.
        </Alert>
      )}

      {isLoading ? (
        <Card><Spinner label="Đang tải dữ liệu thực tế từ hệ thống" /></Card>
      ) : tab === 'overview' ? (
        <div className="space-y-6">
          <Card className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
            <div className="flex items-center gap-4">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
                <Truck size={24} aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-foreground">
                  Chào {session?.user.fullName ?? 'Shop'}, chúc bạn một ngày làm việc hiệu quả
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Cập nhật tình hình vận đơn, RepeatBox và hỗ trợ mới nhất từ VietGo.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
              <span className="rounded-full bg-accent px-3 py-1.5 text-accent-foreground">
                Tổng vận đơn: {shipmentsQuery.data?.total ?? 0}
              </span>
              <span className="rounded-full bg-muted px-3 py-1.5 text-foreground">
                Kế hoạch RepeatBox: {plans.filter(p => p.status === 'ACTIVE').length} đang chạy
              </span>
            </div>
          </Card>

          <div className="grid items-start gap-6 lg:grid-cols-[1.45fr_1fr]">
            <Card className="overflow-hidden p-0">
              <div className="border-b border-border bg-muted/40 px-5 py-4">
                <h2 className="text-base font-bold text-foreground">Tình trạng vận đơn</h2>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
                <div className="flex items-center gap-2 text-sm text-foreground">
                  <AlertCircle size={18} className="text-brand-dark" aria-hidden="true" />
                  <span>
                    Có <strong className="text-brand-dark">{overviewCounts.attentionCount}</strong> đơn cần chú ý hoặc chưa xác nhận
                  </span>
                </div>
                <Button asChild variant="outline">
                  <Link to="/app/van-don"><Eye size={15} aria-hidden="true" /> Chi tiết</Link>
                </Button>
              </div>
              <div className="grid divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="p-5">
                  <p className="text-xs font-medium text-muted-foreground">Chờ lấy hàng</p>
                  <p className="mt-2 text-2xl font-bold text-foreground">{overviewCounts.waitingPickup}</p>
                </div>
                <div className="p-5">
                  <p className="text-xs font-medium text-muted-foreground">Đang vận chuyển</p>
                  <p className="mt-2 text-2xl font-bold text-foreground">{overviewCounts.inDelivery}</p>
                </div>
                <div className="p-5">
                  <p className="text-xs font-medium text-muted-foreground">Giao thất bại / Hoàn</p>
                  <p className="mt-2 text-2xl font-bold text-foreground">{overviewCounts.returningOrFailed}</p>
                </div>
              </div>
            </Card>

            <Card className="space-y-4 p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-foreground">Cập nhật & Khiếu nại mới nhất</h2>
                <Link to="/app/khieu-nai" className="text-xs font-semibold text-brand-dark underline">Xem tất cả</Link>
              </div>
              {complaints.length > 0 ? (
                <ul className="space-y-3">
                  {complaints.slice(0, 3).map(ticket => (
                    <li key={ticket.id} className="rounded-xl border border-border bg-background p-3.5 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">{ticket.code}</span>
                        <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">
                          {ticket.status}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{ticket.description}</p>
                      <p className="mt-1.5 text-[11px] text-muted-foreground">{formatDateShort(ticket.createdAt)}</p>
                    </li>
                  ))}
                </ul>
              ) : shipments.length > 0 ? (
                <ul className="space-y-3">
                  {shipments.slice(0, 3).map((item: Shipment) => (
                    <li key={item.id} className="space-y-2 rounded-xl border border-border bg-background p-3.5 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          to={`/app/van-don/${encodeURIComponent(item.id)}`}
                          title={item.vietgoTrackingCode}
                          className="min-w-0 max-w-full truncate font-semibold text-brand-dark underline"
                        >
                          {item.vietgoTrackingCode}
                        </Link>
                        <span className="shrink-0 [&>span]:whitespace-nowrap">
                          <BookingStatusBadge status={item.bookingStatus} />
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <CarrierBadge name={item.carrier} />
                        <span className="whitespace-nowrap">{formatDateShort(item.createdAt)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
                  Chưa có vận đơn hoặc ticket khiếu nại nào. Hãy bấm <strong>Tạo vận đơn</strong> để bắt đầu.
                </div>
              )}
            </Card>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium">Quản lý vận đơn</span>
                <Package size={16} aria-hidden="true" />
              </div>
              <p className="text-xl font-bold text-foreground">{shipmentsQuery.data?.total ?? 0} đơn</p>
              <Link to="/app/van-don" className="inline-block text-xs font-semibold text-brand-dark underline">Mở danh sách</Link>
            </Card>
            <Card className="space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium">Tiền thu hộ (COD)</span>
                <Wallet size={16} aria-hidden="true" />
              </div>
              <p className="text-xl font-bold text-foreground">{formatMoney(stats.totalCodRequested)}</p>
              <Link to="/app/cod" className="inline-block text-xs font-semibold text-brand-dark underline">Tra cứu COD</Link>
            </Card>
            <Card className="space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium">RepeatBox</span>
                <Repeat2 size={16} aria-hidden="true" />
              </div>
              <p className="text-xl font-bold text-foreground">{plansQuery.data?.total ?? 0} kế hoạch</p>
              <Link to="/app/repeatbox" className="inline-block text-xs font-semibold text-brand-dark underline">Quản lý định kỳ</Link>
            </Card>
            <Card className="space-y-1">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium">Khiếu nại đang mở</span>
                <CheckCircle2 size={16} aria-hidden="true" />
              </div>
              <p className="text-xl font-bold text-foreground">{overviewCounts.openComplaints} ticket</p>
              <Link to="/app/khieu-nai" className="inline-block text-xs font-semibold text-brand-dark underline">Xem khiếu nại</Link>
            </Card>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <Card className="flex flex-wrap items-end justify-between gap-4 p-4 sm:p-5">
            <div>
              <h1 className="text-xl font-bold text-foreground">Thống kê vận chuyển & COD</h1>
              <p className="mt-1 text-xs text-muted-foreground">Báo cáo vận hành và dòng tiền thu hộ theo thời gian</p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="stat-start" className="mb-1 block text-xs font-medium text-muted-foreground">Từ ngày</label>
                <Input id="stat-start" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} />
              </div>
              <div>
                <label htmlFor="stat-end" className="mb-1 block text-xs font-medium text-muted-foreground">Đến ngày</label>
                <Input id="stat-end" type="date" value={endDate} onChange={e => setEndDate(e.target.value)} />
              </div>
              <div className="inline-flex rounded-lg border border-border bg-background p-1">
                <button
                  type="button"
                  onClick={() => setGroupBy('day')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold ${groupBy === 'day' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground'}`}
                >
                  <Calendar size={13} className="mr-1 inline" aria-hidden="true" />Ngày
                </button>
                <button
                  type="button"
                  onClick={() => setGroupBy('month')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold ${groupBy === 'month' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground'}`}
                >
                  Tháng
                </button>
              </div>
            </div>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Tiền COD đơn đã giao</p>
              <p className="text-2xl font-bold text-brand-dark">{formatMoney(stats.codDelivered)}</p>
            </Card>
            <Card className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Tiền COD đang thu</p>
              <p className="text-2xl font-bold text-foreground">{formatMoney(stats.codInProgress)}</p>
            </Card>
            <Card className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Tổng COD yêu cầu</p>
              <p className="text-2xl font-bold text-foreground">{formatMoney(stats.totalCodRequested)}</p>
            </Card>
            <Card className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Tổng cước vận chuyển</p>
              <p className="text-2xl font-bold text-foreground">{formatMoney(stats.totalShippingFee)}</p>
            </Card>
          </div>

          <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.35fr]">
            <Card className="space-y-6 p-5">
              <div>
                <h2 className="text-base font-bold text-foreground">Thống kê vận đơn</h2>
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex justify-between"><dt className="text-muted-foreground">Đơn thành công</dt><dd className="font-semibold">{stats.deliveredCount}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Đơn hủy</dt><dd className="font-semibold">{stats.cancelledCount}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Đơn chuyển hoàn</dt><dd className="font-semibold">{stats.returnedCount}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Đơn đang xử lý / khác</dt><dd className="font-semibold">{stats.otherCount}</dd></div>
                </dl>
              </div>
              <div className="border-t border-border pt-5">
                <h2 className="text-base font-bold text-foreground">Tài chính & Đặt đơn</h2>
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex justify-between"><dt className="text-muted-foreground">Tổng đơn lọc được</dt><dd className="font-semibold">{filteredShipments.length}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Booking thành công</dt><dd className="font-semibold">{stats.successBookingCount}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Tổng phí vận chuyển</dt><dd className="font-semibold">{formatMoney(stats.totalShippingFee)}</dd></div>
                </dl>
              </div>
              <div className="border-t border-border pt-5">
                <h2 className="mb-4 text-center text-base font-bold text-foreground">Tỷ lệ phân bố vận đơn</h2>
                <DonutChart segments={donutSegments} />
              </div>
            </Card>

            <div className="space-y-6">
              <Card className="p-5">
                <h2 className="mb-2 text-base font-bold text-foreground">
                  Sản lượng vận đơn theo {groupBy === 'day' ? 'ngày' : 'tháng'}
                </h2>
                <p className="mb-4 text-xs text-muted-foreground">Số lượng vận đơn được tạo theo từng mốc thời gian</p>
                <VolumeBarChart buckets={stats.buckets} />
              </Card>

              <Card className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-bold text-foreground">Danh sách vận đơn theo bộ lọc</h2>
                  <span className="text-xs text-muted-foreground">{filteredShipments.length} bản ghi</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    aria-label="Tìm mã vận đơn"
                    placeholder="Mã VietGo / mã hãng"
                    value={searchCode}
                    onChange={e => setSearchCode(e.target.value)}
                  />
                  <Select aria-label="Lọc hãng vận chuyển" value={carrierFilter} onChange={e => setCarrierFilter(e.target.value)}>
                    <option value="">Tất cả hãng</option>
                    <option value="GHN">GHN</option>
                    <option value="GHTK">GHTK</option>
                  </Select>
                  <Select aria-label="Lọc trạng thái vận chuyển" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                    <option value="">Tất cả trạng thái</option>
                    <option value="WAITING_PICKUP">Chờ lấy hàng</option>
                    <option value="PICKED_UP">Đã lấy hàng</option>
                    <option value="IN_TRANSIT">Đang trung chuyển</option>
                    <option value="OUT_FOR_DELIVERY">Đang giao</option>
                    <option value="DELIVERED">Đã giao</option>
                    <option value="CANCELLED">Đã hủy</option>
                    <option value="RETURNED">Đã hoàn</option>
                  </Select>
                </div>

                {filteredShipments.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">Không có dữ liệu phù hợp.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-border text-xs text-muted-foreground">
                          <th className="py-2.5 pr-4 font-semibold">Mã vận đơn</th>
                          <th className="py-2.5 pr-4 font-semibold">Hãng</th>
                          <th className="py-2.5 pr-4 font-semibold">Trạng thái</th>
                          <th className="py-2.5 pr-4 font-semibold">Phí / COD</th>
                          <th className="py-2.5 font-semibold">Ngày tạo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {filteredShipments.slice(0, 10).map(item => (
                          <tr key={item.id}>
                            <td className="max-w-[11rem] py-3 pr-4">
                              <Link
                                to={`/app/van-don/${encodeURIComponent(item.id)}`}
                                title={item.vietgoTrackingCode}
                                className="block truncate font-semibold text-brand-dark underline"
                              >
                                {item.vietgoTrackingCode}
                              </Link>
                              {item.carrierTrackingCode && (
                                <p title={item.carrierTrackingCode} className="truncate text-xs text-muted-foreground">
                                  {item.carrierTrackingCode}
                                </p>
                              )}
                            </td>
                            <td className="whitespace-nowrap py-3 pr-4"><CarrierBadge name={item.carrier} /></td>
                            <td className="whitespace-nowrap py-3 pr-4 [&>span]:whitespace-nowrap">
                              {item.shipmentStatus ? <ShipmentStatusBadge status={item.shipmentStatus} /> : <BookingStatusBadge status={item.bookingStatus} />}
                            </td>
                            <td className="whitespace-nowrap py-3 pr-4 text-xs">
                              <p>Phí: {formatMoney(item.confirmedTotalFee ?? item.confirmedShippingFee)}</p>
                              <p className="text-muted-foreground">COD: {formatMoney(item.codAmount)}</p>
                            </td>
                            <td className="whitespace-nowrap py-3 text-xs text-muted-foreground">{formatDateShort(item.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

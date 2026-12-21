import { Box, MapPin, Truck } from 'lucide-react'
import type { ReactNode } from 'react'

// Display-only components. These types describe the current design baseline,
// not a finalized API contract or a state transition implementation.
export type ShipmentStatus = 'WAITING_PICKUP' | 'PICKED_UP' | 'IN_TRANSIT' | 'OUT_FOR_DELIVERY' | 'DELIVERY_FAILED' | 'REDELIVERY' | 'RETURNING' | 'NEEDS_ATTENTION' | 'DELIVERED' | 'RETURNED' | 'CANCELLED'
export type BookingStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'UNKNOWN'
// Provisional frontend baseline from D02; the D03 enum differs.
export type ComplaintStatus = 'OPEN' | 'IN_REVIEW' | 'WAITING_CUSTOMER' | 'WAITING_CARRIER' | 'RESOLVED' | 'REJECTED' | 'CLOSED'

const shipmentLabels: Record<ShipmentStatus, string> = {
  WAITING_PICKUP: 'Chờ lấy hàng', PICKED_UP: 'Đã lấy hàng', IN_TRANSIT: 'Đang vận chuyển',
  OUT_FOR_DELIVERY: 'Đang giao hàng', DELIVERY_FAILED: 'Giao không thành công', REDELIVERY: 'Đã duyệt giao lại',
  RETURNING: 'Đang hoàn hàng', NEEDS_ATTENTION: 'Cần xác minh', DELIVERED: 'Đã giao hàng',
  RETURNED: 'Đã hoàn hàng', CANCELLED: 'Đã hủy',
}
const bookingLabels: Record<BookingStatus, string> = {
  PENDING: 'Đang xử lý', SUCCESS: 'Tạo vận đơn thành công', FAILED: 'Tạo vận đơn thất bại', UNKNOWN: 'Đang xác minh kết quả',
}
const complaintLabels: Record<ComplaintStatus, string> = {
  OPEN: 'Đã tiếp nhận', IN_REVIEW: 'Đang xem xét', WAITING_CUSTOMER: 'Chờ khách hàng',
  WAITING_CARRIER: 'Chờ hãng vận chuyển', RESOLVED: 'Đã giải quyết', REJECTED: 'Đã từ chối', CLOSED: 'Đã đóng',
}

function Status({ label, tone = 'info' }: { label: string; tone?: 'info'|'success'|'warning'|'error' }) {
  const colors = {info:'bg-accent text-accent-foreground',success:'bg-success-light text-success-foreground',warning:'bg-warning-light text-warning-foreground',error:'bg-error-light text-error-foreground'}
  return <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${colors[tone]}`}><span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />{label}</span>
}
function labelFor<T extends string>(labels: Record<T, string>, status: T | (string & {})) {
  return Object.hasOwn(labels, status) ? labels[status as T] : `Chưa nhận diện: ${status}`
}
export function ShipmentStatusBadge({ status }: { status: ShipmentStatus | (string & {}) }) {
  const tone = status === 'DELIVERED' ? 'success' : ['DELIVERY_FAILED','NEEDS_ATTENTION','REDELIVERY','RETURNING'].includes(status) ? 'warning' : status === 'CANCELLED' ? 'error' : 'info'
  return <Status label={labelFor(shipmentLabels, status)} tone={tone} />
}
export function BookingStatusBadge({ status }: { status: BookingStatus | (string & {}) }) {
  const tone = status === 'SUCCESS' ? 'success' : status === 'FAILED' ? 'error' : status === 'UNKNOWN' ? 'warning' : 'info'
  return <Status label={labelFor(bookingLabels, status)} tone={tone} />
}
export function ComplaintStatusBadge({ status }: { status: ComplaintStatus | (string & {}) }) {
  return <span className="inline-flex flex-wrap items-center gap-2"><Status label={labelFor(complaintLabels, status)} /><span className="text-xs text-muted-foreground">Tạm thời · D02</span></span>
}

export function CarrierLogo({ name, logoUrl }: { name: string; logoUrl?: string }) {
  return logoUrl
    ? <img src={logoUrl} alt={`Logo ${name}`} className="h-10 w-16 object-contain" />
    : <span role="img" className="inline-flex h-10 min-w-10 items-center justify-center rounded-lg bg-muted px-2 text-xs font-bold text-foreground" aria-label={`Hãng vận chuyển ${name}`}><Truck aria-hidden="true" className="size-4" /></span>
}
export function CarrierBadge({ name, logoUrl }: { name: string; logoUrl?: string }) {
  return <span className="inline-flex items-center gap-2"><CarrierLogo name={name} logoUrl={logoUrl} /><span className="font-semibold">{name}</span></span>
}

const panel = 'rounded-xl border border-border bg-card p-5 text-card-foreground shadow-sm'
const money = (value: number | null) => value === null ? 'Chưa có dữ liệu' : `${new Intl.NumberFormat('vi-VN').format(value)} đ`
function Detail({ label, children, total = false }: { label: string; children: ReactNode; total?: boolean }) {
  return <div className={`flex flex-wrap items-baseline justify-between gap-2 py-1.5 text-sm ${total ? 'mt-2 border-t border-border pt-3' : ''}`}><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium">{children}</dd></div>
}

export interface FeeLine { label: string; amount: number | null }
export function ShippingFeeBreakdown({ lines, total }: { lines: FeeLine[]; total: number | null }) {
  return <section className={panel} aria-label="Chi tiết phí vận chuyển"><h3 className="font-semibold">Chi tiết phí vận chuyển</h3><dl className="mt-3">{lines.map((line, index) => <Detail key={`${line.label}-${index}`} label={line.label}>{money(line.amount)}</Detail>)}<Detail label="Tổng phí" total>{money(total)}</Detail></dl></section>
}
export function CarrierComparisonCard({ carrier, service, fee, surcharge = null, total = null, eta, available, onSelect, logoUrl }: { carrier: string; service: string; fee: number | null; surcharge?: number | null; total?: number | null; eta: string | null; available?: boolean; onSelect?: () => void; logoUrl?: string }) {
  return <article className={panel}><CarrierBadge name={carrier} logoUrl={logoUrl} /><p className="mt-3 text-sm text-muted-foreground">{service}</p><dl className="mt-3"><Detail label="Phí vận chuyển">{money(fee)}</Detail><Detail label="Phụ phí">{money(surcharge)}</Detail><Detail label="Tổng phí">{money(total)}</Detail><Detail label="Thời gian dự kiến">{eta ?? 'Chưa có dữ liệu'}</Detail><Detail label="Khả dụng">{available === undefined ? 'Chưa có dữ liệu' : available ? 'Có thể chọn' : 'Không khả dụng'}</Detail></dl>{onSelect && <button type="button" onClick={onSelect} disabled={!available} className="mt-4 w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50">Chọn dịch vụ</button>}</article>
}
export interface TrackingEvent { id: string; title: string; time: string; detail?: string; source?: string; extra?: ReactNode }
export function TrackingTimeline({ events }: { events: TrackingEvent[] }) {
  if (!events.length) return <p className="text-sm text-muted-foreground">Chưa có lịch sử cập nhật</p>
  return <ol aria-label="Lịch sử vận chuyển" className="space-y-0">{events.map((event) => <li key={event.id} className="relative border-l-2 border-border pb-5 pl-5 last:pb-0"><span aria-hidden="true" className="absolute -left-[7px] top-1 size-3 rounded-full border-2 border-surface bg-brand-dark" /><p className="font-semibold">{event.title}</p><p className="mt-1 text-sm text-muted-foreground">{event.time}{event.source ? ` · ${event.source}` : ''}</p>{event.detail && <p className="mt-1 text-sm">{event.detail}</p>}{event.extra}</li>)}</ol>
}
export function ShipmentSummaryCard({ reference, carrier, status }: { reference: string; carrier: string; status: ShipmentStatus | (string & {}) }) {
  return <article className={panel}><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm text-muted-foreground">Mã vận đơn</p><h3 className="mt-1 font-semibold">{reference}</h3></div><ShipmentStatusBadge status={status} /></div><p className="mt-4 text-sm text-muted-foreground">Hãng vận chuyển: <span className="font-medium text-foreground">{carrier}</span></p></article>
}
export function CODInformationCard({ amount, status, source, updatedAt }: { amount: number | null; status: string | null; source: string | null; updatedAt: string | null }) {
  return <section className={panel} aria-label="Thông tin COD"><h3 className="font-semibold">Thông tin COD</h3><dl className="mt-3"><Detail label="Số tiền thu hộ">{money(amount)}</Detail><Detail label="Trạng thái COD">{status ?? 'Chưa có dữ liệu trạng thái COD'}</Detail><Detail label="Nguồn">{source ?? 'Chưa có dữ liệu'}</Detail><Detail label="Cập nhật">{updatedAt ?? 'Chưa có dữ liệu'}</Detail></dl></section>
}
export function AddressDisplay({ title, name, phone, address }: { title: string; name: string; phone: string; address: string }) {
  return <section className={panel}><h3 className="flex items-center gap-2 font-semibold"><MapPin aria-hidden="true" className="size-4 text-brand-dark" />{title}</h3><p className="mt-3 text-sm font-medium">{name} · {phone}</p><p className="mt-1 text-sm leading-6 text-muted-foreground">{address}</p></section>
}
export function PackageInformationCard({ weight, dimensions, items }: { weight: string; dimensions: string | null; items: string[] }) {
  return <section className={panel}><h3 className="flex items-center gap-2 font-semibold"><Box aria-hidden="true" className="size-4 text-brand-dark" />Thông tin kiện hàng</h3><dl className="mt-3"><Detail label="Khối lượng">{weight}</Detail><Detail label="Kích thước">{dimensions ?? 'Chưa có dữ liệu'}</Detail><Detail label="Hàng hóa">{items.length ? items.join(', ') : 'Chưa có dữ liệu'}</Detail></dl><p className="mt-3 text-xs text-muted-foreground">Một kiện mỗi yêu cầu là giả định tạm thời.</p></section>
}

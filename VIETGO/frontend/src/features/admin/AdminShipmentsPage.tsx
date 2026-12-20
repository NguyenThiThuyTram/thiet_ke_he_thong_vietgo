import { CheckCircle2, CircleHelp, Clock3, PackageSearch, RefreshCw, Truck, XCircle } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useMonitoring } from './useMonitoring'
import { validDbId } from '../complaints/submission'
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { PageHeader } from '@/components/common/PageHeader'
import { BookingStatusBadge, StatusMark } from '../complaints/status'
import { AddressDisplay, ShipmentStatusBadge } from '@/components/domain'
import { Alert, Badge, Button, Card, DataTable, Input, Select, Textarea } from '@/components/ui'
import { FeatureBoundary, Field, LoadState, ResultPagination, type FeatureProps, type FeatureScope } from '../complaints/feature-ui'
import { errorText, formatDate, formatInteger, queryPolicy } from '../complaints/feature-utils'
import { useOperation } from '../complaints/queries'
import { adminService } from './service'
import type { ShipmentDetail, VerificationInput } from './types'

export function AdminShipmentsPage(props: FeatureProps = {}) {
  return <FeatureBoundary {...props}>{(scope) => <Shipments scope={scope} />}</FeatureBoundary>
}

function Shipments({ scope }: { scope: FeatureScope }) {
  const { shipmentId } = useParams()
  const { search } = useLocation()
  const back = '/admin/van-don' + search
  if (shipmentId) return <div className="min-w-0 space-y-4">
    <nav aria-label="Đường dẫn"><Link className="underline" to={back}>Vận đơn</Link> / Chi tiết #{shipmentId}</nav>
    <Button asChild variant="outline"><Link to={back}>Quay lại danh sách</Link></Button>
    {validDbId(shipmentId) ? <ShipmentPanel key={shipmentId} id={shipmentId} scope={scope} /> : <Alert tone="error" title="Mã định danh không hợp lệ" />}
  </div>
  return <ShipmentList scope={scope} search={search} />
}

const bookings = [
  { code: '', label: 'Tất cả', icon: Truck },
  { code: 'SUCCESS', label: 'Thành công', icon: CheckCircle2 },
  { code: 'PENDING', label: 'Đang xử lý', icon: Clock3 },
  { code: 'UNKNOWN', label: 'Chưa xác định', icon: CircleHelp },
  { code: 'FAILED', label: 'Thất bại', icon: XCircle },
] as const

function ShipmentList({ scope, search }: { scope: FeatureScope; search: string }) {
  const { page, setPage, filters, update, value, clear } = useMonitoring(['q', 'carrier', 'bookingStatus', 'shipmentStatus'])
  const list = useQuery({ ...queryPolicy, queryKey: [...scope.key, 'admin-shipments', page, filters], queryFn: ({ signal }) => adminService.shipments(page, signal, filters) })
  return <div className="min-w-0 space-y-5">
    <PageHeader title="Giám sát vận đơn" description="Tra cứu vận đơn và theo dõi kết quả tạo đơn tại hãng."
      action={<Button variant="outline" disabled={list.isFetching} onClick={() => void list.refetch()}><RefreshCw size={16} />Làm mới</Button>} />
    <nav aria-label="Lọc nhanh theo booking" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5 [&>button:first-child]:max-sm:col-span-2">
      {bookings.map(({ code, label, icon: Icon }) => {
        const counts = list.data?.bookingCounts
        const count = counts && (code ? counts[code] : Object.values(counts).reduce((sum,n) => sum+n, 0))
        return <button key={code} type="button" aria-pressed={value('bookingStatus') === code} onClick={() => update('bookingStatus', code)}
          className="flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-card p-4 text-left hover:border-brand-dark focus-visible:ring-2 aria-pressed:border-brand-dark aria-pressed:bg-accent aria-pressed:text-brand-dark">
          <span className="grid gap-1 text-sm font-medium">{label}<strong className="text-2xl tabular-nums">{count?.toLocaleString('vi-VN') ?? '—'}</strong></span>
          {code ? <StatusMark status={code} dotOnly /> : <Icon className="size-5 shrink-0 text-brand-dark" />}
        </button>
      })}
    </nav>
    <Card className="space-y-4">
      <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1.4fr_auto]">
      <Field label="Mã VietGo hoặc hãng">{id => <Input type="search" placeholder="Nhập mã để tìm kiếm" maxLength={200} id={id} value={value('q')} onChange={e => update('q', e.target.value)} />}</Field>
      <Field label="Hãng">{id => <Select id={id} value={value('carrier')} onChange={e => update('carrier', e.target.value)}><option value="">Tất cả</option><option>GHN</option><option>GHTK</option></Select>}</Field>
      <Field label="Vận chuyển">{id => <Select id={id} value={value('shipmentStatus')} onChange={e => update('shipmentStatus', e.target.value)}><option value="">Tất cả</option>
        {Object.entries({ WAITING_PICKUP: 'Chờ lấy hàng', PICKED_UP: 'Đã lấy hàng', IN_TRANSIT: 'Đang vận chuyển', OUT_FOR_DELIVERY: 'Đang giao', DELIVERY_FAILED: 'Giao thất bại', REDELIVERY: 'Giao lại', RETURNING: 'Đang hoàn', NEEDS_ATTENTION: 'Cần xác minh', DELIVERED: 'Đã giao', RETURNED: 'Đã hoàn', CANCELLED: 'Đã hủy' }).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</Select>}</Field>
      <Button variant="outline" onClick={clear}>Xóa bộ lọc</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm">
        <strong aria-live="polite">{list.data ? list.data.total.toLocaleString('vi-VN') + ' kết quả' : 'Danh sách vận đơn'}</strong>
        {['bookingStatus', 'carrier', 'shipmentStatus', 'q'].filter(key => value(key)).map(key => <button key={key} onClick={() => update(key, '')}
          className="max-w-full cursor-pointer break-all rounded-full bg-accent px-3 py-1 text-xs font-medium text-brand-dark hover:underline focus-visible:ring-2">
          {key === 'bookingStatus' ? bookings.find(b => b.code === value(key))?.label ?? value(key) : value(key)} ×</button>)}
      </div>
    </Card>
    <LoadState loading={list.isPending} error={list.error} retry={() => void list.refetch()} />
    {list.data && <>
      {list.data.items.length === 0 ? <Card className="grid justify-items-center gap-3 py-9 text-center">
        <span className="rounded-full bg-accent p-4 text-brand-dark"><PackageSearch size={30} /></span>
        <h2 className="text-lg font-bold">{list.data.total > 0 ? 'Không có vận đơn trong trang này' : !filters ? 'Chưa có vận đơn' : value('bookingStatus') === 'PENDING' ? 'Không có vận đơn đang xử lý' : value('bookingStatus') === 'UNKNOWN' ? 'Không có vận đơn cần xác minh' : 'Không có vận đơn phù hợp'}</h2>
        <p className="max-w-lg text-sm leading-6 text-muted-foreground">{list.data.total ? 'Chọn trang trước để tiếp tục tra cứu.' : !filters ? 'Vận đơn sẽ hiển thị tại đây sau khi Shop tạo đơn.' : value('bookingStatus') === 'UNKNOWN' ? 'Trong phạm vi đã chọn, không có booking nào chưa rõ kết quả. Các đơn đã xác minh có thể đã chuyển sang thành công hoặc thất bại.' : value('bookingStatus') === 'PENDING' ? 'Không có booking nào đang chờ hãng xử lý trong phạm vi đã chọn. Bạn có thể kiểm tra các đơn đã có kết quả.' : 'Thử đổi mã vận đơn, hãng hoặc trạng thái vận chuyển.'}</p>
        {filters && <Button onClick={clear}>Xem tất cả vận đơn</Button>}
      </Card> : <div className="max-sm:[&_table]:block max-sm:[&_table]:min-w-0 max-sm:[&_thead]:sr-only max-sm:[&_tbody]:block max-sm:[&_tr]:grid max-sm:[&_tr]:grid-cols-2 max-sm:[&_tr]:gap-2 max-sm:[&_tr]:p-4 max-sm:[&_td]:p-0 max-sm:[&_td:first-child]:col-span-2 max-sm:[&_td:last-child]:text-xs max-sm:[&_td:last-child]:text-muted-foreground [&_tbody_tr]:relative [&_tbody_tr:hover]:bg-muted [&_tbody_tr:focus-within]:bg-muted"><DataTable caption="Danh sách vận đơn" headers={['Mã vận đơn', 'Hãng', 'Booking', 'Vận chuyển', 'Thời gian tạo']}
        rows={list.data.items.map((item) => [<div><Link className="break-all font-semibold text-brand-dark underline after:absolute after:inset-0" to={'/admin/van-don/' + item.id + search}>{item.vietgoTrackingCode}</Link><p className="break-all text-xs text-muted-foreground">{item.carrierTrackingCode}</p></div>, item.carrier,
          <BookingStatusBadge status={item.bookingStatus} />, item.shipmentStatus ? <ShipmentStatusBadge status={item.shipmentStatus} /> : <Badge>Chưa xác định</Badge>, formatDate(item.createdAt)])} /></div>}
      {(list.data.total > 0 || page > 1) && <ResultPagination data={list.data} onChange={setPage} />}
    </>}
  </div>
}

const money = (value: string | null) => value === null ? 'Chưa xác định' : `${formatInteger(value)} đ`
const detailKey = (scope: FeatureScope, id: string) => [...scope.key, 'admin-shipment-detail', id]

function ShipmentPanel({ id, scope }: { id: string; scope: FeatureScope }) {
  const detail = useQuery({ ...queryPolicy, queryKey: detailKey(scope, id), queryFn: ({ signal }) => adminService.shipment(id, signal) })
  const context = useQuery({ ...queryPolicy, queryKey: [...scope.key, 'monitoring', id], queryFn: ({ signal }) => adminService.context(id, signal) })
  const panel = useRef<HTMLElement>(null)
  const ready = Boolean(detail.data)
  useEffect(() => {
    if (!ready) return
    panel.current?.focus({ preventScroll: true })
    panel.current?.scrollIntoView?.({ block: 'start' })
  }, [ready])
  if (!detail.data) return <Card><LoadState loading={detail.isPending} error={detail.error} retry={() => void detail.refetch()} /></Card>
  const { data } = detail
  const dimensions = [data.parcel.lengthCm, data.parcel.widthCm, data.parcel.heightCm]
  return <section ref={panel} tabIndex={-1} aria-label="Chi tiết vận đơn" className="scroll-mt-24 space-y-4 rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
    <LoadState loading={false} error={detail.error} retry={() => void detail.refetch()} />
    <Card className="space-y-4"><p className="text-sm font-semibold text-brand-dark">{data.carrier} · {data.carrierTrackingCode ?? 'Chưa có mã hãng'}</p><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="break-all text-xl font-bold">{data.vietgoTrackingCode}</h2><div className="flex flex-wrap gap-2"><BookingStatusBadge status={data.bookingStatus} />{data.shipmentStatus ? <ShipmentStatusBadge status={data.shipmentStatus} /> : <Badge>Vận chuyển chưa xác định</Badge>}</div></div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
        <Datum label="Ngày tạo" value={formatDate(data.createdAt)} /><Datum label="Hãng vận chuyển" value={data.carrier} /><Datum label="Mã vận đơn hãng" value={data.carrierTrackingCode ?? 'Chưa xác định'} />
        <Datum label="Chủ vận đơn" value={(context.data?.ownerName ?? 'Chủ hàng') + ' #' + data.ownerUserId} /><Datum label="Cập nhật trạng thái" value={formatDate(data.statusUpdatedAt)} />
        <Datum label="Dịch vụ đã chọn" value={data.selectedRate.serviceName} /><Datum label="Cước xác nhận" value={money(data.confirmedShippingFee)} />
        <Datum label="Tổng phí xác nhận" value={money(data.confirmedTotalFee)} /><Datum label="Bên trả phí" value={data.payer === 'SHOP' ? 'Người gửi' : 'Người nhận'} />
        <Datum label="Tiền thu hộ" value={money(data.cod.amount)} /><Datum label="Trạng thái COD" value={data.cod.status ?? 'Chưa xác định'} />
        <Datum label="Kiểm tra theo dõi gần nhất" value={formatDate(data.tracking.lastCheckedAt)} /><Datum label="Đồng bộ theo dõi" value={data.tracking.syncStatus ?? 'Chưa xác định'} />
      </dl>
    </Card>
    <LoadState loading={context.isPending} error={context.error} retry={() => void context.refetch()} />
    {context.data && <Card className="space-y-3"><h3 className="font-bold">Bằng chứng xác minh</h3>
      {!context.data.verifications.length && <p>Chưa ghi nhận xác minh.</p>}
      {context.data.verifications.map((entry, index) => <div key={index} className="break-words border-t pt-2 text-sm">
        <strong>Lần booking {entry.attemptNo} · {verificationLabels[entry.result]}</strong>
        <p>ADMIN #{entry.adminUserId} · {formatDate(entry.verifiedAt)} · {entry.method === 'MANUAL_EVIDENCE' ? 'Thủ công' : 'Tra cứu hãng'} · {entry.reference ?? 'Chưa có tham chiếu'}</p>
        {entry.note && <p>{entry.note}</p>}
      </div>)}
    </Card>}
    <Verification scope={scope} detail={data} reachable={!detail.error} />
    <div className="grid gap-4 md:grid-cols-2"><AddressDisplay title="Người gửi" name={data.sender.name} phone={data.sender.phone} address={data.sender.address} />
      <AddressDisplay title="Người nhận" name={data.receiver.name} phone={data.receiver.phone} address={data.receiver.address} /></div>
    <Card className="space-y-3"><h3 className="font-bold">Kiện hàng</h3><dl className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
      <Datum label="Khối lượng" value={`${data.parcel.weightGrams.toLocaleString('vi-VN')} g`} />
      <Datum label="Kích thước" value={dimensions.every((value) => value != null) ? `${dimensions.join(' × ')} cm` : 'Chưa xác định'} />
      <Datum label="Giá trị khai báo" value={money(data.parcel.declaredValue ?? null)} />
      {data.parcel.description && <Datum label="Mô tả" value={data.parcel.description} />}
    </dl>{Boolean(data.parcel.items?.length) && <ul className="list-inside list-disc text-sm">{data.parcel.items?.map((item, index) => <li key={`${index}-${item.name}`} className="break-words">{item.name} × {item.quantity}</li>)}</ul>}</Card>
    <Card className="space-y-3"><h3 className="font-bold">Lịch sử booking</h3>{data.bookingAttempts.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có lần xử lý được ghi nhận.</p> : <ol className="ml-2 border-l-2 border-border">
      {data.bookingAttempts.map(attempt => <li key={attempt.id} className="relative space-y-2 pb-5 pl-5 text-sm last:pb-0">
        <span className="absolute -left-[7px] top-1 size-3 rounded-full bg-brand-dark" />
        <div className="flex flex-wrap items-center gap-3"><strong>Lần {attempt.attemptNo}</strong><BookingStatusBadge status={attempt.status} /></div>
        <p>{formatDate(attempt.attemptedAt)} → {attempt.completedAt ? formatDate(attempt.completedAt) : 'Chưa hoàn tất'}</p>
        <p className="break-all text-muted-foreground">Tham chiếu hãng · {attempt.carrierReference ?? 'Chưa có'} {attempt.errorCode && ' · ' + attempt.errorCode}</p>
      </li>)}
    </ol>}</Card>
  </section>
}

function Datum({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium">{value}</dd></div>
}

const verificationLabels = { CONFIRMED_CREATED: 'Hãng xác nhận đã tạo', CONFIRMED_NOT_CREATED: 'Hãng xác nhận chưa tạo', UNRESOLVED: 'Chưa xác định kết quả' }

function Verification({ scope, detail, reachable }: { scope: FeatureScope; detail: ShipmentDetail; reachable: boolean }) {
  const [method, setMethod] = useState<VerificationInput['method']>('CARRIER_LOOKUP')
  const [outcome, setOutcome] = useState<'SUCCESS' | 'FAILED' | ''>('')
  const [code, setCode] = useState('')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const client = useQueryClient()
  const verification = useOperation((body: VerificationInput) => adminService.verify(detail.id, body), async (data) => {
    client.setQueryData(detailKey(scope, detail.id), data.shipment)
    await Promise.all(['monitoring', 'admin-shipments', 'admin-dashboard', 'integration-issues'].map((key) => client.invalidateQueries({ queryKey: [...scope.key, key] })))
  })
  const allowed = detail.bookingStatus === 'UNKNOWN' && detail.bookingAttempts.some(item => item.status === 'UNKNOWN') && reachable
  if (!allowed && !verification.data && !verification.isPending) return null
  return <Card className="space-y-4"><h3 className="font-bold">Xác minh booking UNKNOWN</h3>
    {allowed && <p className="text-sm text-muted-foreground">Tra cứu kết quả tại hãng hoặc nhập bằng chứng đã đối chiếu. Xác minh không tạo thêm vận đơn.</p>}
    {allowed && <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault()
      if (method === 'CARRIER_LOOKUP') verification.submit({ method })
      else if (outcome) verification.submit({ method, confirmedOutcome: outcome, carrierTrackingCode: code, carrierReference: reference, evidenceNote: note })
    }}>
      <Field label="Phương thức xác minh" hint="Tra cứu chỉ kiểm tra kết quả của lần booking hiện tại.">{(id, hintId) => <Select id={id} aria-describedby={hintId} value={method} onChange={(event) => setMethod(event.target.value as VerificationInput['method'])} disabled={verification.isPending}>
        <option value="CARRIER_LOOKUP">Tra cứu hãng</option><option value="MANUAL_EVIDENCE">Ghi nhận bằng chứng thủ công</option>
      </Select>}</Field>
      {method === 'MANUAL_EVIDENCE' && <>
        <Field label="Kết quả đã xác minh">{(id) => <Select id={id} value={outcome} onChange={(event) => setOutcome(event.target.value as typeof outcome)} disabled={verification.isPending} required>
          <option value="">Chọn kết quả</option><option value="SUCCESS">Hãng xác nhận đã tạo</option><option value="FAILED">Hãng xác nhận chưa tạo</option>
        </Select>}</Field>
        {outcome === 'SUCCESS' && <Field label="Mã vận đơn hãng">{(id) => <Input id={id} maxLength={100} value={code} onChange={(event) => setCode(event.target.value)} disabled={verification.isPending} required />}</Field>}
        <Field label="Mã tham chiếu (tùy chọn)">{(id) => <Input id={id} maxLength={100} value={reference} onChange={(event) => setReference(event.target.value)} disabled={verification.isPending} />}</Field>
        <Field label="Nguồn và căn cứ xác minh">{(id) => <Textarea id={id} required value={note} onChange={(event) => setNote(event.target.value)} disabled={verification.isPending} />}</Field>
      </>}
      <Button type="submit" className="justify-self-start" disabled={verification.isPending || (method === 'MANUAL_EVIDENCE' && (!outcome || !note.trim() || (outcome === 'SUCCESS' && !code.trim())))}>{verification.isPending ? 'Đang xác minh…' : 'Gửi xác minh'}</Button>
    </form>}
    {verification.error && <Alert title="Chưa thể xác nhận kết quả" tone="error">{errorText(verification.error)} <Button variant="ghost" onClick={() => { void client.invalidateQueries({ queryKey: detailKey(scope, detail.id) }) }}>Tải lại vận đơn</Button></Alert>}
    {verification.data && <Alert title={verificationLabels[verification.data.verificationStatus]} tone={verification.data.verificationStatus === 'UNRESOLVED' ? 'warning' : 'success'}>
      <p className="break-words">{verification.data.message}</p><p className="break-words">{verification.data.method === 'CARRIER_LOOKUP' ? 'Tra cứu hãng' : 'Bằng chứng thủ công'} · {formatDate(verification.data.verifiedAt)} · Tham chiếu: {verification.data.evidenceReference ?? 'Chưa có'}</p>
    </Alert>}
  </Card>
}

import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { PageHeader } from '@/components/common/PageHeader'
import { AddressDisplay, BookingStatusBadge, ShipmentStatusBadge } from '@/components/domain'
import { Alert, Badge, Button, Card, DataTable, EmptyState, Input, Select, Textarea } from '@/components/ui'
import { FeatureBoundary, Field, LoadState, ResultPagination, type FeatureProps, type FeatureScope } from '../complaints/feature-ui'
import { errorText, formatDate, formatInteger, queryPolicy } from '../complaints/feature-utils'
import { useOperation } from '../complaints/queries'
import { adminService } from './service'
import type { ShipmentDetail, VerificationInput } from './types'

export function AdminShipmentsPage(props: FeatureProps = {}) {
  return <FeatureBoundary {...props}>{(scope) => <Shipments scope={scope} />}</FeatureBoundary>
}

function Shipments({ scope }: { scope: FeatureScope }) {
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  const list = useQuery({ ...queryPolicy, queryKey: [...scope.key, 'admin-shipments', page], queryFn: ({ signal }) => adminService.shipments(page, signal) })
  return <div className="min-w-0 space-y-5">
    <PageHeader title="Giám sát vận đơn" description="Theo dõi riêng trạng thái booking, trạng thái vận chuyển và kết quả xác minh." />
    <LoadState loading={list.isPending} error={list.error} retry={() => void list.refetch()} />
    {list.data && <>
      {list.data.items.length === 0 ? <EmptyState title="Không có vận đơn trong trang này" /> : <DataTable caption="Danh sách vận đơn" headers={['Mã vận đơn', 'Hãng', 'Booking', 'Vận chuyển', 'Thời gian tạo']}
        rows={list.data.items.map((item) => [<Button variant="ghost" className="text-brand-dark" aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>{item.vietgoTrackingCode}</Button>, item.carrier,
          <BookingStatusBadge status={item.bookingStatus} />, item.shipmentStatus ? <ShipmentStatusBadge status={item.shipmentStatus} /> : <Badge>Chưa xác định</Badge>, formatDate(item.createdAt)])} />}
      <ResultPagination data={list.data} onChange={setPage} />
    </>}
    {selected && <ShipmentPanel key={selected} id={selected} scope={scope} />}
  </div>
}

const money = (value: string | null) => value === null ? 'Chưa xác định' : `${formatInteger(value)} đ`
const detailKey = (scope: FeatureScope, id: string) => [...scope.key, 'admin-shipment-detail', id]

function ShipmentPanel({ id, scope }: { id: string; scope: FeatureScope }) {
  const detail = useQuery({ ...queryPolicy, queryKey: detailKey(scope, id), queryFn: ({ signal }) => adminService.shipment(id, signal) })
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
    <Card className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="break-all text-xl font-bold">{data.vietgoTrackingCode}</h2><div className="flex flex-wrap gap-2"><BookingStatusBadge status={data.bookingStatus} />{data.shipmentStatus ? <ShipmentStatusBadge status={data.shipmentStatus} /> : <Badge>Vận chuyển chưa xác định</Badge>}</div></div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
        <Datum label="Hãng vận chuyển" value={data.carrier} /><Datum label="Mã vận đơn hãng" value={data.carrierTrackingCode ?? 'Chưa xác định'} />
        <Datum label="Chủ vận đơn" value={data.ownerUserId} /><Datum label="Cập nhật trạng thái" value={formatDate(data.statusUpdatedAt)} />
        <Datum label="Dịch vụ đã chọn" value={data.selectedRate.serviceName} /><Datum label="Cước xác nhận" value={money(data.confirmedShippingFee)} />
        <Datum label="Tổng phí xác nhận" value={money(data.confirmedTotalFee)} /><Datum label="Bên trả phí" value={data.payer === 'SHOP' ? 'Người gửi' : 'Người nhận'} />
        <Datum label="Tiền thu hộ" value={money(data.cod.amount)} /><Datum label="Trạng thái COD" value={data.cod.status ?? 'Chưa xác định'} />
        <Datum label="Kiểm tra theo dõi gần nhất" value={formatDate(data.tracking.lastCheckedAt)} /><Datum label="Đồng bộ theo dõi" value={data.tracking.syncStatus ?? 'Chưa xác định'} />
      </dl>
    </Card>
    <Verification scope={scope} detail={data} reachable={!detail.error} />
    <div className="grid gap-4 md:grid-cols-2"><AddressDisplay title="Người gửi" name={data.sender.name} phone={data.sender.phone} address={data.sender.address} />
      <AddressDisplay title="Người nhận" name={data.receiver.name} phone={data.receiver.phone} address={data.receiver.address} /></div>
    <Card className="space-y-3"><h3 className="font-bold">Kiện hàng</h3><dl className="grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
      <Datum label="Khối lượng" value={`${data.parcel.weightGrams.toLocaleString('vi-VN')} g`} />
      <Datum label="Kích thước" value={dimensions.every((value) => value != null) ? `${dimensions.join(' × ')} cm` : 'Chưa xác định'} />
      <Datum label="Giá trị khai báo" value={money(data.parcel.declaredValue ?? null)} />
      {data.parcel.description && <Datum label="Mô tả" value={data.parcel.description} />}
    </dl>{Boolean(data.parcel.items?.length) && <ul className="list-inside list-disc text-sm">{data.parcel.items?.map((item, index) => <li key={`${index}-${item.name}`} className="break-words">{item.name} × {item.quantity}</li>)}</ul>}</Card>
    <Card className="space-y-3"><h3 className="font-bold">Lịch sử booking</h3>{data.bookingAttempts.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có lần xử lý được ghi nhận.</p> : <DataTable caption="Lịch sử booking" headers={['Lần xử lý', 'Booking', 'Tham chiếu hãng', 'Mã lỗi', 'Bắt đầu', 'Hoàn tất']}
      rows={data.bookingAttempts.map((attempt) => [attempt.attemptNo, <BookingStatusBadge status={attempt.status} />, attempt.carrierReference ?? '—', attempt.errorCode ?? '—', formatDate(attempt.attemptedAt), formatDate(attempt.completedAt)])} />}</Card>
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
    await Promise.all(['admin-shipments', 'admin-dashboard', 'integration-issues'].map((key) => client.invalidateQueries({ queryKey: [...scope.key, key] })))
  })
  const allowed = detail.bookingStatus === 'UNKNOWN' && reachable
  if (!allowed && !verification.data && !verification.isPending) return null
  return <Card className="space-y-4"><h3 className="font-bold">Xác minh booking UNKNOWN</h3>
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

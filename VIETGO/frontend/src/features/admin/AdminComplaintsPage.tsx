import { useState } from 'react'
import { ApiError } from '@/services/api-client'
import { useQuery } from '@tanstack/react-query'
import { useMonitoring } from './useMonitoring'
import { adminComplaints, complaintShop } from './complaint-shops'
import { ShopScreen } from '../complaints/shop-ui'
import { ComplaintBadge, ForwardBadge } from '../complaints/status'
import { Link, useParams, useLocation, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ClipboardCheck, Send, MessagesSquare } from 'lucide-react'
import { PageHeader } from '@/components/common/PageHeader'
import { Alert, Button, Card, ConfirmationDialog, EmptyState, SearchInput, Input, Select, Textarea } from '@/components/ui'
import { ComplaintHistory, EvidencePanel } from '../complaints/complaint-view'
import { FeatureBoundary, Field, LoadState, ResultPagination, type FeatureProps, type FeatureScope } from '../complaints/feature-ui'
import { errorText, queryPolicy, formatDate } from '../complaints/feature-utils'
import { useComplaintDetail, useInvalidateComplaints, useOperation } from '../complaints/queries'
import { complaintService } from '../complaints/service'
import { categories, complaintStatuses, type CarrierUpdate, type ComplaintAction, type ComplaintDetail, type ComplaintStatus } from '../complaints/types'
import { validDbId } from '../complaints/submission'
import { availableActions } from './complaint-actions'

const labels: Record<ComplaintAction, string> = {
  ASSIGN: 'Phân công ADMIN', START_REVIEW: 'Tiếp nhận / tiếp tục xử lý', REQUEST_INFORMATION: 'Yêu cầu bổ sung',
  MARK_RESOLVED: 'Đánh dấu đã giải quyết', MARK_REJECTED: 'Ghi nhận từ chối', CLOSE: 'Đóng khiếu nại',
}

export function AdminComplaintsPage(props: FeatureProps = {}) {
  const { complaintId } = useParams()
  return <FeatureBoundary {...props}>{scope => <ShopScreen key={complaintId ?? 'list'}>
    {complaintId ? <AdminDetail scope={scope} id={complaintId} downloadBlob={props.downloadBlob} /> : <AdminList scope={scope} />}
  </ShopScreen>}</FeatureBoundary>
}

function AdminList({ scope }: { scope: FeatureScope }) {
  const [params, setParams] = useSearchParams()
  const { page, value, clear, setPage } = useMonitoring(['status', 'q', 'shop'])
  const filter = value('status')
  const status = Object.hasOwn(complaintStatuses, filter) ? filter as ComplaintStatus : undefined
  const q = value('q').trim()
  const shop = value('shop').trim()
  const search = params.size ? '?' + params : ''
  const list = useQuery({ ...queryPolicy, queryKey: [...scope.key, 'complaints', 'admin', page, status, q, shop],
    queryFn: ({ signal }) => adminComplaints(page, status, q, shop, signal) })
  const data = list.data
  const initial = q || shop
  function apply(form: HTMLFormElement) {
    const fields = new FormData(form)
    const next = new URLSearchParams()
    const text = String(fields.get('q') ?? '').trim().replace(/\s+/g, ' ')
    const status = String(fields.get('status') ?? '')
    if (status) next.set('status', status)
    if (text === initial && shop) {
      if (q) next.set('q', q)
      next.set('shop', shop)
    } else if (text) next.set('q', text)
    setParams(next)
  }
  return <>
    <PageHeader title="Quản lý khiếu nại" description="Tìm yêu cầu của các Shop và chọn khiếu nại để xử lý." />
    <form role="search" key={search} className="grid min-w-0 grid-cols-1 items-center gap-3 md:grid-cols-[minmax(0,60fr)_minmax(11rem,28fr)_minmax(7.5rem,12fr)]"
      onSubmit={event => { event.preventDefault(); apply(event.currentTarget) }}>
      <SearchInput label="Tìm khiếu nại hoặc Shop" name="q" maxLength={200} defaultValue={initial} className="[&_input]:h-10"
        placeholder="Tìm mã khiếu nại, mã vận đơn, tiêu đề, tên hoặc ID Shop" />
      <Select aria-label="Trạng thái khiếu nại" name="status" defaultValue={status ?? ''} className="h-10 min-w-0"
        onChange={event => apply(event.currentTarget.form!)}>
        <option value="">Tất cả trạng thái</option>
        {Object.entries(complaintStatuses).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
      </Select>
      <Button type="button" className="h-10 whitespace-nowrap px-2" variant="outline"
        onClick={event => { event.currentTarget.form?.reset(); clear() }}>Xóa bộ lọc</Button>
    </form>
    {shop && q && <p className="text-sm text-muted-foreground">Giới hạn theo Shop từ liên kết cũ · {shop}</p>}
    <LoadState loading={list.isPending} error={list.error} retry={() => void list.refetch()} />
    {data && !list.error && <>
      {!data.items.length ? <EmptyState title={shop || q || status || page > 1 ? 'Không tìm thấy khiếu nại phù hợp' : 'Chưa có khiếu nại nào'} /> :
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <table className="block w-full text-left text-sm xl:table xl:table-fixed">
            <caption className="sr-only">Danh sách khiếu nại</caption>
            <thead className="hidden bg-muted text-xs text-muted-foreground xl:table-header-group">
              <tr className="[&>th]:p-3"><th className="w-[26%]">Khiếu nại / Vận đơn</th><th>Shop</th><th className="w-[20%]">Trạng thái</th>
                <th>Phụ trách</th><th>Cập nhật</th><th className="w-24">Thao tác</th></tr>
            </thead>
            <tbody className="block divide-y divide-border xl:table-row-group">{data.items.map(item =>
              <tr key={item.id} className="relative grid gap-2 p-4 wrap-anywhere hover:bg-muted/50 focus-within:bg-accent sm:grid-cols-2 xl:table-row xl:[&>td]:p-3">
                <td><strong>{item.subject}</strong><span className="block text-xs text-muted-foreground" title={item.code}>{item.code}</span>
                  <span className="block text-xs text-brand-dark">{item.vietgoTrackingCode ?? 'Vận đơn #' + item.shipmentId}</span></td>
                <td><span className="xl:hidden">Shop · </span>{item.shop ? item.shop.name + ' #' + item.shop.id : 'Chưa tải được Shop'}</td>
                <td><ComplaintBadge status={item.status} /></td>
                <td><span className="xl:hidden">Phụ trách · </span>{item.assignedToName ?? (item.assignedToUserId ? 'CSKH #' + item.assignedToUserId : 'Chưa phân công')}</td>
                <td className="text-xs text-muted-foreground"><span className="xl:hidden">Cập nhật · </span>{formatDate(item.updatedAt ?? item.createdAt)}</td>
                <td><Link className="font-semibold text-brand-dark underline after:absolute after:inset-0" to={'/admin/khieu-nai/' + item.id + search}>
                  Xử lý<span className="sr-only"> {item.subject}</span></Link></td>
              </tr>)}</tbody>
          </table>
        </div>}
      {data.total > data.pageSize ? <ResultPagination data={data} onChange={setPage} />
        : <p role="status" className="text-sm text-muted-foreground">Tổng cộng {data.total}</p>}
    </>}
  </>
}

function AdminDetail({ scope, id, downloadBlob }: { scope: FeatureScope; id: string; downloadBlob?: FeatureProps['downloadBlob'] }) {
  const { search } = useLocation()
  return <>
    <Link to={'/admin/khieu-nai' + search} className="inline-flex items-center gap-2 text-sm font-semibold text-brand-dark hover:underline">
      <ArrowLeft size={16} aria-hidden="true" />Quay lại danh sách khiếu nại
    </Link>
    {validDbId(id) ? <Processing scope={scope} id={id} downloadBlob={downloadBlob} /> : <Alert tone="error" title="Mã khiếu nại không hợp lệ" />}
  </>
}

function Processing({ scope, id, downloadBlob }: { scope: FeatureScope; id: string; downloadBlob?: FeatureProps['downloadBlob'] }) {
  const detail = useComplaintDetail(scope, id)
  const shipmentId = detail.data?.ticket.shipmentId
  const owner = useQuery({ ...queryPolicy, queryKey: [...scope.key, 'complaint-shop', shipmentId], enabled: !!shipmentId,
    queryFn: ({ signal }) => complaintShop(shipmentId!, signal) })
  if (detail.error instanceof ApiError) {
    if (detail.error.status === 404) return <Alert title="Không tìm thấy khiếu nại" tone="warning">Kiểm tra lại mã khiếu nại hoặc quay lại danh sách.</Alert>
    if (detail.error.status === 403) return <Alert title="Bạn không có quyền xem khiếu nại này" tone="error" />
  }
  const load = <LoadState loading={detail.isPending} error={detail.error} retry={() => void detail.refetch()} />
  if (!detail.data) return load
  const { ticket, history, evidence } = detail.data
  const latest = [...history].reverse()
  const channel = latest.find(item => item.actualForwardingChannel && !item.verification)?.actualForwardingChannel
  const result = latest.find(event => ['RESOLVED', 'REJECTED'].includes(event.eventType))
  const supplement = latest.find(event => event.eventType === 'CUSTOMER_UPDATE')
  const response = latest.find(event => event.eventType === 'CARRIER_RESPONSE')
  return <section aria-label="Chi tiết khiếu nại" className="min-w-0 space-y-4 wrap-anywhere">
    {load}
    <div className="flex flex-wrap items-center gap-3"><h1 className="text-2xl font-bold">{ticket.subject}</h1>
      <ComplaintBadge status={ticket.status} /><ForwardBadge status={ticket.forwardingStatus} /></div>
    <p className="text-xs text-muted-foreground">{ticket.code} · Tạo lúc {formatDate(ticket.createdAt)} · Cập nhật {formatDate(ticket.updatedAt ?? ticket.createdAt)}</p>
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0 space-y-4">
        <Card className="space-y-4 text-sm">
          <LoadState loading={owner.isPending} error={owner.error} retry={() => void owner.refetch()} />
          <dl className="grid gap-3 sm:grid-cols-2 [&_dt]:text-muted-foreground [&_dd]:font-semibold">
            <div><dt>Shop</dt><dd>{owner.data ? owner.data.name + ' #' + owner.data.id : '—'}</dd></div>
            <div><dt>Vận đơn · {owner.data?.carrier}</dt><dd><Link className="text-brand-dark underline" to={'/admin/van-don/' + ticket.shipmentId}>{ticket.vietgoTrackingCode ?? ticket.shipmentId}</Link></dd></div>
            <div><dt>Loại khiếu nại</dt><dd>{categories[ticket.category]}</dd></div>
            <div><dt>Nhân viên phụ trách</dt><dd>{ticket.assignedToUserId ? (ticket.assignedToName ?? 'CSKH') + ' #' + ticket.assignedToUserId : 'Chưa phân công'}</dd></div>
          </dl>
          <div className="border-t border-border pt-3"><h2 className="font-bold">Nội dung khiếu nại</h2><p className="mt-2 whitespace-pre-wrap">{ticket.description}</p></div>
          {supplement && <div><h3 className="font-semibold">Shop bổ sung gần nhất</h3><p className="whitespace-pre-wrap">{supplement.message}</p></div>}
        </Card>
        {result && <Card className="space-y-2"><ComplaintBadge status={result.eventType === 'RESOLVED' ? 'RESOLVED' : 'REJECTED'} />
          <p className="whitespace-pre-wrap">{result.message}</p><p className="text-xs">CSKH #{result.actorUserId} · {formatDate(result.occurredAt)}</p></Card>}
        {!detail.error && <AdminActions scope={scope} detail={detail.data} />}
        <EvidencePanel scope={scope} id={id} evidence={evidence} downloadBlob={downloadBlob} canUpload={!detail.error && ticket.status !== 'CLOSED'} />
        <Card className="space-y-2 text-sm"><h2 className="font-bold">Chuyển tiếp hãng vận chuyển</h2>
          <p>Dự kiến · {ticket.forwardingMethod === 'GHN_API' ? 'GHN Ticket API' : 'GHTK thủ công'}</p>
          <p>Kênh thực tế: {channel ?? 'Chưa ghi nhận'}</p><p>Mã yêu cầu tại hãng · {ticket.carrierTicketId ?? 'Chưa có'}</p>
          {response && <p className="whitespace-pre-wrap">Phản hồi gần nhất · {response.message}</p>}
        </Card>
        {!detail.error && <Forwarding key={history.length} scope={scope} detail={detail.data} carrier={owner.data?.carrier}
          refreshing={detail.isFetching || owner.isFetching || !!owner.error} />}
        {!detail.error && ticket.status === 'WAITING_CARRIER' && ticket.forwardingStatus === 'SENT' && <CarrierResponse scope={scope} id={id} />}
      </div>
      <ComplaintHistory history={history} admin />
    </div>
  </section>
}

function AdminActions({ scope, detail }: { scope: FeatureScope; detail: ComplaintDetail }) {
  const choices = availableActions(detail)
  if (detail.ticket.status !== 'CLOSED' && detail.ticket.forwardingStatus !== 'PENDING') choices.push('ASSIGN')
  const [assignedToUserId, setAssignee] = useState(scope.userId)
  const [selectedAction, setAction] = useState<ComplaintAction | ''>('')
  const [confirming, setConfirming] = useState(false)
  const [message, setMessage] = useState('')
  const invalidate = useInvalidateComplaints(scope)
  const action = choices.find((choice) => choice === selectedAction)
  const operation = useOperation((input: { action: ComplaintAction; message?: string; assignedToUserId?: string }) => complaintService.act(detail.ticket.id, input), async () => {
    setAction(''); setMessage(''); await invalidate()
  })
  const needsMessage = action === 'REQUEST_INFORMATION' || action === 'MARK_RESOLVED' || action === 'MARK_REJECTED'
  const perform = () => {
    if (!action || (needsMessage && !message.trim()) || (action === 'ASSIGN' && !validDbId(assignedToUserId))) return
    operation.submit({ action, ...(action === 'ASSIGN' ? { assignedToUserId } : {}), ...(message.trim() ? { message: message.trim() } : {}) })
  }
  if (detail.ticket.status === 'CLOSED') return <p className="text-sm text-muted-foreground">Khiếu nại đã đóng. Bạn vẫn có thể xem lịch sử và tải chứng từ.</p>
  return <Card className="space-y-4"><h3 className="flex items-center gap-2 font-bold"><ClipboardCheck size={18} className="text-brand-dark" />Xử lý khiếu nại</h3>
    <ConfirmationDialog open={confirming && !!action} onOpenChange={setConfirming} title={action ? labels[action] : 'Xác nhận'}
      description={'Kiểm tra lại khiếu nại ' + detail.ticket.code + ' trước khi lưu. ' + (action === 'CLOSE' ? 'Sau khi đóng, bạn chỉ có thể xem lại khiếu nại.' : message)}
      confirmLabel="Xác nhận lưu" onConfirm={perform} />
    {choices.length > 0 ? <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault()
      if (action && ['MARK_RESOLVED', 'MARK_REJECTED', 'CLOSE'].includes(action)) setConfirming(true)
      else perform()
    }}>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Thao tác">
        {choices.map(choice => <Button key={choice} type="button" aria-pressed={choice === action} variant={choice === action ? 'default' : 'outline'}
          disabled={operation.isPending} onClick={() => setAction(choice)}>{labels[choice]}</Button>)}
      </div>
      {action === 'ASSIGN' && <Field label="ID ADMIN phụ trách" hint="Mặc định là tài khoản của bạn.">{id =>
        <Input id={id} required value={assignedToUserId} disabled={operation.isPending} onChange={event => setAssignee(event.target.value)} />}</Field>}
      {action && <Field label={needsMessage ? 'Nội dung hoặc căn cứ xử lý' : 'Ghi chú (tùy chọn)'}>{(id) => <Textarea id={id} required={needsMessage} value={message} onChange={(event) => setMessage(event.target.value)} disabled={operation.isPending} />}</Field>}
      {action && <Button type="submit" disabled={!action || (action === 'ASSIGN' && !validDbId(assignedToUserId)) || operation.isPending || (needsMessage && !message.trim())}>{operation.isPending ? 'Đang cập nhật…' : 'Xác nhận thao tác'}</Button>}
    </form> : <p className="text-sm text-muted-foreground">Không có thay đổi trạng thái khả dụng.</p>}
    {operation.isSuccess && <Alert title="Đã cập nhật khiếu nại" tone="success" />}
    {operation.error && <Alert title="Không thể cập nhật khiếu nại" tone="error">{errorText(operation.error)}</Alert>}
    {detail.ticket.status === 'WAITING_CARRIER' && !choices.includes('MARK_RESOLVED') && <Alert title="Cần phản hồi hãng đã xác minh">Ghi nhận phản hồi trước khi chốt kết quả.</Alert>}
    {detail.ticket.status === 'IN_REVIEW' || detail.ticket.status === 'WAITING_CUSTOMER' ? <div className="space-y-2 border-t border-border pt-3 text-xs text-muted-foreground">
      {detail.ticket.forwardingMethod === 'GHTK_MANUAL' && <p>GHTK xử lý thủ công qua kênh hỗ trợ chính thức.</p>}
      {detail.ticket.status === 'WAITING_CUSTOMER' && detail.ticket.forwardingStatus === 'SENT' && <p>Sau khi rà soát bổ sung, khiếu nại sẽ tiếp tục chờ hãng mà không gửi lại.</p>}
      {detail.ticket.forwardingStatus === 'UNKNOWN' && <p>Kết quả chuyển tiếp chưa xác định. Cần xác minh trước khi gửi lại.</p>}
    </div> : null}
  </Card>
}

function CarrierResponse({ scope, id }: { scope: FeatureScope; id: string }) {
  const [form, setForm] = useState({ source: '', reference: '', occurredAt: '', message: '' })
  const invalidate = useInvalidateComplaints(scope)
  const record = useOperation((input: CarrierUpdate) => complaintService.carrierUpdate(id, input), async () => {
    setForm({ source: '', reference: '', occurredAt: '', message: '' }); await invalidate()
  })
  return <Card className="space-y-3"><h3 className="flex items-center gap-2 font-bold"><MessagesSquare size={18} className="text-brand-dark" />Ghi nhận phản hồi hãng</h3>
    <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault()
      const time = new Date(`${form.occurredAt.length === 16 ? `${form.occurredAt}:00` : form.occurredAt}+07:00`)
      if (!form.source.trim() || !form.message.trim() || !Number.isFinite(time.getTime())) return
      record.submit({ source: form.source.trim(), message: form.message.trim(), occurredAt: time.toISOString(), ...(form.reference.trim() ? { reference: form.reference.trim() } : {}) })
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nguồn xác minh">{(inputId) => <Input id={inputId} required value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })} disabled={record.isPending} />}</Field>
        <Field label="Mã tham chiếu (tùy chọn)">{(inputId) => <Input id={inputId} value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} disabled={record.isPending} />}</Field>
      </div>
      <Field label="Thời điểm phản hồi (giờ Việt Nam)">{(inputId) => <Input id={inputId} type="datetime-local" step="1" required value={form.occurredAt} onChange={(event) => setForm({ ...form, occurredAt: event.target.value })} disabled={record.isPending} />}</Field>
      <Field label="Nội dung phản hồi đã xác minh">{(inputId) => <Textarea id={inputId} required value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} disabled={record.isPending} />}</Field>
      <Button className="justify-self-start" type="submit" disabled={record.isPending || !form.source.trim() || !form.message.trim() || !form.occurredAt}>Lưu phản hồi hãng</Button>
    </form>
    {record.error && <Alert title="Không thể lưu phản hồi" tone="error">{errorText(record.error)}</Alert>}
    {record.isSuccess && <Alert title="Đã ghi nhận phản hồi hãng" tone="success" />}
  </Card>
}

function Forwarding({ scope, detail, carrier, refreshing }: {
  scope: FeatureScope; detail: ComplaintDetail; carrier?: string; refreshing: boolean
}) {
  const { ticket, apiForwarding } = detail
  const { id, forwardingStatus: status } = ticket
  const verification = status === 'UNKNOWN'
  const review = ticket.status === 'IN_REVIEW'
  const ready = review && (status === 'NOT_SENT' || status === 'FAILED')
  const [confirming, setConfirming] = useState(false)
  const [outcome, setOutcome] = useState<'' | 'SENT' | 'FAILED' | 'UNKNOWN'>('')
  const [contactedAt, setContactedAt] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [channel, setChannel] = useState('')
  const [reference, setReference] = useState('')
  const [message, setMessage] = useState('')
  const invalidate = useInvalidateComplaints(scope)
  const forward = useOperation((result: Exclude<typeof outcome, ''>) => complaintService.manualForward(id, {
    outcome: result, verification,
    channel: channel.trim(), message: message.trim(), reference: reference.trim() || undefined,
    contactedAt: new Date(contactedAt + '+07:00').toISOString(),
  }), invalidate)
  const send = useOperation(async () => {
    // Re-read the authoritative status even after 502 or an interrupted response.
    try { return await complaintService.forward(id) } finally { await invalidate() }
  })
  const enabled = ready && carrier === 'GHN' && apiForwarding?.available === true
    && !ticket.carrierTicketId && !refreshing && !send.isPending && !forward.isPending
  const reasons = apiForwarding?.reasons.join(' ') || (!apiForwarding
    ? 'Máy chủ chưa cung cấp thông tin về quyền chuyển tiếp.' : carrier !== 'GHN' ? 'Chưa xác nhận hãng GHN.' : '')
  return <>
    {ticket.forwardingMethod === 'GHN_API' && <Card className="space-y-3 text-sm">
      <h3 className="font-bold">Chuyển tiếp qua API hãng</h3>
      <p id="ghn-availability" className="text-muted-foreground">{send.isPending || status === 'PENDING'
        ? 'Đang chuyển tiếp. Không gửi lại hoặc liên hệ trùng qua kênh khác.'
        : status === 'SENT' ? 'Đã chuyển tiếp. Không gửi lại.' : reasons || 'Gửi mã vận đơn, loại và nội dung khiếu nại đến GHN.'}</p>
      <Button type="button" aria-describedby="ghn-availability" disabled={!enabled} loading={send.isPending}
        onClick={() => setConfirming(true)}><Send size={16} />Chuyển tiếp qua GHN API</Button>
      <ConfirmationDialog open={confirming && enabled} onOpenChange={setConfirming} title="Gửi khiếu nại đến GHN?"
        description={'Tạo yêu cầu hỗ trợ tại GHN cho vận đơn ' + (ticket.vietgoTrackingCode ?? ticket.shipmentId)
          + '. Chỉ xác nhận khi chưa gửi qua kênh khác.'}
        confirmLabel="Xác nhận gửi GHN" onConfirm={() => { if (enabled) send.submit(undefined) }} />
      {send.error && <Alert tone="warning" title="Kiểm tra kết quả chuyển tiếp">
        {errorText(send.error)} Kiểm tra lịch sử trước khi thao tác tiếp.
      </Alert>}
      {verification && <Alert tone="warning" title="Chưa xác định kết quả">Đối chiếu với GHN rồi lưu xác minh bên dưới.</Alert>}
      {status === 'FAILED' && <Alert tone="warning" title="Lần chuyển trước thất bại">Kiểm tra căn cứ trước khi chuyển lại.</Alert>}
    </Card>}
    {review && (ready || verification) && <Card className="space-y-3">
    <h3 className="flex items-center gap-2 font-bold"><Send size={18} className="text-brand-dark" />{verification ? 'Xác minh lần chuyển trước (không gửi lại)' : 'Ghi nhận chuyển tiếp thủ công'}</h3>
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); if (outcome && confirmed) forward.submit(outcome) }}>
      <fieldset disabled={send.isPending || forward.isPending} className="grid gap-3">
      <Field label="Kết quả chuyển tiếp">{field => <Select id={field} required value={outcome} onChange={event => { setOutcome(event.target.value as typeof outcome); setConfirmed(false) }}>
        <option value="">Chọn kết quả có căn cứ</option><option value="SENT">SENT · Hãng xác nhận tiếp nhận</option><option value="FAILED">FAILED · Xác nhận chưa tiếp nhận</option>
        {!verification && <option value="UNKNOWN">UNKNOWN · Chưa xác định</option>}
      </Select>}</Field>
      <Field label="Thời điểm liên hệ (giờ Việt Nam)">{field => <Input id={field} type="datetime-local" step="1" required value={contactedAt} onChange={event => setContactedAt(event.target.value)} />}</Field>
      <Field label="Kênh đã liên hệ">{field => <Input id={field} required value={channel} onChange={event => setChannel(event.target.value)} />}</Field>
      <Field label="Mã tham chiếu chuyển tiếp (tùy chọn)">{field => <Input id={field} value={reference} onChange={event => setReference(event.target.value)} />}</Field>
      <Field label="Nội dung và căn cứ đã chuyển">{field => <Textarea id={field} required value={message} onChange={event => setMessage(event.target.value)} />}</Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" required checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />Tôi đã đối chiếu căn cứ cho kết quả đã chọn</label>
      <Button type="submit" className="justify-self-start" loading={forward.isPending} disabled={!outcome || !confirmed || !contactedAt || !channel.trim() || !message.trim()}>{verification ? 'Lưu xác minh' : 'Lưu chuyển tiếp'}</Button></fieldset>
    </form>
    {forward.error && <Alert title="Không ghi nhận được chuyển tiếp" tone="error">{errorText(forward.error)}</Alert>}
    </Card>}
  </>
}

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
import { currentResolution } from '../complaints/resolution'
import { ComplaintHistory, EvidencePanel } from '../complaints/complaint-view'
import { FeatureBoundary, Field, LoadState, ResultPagination, type FeatureProps, type FeatureScope } from '../complaints/feature-ui'
import { errorText, queryPolicy, formatDate } from '../complaints/feature-utils'
import { useComplaintDetail, useInvalidateComplaints, useOperation } from '../complaints/queries'
import { complaintService } from '../complaints/service'
import { categories, complaintStatuses, type ActionInput, type CarrierUpdate, type ComplaintAction, type ComplaintDetail, type ComplaintStatus } from '../complaints/types'
import { validDbId } from '../complaints/submission'
import { availableActions, currentReply } from './complaint-actions'

const labels: Record<ComplaintAction, string> = {
  ASSIGN: 'Tiếp nhận và phân công', START_REVIEW: 'Tiếp nhận / tiếp tục xử lý', REQUEST_INFORMATION: 'Yêu cầu Shop bổ sung',
  MARK_RESOLVED: 'Giải quyết khiếu nại', MARK_REJECTED: 'Từ chối khiếu nại', CLOSE: 'Đóng khiếu nại',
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
  const { ticket, history } = detail.data
  const latest = [...history].reverse()
  const sent = latest.find(item => ['FORWARDED_MANUAL', 'FORWARDED'].includes(item.eventType))
  const contact = sent?.verification ? latest.find(event => event.eventType === 'FORWARD_UNKNOWN') : undefined
  const channel = contact?.actualForwardingChannel ?? sent?.actualForwardingChannel
  const result = latest.find(event => ['RESOLVED', 'REJECTED'].includes(event.eventType))
  const supplement = latest.find(event => event.eventType === 'CUSTOMER_UPDATE')
  const response = currentReply(history)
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
        {sent && <Card className="space-y-2 text-sm">
          <h2 className="font-bold">Đã chuyển tiếp · {owner.data?.carrier} · {sent.eventType === 'FORWARDED' ? 'API hãng' : 'Kênh hỗ trợ'}</h2>
          <p>Kênh thực tế: {channel ?? 'Chưa ghi nhận'}</p>
          {(sent.reference || ticket.carrierTicketId) && <p>Mã tham chiếu · {sent.reference ?? ticket.carrierTicketId}</p>}
          <p>CSKH #{(contact ?? sent).actorUserId} · {formatDate((contact ?? sent).occurredAt)}</p>
          <p className="whitespace-pre-wrap">{(contact ?? sent).message}</p>
          {contact && <p className="whitespace-pre-wrap">Căn cứ tiếp nhận · {sent.message}</p>}
          {response && <div className="space-y-1 border-t border-border pt-3">
            <strong>Phản hồi hãng đã ghi nhận</strong>
            <p className="whitespace-pre-wrap">{response.message}</p>
            <p>{response.source} {response.reference} · CSKH #{response.actorUserId} · {formatDate(response.occurredAt)}</p>
          </div>}
        </Card>}
        {result && ['RESOLVED', 'REJECTED', 'CLOSED'].includes(ticket.status) && <Card className="space-y-2">
          <h2 className="font-bold">{result.eventType === 'REJECTED' ? 'Từ chối khiếu nại' : 'Kết quả xử lý của VietGo'}</h2><p className="whitespace-pre-wrap">{result.message}</p>
          <p className="text-xs">CSKH #{result.actorUserId} · {formatDate(result.occurredAt)}</p>
        </Card>}
        {!detail.error ? <AdminActions key={[ticket.id, history.length, ticket.status, ticket.forwardingStatus].join('-')} scope={scope} detail={detail.data} channel={channel}
          downloadBlob={downloadBlob} carrier={owner.data?.carrier} refreshing={detail.isFetching || owner.isFetching || !!owner.error} />
          : <EvidencePanel scope={scope} id={id} evidence={detail.data.evidence} downloadBlob={downloadBlob} canUpload={false} />}
      </div>
      <ComplaintHistory history={history} admin carrier={owner.data?.carrier} name={ticket.assignedToName} />
    </div>
  </section>
}

function AdminActions({ scope, detail, carrier, refreshing, channel, downloadBlob }: {
  scope: FeatureScope; detail: ComplaintDetail; carrier?: string; refreshing: boolean; channel?: string | null
  downloadBlob?: FeatureProps['downloadBlob']
}) {
  const { ticket, history, evidence } = detail
  const { status, forwardingStatus, id } = ticket
  const handler = ticket.assignedToUserId === scope.userId
  const choices = availableActions(detail)
  const [assignedToUserId, setAssignee] = useState(scope.userId)
  const [selected, select] = useState<ComplaintAction | 'FORWARD' | 'REPLY'>()
  const [confirming, setConfirming] = useState(false)
  const [message, setMessage] = useState('')
  const [completed, setCompleted] = useState(false)
  const action = choices.find(item => item === selected)
  const invalidate = useInvalidateComplaints(scope)
  const operation = useOperation((input: ActionInput) => complaintService.act(id, input), invalidate)
  const latest = [...history].reverse()
  const { result, confirmation } = currentResolution(history)
  const request = latest.find(event => event.toStatus === 'WAITING_CUSTOMER')
  const reopened = latest.find(event => event.eventType === 'SHOP_REOPENED')
  const reply = currentReply(history)
  const failure = latest.find(event => event.eventType === 'FORWARD_FAILED')
  const waiting = status === 'WAITING_CARRIER' && (!reply || reply.sufficient === false)
  const review = status === 'IN_REVIEW'
  const verify = forwardingStatus === 'UNKNOWN'
  const pending = forwardingStatus === 'PENDING'
  const needsMessage = action && ['REQUEST_INFORMATION', 'MARK_RESOLVED', 'MARK_REJECTED', 'CLOSE'].includes(action)
  const valid = action && (!needsMessage || message.trim().length > 0) && (action !== 'CLOSE' || completed)
    && (action !== 'ASSIGN' || validDbId(assignedToUserId))
  const perform = () => {
    if (!action || !valid) return
    operation.submit({ action, ...(action === 'ASSIGN' ? { assignedToUserId, startReview: status === 'OPEN' } : {}),
      ...(action === 'CLOSE' ? { completed, resolutionId: result?.id } : {}),
      ...(message.trim() ? { message: message.trim() } : {}) })
  }
  const names = { ...labels, ASSIGN: status === 'OPEN' ? labels.ASSIGN : 'Phân công CSKH',
    START_REVIEW: status === 'WAITING_CUSTOMER' ? 'Xác nhận thông tin bổ sung' : 'Bắt đầu xác minh' }
  const fieldLabel = action === 'CLOSE' ? 'Ghi chú đóng hồ sơ' : action === 'REQUEST_INFORMATION'
    ? 'Thông tin cần Shop bổ sung' : action === 'MARK_RESOLVED' ? 'Kết quả giải quyết và căn cứ' : needsMessage ? 'Lý do và căn cứ từ chối' : 'Ghi chú (tùy chọn)'
  const canAct = !ticket.assignedToUserId || handler
  const canForward = review && ['NOT_SENT', 'FAILED', 'UNKNOWN'].includes(forwardingStatus)
  return <>
    {status !== 'CLOSED' && <Card className="space-y-3 text-sm">
      <h3 className="flex items-center gap-2 font-bold"><ClipboardCheck size={18} className="text-brand-dark" />Xử lý khiếu nại</h3>
      {status === 'RESOLVED' && <p>{confirmation ? 'Shop đã xác nhận hoàn tất · ' + formatDate(confirmation.occurredAt) : 'Đang chờ Shop xác nhận'}</p>}
      {status === 'WAITING_CUSTOMER' && <>
        <p className="whitespace-pre-wrap">Đã yêu cầu · {request?.message}</p>
        <p>{choices.includes('START_REVIEW') ? 'Shop đã bổ sung. Kiểm tra thông tin và chứng từ trước khi tiếp tục.' : 'Đang chờ Shop bổ sung'}</p>
      </>}
      {review && reopened && <p className="whitespace-pre-wrap">Shop yêu cầu tiếp tục xử lý · {reopened.message}</p>}
      {pending && <p>Đang chuyển tiếp. Không gửi lại qua kênh khác.</p>}
      {verify && <p>Đang chuyển tiếp. Chỉ xác minh lần trước, không gửi lại.</p>}
      {forwardingStatus === 'FAILED' && review && <p>{failure?.actualForwardingChannel === 'GHN_API' && !failure.verification
        ? 'GHN từ chối tiếp nhận qua API. Có thể chọn kênh hỗ trợ sau khi đối chiếu.'
        : 'Chuyển tiếp không thành công. ' + (failure?.message ?? 'Kiểm tra căn cứ trước khi gửi lại.')}</p>}
      {waiting && <p>Chờ kết quả từ hãng.</p>}
      {!canAct ? <p>Chỉ nhân viên phụ trách được xử lý.</p> : <>
        {!selected && (choices.length > 0 || canForward || waiting) && <div className="flex flex-wrap gap-2" role="group" aria-label="Thao tác">
          {choices.map(choice => <Button key={choice} type="button" variant={choice === 'MARK_REJECTED' ? 'outline' : 'default'}
            onClick={() => select(choice)}>{names[choice]}</Button>)}
          {handler && canForward && <Button variant="outline" onClick={() => select('FORWARD')}>{verify ? 'Xác nhận kết quả chuyển tiếp' : 'Chuyển tiếp hãng vận chuyển'}</Button>}
          {handler && waiting && <Button onClick={() => select('REPLY')}>Cập nhật kết quả từ hãng</Button>}
        </div>}
        {action && <form className="grid gap-3" onSubmit={event => {
          event.preventDefault()
          if (!valid) return
          if (['MARK_RESOLVED', 'CLOSE'].includes(action)) setConfirming(true)
          else perform()
        }}>
          <strong>{names[action]}</strong>
          {action === 'ASSIGN' && <Field label="ID ADMIN phụ trách" hint="Mặc định là tài khoản của bạn.">{field =>
            <Input id={field} required value={assignedToUserId} disabled={operation.isPending} onChange={event => setAssignee(event.target.value)} />}</Field>}
          <Field label={fieldLabel}>{field => <Textarea id={field} required={!!needsMessage} value={message}
            onChange={event => setMessage(event.target.value)} disabled={operation.isPending} />}</Field>
          {action === 'CLOSE' && <label><input type="checkbox" required checked={completed} onChange={e => setCompleted(e.target.checked)} /> Tôi xác nhận phương án xử lý đã hoàn tất</label>}
          {action === 'MARK_REJECTED' && <p role="alert">Shop sẽ thấy lý do từ chối trên VietGo và hồ sơ sẽ đóng ngay.</p>}
          <Button type="submit" disabled={!valid || operation.isPending}>{operation.isPending ? 'Đang cập nhật…' : action === 'MARK_REJECTED' ? 'Xác nhận từ chối và đóng khiếu nại' : 'Xác nhận thao tác'}</Button>
          {operation.error && <Alert title="Không thể cập nhật khiếu nại" tone="error">{errorText(operation.error)}</Alert>}
        </form>}
        <ConfirmationDialog open={confirming && !!action} onOpenChange={setConfirming} title={action ? names[action] : 'Xác nhận'}
          description={'Kiểm tra khiếu nại ' + ticket.code + ' trước khi lưu. ' + message} confirmLabel="Xác nhận lưu" onConfirm={perform} />
        {selected === 'FORWARD' && canForward && <Forwarding scope={scope} detail={detail} carrier={carrier} refreshing={refreshing} />}
        {selected === 'REPLY' && waiting && <CarrierResponse scope={scope} id={id} channel={channel} />}
        {selected && <Button variant="ghost" disabled={operation.isPending} onClick={() => {
          select(undefined); setMessage(''); setCompleted(false); operation.reset()
        }}>Hủy thao tác</Button>}
      </>}
    </Card>}
    <EvidencePanel key={selected ?? 'idle'} scope={scope} id={id} evidence={evidence} downloadBlob={downloadBlob} collapsed
      canUpload={handler && !selected && !pending && !verify && review} />
  </>
}

const vietnamNow = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 23)
const toInstant = (local: string) => new Date(local + '+07:00')

function CarrierResponse({ scope, id, channel }: { scope: FeatureScope; id: string; channel?: string | null }) {
  const [form, setForm] = useState(() => ({ source: channel ?? '', result: '', reference: '', occurredAt: vietnamNow(), message: '' }))
  const invalidate = useInvalidateComplaints(scope)
  const record = useOperation((input: CarrierUpdate) => complaintService.carrierUpdate(id, input), invalidate)
  return <Card className="space-y-3"><h3 className="flex items-center gap-2 font-bold"><MessagesSquare size={18} className="text-brand-dark" />Cập nhật kết quả từ hãng</h3>
    {channel === 'GHN_API' && <p>Chưa có đồng bộ tự động. Nhập phản hồi đã kiểm tra với hãng.</p>}
    <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault()
      const time = toInstant(form.occurredAt)
      if (!form.source.trim() || !form.message.trim() || !Number.isFinite(time.getTime())) return
      record.submit({ sufficient: form.result === 'final', source: form.source.trim(), message: form.message.trim(), occurredAt: time.toISOString(), ...(form.reference.trim() ? { reference: form.reference.trim() } : {}) })
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nguồn phản hồi">{(inputId) => <Input id={inputId} required value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })} disabled={record.isPending} />}</Field>
        <Field label="Mã tham chiếu (tùy chọn)">{(inputId) => <Input id={inputId} value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} disabled={record.isPending} />}</Field>
      </div>
      <Field label="Thời điểm phản hồi (giờ Việt Nam)">{(inputId) => <Input id={inputId} type="datetime-local" step="0.001" required value={form.occurredAt} onChange={(event) => setForm({ ...form, occurredAt: event.target.value })} disabled={record.isPending} />}</Field>
      <Field label="Nội dung phản hồi đã xác minh">{(inputId) => <Textarea id={inputId} required value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} disabled={record.isPending} />}</Field>
      <Field label="Kết quả xác minh">{field => <Select id={field} required value={form.result} disabled={record.isPending}
        onChange={event => setForm({ ...form, result: event.target.value })}>
        <option value="">Chọn kết quả</option>
        <option value="interim">Hãng vẫn đang xử lý</option>
        <option value="final">Đã có kết quả đủ căn cứ xử lý</option>
      </Select>}</Field>
      <Button className="justify-self-start" type="submit" disabled={!form.result || record.isPending || !form.source.trim() || !form.message.trim() || !form.occurredAt}>Lưu phản hồi hãng</Button>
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
  const previous = [...detail.history].reverse().find(event => ['FORWARD_UNKNOWN', 'FORWARD_UNCONFIRMED'].includes(event.eventType))
  const [channel, setChannel] = useState(verification ? previous?.actualForwardingChannel ?? '' : '')
  const [reference, setReference] = useState(verification ? previous?.reference ?? '' : '')
  const [message, setMessage] = useState('')
  const invalidate = useInvalidateComplaints(scope)
  const forward = useOperation((result: Exclude<typeof outcome, ''>) => complaintService.manualForward(id, {
    outcome: result, verification,
    channel: channel.trim(), message: message.trim(), reference: reference.trim() || undefined,
    contactedAt: new Date().toISOString(),
  }), invalidate)
  const send = useOperation(async () => {
    // Re-read the authoritative status even after 502 or an interrupted response.
    try { return await complaintService.forward(id) } finally { await invalidate() }
  })
  const enabled = ready && carrier === 'GHN' && apiForwarding?.available === true
    && !ticket.carrierTicketId && !refreshing && !send.isPending && !forward.isPending
  const reasons = ticket.forwardingMethod === 'GHTK_MANUAL' ? 'Chưa hỗ trợ API khiếu nại GHTK.' : apiForwarding?.reasons.join(' ') || (!apiForwarding
    ? 'Máy chủ chưa cung cấp thông tin về quyền chuyển tiếp.' : carrier !== 'GHN' ? 'Chưa xác nhận hãng GHN.' : '')
  return <>
    {!verification && <Card className="space-y-3 text-sm">
      <h3 className="font-bold">Chuyển tiếp qua API hãng</h3>
      <p id="ghn-availability" className="text-muted-foreground">{send.isPending || status === 'PENDING'
        ? 'Đang chuyển tiếp. Không gửi lại hoặc liên hệ trùng qua kênh khác.'
        : status === 'SENT' ? 'Đã chuyển tiếp. Không gửi lại.' : reasons || 'Gửi mã vận đơn, loại và nội dung khiếu nại đến GHN.'}</p>
      {ticket.forwardingMethod === 'GHN_API' && <Button type="button" aria-describedby="ghn-availability" disabled={!enabled} loading={send.isPending}
        onClick={() => setConfirming(true)}><Send size={16} />Gửi khiếu nại qua GHN API</Button>}
      <ConfirmationDialog open={confirming && enabled} onOpenChange={setConfirming} title="Gửi khiếu nại đến GHN?"
        description={'Tạo yêu cầu hỗ trợ tại GHN cho vận đơn ' + (ticket.vietgoTrackingCode ?? ticket.shipmentId)
          + '. Chỉ xác nhận khi chưa gửi qua kênh khác.'}
        confirmLabel="Xác nhận gửi GHN" onConfirm={() => { if (enabled) send.submit(undefined) }} />
      {send.error && <Alert tone="warning" title="Kiểm tra kết quả chuyển tiếp">
        {errorText(send.error)} Kiểm tra lịch sử trước khi thao tác tiếp.
      </Alert>}
    </Card>}
    {review && (ready || verification) && <Card className="space-y-3">
    <h3 className="flex items-center gap-2 font-bold"><Send size={18} className="text-brand-dark" />{verification ? 'Xác nhận kết quả chuyển tiếp' : 'Chuyển tiếp qua kênh hỗ trợ'}</h3>
    {!verification && <p>Ghi nhận liên hệ đã thực hiện bên ngoài VietGo. Hệ thống không gửi yêu cầu tới hãng.</p>}
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault()
      if (!channel.trim() || !message.trim()) return
      if (!verification) forward.submit('UNKNOWN')
      else if (outcome) forward.submit(outcome)
    }}>
      <fieldset disabled={send.isPending || forward.isPending} className="grid gap-3">
      {verification && <Field label="Kết quả chuyển tiếp">{field => <Select id={field} required value={outcome}
        onChange={event => setOutcome(event.target.value as typeof outcome)}>
        <option value="">Chọn kết quả</option>
        <option value="SENT">Hãng đã nhận yêu cầu</option>
        <option value="FAILED">Chuyển tiếp không thành công</option>
        {previous?.eventType !== 'FORWARD_UNCONFIRMED' && <option value="UNKNOWN">Chưa xác định kết quả</option>}
      </Select>}</Field>}
      <Field label="Kênh liên hệ">{field => <Input id={field} placeholder="Hotline, Email hoặc kênh hỗ trợ khác" required value={channel}
        readOnly={verification && !!previous?.actualForwardingChannel} onChange={event => setChannel(event.target.value)} />}</Field>
      <Field label={verification ? 'Căn cứ xác nhận' : 'Nội dung chuyển tiếp'}>{field => <Textarea id={field} required value={message} onChange={event => setMessage(event.target.value)} />}</Field>
      <Field label="Mã tham chiếu chuyển tiếp (tùy chọn)">{field => <Input id={field} value={reference} onChange={event => setReference(event.target.value)} />}</Field>
      <Button type="submit" className="justify-self-start" loading={forward.isPending} disabled={(verification && !outcome) || !channel.trim() || !message.trim()}>{verification ? 'Xác nhận kết quả chuyển tiếp' : 'Xác nhận chuyển tiếp'}</Button></fieldset>
    </form>
    {forward.error && <Alert title="Không ghi nhận được chuyển tiếp" tone="error">{errorText(forward.error)}</Alert>}
    </Card>}
  </>
}

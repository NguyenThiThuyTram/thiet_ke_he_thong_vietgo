import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ClipboardCheck, Send, MessagesSquare } from 'lucide-react'
import { PageHeader } from '@/components/common/PageHeader'
import { Alert, Button, Card, ConfirmationDialog, EmptyState, Input, Select, Textarea } from '@/components/ui'
import { ComplaintDetailPanel, ComplaintList } from '../complaints/complaint-view'
import { FeatureBoundary, Field, type FeatureProps, type FeatureScope } from '../complaints/feature-ui'
import { errorText } from '../complaints/feature-utils'
import { useInvalidateComplaints, useOperation } from '../complaints/queries'
import { complaintService } from '../complaints/service'
import { complaintStatuses, type CarrierUpdate, type ComplaintAction, type ComplaintDetail, type ComplaintStatus } from '../complaints/types'
import { validDbId } from '../complaints/submission'
import { availableActions } from './complaint-actions'

const labels: Record<ComplaintAction, string> = {
  ASSIGN: 'Phân công ADMIN', START_REVIEW: 'Tiếp nhận / tiếp tục xử lý', REQUEST_INFORMATION: 'Yêu cầu bổ sung',
  MARK_RESOLVED: 'Đánh dấu đã giải quyết', MARK_REJECTED: 'Ghi nhận từ chối', CLOSE: 'Đóng ticket',
}

export function AdminComplaintsPage(props: FeatureProps = {}) {
  return <FeatureBoundary {...props}>{(scope) => <AdminComplaints scope={scope} downloadBlob={props.downloadBlob} />}</FeatureBoundary>
}

function AdminComplaints({ scope, downloadBlob }: { scope: FeatureScope; downloadBlob?: FeatureProps['downloadBlob'] }) {
  const [params, setParams] = useSearchParams()
  const filter = params.get('status') ?? ''
  const status = Object.hasOwn(complaintStatuses, filter) ? filter as ComplaintStatus : undefined
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  return <div className="min-w-0 space-y-5">
    <PageHeader title="Quản lý khiếu nại" description="Tiếp nhận yêu cầu, ghi nhận phản hồi hãng và theo dõi kết quả xử lý." />
    <nav className="flex flex-wrap gap-2" aria-label="Trạng thái khiếu nại">
      {Object.entries({ '': 'Tất cả', ...complaintStatuses }).map(([code,label]) => <button key={code}
        aria-pressed={(status ?? '') === code} className="cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-muted focus-visible:ring-2 aria-pressed:border-brand-dark aria-pressed:bg-accent aria-pressed:text-brand-dark"
        onClick={() => { setParams(code ? { status: code } : {}); setSelected(null); setPage(1) }}>{label}</button>)}
    </nav>
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0 space-y-3">
      <ComplaintList scope={scope} admin status={status || undefined} page={page} setPage={setPage} selected={selected} onSelect={setSelected} /></div>
      {selected ? <ComplaintDetailPanel key={selected} scope={scope} id={selected} admin downloadBlob={downloadBlob}>
        {(detail) => <>
          <AdminActions key={selected} scope={scope} detail={detail} />
          {detail.ticket.status === 'IN_REVIEW' && ['NOT_SENT', 'FAILED', 'UNKNOWN'].includes(detail.ticket.forwardingStatus)
            && <ManualForward verification={detail.ticket.forwardingStatus === 'UNKNOWN'} key={selected + detail.history.length} scope={scope} id={selected} />}
          {detail.ticket.status === 'WAITING_CARRIER' && detail.ticket.forwardingStatus === 'SENT'
            && <CarrierResponse key={'response-' + selected} scope={scope} id={selected} />}
        </>}
      </ComplaintDetailPanel> : <EmptyState title="Chọn ticket để xử lý" description="Xem trạng thái, lịch sử, chứng từ và các thao tác hiện có." />}
    </div>
  </div>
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
  if (detail.ticket.status === 'CLOSED') return <Alert title="Ticket đã đóng" tone="success">Bạn vẫn có thể xem lịch sử và tải chứng từ.</Alert>
  return <Card className="space-y-4"><h3 className="flex items-center gap-2 font-bold"><ClipboardCheck size={18} className="text-brand-dark" />Xử lý ticket</h3>
    <ConfirmationDialog open={confirming && !!action} onOpenChange={setConfirming} title={action ? labels[action] : 'Xác nhận'}
      description={'Kiểm tra lại ticket ' + detail.ticket.code + ' trước khi lưu. ' + (action === 'CLOSE' ? 'Sau khi đóng, bạn chỉ có thể xem lại ticket.' : message)}
      confirmLabel="Xác nhận lưu" onConfirm={perform} />
    {choices.length > 0 ? <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault()
      if (action && ['MARK_RESOLVED', 'MARK_REJECTED', 'CLOSE'].includes(action)) setConfirming(true)
      else perform()
    }}>
      <Field label="Thao tác">{(id) => <Select id={id} value={action ?? ''} onChange={(event) => setAction(event.target.value as ComplaintAction | '')} disabled={operation.isPending} required>
        <option value="">Chọn thao tác</option>{choices.map((choice) => <option key={choice} value={choice}>{labels[choice]}</option>)}
      </Select>}</Field>
      {action === 'ASSIGN' && <Field label="ID ADMIN phụ trách" hint="Mặc định là tài khoản của bạn.">{id =>
        <Input id={id} required value={assignedToUserId} disabled={operation.isPending} onChange={event => setAssignee(event.target.value)} />}</Field>}
      {action && <Field label={needsMessage ? 'Nội dung hoặc căn cứ xử lý' : 'Ghi chú (tùy chọn)'}>{(id) => <Textarea id={id} required={needsMessage} value={message} onChange={(event) => setMessage(event.target.value)} disabled={operation.isPending} />}</Field>}
      <Button type="submit" disabled={!action || (action === 'ASSIGN' && !validDbId(assignedToUserId)) || operation.isPending || (needsMessage && !message.trim())}>{operation.isPending ? 'Đang cập nhật…' : 'Xác nhận thao tác'}</Button>
    </form> : <p className="text-sm text-muted-foreground">Không có thay đổi trạng thái khả dụng.</p>}
    {operation.isSuccess && <Alert title="Đã cập nhật ticket" tone="success" />}
    {operation.error && <Alert title="Không thể cập nhật ticket" tone="error">{errorText(operation.error)}</Alert>}
    {detail.ticket.status === 'WAITING_CARRIER' && !choices.includes('MARK_RESOLVED') && <Alert title="Cần phản hồi hãng đã xác minh">Ghi nhận phản hồi trước khi chốt kết quả.</Alert>}
    {detail.ticket.status === 'IN_REVIEW' || detail.ticket.status === 'WAITING_CUSTOMER' ? <div className="space-y-2 border-t border-border pt-3 text-xs text-muted-foreground">
      <p>{detail.ticket.forwardingMethod === 'GHN_API' ? 'Chưa xác minh quyền GHN Ticket API. Liên hệ GHN thủ công qua kênh chính thức.' : 'GHTK xử lý thủ công qua kênh hỗ trợ chính thức.'}</p>
      {detail.ticket.status === 'WAITING_CUSTOMER' && detail.ticket.forwardingStatus === 'SENT' && <p>Sau khi rà soát bổ sung, ticket sẽ tiếp tục chờ hãng mà không gửi lại.</p>}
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

function ManualForward({ scope, id, verification }: { verification: boolean; scope: FeatureScope; id: string }) {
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
  return <Card className="space-y-3">
    <h3 className="flex items-center gap-2 font-bold"><Send size={18} className="text-brand-dark" />{verification ? 'Xác minh lần chuyển trước (không gửi lại)' : 'Ghi nhận chuyển tiếp thủ công'}</h3>
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); if (outcome && confirmed) forward.submit(outcome) }}>
      <fieldset disabled={forward.isPending} className="grid gap-3">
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
  </Card>
}

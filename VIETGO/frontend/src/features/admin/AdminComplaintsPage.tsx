import { useState } from 'react'
import { env } from '@/config/env'
import { PageHeader } from '@/components/common/PageHeader'
import { Alert, Button, Card, EmptyState, Input, Select, Textarea } from '@/components/ui'
import { ComplaintDetailPanel, ComplaintList } from '../complaints/complaint-view'
import { FeatureBoundary, Field, type FeatureProps, type FeatureScope } from '../complaints/feature-ui'
import { errorText } from '../complaints/feature-utils'
import { useInvalidateComplaints, useOperation } from '../complaints/queries'
import { complaintService } from '../complaints/service'
import { complaintStatuses, type CarrierUpdate, type ComplaintAction, type ComplaintDetail, type ComplaintStatus } from '../complaints/types'
import { availableActions } from './complaint-actions'

const labels: Record<ComplaintAction, string> = {
  ASSIGN: 'Phân công ADMIN', START_REVIEW: 'Tiếp nhận / tiếp tục xử lý', REQUEST_INFORMATION: 'Yêu cầu bổ sung',
  MARK_RESOLVED: 'Đánh dấu đã giải quyết', MARK_REJECTED: 'Ghi nhận từ chối', CLOSE: 'Đóng ticket',
}

export function AdminComplaintsPage(props: FeatureProps = {}) {
  return <FeatureBoundary {...props}>{(scope) => <AdminComplaints scope={scope} downloadBlob={props.downloadBlob} />}</FeatureBoundary>
}

function AdminComplaints({ scope, downloadBlob }: { scope: FeatureScope; downloadBlob?: FeatureProps['downloadBlob'] }) {
  const [status, setStatus] = useState<ComplaintStatus | ''>('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  return <div className="min-w-0 space-y-5">
    <PageHeader title="Quản lý khiếu nại" description="Tiếp nhận yêu cầu, ghi nhận phản hồi hãng và theo dõi kết quả xử lý." />
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0 space-y-3"><Card><Field label="Trạng thái khiếu nại">{(id) => <Select id={id} value={status} onChange={(event) => {
        setStatus(event.target.value as ComplaintStatus | ''); setSelected(null); setPage(1)
      }}><option value="">Tất cả trạng thái</option>{Object.entries(complaintStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>}</Field></Card>
      <ComplaintList scope={scope} admin status={status || undefined} page={page} setPage={setPage} selected={selected} onSelect={setSelected} /></div>
      {selected ? <ComplaintDetailPanel key={selected} scope={scope} id={selected} admin downloadBlob={downloadBlob}>
        {(detail) => <>
          <AdminActions key={detail.ticket.status} scope={scope} detail={detail} />
          {env.apiMode === 'api' && detail.ticket.status === 'IN_REVIEW' && ['NOT_SENT', 'FAILED'].includes(detail.ticket.forwardingStatus)
            && <ManualForward scope={scope} id={selected} />}
          <CarrierResponse scope={scope} id={selected} />
        </>}
      </ComplaintDetailPanel> : <EmptyState title="Chọn ticket để xử lý" description="Xem trạng thái, lịch sử, chứng từ và các thao tác hiện có." />}
    </div>
  </div>
}

function AdminActions({ scope, detail }: { scope: FeatureScope; detail: ComplaintDetail }) {
  const choices = availableActions(detail)
  const [selectedAction, setAction] = useState<ComplaintAction | ''>('')
  const [message, setMessage] = useState('')
  const invalidate = useInvalidateComplaints(scope)
  const action = choices.find((choice) => choice === selectedAction)
  const operation = useOperation((input: { action: ComplaintAction; message?: string }) => complaintService.act(detail.ticket.id, input), async () => {
    setAction(''); setMessage(''); await invalidate()
  })
  const needsMessage = action === 'REQUEST_INFORMATION' || action === 'MARK_RESOLVED' || action === 'MARK_REJECTED'
  return <Card className="space-y-4"><h3 className="font-bold">Xử lý ticket</h3>
    {choices.length > 0 ? <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault()
      if (action && (!needsMessage || message.trim())) operation.submit({ action, ...(message.trim() ? { message: message.trim() } : {}) })
    }}>
      <Field label="Thao tác">{(id) => <Select id={id} value={action ?? ''} onChange={(event) => setAction(event.target.value as ComplaintAction | '')} disabled={operation.isPending} required>
        <option value="">Chọn thao tác</option>{choices.map((choice) => <option key={choice} value={choice}>{labels[choice]}</option>)}
        <option value="ASSIGN" disabled>Phân công ADMIN · chưa có danh sách</option>
      </Select>}</Field>
      {action && <Field label={needsMessage ? 'Nội dung hoặc căn cứ xử lý' : 'Ghi chú (tùy chọn)'}>{(id) => <Textarea id={id} required={needsMessage} value={message} onChange={(event) => setMessage(event.target.value)} disabled={operation.isPending} />}</Field>}
      <Button type="submit" disabled={!action || operation.isPending || (needsMessage && !message.trim())}>{operation.isPending ? 'Đang cập nhật…' : 'Xác nhận thao tác'}</Button>
    </form> : <p className="text-sm text-muted-foreground">Không có thay đổi trạng thái khả dụng.</p>}
    {operation.error && <Alert title="Không thể cập nhật ticket" tone="error">{errorText(operation.error)}</Alert>}
    {detail.ticket.status === 'WAITING_CARRIER' && !choices.includes('MARK_RESOLVED') && <Alert title="Cần phản hồi hãng đã xác minh">Ghi nhận phản hồi trước khi chốt kết quả.</Alert>}
    {detail.ticket.status !== 'CLOSED' && <div className="space-y-2 border-t border-border pt-3 text-xs text-muted-foreground">
      <p>Phân công ADMIN đang chờ nguồn danh sách tài khoản từ nhóm Auth.</p>
      <p>{env.apiMode === 'mock' ? 'Chuyển tiếp API và ghi nhận chuyển tiếp thủ công chưa khả dụng.' :
        'Chuyển tiếp tự động qua GHN Ticket API đang chờ xác minh quyền tài khoản.'}</p>
      {detail.ticket.status === 'IN_REVIEW' && detail.ticket.forwardingStatus === 'SENT' && <p>Ticket đã chuyển hãng. Luồng quay lại chờ phản hồi sau bổ sung đang chờ thống nhất.</p>}
      {detail.ticket.forwardingStatus === 'UNKNOWN' && <p>Kết quả chuyển tiếp chưa xác định. Cần xác minh trước khi gửi lại.</p>}
    </div>}
  </Card>
}

function CarrierResponse({ scope, id }: { scope: FeatureScope; id: string }) {
  const [form, setForm] = useState({ source: '', reference: '', occurredAt: '', message: '' })
  const invalidate = useInvalidateComplaints(scope)
  const record = useOperation((input: CarrierUpdate) => complaintService.carrierUpdate(id, input), async () => {
    setForm({ source: '', reference: '', occurredAt: '', message: '' }); await invalidate()
  })
  return <Card className="space-y-3"><h3 className="font-bold">Ghi nhận phản hồi hãng</h3>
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
      <Field label="Thời điểm phản hồi (giờ Việt Nam)">{(inputId) => <Input id={inputId} type="datetime-local" required value={form.occurredAt} onChange={(event) => setForm({ ...form, occurredAt: event.target.value })} disabled={record.isPending} />}</Field>
      <Field label="Nội dung phản hồi đã xác minh">{(inputId) => <Textarea id={inputId} required value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} disabled={record.isPending} />}</Field>
      <Button className="justify-self-start" type="submit" disabled={record.isPending || !form.source.trim() || !form.message.trim() || !form.occurredAt}>Lưu phản hồi hãng</Button>
    </form>
    {record.error && <Alert title="Không thể lưu phản hồi" tone="error">{errorText(record.error)}</Alert>}
    {record.isSuccess && <Alert title="Đã ghi nhận phản hồi hãng" tone="success" />}
  </Card>
}

function ManualForward({ scope, id }: { scope: FeatureScope; id: string }) {
  const [channel, setChannel] = useState('')
  const [reference, setReference] = useState('')
  const [message, setMessage] = useState('')
  const invalidate = useInvalidateComplaints(scope)
  const forward = useOperation(() => complaintService.manualForward(id, {
    channel: channel.trim(), message: message.trim(), reference: reference.trim() || undefined,
    contactedAt: new Date().toISOString(),
  }), invalidate)
  return <Card className="space-y-3">
    <h3 className="font-bold">Ghi nhận chuyển tiếp thủ công</h3>
    {env.carrierDemo && <Alert title="Phiên demo">Dùng nội dung và kênh liên hệ mô phỏng.</Alert>}
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); forward.submit(undefined) }}>
      <Field label="Kênh đã liên hệ">{field => <Input id={field} required value={channel} onChange={event => setChannel(event.target.value)} />}</Field>
      <Field label="Mã tham chiếu chuyển tiếp (tùy chọn)">{field => <Input id={field} value={reference} onChange={event => setReference(event.target.value)} />}</Field>
      <Field label="Nội dung và căn cứ đã chuyển">{field => <Textarea id={field} required value={message} onChange={event => setMessage(event.target.value)} />}</Field>
      <Button type="submit" loading={forward.isPending} disabled={!channel.trim() || !message.trim()}>Lưu chuyển tiếp</Button>
    </form>
    {forward.error && <Alert title="Không ghi nhận được chuyển tiếp" tone="error">{errorText(forward.error)}</Alert>}
  </Card>
}

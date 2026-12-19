import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Download, FileText, Paperclip, History, Inbox } from 'lucide-react'
import { Alert, Badge, Button, Card, EmptyState, Input, Select, Textarea } from '@/components/ui'
import { Field, LoadState, ResultPagination, type DownloadBlob, type FeatureScope } from './feature-ui'
import { formatDate, formatInteger, errorText } from './feature-utils'
import { useComplaintDetail, useComplaintList, useInvalidateComplaints, useOperation } from './queries'
import { complaintService } from './service'
import { categories, complaintStatuses, forwardingStatuses, type ComplaintDetail, type ComplaintStatus, type Evidence } from './types'

export function ComplaintList({ scope, admin, status, page, setPage, selected, onSelect }: {
  scope: FeatureScope; admin: boolean; status?: ComplaintStatus; page: number; setPage: (page: number) => void
  selected: string | null; onSelect: (id: string) => void
}) {
  const [q, setSearch] = useState('')
  const [shopStatus, setStatus] = useState<ComplaintStatus | ''>('')
  const list = useComplaintList(scope, admin, page, status || shopStatus || undefined, q)
  return <section aria-label="Danh sách khiếu nại" className="min-w-0 space-y-3">
    <Card className="space-y-3"><h2 className="flex items-center gap-2 font-semibold"><Inbox size={18} className="text-brand-dark" />Danh sách ticket {list.data && <Badge>{list.data.total}</Badge>}</h2>
    <Field label="Mã ticket, mã VietGo hoặc tiêu đề">{id => <Input id={id} type="search" maxLength={200} value={q} onChange={e => { setSearch(e.target.value); setPage(1) }} />}</Field>
    {!admin && <Field label="Trạng thái khiếu nại">{id => <Select id={id} value={shopStatus} onChange={e => { setStatus(e.target.value as ComplaintStatus | ''); setPage(1) }}>
      <option value="">Tất cả trạng thái</option>{Object.entries(complaintStatuses).map(([code,label]) => <option key={code} value={code}>{label}</option>)}
    </Select>}</Field>}
    </Card>
    <LoadState loading={list.isPending} error={list.error} retry={() => void list.refetch()} />
    {list.data && <>
      {list.data.items.length === 0 ? <EmptyState title="Không có khiếu nại" description="Không có ticket trong trang hoặc bộ lọc hiện tại." /> :
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {list.data.items.map((item) => <li key={item.id}>
            <button type="button" aria-pressed={selected === item.id} onClick={() => onSelect(item.id)} className="grid w-full min-w-0 grid-cols-[1fr_auto] items-center gap-3 p-4 text-left hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-pressed:bg-accent aria-pressed:shadow-[inset_3px_0_var(--color-brand-dark)] sm:px-5">
              <span className="min-w-0 space-y-1.5"><span className="block break-words text-xs font-semibold text-brand-dark">{item.code}</span><span className="block break-words font-semibold">{item.subject}</span>
                <span className="block break-words text-xs text-muted-foreground">{item.vietgoTrackingCode ?? 'Vận đơn #' + item.shipmentId} · {formatDate(item.updatedAt ?? item.createdAt)}</span>
                <span className="block text-xs text-muted-foreground">{item.assignedToName ?? (item.assignedToUserId ? 'CSKH #' + item.assignedToUserId : 'Chưa phân công')}</span>
                <Badge tone={item.status === 'WAITING_CUSTOMER' ? 'warning' : 'info'}>{complaintStatuses[item.status]}</Badge>
              </span><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
            </button>
          </li>)}
        </ul>}
      <ResultPagination data={list.data} onChange={setPage} />
    </>}
  </section>
}

const eventLabels: Record<string, string> = {
  CREATED: 'Tạo khiếu nại', CUSTOMER_UPDATE: 'Khách hàng bổ sung', EVIDENCE_ADDED: 'Thêm chứng từ', ASSIGNED: 'Phân công CSKH',
  INFO_REQUESTED: 'Yêu cầu bổ sung', STATUS_CHANGED: 'Cập nhật trạng thái', CARRIER_RESPONSE: 'Phản hồi hãng', FORWARDED: 'Chuyển tiếp hãng',
  CARRIER_WAIT_RESUMED: 'Tiếp tục chờ phản hồi hãng', FORWARD_PENDING: 'Đang chuyển hãng',
  FORWARD_FAILED: 'Chuyển hãng thất bại', FORWARD_UNKNOWN: 'Chưa xác định kết quả chuyển hãng',
  FORWARDED_MANUAL: 'Chuyển tiếp thủ công', TIMEOUT: 'Quá thời gian phản hồi', RESOLVED: 'Giải quyết', REJECTED: 'Từ chối', CLOSED: 'Đóng ticket',
  START_REVIEW: 'Tiếp nhận xử lý', REQUEST_INFORMATION: 'Yêu cầu bổ sung', MARK_RESOLVED: 'Giải quyết', MARK_REJECTED: 'Từ chối', CLOSE: 'Đóng ticket',
}
const actors = { CUSTOMER: 'Khách hàng', ADMIN: 'CSKH', SYSTEM: 'Hệ thống', CARRIER: 'Hãng vận chuyển' }

export function ComplaintDetailPanel({ scope, id, downloadBlob, admin = false, children }: {
  scope: FeatureScope; id: string; downloadBlob?: DownloadBlob; admin?: boolean; children?: (detail: ComplaintDetail) => ReactNode
}) {
  const detail = useComplaintDetail(scope, id)
  const panel = useRef<HTMLElement>(null)
  const ready = Boolean(detail.data)
  useEffect(() => {
    if (!ready) return
    panel.current?.focus({ preventScroll: true })
    panel.current?.scrollIntoView?.({ block: 'start' })
  }, [ready])
  if (!detail.data) return <Card><LoadState loading={detail.isPending} error={detail.error} retry={() => void detail.refetch()} /></Card>
  const { ticket, history, evidence } = detail.data
  const channel = [...history].reverse().find(item => item.actualForwardingChannel && !item.verification)?.actualForwardingChannel
  return <section ref={panel} tabIndex={-1} aria-label="Chi tiết khiếu nại" className="min-w-0 scroll-mt-24 space-y-4 rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
    <LoadState loading={false} error={detail.error} retry={() => void detail.refetch()} />
    <Card className="space-y-4"><header><p className="break-words text-xs font-semibold text-brand-dark">{ticket.code}</p><h2 className="mt-1 break-words text-xl font-bold">{ticket.subject}</h2></header>
      <div className="flex flex-wrap items-center gap-2"><Badge tone="info">{complaintStatuses[ticket.status]}</Badge><Badge tone={ticket.forwardingStatus === 'UNKNOWN' ? 'warning' : 'neutral'}>{forwardingStatuses[ticket.forwardingStatus]}</Badge></div>
      <dl className="grid gap-3 border-y border-border py-3 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">Vận đơn</dt><dd className="break-all font-medium"><Link className="text-brand-dark underline" to={(admin ? '/admin' : '/app') + '/van-don/' + ticket.shipmentId}>{ticket.vietgoTrackingCode ?? ticket.shipmentId}</Link></dd></div>
        <div><dt className="text-muted-foreground">Cập nhật gần nhất</dt><dd>{formatDate(ticket.updatedAt ?? history.at(-1)?.occurredAt ?? ticket.createdAt)}</dd></div>
        <div><dt className="text-muted-foreground">Loại khiếu nại</dt><dd className="font-medium">{categories[ticket.category]}</dd></div>
        <div><dt className="text-muted-foreground">Phương thức dự kiến</dt><dd>{ticket.forwardingMethod === 'GHN_API' ? 'Ticket API GHN' : 'Kênh hỗ trợ GHTK'}</dd></div>
        <div><dt className="text-muted-foreground">Mã ticket hãng</dt><dd className="break-all">{ticket.carrierTicketId ?? 'Chưa có'}</dd></div>
        <div><dt className="text-muted-foreground">Kênh thực tế gần nhất</dt><dd className="break-words">{channel ?? 'Chưa ghi nhận'}</dd></div>
        <div><dt className="text-muted-foreground">ADMIN phụ trách</dt><dd className="break-all">{ticket.assignedToUserId ? (ticket.assignedToName ?? 'CSKH') + ' #' + ticket.assignedToUserId : 'Chưa phân công'}</dd></div>
      </dl>
      <p className="whitespace-pre-wrap break-words text-sm leading-6">{ticket.description}</p>
    </Card>
    {admin && history.at(-1)?.eventType === 'FORWARDED_MANUAL' && <Alert title="Đã ghi nhận hãng tiếp nhận" tone="success" />}
    {admin && history.at(-1)?.eventType === 'FORWARD_FAILED' && <Alert title="Đã lưu kết quả chuyển tiếp thất bại" tone="warning" />}
    {admin && history.at(-1)?.eventType === 'FORWARD_UNKNOWN' && <Alert title="Đã lưu kết quả chưa xác định" tone="warning" />}
    {ticket.status === 'WAITING_CUSTOMER' && <Alert tone="warning" title="CSKH yêu cầu bổ sung">{[...history].reverse().find(event => event.toStatus === 'WAITING_CUSTOMER')?.message}</Alert>}
    {!detail.error && children?.(detail.data)}
    <Card className="space-y-4"><h3 className="flex items-center gap-2 font-bold"><History size={18} className="text-brand-dark" />Lịch sử xử lý</h3>
      <ol aria-label="Lịch sử xử lý" className="ml-2 border-l-2 border-border">
        {[...history].reverse().map((event, index) => <li key={event.id} className="relative break-words pb-5 pl-5 text-sm last:pb-0">
          <span className={'absolute -left-[7px] top-1 size-3 rounded-full border-2 border-surface ' + (index ? 'bg-muted-foreground' : 'bg-brand-dark')} />
          <div className="flex flex-wrap justify-between gap-2"><strong>{eventLabels[event.eventType] ?? event.eventType}</strong>
            {event.toStatus && <Badge>{complaintStatuses[event.toStatus]}</Badge>}</div>
          <p className="my-1 text-xs text-muted-foreground">{actors[event.actorType]}{admin && event.actorUserId && ' #' + event.actorUserId} · {formatDate(event.occurredAt)}</p>
          {event.message && <p className="whitespace-pre-wrap">{event.message}</p>}
          {event.actualForwardingChannel && <p className="mt-1 text-brand-dark">{event.verification ? 'Kênh xác minh' : 'Kênh thực tế'}: {event.actualForwardingChannel}</p>}
        </li>)}
      </ol>
    </Card>
    <EvidencePanel scope={scope} id={id} evidence={evidence} downloadBlob={downloadBlob}
      canUpload={!detail.error && (admin ? ticket.status !== 'CLOSED' : ticket.status === 'OPEN' || ticket.status === 'WAITING_CUSTOMER')} />
  </section>
}

function EvidencePanel({ scope, id, evidence, downloadBlob, canUpload }: {
  scope: FeatureScope; id: string; evidence: Evidence[]; downloadBlob?: DownloadBlob; canUpload: boolean
}) {
  const [file, setFile] = useState<File | null>(null)
  const [note, setNote] = useState('')
  const [inputVersion, setInputVersion] = useState(0)
  const invalidate = useInvalidateComplaints(scope)
  const upload = useOperation((value: File) => complaintService.upload(id, value, note, evidence.length), async () => {
    setFile(null); setNote(''); setInputVersion((version) => version + 1)
    await invalidate()
  })
  const download = useOperation(async (item: Evidence) => {
    const blob = await complaintService.download(id, item.id, downloadBlob)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = item.fileName.replace(/[\\/]/g, '_')
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  })
  const downloadAllowed = Boolean(downloadBlob)
  return <Card className="min-w-0 space-y-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="flex items-center gap-2 font-bold"><Paperclip size={18} className="text-brand-dark" />Chứng từ</h3><Badge>{evidence.length} / 5 file</Badge></div>
    {evidence.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có chứng từ.</p> : <ul className="divide-y divide-border">
      {evidence.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="flex min-w-0 items-start gap-2"><FileText className="size-4 shrink-0 text-brand-dark" aria-hidden="true" /><div className="min-w-0"><p className="break-all text-sm font-medium">{item.fileName}</p><p className="text-xs text-muted-foreground">{formatInteger(item.fileSizeBytes)} byte · {formatDate(item.uploadedAt)}</p>{item.note && <p className="break-words text-xs">{item.note}</p>}</div></div>
        <Button variant="outline" disabled={!downloadAllowed || download.isPending} onClick={() => download.submit(item)} aria-label={`Tải ${item.fileName}`}><Download className="size-4" aria-hidden="true" />Tải</Button></li>)}
    </ul>}
    {evidence.length > 0 && !downloadAllowed && <Alert title="Tải chứng từ đang chờ tích hợp" tone="warning">HTTP client chung cần hỗ trợ tải file xác thực.</Alert>}
    {download.error && <Alert title="Không thể tải chứng từ" tone="error">{errorText(download.error)}</Alert>}
    {canUpload && evidence.length < 5 && <form className="grid gap-3 rounded-lg border border-dashed border-border bg-muted/40 p-4" onSubmit={(event) => { event.preventDefault(); if (file) upload.submit(file) }}>
      <Field label="Tệp chứng từ" hint="PDF, JPG, JPEG hoặc PNG · tối đa 5.000.000 byte/file, 5 file/ticket">{(inputId, hintId) => <Input key={inputVersion} id={inputId} aria-describedby={hintId} type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={upload.isPending} onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)} required />}</Field>
      <Field label="Ghi chú chứng từ (tùy chọn)">{(inputId) => <Textarea id={inputId} value={note} onChange={(event) => setNote(event.target.value)} disabled={upload.isPending} />}</Field>
      <Button className="justify-self-start" type="submit" disabled={!file || upload.isPending}>{upload.isPending ? 'Đang tải lên…' : 'Tải chứng từ lên'}</Button>
    </form>}
    {upload.error && <Alert title="Chứng từ chưa được tải lên" tone="error">{errorText(upload.error)} Ticket vẫn được lưu.</Alert>}
    {upload.isSuccess && <Alert title="Đã tải chứng từ lên" tone="success" />}
  </Card>
}

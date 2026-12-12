import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Download, FileText } from 'lucide-react'
import { TrackingTimeline } from '@/components/domain'
import { Alert, Badge, Button, Card, EmptyState, Input, Textarea } from '@/components/ui'
import { env } from '@/config/env'
import { Field, LoadState, ResultPagination, type DownloadBlob, type FeatureScope } from './feature-ui'
import { formatDate, formatInteger, errorText } from './feature-utils'
import { useComplaintDetail, useComplaintList, useInvalidateComplaints, useOperation } from './queries'
import { complaintService } from './service'
import { categories, complaintStatuses, forwardingStatuses, type ComplaintDetail, type ComplaintStatus, type Evidence } from './types'

export function ComplaintList({ scope, admin, status, page, setPage, selected, onSelect }: {
  scope: FeatureScope; admin: boolean; status?: ComplaintStatus; page: number; setPage: (page: number) => void
  selected: string | null; onSelect: (id: string) => void
}) {
  const list = useComplaintList(scope, admin, page, status)
  return <section aria-label="Danh sách khiếu nại" className="min-w-0 space-y-3">
    <LoadState loading={list.isPending} error={list.error} retry={() => void list.refetch()} />
    {list.data && <>
      {list.data.items.length === 0 ? <EmptyState title="Không có khiếu nại" description="Không có ticket trong trang hoặc bộ lọc hiện tại." /> :
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {list.data.items.map((item) => <li key={item.id}>
            <button type="button" aria-pressed={selected === item.id} onClick={() => onSelect(item.id)} className="grid w-full min-w-0 grid-cols-[1fr_auto] items-center gap-3 p-4 text-left hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-pressed:bg-accent sm:px-5">
              <span className="min-w-0 space-y-1.5"><span className="block break-words text-xs font-semibold text-brand-dark">{item.code}</span><span className="block break-words font-semibold">{item.subject}</span>
                <span className="block break-words text-xs text-muted-foreground">Vận đơn {item.shipmentId} · {formatDate(item.createdAt)}</span>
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
  return <section ref={panel} tabIndex={-1} aria-label="Chi tiết khiếu nại" className="min-w-0 scroll-mt-24 space-y-4 rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
    <LoadState loading={false} error={detail.error} retry={() => void detail.refetch()} />
    <Card className="space-y-4"><header><p className="break-words text-xs font-semibold text-brand-dark">{ticket.code}</p><h2 className="mt-1 break-words text-xl font-bold">{ticket.subject}</h2></header>
      <div className="flex flex-wrap items-center gap-2"><Badge tone="info">{complaintStatuses[ticket.status]}</Badge><Badge tone={ticket.forwardingStatus === 'UNKNOWN' ? 'warning' : 'neutral'}>{forwardingStatuses[ticket.forwardingStatus]}</Badge></div>
      <dl className="grid gap-3 border-y border-border py-3 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">Vận đơn</dt><dd className="break-all font-medium">{ticket.shipmentId}</dd></div>
        <div><dt className="text-muted-foreground">Loại khiếu nại</dt><dd className="font-medium">{categories[ticket.category]}</dd></div>
        <div><dt className="text-muted-foreground">Phương thức dự kiến</dt><dd>{ticket.forwardingMethod === 'GHN_API' ? 'Ticket API GHN' : 'Kênh hỗ trợ GHTK'}</dd></div>
        <div><dt className="text-muted-foreground">Mã ticket hãng</dt><dd className="break-all">{ticket.carrierTicketId ?? 'Chưa có'}</dd></div>
        {admin && <div><dt className="text-muted-foreground">ADMIN phụ trách</dt><dd className="break-all">{ticket.assignedToUserId ?? 'Chưa phân công'}</dd></div>}
      </dl>
      <p className="whitespace-pre-wrap break-words text-sm leading-6">{ticket.description}</p>
    </Card>
    {!detail.error && children?.(detail.data)}
    <Card className="space-y-4"><h3 className="font-bold">Lịch sử xử lý</h3>
      <div className="break-words"><TrackingTimeline events={history.map((event) => ({ id: event.id, title: eventLabels[event.eventType] ?? event.eventType, time: formatDate(event.occurredAt), source: actors[event.actorType],
        detail: [event.toStatus && event.fromStatus !== event.toStatus ? complaintStatuses[event.toStatus] : null, event.message, event.actualForwardingChannel ? `Kênh thực tế: ${event.actualForwardingChannel}` : null].filter(Boolean).join(' · ') }))} /></div>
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
  const downloadAllowed = env.apiMode === 'mock' || Boolean(downloadBlob)
  return <Card className="min-w-0 space-y-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">Chứng từ</h3><Badge>{evidence.length} / 5 file</Badge></div>
    {evidence.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có chứng từ.</p> : <ul className="divide-y divide-border">
      {evidence.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="flex min-w-0 items-start gap-2"><FileText className="size-4 shrink-0 text-brand-dark" aria-hidden="true" /><div className="min-w-0"><p className="break-all text-sm font-medium">{item.fileName}</p><p className="text-xs text-muted-foreground">{formatInteger(item.fileSizeBytes)} byte · {formatDate(item.uploadedAt)}</p>{item.note && <p className="break-words text-xs">{item.note}</p>}</div></div>
        <Button variant="outline" disabled={!downloadAllowed || download.isPending} onClick={() => download.submit(item)} aria-label={`Tải ${item.fileName}`}><Download className="size-4" aria-hidden="true" />Tải</Button></li>)}
    </ul>}
    {evidence.length > 0 && !downloadAllowed && <Alert title="Tải chứng từ đang chờ tích hợp" tone="warning">HTTP client chung cần hỗ trợ tải file xác thực.</Alert>}
    {download.error && <Alert title="Không thể tải chứng từ" tone="error">{errorText(download.error)}</Alert>}
    {canUpload && evidence.length < 5 && <form className="grid gap-3 border-t border-border pt-4" onSubmit={(event) => { event.preventDefault(); if (file) upload.submit(file) }}>
      <Field label="Tệp chứng từ" hint="PDF, JPG, JPEG hoặc PNG · tối đa 5.000.000 byte/file">{(inputId, hintId) => <Input key={inputVersion} id={inputId} aria-describedby={hintId} type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={upload.isPending} onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)} required />}</Field>
      <Field label="Ghi chú chứng từ (tùy chọn)">{(inputId) => <Textarea id={inputId} value={note} onChange={(event) => setNote(event.target.value)} disabled={upload.isPending} />}</Field>
      <Button className="justify-self-start" type="submit" disabled={!file || upload.isPending}>{upload.isPending ? 'Đang tải lên…' : 'Tải chứng từ lên'}</Button>
    </form>}
    {upload.error && <Alert title="Chứng từ chưa được tải lên" tone="error">{errorText(upload.error)} Ticket vẫn được lưu.</Alert>}
    {upload.isSuccess && <Alert title="Đã tải chứng từ lên" tone="success" />}
  </Card>
}

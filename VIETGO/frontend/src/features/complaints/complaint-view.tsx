import { useState } from 'react'
import { ComplaintBadge, ForwardBadge, StatusMark } from './status'
import { Download, FileText, Paperclip, History } from 'lucide-react'
import { Alert, Badge, Button, Card, Input, Textarea } from '@/components/ui'
import { Field, type DownloadBlob, type FeatureScope } from './feature-ui'
import { formatDate, formatInteger, errorText } from './feature-utils'
import { useInvalidateComplaints, useOperation } from './queries'
import { complaintService } from './service'
import { type ComplaintDetail, type Evidence } from './types'

const eventLabels: Record<string, string> = {
  CREATED: 'Tạo khiếu nại', CUSTOMER_UPDATE: 'Khách hàng bổ sung', EVIDENCE_ADDED: 'Thêm chứng từ', ASSIGNED: 'Phân công CSKH',
  INFO_REQUESTED: 'Yêu cầu bổ sung', STATUS_CHANGED: 'Cập nhật trạng thái', CARRIER_RESPONSE: 'Phản hồi hãng', FORWARDED: 'Chuyển tiếp hãng',
  CARRIER_WAIT_RESUMED: 'Tiếp tục chờ phản hồi hãng', FORWARD_PENDING: 'Đang chuyển hãng',
  FORWARD_FAILED: 'Chuyển hãng thất bại', FORWARD_UNKNOWN: 'Chưa xác định kết quả chuyển hãng',
  FORWARDED_MANUAL: 'Chuyển tiếp thủ công', TIMEOUT: 'Quá thời gian phản hồi', RESOLVED: 'Giải quyết', REJECTED: 'Từ chối', CLOSED: 'Đóng khiếu nại',
  START_REVIEW: 'Tiếp nhận xử lý', REQUEST_INFORMATION: 'Yêu cầu bổ sung', MARK_RESOLVED: 'Giải quyết', MARK_REJECTED: 'Từ chối', CLOSE: 'Đóng khiếu nại',
}
const actors = { CUSTOMER: 'Khách hàng', ADMIN: 'CSKH', SYSTEM: 'Hệ thống', CARRIER: 'Hãng vận chuyển' }

const forwardEvents = { FORWARD_PENDING: 'PENDING', FORWARD_FAILED: 'FAILED', FORWARD_UNKNOWN: 'UNKNOWN', FORWARDED: 'SENT', FORWARDED_MANUAL: 'SENT' } as const

export function ComplaintHistory({ history, admin }: { history: ComplaintDetail['history']; admin: boolean }) {
  return <Card className="space-y-4"><h3 className="flex items-center gap-2 font-bold"><History size={18} className="text-brand-dark" />Lịch sử xử lý</h3>
      <ol aria-label="Lịch sử xử lý" className="ml-2 border-l-2 border-border">
        {[...history].reverse().map(event => {
          const forward = forwardEvents[event.eventType as keyof typeof forwardEvents]
          return <li key={event.id} className="relative break-words pb-5 pl-5 text-sm last:pb-0">
          <span className="absolute -left-[5px] top-1.5"><StatusMark status={event.toStatus ?? forward ?? 'NEUTRAL'} dotOnly /></span>
          <div className="flex flex-wrap justify-between gap-2"><strong>{event.verification ? 'Xác minh chuyển tiếp · ' : ''}{eventLabels[event.eventType] ?? event.eventType}</strong>
            {event.toStatus ? <ComplaintBadge status={event.toStatus} /> : forward && <ForwardBadge status={forward} />}</div>
          <p className="my-1 text-xs text-muted-foreground">{actors[event.actorType]}{admin && event.actorUserId && ' #' + event.actorUserId} · {formatDate(event.occurredAt)}</p>
          {event.message && <p className="whitespace-pre-wrap">{event.message}</p>}
          {event.actualForwardingChannel && <p className="mt-1 text-brand-dark">{event.verification ? 'Kênh xác minh' : 'Kênh thực tế'}: {event.actualForwardingChannel}</p>}
        </li>})}
      </ol>
    </Card>
}

export function EvidencePanel({ scope, id, evidence, downloadBlob, canUpload }: {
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
  return <Card className="min-w-0 space-y-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="flex items-center gap-2 font-bold"><Paperclip size={18} className="text-brand-dark" />Chứng từ</h3><Badge>{evidence.length} / 5 tệp</Badge></div>
    {evidence.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có chứng từ.</p> : <ul className="divide-y divide-border">
      {evidence.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="flex min-w-0 items-start gap-2"><FileText className="size-4 shrink-0 text-brand-dark" aria-hidden="true" /><div className="min-w-0"><p className="break-all text-sm font-medium">{item.fileName}</p><p className="text-xs text-muted-foreground">{formatInteger(item.fileSizeBytes)} byte · {formatDate(item.uploadedAt)}</p>{item.note && <p className="break-words text-xs">{item.note}</p>}</div></div>
        <Button variant="outline" disabled={!downloadAllowed || download.isPending} onClick={() => download.submit(item)} aria-label={`Tải ${item.fileName}`}><Download className="size-4" aria-hidden="true" />Tải</Button></li>)}
    </ul>}
    {evidence.length > 0 && !downloadAllowed && <Alert title="Tải chứng từ đang chờ tích hợp" tone="warning">HTTP client chung cần hỗ trợ tải file xác thực.</Alert>}
    {download.error && <Alert title="Không thể tải chứng từ" tone="error">{errorText(download.error)}</Alert>}
    {canUpload && evidence.length < 5 && <form className="grid gap-3 rounded-lg border border-dashed border-border bg-muted/40 p-4" onSubmit={(event) => { event.preventDefault(); if (file) upload.submit(file) }}>
      <Field label="Tệp chứng từ" hint="PDF, JPG, JPEG hoặc PNG · tối đa 5 MB mỗi tệp, 5 tệp mỗi khiếu nại">{(inputId, hintId) => <Input key={inputVersion} id={inputId} aria-describedby={hintId} type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={upload.isPending} onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)} required />}</Field>
      <Field label="Ghi chú chứng từ (tùy chọn)">{(inputId) => <Textarea id={inputId} value={note} onChange={(event) => setNote(event.target.value)} disabled={upload.isPending} />}</Field>
      <Button className="justify-self-start" type="submit" disabled={!file || upload.isPending}>{upload.isPending ? 'Đang tải lên…' : 'Tải chứng từ lên'}</Button>
    </form>}
    {upload.error && <Alert title="Chứng từ chưa được tải lên" tone="error">{errorText(upload.error)} Khiếu nại vẫn được lưu.</Alert>}
    {upload.isSuccess && <Alert title="Đã tải chứng từ lên" tone="success" />}
  </Card>
}

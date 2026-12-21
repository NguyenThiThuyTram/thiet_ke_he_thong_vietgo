import { useState } from 'react'
import { Download, FileText, Paperclip, History, CircleCheck } from 'lucide-react'
import { Alert, Badge, Button, Card, Input, Textarea } from '@/components/ui'
import { Field, type DownloadBlob, type FeatureScope } from './feature-ui'
import { formatDate, formatInteger, errorText } from './feature-utils'
import { useInvalidateComplaints, useOperation } from './queries'
import { complaintService } from './service'
import { type ComplaintDetail, type Evidence } from './types'

const eventLabels: Record<string, string> = {
  SHOP_CONFIRMED: 'Shop xác nhận hoàn tất', SHOP_REOPENED: 'Shop yêu cầu xử lý lại',
  CREATED: 'Shop tạo khiếu nại', CUSTOMER_UPDATE: 'Shop bổ sung thông tin', EVIDENCE_ADDED: 'Bổ sung chứng từ',
  ASSIGNED: 'Phân công CSKH', ACCEPTED_ASSIGNED: 'Tiếp nhận và phân công', INFO_REQUESTED: 'Yêu cầu Shop bổ sung',
  CARRIER_RESPONSE: 'Phản hồi từ hãng', FORWARDED: 'Hãng xác nhận tiếp nhận', FORWARDED_MANUAL: 'Hãng xác nhận tiếp nhận',
  CARRIER_WAIT_RESUMED: 'Chờ kết quả mới từ hãng', FORWARD_PENDING: 'Gửi yêu cầu qua API',
  FORWARD_FAILED: 'Chuyển tiếp không thành công', FORWARD_UNKNOWN: 'Chưa xác định kết quả chuyển tiếp',
  FORWARD_UNCONFIRMED: 'Chưa xác định kết quả', TIMEOUT: 'Quá thời gian phản hồi',
  RESOLVED: 'Giải quyết khiếu nại', REJECTED: 'Từ chối khiếu nại', CLOSED: 'Đóng khiếu nại',
  START_REVIEW: 'Bắt đầu xác minh', REQUEST_INFORMATION: 'Yêu cầu Shop bổ sung', MARK_RESOLVED: 'Giải quyết khiếu nại',
  MARK_REJECTED: 'Từ chối khiếu nại', CLOSE: 'Đóng khiếu nại',
}

const vietnam = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
  day: '2-digit', month: '2-digit', year: 'numeric',
})

function historyTime(value: string) {
  const parts = Object.fromEntries(vietnam.formatToParts(new Date(value)).map(part => [part.type, part.value]))
  return parts.hour + ':' + parts.minute + ' · ' + parts.day + '/' + parts.month + '/' + parts.year
}

export function ComplaintHistory({ history, admin, carrier, name }: {
  history: ComplaintDetail['history']; admin: boolean; carrier?: string; name?: string | null
}) {
  const ordered = [...history].sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt)
    || a.id.localeCompare(b.id, 'en', { numeric: true }))
  const firstResult = ordered.find(e => e.eventType === 'RESOLVED')
  return <Card className="space-y-4"><h3 className="flex items-center gap-2 font-bold"><History size={18} className="text-brand-dark" />Lịch sử xử lý</h3>
    <ol className="min-w-0">
      {ordered.map((event, index) => {
        const last = index === ordered.length - 1
        let title = eventLabels[event.eventType] ?? 'Ghi nhận xử lý'
        if (event.eventType === 'STATUS_CHANGED') title = event.fromStatus === 'WAITING_CUSTOMER'
          ? 'Xác nhận thông tin bổ sung' : event.fromStatus === 'OPEN' ? 'Bắt đầu xác minh' : 'Xem xét lại khiếu nại'
        if (event.eventType === 'RESOLVED' && event !== firstResult) title = 'Giải quyết lại'
        if (event.eventType === 'EVIDENCE_ADDED' && event.actorType === 'CUSTOMER') title = 'Shop bổ sung chứng từ'
        if (event.eventType === 'CARRIER_RESPONSE' && carrier) title = 'Phản hồi từ ' + carrier
        if (event.eventType === 'FORWARD_UNKNOWN' && event.actualForwardingChannel && event.actualForwardingChannel !== 'GHN_API')
          title = 'Liên hệ hãng vận chuyển'
        const assigned = admin && event.assigneeId && (event.eventType === 'ACCEPTED_ASSIGNED'
          ? (name || 'CSKH') + ' #' + event.assigneeId + ' bắt đầu xác minh.' : 'CSKH #' + event.assigneeId)
        const note = [assigned, admin && event.actualForwardingChannel, event.message].filter(Boolean).join(' · ')
        return <li key={event.id} className="relative pb-4 pl-8 text-sm last:pb-0">
          {!last && <span aria-hidden="true" className="absolute top-6 -bottom-0 left-[9px] w-px bg-border" />}
          <CircleCheck aria-hidden="true" size={19} className={'absolute top-0.5 left-0 ' + (last ? 'text-brand-dark' : 'text-muted-foreground')} />
          <strong className="block text-base">{title}</strong>
          <time className="block text-xs text-muted-foreground" dateTime={event.occurredAt}>{historyTime(event.occurredAt)}</time>
          {note && <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{note}</p>}
        </li>
      })}
    </ol>
  </Card>
}

export function EvidencePanel({ scope, id, evidence, downloadBlob, canUpload, collapsed = false }: {
  scope: FeatureScope; id: string; evidence: Evidence[]; downloadBlob?: DownloadBlob; canUpload: boolean; collapsed?: boolean
}) {
  const [expanded, setExpanded] = useState(!collapsed)
  const [file, setFile] = useState<File | null>(null)
  const [note, setNote] = useState('')
  const [inputVersion, setInputVersion] = useState(0)
  const invalidate = useInvalidateComplaints(scope)
  const upload = useOperation((value: File) => complaintService.upload(id, value, note, evidence.length), async () => {
    setExpanded(!collapsed); setFile(null); setNote(''); setInputVersion((version) => version + 1)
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
  if (!canUpload && !evidence.length) return null
  return <Card className="min-w-0 space-y-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="flex items-center gap-2 font-bold"><Paperclip size={18} className="text-brand-dark" />Chứng từ</h3><Badge>{evidence.length} / 5 tệp</Badge></div>
    {evidence.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có chứng từ.</p> : <ul className="divide-y divide-border">
      {evidence.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><div className="flex min-w-0 items-start gap-2"><FileText className="size-4 shrink-0 text-brand-dark" aria-hidden="true" /><div className="min-w-0"><p className="break-all text-sm font-medium">{item.fileName}</p><p className="text-xs text-muted-foreground">{formatInteger(item.fileSizeBytes)} byte · {formatDate(item.uploadedAt)}</p>{item.note && <p className="break-words text-xs">{item.note}</p>}</div></div>
        <Button variant="outline" disabled={!downloadAllowed || download.isPending} onClick={() => download.submit(item)} aria-label={`Tải ${item.fileName}`}><Download className="size-4" aria-hidden="true" />Tải</Button></li>)}
    </ul>}
    {evidence.length > 0 && !downloadAllowed && <Alert title="Tải chứng từ đang chờ tích hợp" tone="warning">HTTP client chung cần hỗ trợ tải file xác thực.</Alert>}
    {download.error && <Alert title="Không thể tải chứng từ" tone="error">{errorText(download.error)}</Alert>}
    {collapsed && canUpload && evidence.length < 5 && <Button variant="outline" disabled={upload.isPending} aria-expanded={expanded}
      onClick={() => { upload.reset(); setExpanded(!expanded); setFile(null); setNote('') }}>{expanded ? 'Hủy thêm chứng từ' : 'Bổ sung chứng từ'}</Button>}
    {canUpload && expanded && evidence.length < 5 && <form className="grid gap-3 rounded-lg border border-dashed border-border bg-muted/40 p-4" onSubmit={(event) => { event.preventDefault(); if (file) upload.submit(file) }}>
      <Field label="Tệp chứng từ" hint="PDF, JPG, JPEG hoặc PNG · tối đa 5 MB mỗi tệp, 5 tệp mỗi khiếu nại">{(inputId, hintId) => <Input key={inputVersion} id={inputId} aria-describedby={hintId} type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={upload.isPending} onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)} required />}</Field>
      <Field label="Ghi chú chứng từ (tùy chọn)">{(inputId) => <Textarea id={inputId} value={note} onChange={(event) => setNote(event.target.value)} disabled={upload.isPending} />}</Field>
      <Button className="justify-self-start" type="submit" disabled={!file || upload.isPending}>{upload.isPending ? 'Đang tải lên…' : 'Tải chứng từ lên'}</Button>
    </form>}
    {upload.error && <Alert title="Chứng từ chưa được tải lên" tone="error">{errorText(upload.error)} Khiếu nại vẫn được lưu.</Alert>}
    {upload.isSuccess && <Alert title="Đã tải chứng từ lên" tone="success" />}
  </Card>
}

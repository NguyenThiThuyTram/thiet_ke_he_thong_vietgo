import { useId, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { FileText, UploadCloud, X } from 'lucide-react'
import { Alert, Button } from '@/components/ui'
import { selectFiles, uploadBatch, type UploadReport } from './upload-batch'
import { errorText, formatInteger } from './feature-utils'
import type { FeatureScope } from './feature-ui'
import { useInvalidateComplaints, useOperation } from './queries'
import { complaintService } from './service'

export function Attachments({ files, onChange, disabled }: { files: File[]; onChange: (files: File[]) => void; disabled: boolean }) {
  const id = useId()
  const [errors, setErrors] = useState<string[]>([])
  function add(incoming: FileList | null) {
    if (disabled || !incoming?.length) return
    const selection = selectFiles(files, Array.from(incoming))
    setErrors(selection.errors)
    onChange(selection.files)
  }
  return <fieldset disabled={disabled} className="min-w-0 space-y-3">
    <legend className="mb-2 text-sm font-semibold">Chứng từ đính kèm (không bắt buộc)</legend>
    <label className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed border-input bg-muted/40 p-5 text-center hover:bg-accent focus-within:ring-2 focus-within:ring-ring"
      onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); add(e.dataTransfer.files) }}>
      <UploadCloud aria-hidden="true" className="mb-1 text-brand-dark" />
      <span className="text-sm"><strong className="text-brand-dark">Chọn tệp</strong> hoặc kéo thả tệp vào đây</span>
      <input type="file" multiple accept=".pdf,.jpeg,.jpg,.png" className="sr-only" aria-label="Chọn chứng từ" aria-describedby={id}
        onChange={e => { add(e.currentTarget.files); e.currentTarget.value = '' }} />
      <span id={id} className="text-xs text-muted-foreground">PDF, JPG, JPEG, PNG · Tối đa 5 MB mỗi tệp</span>
    </label>
    <p role="status" className="text-right text-xs font-semibold">{files.length}/5 tệp</p>
    {errors.length > 0 && <Alert tone="error" title="Một số tệp chưa được chọn">{errors.map((item, i) => <p key={i} className="wrap-anywhere">{item}</p>)}</Alert>}
    <ul className="divide-y divide-border">{files.map(file => <li key={file.name} className="flex items-center gap-2 py-1 text-sm">
      <FileText size={17} className="shrink-0 text-brand-dark" aria-hidden="true" />
      <span className="min-w-0 flex-1 wrap-anywhere">{file.name}</span>
      <span className="text-xs text-muted-foreground">{formatInteger(String(file.size))} byte</span>
      <Button type="button" variant="ghost" aria-label={'Xóa ' + file.name} onClick={() => { onChange(files.filter(f => f !== file)); setErrors([]) }}>
        <X size={16} aria-hidden="true" />
      </Button>
    </li>)}</ul>
  </fieldset>
}

export function UploadSummary({ scope, id, canUpload }: { scope: FeatureScope; id: string; canUpload: boolean }) {
  const client = useQueryClient()
  const key = [...scope.key, 'upload-report', id]
  const [report, setReport] = useState(() => client.getQueryData<UploadReport>(key))
  const invalidate = useInvalidateComplaints(scope)
  const [step, setStep] = useState(0)
  const retry = useOperation(async (files: File[]) => {
    const { ticket, evidence } = await complaintService.detail(id)
    if (!['OPEN', 'WAITING_CUSTOMER'].includes(ticket.status)) throw new Error('Khiếu nại không còn nhận chứng từ.')
    return uploadBatch(id, files, evidence, setStep)
  }, async next => {
    const updated = { sent: [...(report?.sent ?? []), ...next.sent], failed: next.failed }
    client.setQueryData(key, updated)
    setReport(updated)
    setStep(0)
    await invalidate()
  })
  if (!report) return <Alert tone="success" title="Đã lưu khiếu nại">Bạn có thể xem chứng từ và lịch sử bên dưới.</Alert>
  return <Alert tone={report.failed.length ? 'warning' : 'success'} title="Đã lưu khiếu nại">
    {report.sent.length > 0 && <p>Đã tải lên: {report.sent.join(', ')}</p>}
    {report.failed.map(({ file, reason }) => <p key={file.name}>Chưa xác nhận tải lên {file.name} · {reason}</p>)}
    {retry.error && <p>{errorText(retry.error)}</p>}
    {canUpload && report.failed.length > 0 && <Button className="mt-2" variant="outline" loading={retry.isPending}
      onClick={() => retry.submit(report.failed.map(item => item.file))}>
      {retry.isPending ? 'Đang kiểm tra và tải lại ' + step + '/' + report.failed.length : 'Thử lại các tệp lỗi'}
    </Button>}
  </Alert>
}

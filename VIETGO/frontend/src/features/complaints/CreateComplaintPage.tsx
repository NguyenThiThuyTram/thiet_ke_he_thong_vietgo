import { useQueryClient } from '@tanstack/react-query'
import { Attachments } from './ComplaintAttachments'
import { uploadBatch } from './upload-batch'
import { useEffect, useRef, useState } from 'react'
import { Package } from 'lucide-react'
import { useBeforeUnload, useBlocker, useNavigate, useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Alert, Button, Card, ConfirmationDialog, EmptyState, Input, Select, Textarea } from '@/components/ui'
import { FeatureBoundary, Field, LoadState, ResultPagination, type FeatureProps, type FeatureScope } from './feature-ui'
import { errorText } from './feature-utils'
import { useInvalidateComplaints, useOperation, useShipmentChoices } from './queries'
import { complaintService } from './service'
import { BackToComplaints, ShopScreen } from './shop-ui'
import { finishAttempt, normalizeComplaint, pendingAttempt, reserveAttempt, validateEvidence, validDbId } from './submission'
import { categories, type Category, type ComplaintInput } from './types'

export function CreateComplaintPage(props: FeatureProps = {}) {
  const [params] = useSearchParams()
  const rawId = params.get('shipmentId')
  const shipmentId = rawId && validDbId(rawId) ? rawId : ''
  return <FeatureBoundary {...props}>{scope => <ShopScreen>
    <BackToComplaints />
    <PageHeader title="Tạo khiếu nại" description="Chọn vận đơn và mô tả sự việc. Đính kèm chứng từ nếu có." />
    {rawId && !shipmentId && <Alert title="Mã vận đơn trong liên kết không hợp lệ" tone="warning">Hãy chọn vận đơn từ danh sách.</Alert>}
    <CreateComplaintForm key={shipmentId} scope={scope} shipmentId={shipmentId} />
  </ShopScreen>}</FeatureBoundary>
}

function CreateComplaintForm({ scope, shipmentId }: { scope: FeatureScope; shipmentId: string }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const client = useQueryClient()
  const [files, setFiles] = useState<File[]>([])
  const [step, setStep] = useState(0)
  const saved = useRef(false)
  const [shipPage, setShipPage] = useState(1)
  const [input, setInput] = useState<ComplaintInput>({ shipmentId, category: 'DELAYED', description: '' })
  const draftScope = `${scope.key[1]}:${scope.userId}`
  const [pending, setPending] = useState(() => { try { return pendingAttempt(draftScope) } catch { return null } })
  const [confirmReset, setConfirmReset] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const active = useRef(false)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  const shipments = useShipmentChoices(scope, shipPage)
  const invalidate = useInvalidateComplaints(scope)
  const create = useOperation(async (form: ComplaintInput) => {
    const normalized = normalizeComplaint(form)
    files.forEach((file, index) => validateEvidence(file, index))
    const key = await reserveAttempt(draftScope, normalized)
    if (!active.current) throw new Error('Phiên biểu mẫu đã thay đổi. Hãy mở lại để tiếp tục.')
    setPending(pendingAttempt(draftScope))
    const ticket = await complaintService.create(normalized, key)
    try { finishAttempt(draftScope, key) } catch { /* A stored key can still safely replay the confirmed request. */ }
    if (files.length) {
      const report = await uploadBatch(ticket.id, files, [], setStep)
      client.setQueryData([...scope.key, 'upload-report', ticket.id], report)
    }
    return ticket
  }, async (ticket) => {
    saved.current = true
    await invalidate()
    if (!active.current) return
    const search = new URLSearchParams(params)
    search.delete('shipmentId')
    await navigate({ pathname: '/app/khieu-nai/' + ticket.id, search: search.toString() },
      { replace: true, state: { created: ticket.id } })
  })
  const dirty = Boolean(files.length || input.description || input.subject || input.category !== 'DELAYED' || input.shipmentId !== shipmentId)
  const blocker = useBlocker(() => dirty && !saved.current)
  useBeforeUnload(event => {
    if (dirty && !saved.current) {
      event.preventDefault()
      event.returnValue = true
    }
  })
  const choices = shipments.data?.items ?? []
  const chosen = choices.find(item => item.id === input.shipmentId)
  const update = <K extends keyof ComplaintInput,>(key: K, value: ComplaintInput[K]) => setInput((form) => ({ ...form, [key]: value }))
  return <Card className="max-w-4xl space-y-4">
    {blocker.state === 'blocked' && <ConfirmationDialog open title="Rời trang tạo khiếu nại?"
      description={create.isPending ? 'Yêu cầu đang được gửi. Nếu rời trang, hãy kiểm tra danh sách trước khi gửi lại.' : 'Nội dung chưa lưu sẽ bị mất nếu bạn rời trang.'}
      confirmLabel="Rời trang" onConfirm={blocker.proceed} onOpenChange={open => { if (!open) blocker.reset() }} />}
    {pending && !create.isPending && <Alert title="Có lần gửi cần đối chiếu" tone="warning"><p>Gửi lại cùng nội dung để giữ mã lần gửi, hoặc kiểm tra danh sách khiếu nại trước khi bắt đầu yêu cầu khác.</p>
      <Button type="button" className="mt-2" variant="outline" disabled={create.isPending} onClick={() => setConfirmReset(true)}>Bắt đầu yêu cầu khác</Button>
    </Alert>}
    {confirmReset && <ConfirmationDialog open onOpenChange={setConfirmReset} title="Bắt đầu một yêu cầu khác?"
      description="Hãy kiểm tra yêu cầu trước trong danh sách khiếu nại. Khi tiếp tục, biểu mẫu này sẽ dùng mã gửi mới."
      onConfirm={() => { try { if (pending) finishAttempt(draftScope, pending.key); setPending(null); create.reset() } catch { setStorageError(true) } }} />}
    {storageError && <Alert title="Không thể cập nhật mã lần gửi đã lưu" tone="error" />}
    <LoadState loading={shipments.isPending} error={shipments.error} retry={() => void shipments.refetch()} />
    {shipments.data && shipments.data.total === 0 && !shipmentId && <EmptyState title="Chưa có vận đơn để khiếu nại" />}
    <form aria-busy={create.isPending} className="grid gap-4" onSubmit={(event) => { event.preventDefault(); create.submit(input) }}>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Vận đơn">{(id) => <Select id={id} value={input.shipmentId} onChange={(event) => update('shipmentId', event.target.value)} required disabled={create.isPending}>
          <option value="">Chọn vận đơn</option>
          {input.shipmentId && !choices.some((shipment) => shipment.id === input.shipmentId) && <option value={input.shipmentId}>Vận đơn {input.shipmentId}</option>}
          {choices.map((shipment) => <option key={shipment.id} value={shipment.id}>{shipment.vietgoTrackingCode} · {shipment.carrier}</option>)}
        </Select>}</Field>
        <Field label="Loại khiếu nại">{(id) => <Select id={id} value={input.category} onChange={(event) => update('category', event.target.value as Category)} disabled={create.isPending}>
          {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>}</Field>
      </div>
      {chosen && <div className="flex flex-wrap items-center gap-3 rounded-lg bg-accent p-3 text-sm text-brand-dark">
        <Package size={18} /><strong className="break-all">{chosen.vietgoTrackingCode}</strong>{chosen.carrier} · {chosen.carrierTrackingCode ?? 'Chưa có mã hãng'}
      </div>}
      {shipments.data && shipments.data.total > shipments.data.pageSize && <ResultPagination data={shipments.data} onChange={setShipPage} />}
      <Field label="Tiêu đề (tùy chọn)" hint="Tối đa 200 ký tự. Nếu để trống, tiêu đề được chọn theo loại khiếu nại.">{(id, hintId) => <Input id={id} aria-describedby={hintId} maxLength={200} value={input.subject ?? ''} onChange={(event) => update('subject', event.target.value)} disabled={create.isPending} />}</Field>
      <Field label="Mô tả khiếu nại">{(id) => <Textarea id={id} rows={6} placeholder="Sự việc xảy ra khi nào? Bạn cần CSKH hỗ trợ điều gì?" required value={input.description} onChange={(event) => update('description', event.target.value)} disabled={create.isPending} />}</Field>
      <Attachments files={files} onChange={setFiles} disabled={create.isPending} />
      {create.error && <Alert title="Chưa thể xác nhận tạo khiếu nại" tone="error">{errorText(create.error)}</Alert>}
      <div className="flex items-center justify-end gap-6 border-t border-border pt-4">
        <BackToComplaints cancel />
        <Button type="submit" loading={create.isPending} disabled={!input.shipmentId || !input.description.trim()}>{create.isPending ? (step ? 'Đang tải chứng từ ' + step + '/' + files.length : 'Đang gửi…') : 'Gửi khiếu nại'}</Button>
      </div>
    </form>
  </Card>
}

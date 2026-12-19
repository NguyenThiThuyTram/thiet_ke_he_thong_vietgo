import { useEffect, useRef, useState } from 'react'
import { Plus, Package, MessageSquarePlus } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Alert, Button, Card, ConfirmationDialog, EmptyState, Input, Select, Textarea, Toast } from '@/components/ui'
import { ComplaintDetailPanel, ComplaintList } from './complaint-view'
import { FeatureBoundary, Field, LoadState, ResultPagination, type FeatureProps, type FeatureScope } from './feature-ui'
import { errorText } from './feature-utils'
import { useInvalidateComplaints, useOperation, useShipmentChoices } from './queries'
import { complaintService } from './service'
import { finishAttempt, normalizeComplaint, pendingAttempt, reserveAttempt, validDbId } from './submission'
import { categories, type Category, type ComplaintInput } from './types'

export function ComplaintsPage(props: FeatureProps = {}) {
  return <FeatureBoundary {...props}>{(scope) => <ShopComplaints scope={scope} downloadBlob={props.downloadBlob} />}</FeatureBoundary>
}

function ShopComplaints({ scope, downloadBlob }: { scope: FeatureScope; downloadBlob?: FeatureProps['downloadBlob'] }) {
  const [params] = useSearchParams()
  const fromShipment = params.get('shipmentId') ?? ''
  const shipmentId = validDbId(fromShipment) ? fromShipment : ''
  const [creating, setCreating] = useState(Boolean(shipmentId))
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  return <div className="min-w-0 space-y-5">
    <PageHeader title="Khiếu nại" description="Gửi yêu cầu hỗ trợ và theo dõi tiến độ xử lý vận đơn của bạn."
      action={<Button onClick={() => setCreating((current) => !current)} aria-expanded={creating}><Plus className="size-4" aria-hidden="true" />{creating ? 'Ẩn biểu mẫu' : 'Tạo khiếu nại'}</Button>} />
    {fromShipment && !shipmentId && <Alert title="Mã vận đơn trong liên kết không hợp lệ" tone="warning">Hãy chọn vận đơn từ danh sách khi tạo ticket.</Alert>}
    {notice && <Toast message={notice} onDismiss={() => setNotice('')} />}
    {creating && <CreateComplaintForm key={shipmentId} scope={scope} shipmentId={shipmentId} onCreated={(id) => {
      setSelected(id); setPage(1); setCreating(false); setNotice('Đã lưu khiếu nại. Bạn có thể tải chứng từ trong chi tiết ticket.')
    }} />}
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <ComplaintList scope={scope} admin={false} page={page} setPage={setPage} selected={selected} onSelect={setSelected} />
      {selected ? <ComplaintDetailPanel key={selected} scope={scope} id={selected} downloadBlob={downloadBlob}>
        {(detail) => detail.ticket.status === 'WAITING_CUSTOMER' && <CustomerUpdateForm scope={scope} id={selected} />}
      </ComplaintDetailPanel> : <EmptyState title="Chọn một khiếu nại" description="Xem lịch sử xử lý, phản hồi của CSKH và chứng từ." />}
    </div>
  </div>
}

function CreateComplaintForm({ scope, shipmentId, onCreated }: { scope: FeatureScope; shipmentId: string; onCreated: (id: string) => void }) {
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
    const key = await reserveAttempt(draftScope, normalized)
    if (!active.current) throw new Error('Phiên biểu mẫu đã thay đổi. Hãy mở lại để tiếp tục.')
    setPending(pendingAttempt(draftScope))
    const ticket = await complaintService.create(normalized, key)
    try { finishAttempt(draftScope, key) } catch { /* A stored key can still safely replay the confirmed request. */ }
    return ticket
  }, async (ticket) => { await invalidate(); onCreated(ticket.id) })
  const choices = shipments.data?.items ?? []
  const chosen = choices.find(item => item.id === input.shipmentId)
  const update = <K extends keyof ComplaintInput,>(key: K, value: ComplaintInput[K]) => setInput((form) => ({ ...form, [key]: value }))
  return <Card className="space-y-4"><h2 className="flex items-center gap-2 text-lg font-bold"><MessageSquarePlus className="text-brand-dark" size={20} />Tạo khiếu nại</h2>
    <p className="text-sm text-muted-foreground">Chọn vận đơn và mô tả sự việc. Sau khi gửi, bạn có thể đính kèm tối đa 5 chứng từ trong chi tiết ticket.</p>
    {pending && <Alert title="Có lần gửi cần đối chiếu" tone="warning"><p>Gửi lại cùng nội dung để giữ mã lần gửi, hoặc kiểm tra danh sách ticket trước khi bắt đầu yêu cầu khác.</p>
      <Button type="button" className="mt-2" variant="outline" disabled={create.isPending} onClick={() => setConfirmReset(true)}>Bắt đầu yêu cầu khác</Button>
    </Alert>}
    {confirmReset && <ConfirmationDialog open onOpenChange={setConfirmReset} title="Bắt đầu một yêu cầu khác?"
      description="Hãy kiểm tra yêu cầu trước trong danh sách ticket. Khi tiếp tục, biểu mẫu này sẽ dùng mã gửi mới."
      onConfirm={() => { try { if (pending) finishAttempt(draftScope, pending.key); setPending(null); create.reset() } catch { setStorageError(true) } }} />}
    {storageError && <Alert title="Không thể cập nhật mã lần gửi đã lưu" tone="error" />}
    <LoadState loading={shipments.isPending} error={shipments.error} retry={() => void shipments.refetch()} />
    {shipments.data && shipments.data.total === 0 && !shipmentId && <EmptyState title="Chưa có vận đơn để khiếu nại" />}
    <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); create.submit(input) }}>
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
        <Package size={18} /><strong>{chosen.vietgoTrackingCode}</strong>{chosen.carrier} · {chosen.carrierTrackingCode ?? 'Chưa có mã hãng'}
      </div>}
      {shipments.data && shipments.data.total > shipments.data.pageSize && <ResultPagination data={shipments.data} onChange={setShipPage} />}
      <Field label="Tiêu đề (tùy chọn)" hint="Tối đa 200 ký tự. Nếu để trống, tiêu đề được chọn theo loại khiếu nại.">{(id, hintId) => <Input id={id} aria-describedby={hintId} maxLength={200} value={input.subject ?? ''} onChange={(event) => update('subject', event.target.value)} disabled={create.isPending} />}</Field>
      <Field label="Mô tả khiếu nại">{(id) => <Textarea id={id} rows={4} placeholder="Sự việc xảy ra khi nào? Bạn cần CSKH hỗ trợ điều gì?" required value={input.description} onChange={(event) => update('description', event.target.value)} disabled={create.isPending} />}</Field>
      {create.error && <Alert title="Chưa thể xác nhận tạo khiếu nại" tone="error">{errorText(create.error)}</Alert>}
      <Button type="submit" className="justify-self-start" disabled={create.isPending || !input.shipmentId || !input.description.trim()}>{create.isPending ? 'Đang gửi…' : 'Gửi khiếu nại'}</Button>
    </form>
  </Card>
}

function CustomerUpdateForm({ scope, id }: { scope: FeatureScope; id: string }) {
  const [message, setMessage] = useState('')
  const invalidate = useInvalidateComplaints(scope)
  const mutation = useOperation((value: string) => complaintService.update(id, value), async () => { setMessage(''); await invalidate() })
  return <Card className="space-y-3"><h3 className="font-bold">Bổ sung thông tin cho CSKH</h3>
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (message.trim()) mutation.submit(message.trim()) }}>
      <Field label="Nội dung bổ sung">{(inputId) => <Textarea id={inputId} required value={message} onChange={(event) => setMessage(event.target.value)} disabled={mutation.isPending} />}</Field>
      <Button type="submit" disabled={!message.trim() || mutation.isPending}>Gửi bổ sung</Button>
    </form>
    {mutation.error && <Alert title="Chưa ghi nhận bổ sung" tone="error">{errorText(mutation.error)}</Alert>}
    {mutation.isSuccess && <Alert title="Đã ghi nhận nội dung bổ sung" tone="success">CSKH sẽ kiểm tra và cập nhật trạng thái xử lý.</Alert>}
  </Card>
}

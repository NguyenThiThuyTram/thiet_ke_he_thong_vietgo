import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Alert, Button, Card, Input, Label, Pagination, Select, Spinner } from '@/components/ui'
import { env } from '@/config/env'
import { QuotesPage } from '@/features/quotes/QuotesPage'
import { quoteFromDraft, repeatBoxApi, type Occurrence, type Plan, type Template } from './repeatbox.service'

const repeatBoxKey = ['repeatbox']
const dateLabel = (date: string) => date.split('-').reverse().join('/')
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const planLabels = { ACTIVE: 'Đang chạy', PAUSED: 'Tạm dừng', ENDED: 'Đã kết thúc' }
const occurrenceLabels = { DRAFT_READY: 'Có bản nháp', SKIPPED: 'Đã bỏ qua', SHIPMENT_CREATED: 'Đã tạo vận đơn' }

export function RepeatBoxPage() {
  if (env.apiMode === 'mock') return <Alert title="RepeatBox">Bật chế độ API để tạo và quản lý lịch gửi hàng.</Alert>
  return <RepeatBoxWorkspace />
}

function RepeatBoxWorkspace() {
  const client = useQueryClient()
  const [templatePage, setTemplatePage] = useState(1)
  const [planPage, setPlanPage] = useState(1)
  const [editTemplate, setEditTemplate] = useState<Template | 'new'>()
  const [editPlan, setEditPlan] = useState<Plan | 'new'>()
  const [planId, setPlanId] = useState<string>()
  const templates = useQuery({ queryKey: [...repeatBoxKey, 'templates', templatePage], queryFn: ({ signal }) => repeatBoxApi.templates(templatePage, signal) })
  const plans = useQuery({ queryKey: [...repeatBoxKey, 'plans', planPage], queryFn: ({ signal }) => repeatBoxApi.plans(planPage, signal) })
  const invalidate = () => client.invalidateQueries({ queryKey: repeatBoxKey })

  return <div className="space-y-5">
    <PageHeader title="RepeatBox" description="Lưu mẫu gửi hàng, lập lịch và xác nhận vận đơn từ bản nháp đến hạn." />
    {editTemplate && <TemplateForm key={editTemplate === 'new' ? 'new' : editTemplate.id}
      template={editTemplate === 'new' ? undefined : editTemplate} onClose={() => setEditTemplate(undefined)}
      onSave={async () => { setEditTemplate(undefined); setTemplatePage(1); await invalidate() }} />}
    {editPlan && <PlanForm key={editPlan === 'new' ? 'new' : editPlan.id} templates={templates.data?.items ?? []}
      plan={editPlan === 'new' ? undefined : editPlan} onClose={() => setEditPlan(undefined)}
      onSave={async plan => { setEditPlan(undefined); setPlanPage(1); setPlanId(plan.id); await invalidate() }} />}
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="space-y-3">
        <div className="flex items-center justify-between gap-2"><h2 className="font-bold">Mẫu gửi hàng</h2>
          <Button variant="outline" onClick={() => setEditTemplate('new')}>Thêm mẫu</Button></div>
        {templates.isPending && <Spinner />}
        {templates.isError && <Alert title="Không tải được mẫu gửi hàng" tone="error" />}
        {templates.data?.total === 0 && <p className="text-sm text-muted-foreground">Chưa có mẫu gửi hàng.</p>}
        <ul className="divide-y divide-border">{templates.data?.items.map(template => <li key={template.id} className="flex items-center justify-between gap-3 py-2">
          <div><p className="font-medium">{template.name}</p><p className="text-sm text-muted-foreground">{template.receiver.name} · {template.parcel.weightGrams} g</p></div>
          <Button variant="ghost" onClick={() => setEditTemplate(template)}>Sửa mẫu</Button>
        </li>)}</ul>
        {templates.data && templates.data.total > templates.data.pageSize && <Pagination page={templatePage}
          totalPages={Math.ceil(templates.data.total / templates.data.pageSize)} onPageChange={setTemplatePage} />}
      </Card>
      <Card className="space-y-3">
        <div className="flex items-center justify-between gap-2"><h2 className="font-bold">Kế hoạch của shop</h2>
          <Button disabled={!templates.data?.items.length} variant="outline" onClick={() => setEditPlan('new')}>Tạo kế hoạch</Button></div>
        {plans.isPending && <Spinner />}
        {plans.isError && <Alert title="Không tải được kế hoạch" tone="error" />}
        {plans.data?.total === 0 && <p className="text-sm text-muted-foreground">Chưa có kế hoạch. Tạo mẫu trước khi lập lịch.</p>}
        <ul className="divide-y divide-border">{plans.data?.items.map(plan => <li key={plan.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
          <div><p className="font-medium">{plan.name}</p><p className="text-sm text-muted-foreground">{planLabels[plan.status]}{plan.nextRunDate && ' · Kỳ tiếp theo ' + dateLabel(plan.nextRunDate)}</p></div>
          <div className="flex gap-1"><Button variant="ghost" onClick={() => setEditPlan(plan)}>Sửa</Button>
            <Button variant="outline" onClick={() => setPlanId(plan.id)} aria-pressed={planId === plan.id}>Xem kỳ gửi</Button></div>
        </li>)}</ul>
        {plans.data && plans.data.total > plans.data.pageSize && <Pagination page={planPage}
          totalPages={Math.ceil(plans.data.total / plans.data.pageSize)} onPageChange={setPlanPage} />}
      </Card>
    </div>
    {planId && <Occurrences key={planId} planId={planId} plan={plans.data?.items.find(item => item.id === planId)} />}
  </div>
}

function TemplateForm({ template, onClose, onSave }: { template?: Template; onClose(): void; onSave(): Promise<void> }) {
  const [name, setName] = useState(template?.name ?? '')
  return <Card className="space-y-4">
    <div className="flex items-end gap-3"><div className="flex-1"><Label htmlFor="repeat-template-name">Tên mẫu gửi</Label>
      <Input id="repeat-template-name" value={name} maxLength={150} onChange={event => setName(event.target.value)} /></div>
      <Button variant="ghost" onClick={onClose}>Hủy</Button></div>
    <QuotesPage initialInput={template && quoteFromDraft(template)} save={{ title: template ? 'Sửa mẫu gửi hàng' : 'Thêm mẫu gửi hàng', button: 'Lưu mẫu',
      submit: async input => {
        if (!name.trim()) throw new Error('Nhập tên mẫu')
        await repeatBoxApi.saveTemplate({ ...quoteFromDraft(input), name: name.trim() }, template?.id)
        await onSave()
      } }} />
  </Card>
}

function PlanForm({ templates, plan, onClose, onSave }: { templates: Template[]; plan?: Plan; onClose(): void; onSave(plan: Plan): Promise<void> }) {
  const [frequency, setFrequency] = useState<'WEEKLY' | 'MONTHLY'>(plan?.frequency ?? 'WEEKLY')
  const save = useMutation({ mutationFn: async (form: FormData) => repeatBoxApi.savePlan({
    templateId: String(form.get('templateId')), name: String(form.get('name')).trim(), frequency,
    startDate: String(form.get('start')), endDate: String(form.get('end')) || undefined,
    ...(frequency === 'WEEKLY' ? { dayOfWeek: Number(form.get('day')) } : { dayOfMonth: Number(form.get('day')) }),
  }, plan?.id), onSuccess: onSave })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    save.mutate(new FormData(event.currentTarget))
  }
  return <Card className="space-y-4">
    <h2 className="text-lg font-bold">{plan ? 'Sửa kế hoạch' : 'Lập lịch gửi hàng'}</h2>
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor="repeat-plan-name">Tên kế hoạch</Label><Input id="repeat-plan-name" name="name" required maxLength={150} defaultValue={plan?.name} /></div>
        <div><Label htmlFor="repeat-plan-template">Mẫu gửi hàng</Label><Select id="repeat-plan-template" name="templateId" required defaultValue={plan?.templateId ?? ''}>
          <option value="">Chọn mẫu gửi</option>
          {plan && !templates.some(template => template.id === plan.templateId) && <option value={plan.templateId}>Mẫu hiện tại</option>}
          {templates.filter(template => template.isActive).map(template => <option key={template.id} value={template.id}>{template.name}</option>)}
        </Select></div>
        <div><Label htmlFor="repeat-plan-frequency">Tần suất</Label><Select id="repeat-plan-frequency" value={frequency}
          onChange={event => setFrequency(event.target.value === 'MONTHLY' ? 'MONTHLY' : 'WEEKLY')}>
          <option value="WEEKLY">Hằng tuần</option><option value="MONTHLY">Hằng tháng</option></Select></div>
        <div><Label htmlFor="repeat-plan-day">Ngày chạy</Label>{frequency === 'WEEKLY'
          ? <Select id="repeat-plan-day" name="day" defaultValue={plan?.dayOfWeek ?? 1}>
            {['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'].map((title, i) => <option key={title} value={i + 1}>{title}</option>)}
          </Select>
          : <Input id="repeat-plan-day" name="day" type="number" min={1} max={31} defaultValue={plan?.dayOfMonth ?? 1} required />}</div>
        <div><Label htmlFor="repeat-plan-start">Ngày bắt đầu</Label><Input id="repeat-plan-start" name="start" type="date" required defaultValue={plan?.startDate ?? today()} /></div>
        <div><Label htmlFor="repeat-plan-end">Ngày kết thúc (tùy chọn)</Label><Input id="repeat-plan-end" name="end" type="date" defaultValue={plan?.endDate ?? ''} /></div>
      </div>
      {save.isError && <Alert title="Chưa lưu được kế hoạch" tone="error">Kiểm tra mẫu, tần suất và khoảng ngày.</Alert>}
      <div className="flex gap-2"><Button type="submit" loading={save.isPending}>Lưu kế hoạch</Button><Button variant="ghost" type="button" onClick={onClose}>Hủy</Button></div>
    </form>
  </Card>
}

function Occurrences({ planId, plan }: { planId: string; plan?: Plan }) {
  const client = useQueryClient()
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<Occurrence>()
  const rows = useQuery({ queryKey: [...repeatBoxKey, 'occurrences', planId, page],
    queryFn: ({ signal }) => repeatBoxApi.occurrences(planId, page, signal) })
  const invalidate = () => client.invalidateQueries({ queryKey: repeatBoxKey })
  const skip = useMutation({ mutationFn: repeatBoxApi.skip, onSuccess: invalidate })
  const changeStatus = useMutation({
    mutationFn: (status: 'ACTIVE' | 'PAUSED') => repeatBoxApi.planStatus(planId, status), onSuccess: invalidate,
  })
  return <Card className="space-y-4">
    <div className="flex items-center justify-between gap-2"><h2 className="font-bold">Kỳ gửi{plan && ' · ' + plan.name}</h2>
      {plan && plan.status !== 'ENDED' && <Button variant="outline" loading={changeStatus.isPending}
        onClick={() => changeStatus.mutate(plan.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')}>
        {plan.status === 'ACTIVE' ? 'Tạm dừng lịch' : 'Tiếp tục lịch'}</Button>}</div>
    {rows.isPending && <Spinner />}
    {rows.data?.total === 0 && <p className="text-sm text-muted-foreground">Chưa có kỳ đến hạn.</p>}
    {rows.isError && <Alert title="Không tải được kỳ gửi" tone="error" />}
    {(skip.isError || changeStatus.isError) && <Alert title="Chưa cập nhật được kỳ gửi hoặc kế hoạch" tone="error" />}
    <ul className="divide-y divide-border">{rows.data?.items.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div><p className="font-medium">{dateLabel(row.scheduledFor)}</p><p className="text-sm text-muted-foreground">{occurrenceLabels[row.status]}</p></div>
      {row.status === 'DRAFT_READY' && <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={() => skip.mutate(row.id)} disabled={skip.isPending}>Bỏ qua kỳ</Button>
        <Button variant="outline" onClick={() => setEditing(row)}>Sửa bản nháp</Button>
        <Button asChild><Link to={'/app/tao-van-don?occurrenceId=' + encodeURIComponent(row.id)}>Lấy báo giá</Link></Button>
      </div>}
      {row.shipmentId && <Button variant="outline" asChild><Link to={'/app/van-don/' + encodeURIComponent(row.shipmentId)}>Xem vận đơn</Link></Button>}
    </li>)}</ul>
    {rows.data && rows.data.total > rows.data.pageSize && <Pagination page={page}
      totalPages={Math.ceil(rows.data.total / rows.data.pageSize)} onPageChange={setPage} />}
    {editing && <section className="space-y-4 border-t border-border pt-4">
      <Button variant="ghost" onClick={() => setEditing(undefined)}>Hủy sửa</Button>
      <QuotesPage key={editing.id} initialInput={quoteFromDraft(editing.draft)} save={{ title: 'Sửa bản nháp', button: 'Lưu bản nháp',
        submit: async input => { await repeatBoxApi.draft(editing.id, quoteFromDraft(input)); setEditing(undefined); await invalidate() } }} />
    </section>}
  </Card>
}

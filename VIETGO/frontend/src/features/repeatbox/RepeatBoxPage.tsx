import { useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { CalendarClock, CalendarDays, PauseCircle, Plus, ChevronRight, Package, Pencil, ArrowRight } from 'lucide-react'
import './repeatbox.css'
import { PageHeader } from '@/components/common/PageHeader'
import { Alert, Button, Card, Input, Label, Pagination, Select, Spinner } from '@/components/ui'
import { useSession } from '@/features/auth/session'
import { DueQuote } from './DueQuote'
import { QuotesPage } from '@/features/quotes/QuotesPage'
import { quoteFromDraft, repeatBoxApi, type Occurrence, type Plan, type Template } from './repeatbox.service'

const repeatBoxKey = ['repeatbox']
const dateLabel = (date: string) => date.split('-').reverse().join('/')
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const planLabels = { ACTIVE: 'Đang chạy', PAUSED: 'Tạm dừng', ENDED: 'Đã kết thúc' }
const occurrenceLabels = { DRAFT_READY: 'Có bản nháp', SKIPPED: 'Đã bỏ qua', SHIPMENT_CREATED: 'Đã tạo vận đơn' }

export function RepeatBoxPage() {
  return <RepeatBoxWorkspace />
}

function RepeatBoxWorkspace() {
  const client = useQueryClient()
  const [templatePage, setTemplatePage] = useState(1)
  const [planPage, setPlanPage] = useState(1)
  const navigate = useNavigate()
  const session = useSession()?.session
  const scope = session?.user.id ?? ''
  const [action = '', id = ''] = useLocation().pathname.replace(/^\/app\/repeatbox\/?/, '').split('/')
  const base = '/app/repeatbox'
  const go = (suffix = '') => navigate(base + suffix)
  const templateDetail = useQuery({queryKey: [...repeatBoxKey, scope, 'template', id], queryFn: ({signal}) => repeatBoxApi.template(id, signal), enabled: !!id && ['suamau','mau'].includes(action)})
  const planDetail = useQuery({queryKey: [...repeatBoxKey, scope, 'plan', id], queryFn: ({signal}) => repeatBoxApi.plan(id, signal), enabled: !!id && ['suakehoach','kehoach'].includes(action)})
  const editTemplate = action === 'themmau' ? 'new' : ['suamau','mau'].includes(action) ? templateDetail.data : undefined
  const editPlan = action === 'taokehoach' ? 'new' : action === 'suakehoach' ? planDetail.data : undefined
  const planId = action === 'kehoach' ? id : undefined
  const overview = useQuery({queryKey: [...repeatBoxKey, scope, 'overview'], queryFn: ({signal}) => repeatBoxApi.overview(signal), enabled: !action, refetchInterval: 60000})
  const templates = useQuery({ queryKey: [...repeatBoxKey, scope, 'templates', templatePage], queryFn: ({ signal }) => repeatBoxApi.templates(templatePage, signal) })
  const plans = useQuery({ queryKey: [...repeatBoxKey, scope, 'plans', planPage], queryFn: ({ signal }) => repeatBoxApi.plans(planPage, signal) })
  const invalidate = () => client.invalidateQueries({ queryKey: repeatBoxKey })

  const dashboard = overview.data
  const date = dashboard?.today ?? today()
  const sevenDays = new Date(Date.parse(date + 'T00:00:00Z') + 7 * 86400000).toISOString().slice(0, 10)
  const dueToday = dashboard?.due.filter(row => row.scheduledFor === date) ?? []
  const overdue = dashboard?.due.filter(row => row.scheduledFor < date) ?? []
  const nextSeven = dashboard?.upcoming.filter(plan => plan.nextRunDate && plan.nextRunDate <= sevenDays) ?? []
  const [showAllUpcoming, setShowAllUpcoming] = useState(false)
  return <div className="space-y-5">
    {!action ? <div className="rb-heading"><div><h1>RepeatBox</h1><p>Quản lý và tự động hóa gửi hàng định kỳ</p></div>
      <Button disabled={!templates.data?.items.length} onClick={() => go('/taokehoach')}><Plus size={18}/> Tạo kế hoạch</Button></div> :
      <PageHeader title="RepeatBox" description="Quản lý mẫu gửi hàng và kế hoạch định kỳ." />}
    {action && <Button variant="outline" onClick={() => go()}>Về RepeatBox</Button>}
    {((['suamau','mau'].includes(action) && templateDetail.isError) || (['suakehoach','kehoach'].includes(action) && planDetail.isError)) && <Alert tone="error" title="Không tải được đối tượng" />}
    {!action && <section className="rb-dashboard">
      {overview.isError && <Alert tone="error" title="Không tải được thông báo kỳ gửi"><Button variant="outline" onClick={() => void overview.refetch()}>Thử lại</Button></Alert>}
      <div className="rb-kpis" aria-label="Tổng quan RepeatBox">
        <Kpi icon={<CalendarClock size={22}/>} label="Đến hạn hôm nay" value={dashboard ? dueToday.length : undefined} tone="amber" />
        <Kpi icon={<CalendarDays size={22}/>} label="Trong 7 ngày tới" value={dashboard ? nextSeven.length : undefined} tone="teal" />
        <Kpi icon={<PauseCircle size={22}/>} label="Đang tạm dừng" value={dashboard?.pausedCount} tone="slate" />
      </div>
      {overview.isPending && <Spinner />}
      {dashboard && dueToday.length === 0 && <div className="rb-empty"><CalendarClock size={22}/><div><strong>Không có kỳ gửi đến hạn hôm nay</strong><p>Các kỳ gửi mới sẽ tự động xuất hiện khi đến lịch.</p></div></div>}
      {dueToday.map(row => <DueQuote key={row.id} row={row} scope={scope} today={date} />)}
      {overdue.length > 0 && <details className="rb-timeline"><summary>{overdue.length} kỳ gửi trước đó chưa xử lý <ChevronRight size={17}/></summary>
        <div className="rb-overdue-list">{overdue.map(row => <DueQuote key={row.id} row={row} scope={scope} today={date}/>)}</div></details>}
      <section className="rb-timeline"><div className="rb-timeline-heading"><h2><CalendarDays size={20}/> Lịch gửi hàng sắp tới</h2>{dashboard && <span>{dashboard.upcoming.length} kế hoạch đang chạy</span>}</div>
        {dashboard?.upcoming.length === 0 && <p className="rb-empty-copy">Không có lịch gửi sắp tới.</p>}
        <div className="rb-timeline-list">{(showAllUpcoming ? dashboard?.upcoming : dashboard?.upcoming.slice(0, 5))?.map(plan => {
          const next = plan.nextRunDate!
          const days = Math.max(0, Math.round((Date.parse(next + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) / 86400000))
          return <Link className="rb-timeline-row" key={plan.id} to={base + '/kehoach/' + plan.id}>
            <div className="rb-date-tile"><strong>{next.slice(8,10)}</strong><small>TH{next.slice(5,7)}</small></div>
            <div className="rb-timeline-info"><strong>{plan.name}</strong><small>{plan.frequency === 'WEEKLY' ? 'Hằng tuần' : 'Hằng tháng'} · {dateLabel(next)}</small></div>
            <span className="rb-timeline-status">{days <= 7 ? 'Còn ' + days + ' ngày' : dateLabel(next)}</span><ChevronRight size={18}/>
          </Link>})}</div>
        {dashboard && dashboard.upcoming.length > 5 && <button className="rb-text-link" type="button" onClick={() => setShowAllUpcoming(!showAllUpcoming)}>{showAllUpcoming ? 'Thu gọn' : 'Xem tất cả lịch gửi'} <ArrowRight size={15}/></button>}
      </section>
    </section>}
    {editTemplate && <TemplateForm key={editTemplate === 'new' ? 'new' : editTemplate.id}
      template={editTemplate === 'new' ? undefined : editTemplate} onClose={() => go()}
      onSave={async () => { go(); setTemplatePage(1); await invalidate() }} />}
    {editPlan && <PlanForm key={editPlan === 'new' ? 'new' : editPlan.id} templates={templates.data?.items ?? []}
      plan={editPlan === 'new' ? undefined : editPlan} onClose={() => go()}
      onSave={async plan => { setPlanPage(1); go('/kehoach/' + plan.id); await invalidate() }} />}
    {!action && <div className="grid gap-5 lg:grid-cols-2">
      <Card className="space-y-3">
        <div className="flex items-center justify-between gap-2"><h2 className="font-bold flex items-center gap-2"><Package size={19}/> Mẫu gửi hàng</h2>
          <Button variant="outline" onClick={() => go('/themmau')}>Thêm mẫu</Button></div>
        {templates.isPending && <Spinner />}
        {templates.isError && <Alert title="Không tải được mẫu gửi hàng" tone="error" />}
        {templates.data?.total === 0 && <p className="text-sm text-muted-foreground">Chưa có mẫu gửi hàng.</p>}
        <ul className="divide-y divide-border">{templates.data?.items.map(template => <li key={template.id} className="flex items-center justify-between gap-3 py-2">
          <div><p className="font-medium">{template.name}</p><p className="text-sm text-muted-foreground">{template.receiver.name} · {template.parcel.weightGrams} g</p></div>
          <Button variant="ghost" onClick={() => go('/suamau/' + template.id)}><Pencil size={15}/> Sửa mẫu</Button>
        </li>)}</ul>
        {templates.data && templates.data.total > templates.data.pageSize && <Pagination page={templatePage}
          totalPages={Math.ceil(templates.data.total / templates.data.pageSize)} onPageChange={setTemplatePage} />}
      </Card>
      <Card className="space-y-3">
        <div className="flex items-center justify-between gap-2"><h2 className="font-bold flex items-center gap-2"><CalendarDays size={19}/> Kế hoạch của shop</h2>
          <Button disabled={!templates.data?.items.length} variant="outline" onClick={() => go('/taokehoach')}>Tạo kế hoạch</Button></div>
        {plans.isPending && <Spinner />}
        {plans.isError && <Alert title="Không tải được kế hoạch" tone="error" />}
        {plans.data?.total === 0 && <p className="text-sm text-muted-foreground">Chưa có kế hoạch. Tạo mẫu trước khi lập lịch.</p>}
        <ul className="divide-y divide-border">{plans.data?.items.map(plan => <li key={plan.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
          <div><p className="font-medium">{plan.name}</p><p className="text-sm text-muted-foreground">{planLabels[plan.status]}{plan.nextRunDate && ' · Kỳ tiếp theo ' + dateLabel(plan.nextRunDate)}</p></div>
          <div className="flex gap-1"><Button variant="ghost" onClick={() => go('/suakehoach/' + plan.id)}>Sửa</Button>
            <Button variant="outline" onClick={() => go('/kehoach/' + plan.id)} >Xem kỳ gửi</Button></div>
        </li>)}</ul>
        {plans.data && plans.data.total > plans.data.pageSize && <Pagination page={planPage}
          totalPages={Math.ceil(plans.data.total / plans.data.pageSize)} onPageChange={setPlanPage} />}
      </Card>
    </div>}
    {planId && <Occurrences key={planId} planId={planId} plan={planDetail.data} />}
  </div>
}

function Kpi({icon, label, value, tone}: {icon: ReactNode; label: string; value?: number; tone: string}) {
  return <article className={'rb-kpi rb-kpi-' + tone}><div><p>{label}</p><strong>{value ?? '—'}</strong></div><span>{icon}</span></article>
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
  const [params, setParams] = useSearchParams()
  const draftId = params.get('draft')
  const scope = useSession()?.session?.user.id ?? ''
  const draft = useQuery({queryKey: [...repeatBoxKey, scope, 'draft', draftId], queryFn: ({signal}) => repeatBoxApi.occurrence(draftId!, signal), enabled: !!draftId})
  const editing = draft.data?.planId === planId && draft.data.status === 'DRAFT_READY' ? draft.data : undefined
  function setEditing(row?: Occurrence) {
    const next = new URLSearchParams(params)
    if (row) next.set('draft', row.id); else next.delete('draft')
    setParams(next)
  }
  const rows = useQuery({ queryKey: [...repeatBoxKey, scope, 'occurrences', planId, page],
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
    {draftId && draft.isPending && <Spinner />}
    {draftId && (draft.isError || (draft.isSuccess && !editing)) && <Alert tone="warning" title="Bản nháp không còn khả dụng"><Button variant="ghost" onClick={() => setEditing(undefined)}>Đóng</Button></Alert>}
    {editing && <section className="space-y-4 border-t border-border pt-4">
      <Button variant="ghost" onClick={() => setEditing(undefined)}>Hủy sửa</Button>
      <QuotesPage key={editing.id} initialInput={quoteFromDraft(editing.draft)} save={{ title: 'Sửa bản nháp', button: 'Lưu bản nháp',
        submit: async input => { await repeatBoxApi.draft(editing.id, quoteFromDraft(input)); setEditing(undefined); await invalidate() } }} />
    </section>}
  </Card>
}

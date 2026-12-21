import { StatusMark } from '../complaints/status'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PageHeader } from '@/components/common/PageHeader'
import { Activity, AlertTriangle, Clock3, RefreshCw, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { validDbId } from '../complaints/submission'
import { useMonitoring } from './useMonitoring'
import { Badge, Button, Card, DataTable, Drawer, EmptyState, Input, Select, StatCard } from '@/components/ui'
import { FeatureBoundary, Field, LoadState, ResultPagination, type FeatureProps, type FeatureScope } from '../complaints/feature-ui'
import { formatDate, queryPolicy } from '../complaints/feature-utils'
import { adminService } from './service'
import type { IntegrationIssue } from './types'

const operations: Record<IntegrationIssue['operation'], string> = { QUOTE: 'Báo giá', BOOKING: 'Booking', TRACKING: 'Theo dõi', COMPLAINT: 'Khiếu nại' }

const references = { QUOTE: 'Yêu cầu báo giá', BOOKING: 'Vận đơn', TRACKING: 'Vận đơn', COMPLAINT: 'Khiếu nại' }
const checks = {
  QUOTE: 'Kiểm tra địa chỉ, dịch vụ và lần báo giá của hãng.',
  BOOKING: 'Đối chiếu lịch sử booking và xác minh kết quả trước khi xử lý tiếp.',
  TRACKING: 'Đối chiếu mã hãng và lần đồng bộ gần nhất.',
  COMPLAINT: 'Xem lịch sử chuyển tiếp và xác minh tiếp nhận với CSKH hãng.',
}

function reference(issue: IntegrationIssue) {
  const id = issue.referenceId
  if (!id) return 'Chưa có tham chiếu'
  const label = references[issue.operation] + ' #' + id
  if (issue.operation === 'COMPLAINT' && validDbId(id)) {
    return <Link className="font-semibold text-brand-dark underline" to={'/admin/khieu-nai/' + id}>{label}</Link>
  }
  return (issue.operation === 'BOOKING' || issue.operation === 'TRACKING') && validDbId(id)
    ? <Link className="font-semibold text-brand-dark underline" to={'/admin/van-don/' + id}>{label}</Link> : label
}

function issueType(code: string) {
  if (code === 'BOOKING_UNKNOWN') return <StatusMark status="UNKNOWN" label="Chưa xác định" />
  if (code === 'CARRIER_TIMEOUT') return <StatusMark status="UNKNOWN" label="Hết thời gian chờ" />
  return <StatusMark status="FAILED" label="Lỗi tích hợp" />
}

export function AdminIntegrationPage(props: FeatureProps = {}) {
  return <FeatureBoundary {...props}>{(scope) => <IntegrationIssues scope={scope} />}</FeatureBoundary>
}

function IntegrationIssues({ scope }: { scope: FeatureScope }) {
  const [detail, setDetail] = useState<IntegrationIssue | null>(null)
  const { value, update, clear, page, setPage, filters } = useMonitoring(['q', 'carrier', 'operation', 'type', 'from', 'to', 'sort'])
  const issues = useQuery({ ...queryPolicy, queryKey: [...scope.key, 'integration-issues', page, filters], queryFn: ({ signal }) => adminService.issues(page, signal, filters) })
  return <div className="min-w-0 space-y-5">
    <PageHeader title="Giám sát tích hợp" description="Nhật ký sự cố đã ghi nhận. Theo dõi vận đơn chỉ phản ánh lỗi còn lưu ở lần đồng bộ gần nhất." />
    <Card className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="sm:col-span-2 xl:col-span-4">
        <Field label="Tìm trong nhật ký">{id => <div className="relative"><Search className="absolute left-3 top-3 text-muted-foreground" size={16} />
          <Input id={id} type="search" maxLength={200} className="pl-9" placeholder="Mã lỗi, nội dung hoặc ID tham chiếu" value={value('q')} onChange={e => update('q', e.target.value)} /></div>}</Field>
      </div>
      <Field label="Hãng">{id => <Select id={id} value={value('carrier')} onChange={e => update('carrier', e.target.value)}><option value="">Tất cả</option><option>GHN</option><option>GHTK</option></Select>}</Field>
      <Field label="Nghiệp vụ">{id => <Select id={id} value={value('operation')} onChange={e => update('operation', e.target.value)}><option value="">Tất cả</option>{Object.entries(operations).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</Select>}</Field>
      <Field label="Loại sự cố">{id => <Select id={id} value={value('type')} onChange={e => update('type', e.target.value)}><option value="">Tất cả</option><option value="ERROR">Lỗi tích hợp (gồm timeout)</option><option value="TIMEOUT">Hết thời gian chờ</option><option value="UNKNOWN">Booking chưa xác định</option></Select>}</Field>
      <Field label="Thứ tự">{id => <Select id={id} value={value('sort')} onChange={e => update('sort', e.target.value)}><option value="desc">Mới nhất</option><option value="asc">Cũ nhất</option></Select>}</Field>
      <Field label="Từ ngày (giờ Việt Nam)">{id => <Input id={id} type="date" max={value('to')} value={value('from')} onChange={e => update('from', e.target.value)} />}</Field>
      <Field label="Đến ngày">{id => <Input id={id} type="date" min={value('from')} value={value('to')} onChange={e => update('to', e.target.value)} />}</Field>
      <Button variant="outline" onClick={clear}>Xóa bộ lọc</Button>
      <Button onClick={() => void issues.refetch()} disabled={issues.isFetching}><RefreshCw size={16} />Làm mới</Button>
    </Card>
    <LoadState loading={issues.isPending} error={issues.error} retry={() => void issues.refetch()} />
    {issues.data && <>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Sự cố theo bộ lọc" value={issues.data.total} icon={<Activity size={20} />} />
        <StatCard label="Lỗi tích hợp" value={issues.data.errorCount} icon={<AlertTriangle size={20} />} />
        <StatCard label="Hết thời gian chờ" value={issues.data.timeoutCount} icon={<Clock3 size={20} />} />
      </div>
      {issues.data.items.length === 0 ? <EmptyState title="Không có sự cố trong trang này" /> : <DataTable caption="Sự cố tích hợp" headers={['Phân loại', 'Hãng và nghiệp vụ', 'Mã và nội dung', 'Thời điểm', 'Tham chiếu', 'Thao tác']}
        rows={issues.data.items.map((issue) => [issueType(issue.code), `${issue.carrier} · ${operations[issue.operation]}`, <div className="max-w-72 break-words"><span className="font-mono text-xs font-semibold">{issue.originalCode ?? issue.code}</span>{issue.mockQuote && <Badge>Báo giá mô phỏng</Badge>}<p className="mt-1 text-muted-foreground">{issue.message}</p></div>, formatDate(issue.occurredAt), reference(issue), <Button variant="outline" onClick={() => setDetail(issue)}>Chi tiết</Button>])} />}
      <ResultPagination data={issues.data} onChange={setPage} />
    </>}
    <Drawer title="Chi tiết sự cố" open={!!detail} onOpenChange={open => { if (!open) setDetail(null) }}>
      {detail && <div className="space-y-4 break-words">
        <h3 className="font-bold">{detail.carrier} · {operations[detail.operation]}</h3>
        {issueType(detail.code)} {detail.mockQuote && <Badge>Báo giá mô phỏng</Badge>}
        <p>{detail.message}</p><p>Mã phân loại · <code>{detail.code}</code></p>
        <p>Mã lỗi gốc · <code>{detail.originalCode ?? 'Không có mã có thể hiển thị'}</code></p>
        <p>{formatDate(detail.occurredAt)}</p><p>{reference(detail)}</p>
        <Card className="space-y-2"><h4 className="font-bold">{detail.operation === 'BOOKING' && ['BOOKING_UNKNOWN', 'CARRIER_TIMEOUT'].includes(detail.code) ? 'Ưu tiên đối chiếu vận đơn' : 'Hướng kiểm tra'}</h4>
          <p className="text-sm leading-6">{checks[detail.operation]}</p></Card>
        <p className="text-xs text-muted-foreground">Đây là sự kiện lịch sử. Nhật ký chưa có dữ liệu xác nhận sự cố đã được khắc phục hay chưa.</p>
      </div>}
    </Drawer>
  </div>
}

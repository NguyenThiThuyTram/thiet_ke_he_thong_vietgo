import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PageHeader } from '@/components/common/PageHeader'
import { Badge, DataTable, EmptyState } from '@/components/ui'
import { FeatureBoundary, LoadState, ResultPagination, type FeatureProps, type FeatureScope } from '../complaints/feature-ui'
import { formatDate, queryPolicy } from '../complaints/feature-utils'
import { adminService } from './service'
import type { IntegrationIssue } from './types'

const operations: Record<IntegrationIssue['operation'], string> = { QUOTE: 'Báo giá', BOOKING: 'Booking', TRACKING: 'Theo dõi', COMPLAINT: 'Khiếu nại' }

function issueType(code: string) {
  if (code === 'BOOKING_UNKNOWN') return <Badge tone="warning">Chưa xác định</Badge>
  if (code === 'CARRIER_TIMEOUT') return <Badge tone="warning">Hết thời gian chờ</Badge>
  return <Badge tone="error">Lỗi tích hợp</Badge>
}

export function AdminIntegrationPage(props: FeatureProps = {}) {
  return <FeatureBoundary {...props}>{(scope) => <IntegrationIssues scope={scope} />}</FeatureBoundary>
}

function IntegrationIssues({ scope }: { scope: FeatureScope }) {
  const [page, setPage] = useState(1)
  const issues = useQuery({ ...queryPolicy, queryKey: [...scope.key, 'integration-issues', page], queryFn: ({ signal }) => adminService.issues(page, signal) })
  return <div className="min-w-0 space-y-5">
    <PageHeader title="Giám sát tích hợp" description="Theo dõi lỗi, timeout và booking chưa xác định đã được hệ thống ghi nhận." />
    <LoadState loading={issues.isPending} error={issues.error} retry={() => void issues.refetch()} />
    {issues.data && <>
      {issues.data.items.length === 0 ? <EmptyState title="Không có sự cố trong trang này" /> : <DataTable caption="Sự cố tích hợp" headers={['Phân loại', 'Hãng và nghiệp vụ', 'Mã và nội dung', 'Thời điểm', 'Tham chiếu']}
        rows={issues.data.items.map((issue) => [issueType(issue.code), `${issue.carrier} · ${operations[issue.operation]}`, <div className="max-w-72 break-words"><span className="font-mono text-xs font-semibold">{issue.code}</span><p className="mt-1 text-muted-foreground">{issue.message}</p></div>, formatDate(issue.occurredAt), issue.referenceId ?? '—'])} />}
      <ResultPagination data={issues.data} onChange={setPage} />
    </>}
  </div>
}

import { ComplaintBadge } from './status'
import { ChevronRight, MessageSquareText, Plus } from 'lucide-react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Button, EmptyState, SearchInput, Select } from '@/components/ui'
import { FeatureBoundary, LoadState, ResultPagination, type FeatureProps, type FeatureScope } from './feature-ui'
import { formatDate } from './feature-utils'
import { useComplaintList } from './queries'
import { categories, complaintStatuses, type ComplaintStatus } from './types'
import { ShopScreen } from './shop-ui'

export function ComplaintsPage(props: FeatureProps = {}) {
  const [params] = useSearchParams()
  // Existing links from shipment details still carry the selected shipment in the query.
  if (params.has('shipmentId')) return <Navigate replace to={'/app/khieu-nai/tao-moi?' + params} />
  return <FeatureBoundary {...props}>{scope => <ShopList scope={scope} />}</FeatureBoundary>
}

function ShopList({ scope }: { scope: FeatureScope }) {
  const [params, setParams] = useSearchParams()
  const q = (params.get('q') ?? '').slice(0, 200)
  const rawStatus = params.get('status')
  const status = rawStatus && Object.hasOwn(complaintStatuses, rawStatus) ? rawStatus as ComplaintStatus : undefined
  const requested = Number(params.get('page'))
  const page = Number.isInteger(requested) && requested > 0 && requested <= Number.MAX_SAFE_INTEGER / 100 ? requested : 1
  const list = useComplaintList(scope, false, page, status, q)
  const filtered = Boolean(q || status)
  const empty = list.data?.total === 0 && !filtered && !list.error
  const search = params.size ? '?' + params : ''
  const createUrl = '/app/khieu-nai/tao-moi' + search

  function change(name: 'q' | 'status' | 'page', value: string) {
    const next = new URLSearchParams(params)
    next.delete('page')
    if (value && !(name === 'page' && value === '1')) next.set(name, value)
    else next.delete(name)
    setParams(next, { replace: true })
  }

  return <ShopScreen>
    <PageHeader title="Khiếu nại" action={!empty && <Button asChild>
      <Link to={createUrl}><Plus size={18} aria-hidden="true" />Tạo khiếu nại</Link>
    </Button>} />
    {empty ? <EmptyState title="Bạn chưa có khiếu nại nào"
      description="Nếu gặp vấn đề khi gửi hàng, hãy chọn vận đơn và mô tả sự việc để VietGo hỗ trợ."
      action={<Button asChild><Link to={createUrl}><Plus size={18} aria-hidden="true" />Tạo khiếu nại đầu tiên</Link></Button>} /> :
      <section aria-label="Danh sách khiếu nại" className="space-y-4">
        <div role="search" className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <SearchInput label="Tìm khiếu nại" placeholder="Tìm theo mã khiếu nại, mã vận đơn hoặc tiêu đề" maxLength={200}
            value={q} onChange={e => change('q', e.target.value)} />
          <Select aria-label="Trạng thái khiếu nại" value={status ?? ''} onChange={e => change('status', e.target.value)}>
            <option value="">Tất cả trạng thái</option>
            {Object.entries(complaintStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
        </div>
        <LoadState loading={list.isPending} error={list.error} retry={() => void list.refetch()} />
        {list.data && !list.error && <>
          <span className="sr-only" role="status">{list.data.total} khiếu nại</span>
          {!list.data.items.length ? <EmptyState title={filtered ? 'Không tìm thấy khiếu nại phù hợp' : 'Trang này không có khiếu nại'}
            description="Thử từ khóa khác hoặc quay lại danh sách đầy đủ."
            action={<Button variant="outline" onClick={() => setParams({}, { replace: true })}>{filtered ? 'Xóa bộ lọc' : 'Về trang đầu'}</Button>} /> :
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {list.data.items.map(item => <li key={item.id}>
                <Link to={'/app/khieu-nai/' + item.id + search}
                  className="group flex items-center gap-3 p-4 hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:gap-4 sm:p-5">
                  <span className="hidden size-10 shrink-0 items-center justify-center rounded-full bg-accent text-brand-dark sm:flex">
                    <MessageSquareText size={19} aria-hidden="true" />
                  </span>
                  <span className="grid min-w-0 flex-1 items-center gap-2 lg:grid-cols-[minmax(0,1fr)_13rem_10rem] lg:gap-4">
                    <span className="min-w-0">
                      <span className="block font-semibold wrap-anywhere group-hover:text-brand-dark">{item.subject}</span>
                      <span className="mt-1 block text-sm text-muted-foreground">{categories[item.category]} · Vận đơn <span className="inline-block max-w-full truncate align-bottom">{item.vietgoTrackingCode ?? item.shipmentId}</span></span>
                    </span>
                    <ComplaintBadge status={item.status} />
                    <span className="text-xs text-muted-foreground lg:text-right">Cập nhật <span className="lg:mt-1 lg:block">{formatDate(item.updatedAt ?? item.createdAt)}</span></span>
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>)}
            </ul>}
          {list.data.total > list.data.pageSize && <ResultPagination data={list.data} onChange={n => change('page', String(n))} />}
        </>}
      </section>}
  </ShopScreen>
}

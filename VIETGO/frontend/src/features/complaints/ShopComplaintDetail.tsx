import { UploadSummary } from './ComplaintAttachments'
import { ComplaintBadge, ForwardBadge } from './status'
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Alert, Button, Card, Textarea } from '@/components/ui'
import { ComplaintHistory, EvidencePanel } from './complaint-view'
import { FeatureBoundary, Field, LoadState, type FeatureProps, type FeatureScope } from './feature-ui'
import { errorText, formatDate } from './feature-utils'
import { useComplaintDetail, useInvalidateComplaints, useOperation } from './queries'
import { complaintService } from './service'
import { BackToComplaints, ShopScreen } from './shop-ui'
import { validDbId } from './submission'
import { categories } from './types'

export function ShopComplaintDetail(props: FeatureProps = {}) {
  const { complaintId = '' } = useParams()
  return <FeatureBoundary {...props}>{scope => <ShopScreen key={complaintId}>
    <BackToComplaints />
    {validDbId(complaintId)
      ? <Detail scope={scope} id={complaintId} downloadBlob={props.downloadBlob} />
      : <Alert tone="error" title="Mã khiếu nại không hợp lệ">Hãy chọn một khiếu nại trong danh sách.</Alert>}
  </ShopScreen>}</FeatureBoundary>
}

function Detail({ scope, id, downloadBlob }: { scope: FeatureScope; id: string; downloadBlob?: FeatureProps['downloadBlob'] }) {
  const { state } = useLocation()
  const detail = useComplaintDetail(scope, id)
  const loading = <LoadState loading={detail.isPending} error={detail.error} retry={() => void detail.refetch()} />
  if (!detail.data) return loading
  const { ticket, history, evidence } = detail.data
  const waiting = ticket.status === 'WAITING_CUSTOMER'
  const canUpload = !detail.error && (ticket.status === 'OPEN' || waiting)
  const latest = [...history].reverse()
  const request = latest.find(event => event.toStatus === 'WAITING_CUSTOMER' && event.eventType !== 'CUSTOMER_UPDATE')
  const channel = latest.find(event => event.actualForwardingChannel && !event.verification)?.actualForwardingChannel
  const response = latest.find(event => event.message && ['CARRIER_RESPONSE', 'RESOLVED', 'REJECTED'].includes(event.eventType))

  return <section aria-label="Chi tiết khiếu nại" className="min-w-0 space-y-5 wrap-anywhere">
    {loading}
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="min-w-0 text-2xl font-bold tracking-tight sm:text-3xl">{ticket.subject}</h1>
      <ComplaintBadge status={ticket.status} />
    </div>
    {state?.created === id && <UploadSummary scope={scope} id={id} canUpload={canUpload} />}
    <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0 space-y-5">
        <Card className="space-y-4">
          <h2 className="text-lg font-bold">Nội dung khiếu nại</h2>
          <p className="whitespace-pre-wrap text-sm leading-6">{ticket.description}</p>
          <dl className="grid gap-4 border-t border-border pt-4 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Vận đơn</dt>
              <dd><Link className="font-semibold text-brand-dark underline" to={'/app/van-don/' + ticket.shipmentId}>
                {ticket.vietgoTrackingCode ?? 'Xem vận đơn'}
              </Link></dd>
            </div>
            <div><dt className="text-muted-foreground">Loại khiếu nại</dt><dd>{categories[ticket.category]}</dd></div>
            <div><dt className="text-muted-foreground">Nhân viên phụ trách</dt>
              <dd>{ticket.assignedToName ?? (ticket.assignedToUserId ? 'Bộ phận chăm sóc khách hàng' : 'Chưa phân công')}</dd>
            </div>
            <div><dt className="text-muted-foreground">Cập nhật gần nhất</dt>
              <dd>{formatDate(ticket.updatedAt ?? history.at(-1)?.occurredAt ?? ticket.createdAt)}</dd>
            </div>
          </dl>
          <details className="border-t border-border pt-3 text-sm">
            <summary className="cursor-pointer font-semibold text-brand-dark">Thông tin bổ sung</summary>
            <dl className="mt-3 grid gap-2">
              <div><dt className="text-muted-foreground">Mã khiếu nại</dt><dd>{ticket.code}</dd></div>
              <div><dt className="text-muted-foreground">Ngày gửi</dt><dd>{formatDate(ticket.createdAt)}</dd></div>
              {ticket.assignedToUserId && <div><dt className="text-muted-foreground">Mã nhân viên</dt><dd>{ticket.assignedToUserId}</dd></div>}
              <div><dt className="text-muted-foreground">Chuyển đến hãng</dt><dd><ForwardBadge status={ticket.forwardingStatus} /></dd></div>
              <div><dt className="text-muted-foreground">Kênh dự kiến</dt><dd>{ticket.forwardingMethod === 'GHN_API' ? 'Hệ thống hỗ trợ GHN' : 'Kênh hỗ trợ GHTK'}</dd></div>
              <div><dt className="text-muted-foreground">Kênh đã liên hệ</dt><dd>{channel ?? 'Chưa ghi nhận'}</dd></div>
              <div><dt className="text-muted-foreground">Mã yêu cầu tại hãng</dt><dd>{ticket.carrierTicketId ?? 'Chưa có'}</dd></div>
            </dl>
          </details>
        </Card>
        {waiting && <Alert tone="warning" title="VietGo cần thêm thông tin">{request?.message}</Alert>}
        {waiting && !detail.error && <CustomerUpdateForm scope={scope} id={id} />}
        {!waiting && response && <Card className="space-y-2">
          <ComplaintBadge status={ticket.status} /><h2 className="font-bold">{response.eventType === 'CARRIER_RESPONSE' ? 'Phản hồi của hãng' : 'Kết quả xử lý'}</h2>
          <p className="whitespace-pre-wrap text-sm">{response.message}</p>
        </Card>}
        <EvidencePanel scope={scope} id={id} evidence={evidence} downloadBlob={downloadBlob} canUpload={canUpload} />
      </div>
      <ComplaintHistory history={history} admin={false} />
    </div>
  </section>
}

function CustomerUpdateForm({ scope, id }: { scope: FeatureScope; id: string }) {
  const [message, setMessage] = useState('')
  const invalidate = useInvalidateComplaints(scope)
  const mutation = useOperation((value: string) => complaintService.update(id, value), async () => { setMessage(''); await invalidate() })
  return <Card className="space-y-3"><h3 className="font-bold">Bổ sung thông tin</h3>
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (message.trim()) mutation.submit(message.trim()) }}>
      <Field label="Nội dung bổ sung">{(inputId) => <Textarea id={inputId} required value={message} onChange={(event) => setMessage(event.target.value)} disabled={mutation.isPending} />}</Field>
      <Button type="submit" disabled={!message.trim() || mutation.isPending}>Gửi bổ sung</Button>
    </form>
    {mutation.error && <Alert title="Chưa ghi nhận bổ sung" tone="error">{errorText(mutation.error)}</Alert>}
    {mutation.isSuccess && <Alert title="Đã ghi nhận nội dung bổ sung" tone="success">VietGo sẽ kiểm tra và cập nhật trạng thái xử lý.</Alert>}
  </Card>
}

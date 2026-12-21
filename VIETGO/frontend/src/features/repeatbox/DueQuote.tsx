import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BellRing, ArrowRight, MapPin, Package, RefreshCw } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui'
import { ApiError } from '@/services/api-client'
import { createQuote, getQuote } from '@/features/quotes/service'
import { inputFingerprint, quoteInputSchema, canSelect } from '@/features/quotes/schema'
import { bookingRateIssue } from '@/features/quotes/booking-limits'
import { QuoteComparison } from '@/features/quotes/QuoteComparison'
import { prepareConfirmation, readConfirmation } from '@/features/shipments/booking-confirmation'
import { quoteFromDraft, repeatBoxApi, type Occurrence } from './repeatbox.service'

const dateLabel = (value: string) => value.split('-').reverse().join('/')
function failure(error: unknown) {
  if (error instanceof ApiError) {
    if (error.kind === 'network') return 'Không kết nối được backend. Kiểm tra kết nối VietGo.'
    if (error.kind === 'timeout') return 'Hãng phản hồi chậm. Hãy cập nhật báo giá.'
    if (error.status === 409) return 'Kỳ gửi đang được xử lý hoặc đã khóa. Mở chi tiết để kiểm tra.'
    const detail = error.details as { error?: { code?: string; message?: string } } | undefined
    if (detail?.error?.code === 'CARRIERS_UNAVAILABLE') return 'Thiếu danh mục hãng vận chuyển trong database.'
    if (error.status === 400 || error.status === 422) return 'Dữ liệu hoặc mã địa chỉ chưa hợp lệ. Hãy sửa bản nháp.'
    return 'Không lấy được báo giá (HTTP ' + (error.status ?? '—') + '). Kiểm tra máy chủ và cấu hình hãng.'
  }
  return 'Không lấy được báo giá. Kiểm tra dữ liệu và cấu hình hãng.'
}

export function DueQuote({ row, scope, today }: {row: Occurrence & {planName: string}; scope: string; today: string}) {
  const navigate = useNavigate()
  const [now, setNow] = useState(Date.now)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const forceRefresh = useRef(false)
  const confirmationLock = useRef(false)
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer) }, [])
  const parsed = quoteInputSchema.safeParse({...quoteFromDraft(row.draft), occurrenceId: row.id})
  const isToday = row.scheduledFor === today
  const scopeKey = 'api:' + scope
  const editPath = '/app/repeatbox/kehoach/' + row.planId + '?draft=' + row.id
  const query = useQuery({
    queryKey: ['repeatbox-due-quote', scope, row.id, inputFingerprint(row.draft)],
    enabled: parsed.success && !!scope && isToday, retry: false, staleTime: Infinity,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
    queryFn: async () => {
      const force = forceRefresh.current
      forceRefresh.current = false
      if (!parsed.success) throw new Error('Invalid draft')
      // Fetch the current occurrence before pricing, never quote a stale snapshot.
      const current = await repeatBoxApi.occurrence(row.id)
      if (current.status !== 'DRAFT_READY' || inputFingerprint(current.draft) !== inputFingerprint(row.draft)) throw new Error('Draft changed')
      if (current.rateRequestId) {
        const saved = readConfirmation(scopeKey, current.rateRequestId)
        const old = await getQuote(current.rateRequestId)
        if (saved?.phase === 'sent' || (!force && old.rates.some(rate => canSelect(rate)))) return old
      }
      return createQuote(parsed.data)
    }
  })
  const result = query.isError || !parsed.success ? undefined : query.data
  const missingAddress = [row.draft.sender, row.draft.receiver].some(c => !c.provinceCode || !c.wardCode)
  async function confirm(rateId: string) {
    if (!result || !parsed.success || !scope || confirmationLock.current || query.isFetching || query.isError) return
    const selected = result.rates.find(rate => rate.id === rateId)
    if (!selected || bookingRateIssue(selected, result, parsed.data)) return
    confirmationLock.current = true
    setConfirming(true); setError('')
    try {
      const current = await repeatBoxApi.occurrence(row.id)
      if (current.status !== 'DRAFT_READY' || current.rateRequestId !== result.id || inputFingerprint(current.draft) !== inputFingerprint(row.draft)) {
        setError('Bản nháp hoặc báo giá đã thay đổi. Vui lòng tải lại trang.'); return
      }
      const latest = await getQuote(result.id)
      const rate = latest.rates.find(item => item.id === selected.id)
      if (!rate || bookingRateIssue(rate, latest, parsed.data)) {
        setError('Dịch vụ không còn khả dụng. Vui lòng cập nhật báo giá.'); return
      }
      const record = prepareConfirmation(scopeKey, latest.id, rate.id, row.id)
      const chosenRate = latest.rates.find(item => item.id === record.input.rateId)
      if (!chosenRate) throw new Error('Confirmation rate not found')
      const value = {quoteId: latest.id, rateId: chosenRate.id, rate: chosenRate, input: parsed.data, isMock: false, result: latest}
      sessionStorage.setItem('vietgo:booking-handoff:' + scopeKey + ':repeat:' + row.id, JSON.stringify(value))
      navigate('/app/tao-van-don?occurrenceId=' + encodeURIComponent(row.id))
    } catch { setError('Không thể mở xác nhận. Kiểm tra lại kỳ gửi và báo giá.') }
    finally { confirmationLock.current = false; setConfirming(false) }
  }
  return <section className="rb-due">
    <div className="rb-due-header">
      <span className="rb-due-icon"><BellRing size={21} aria-hidden="true"/></span>
      <div className="rb-due-title"><h3>{isToday ? 'Kỳ gửi đến hạn hôm nay' : 'Kỳ gửi chưa xử lý'}</h3><span>{dateLabel(row.scheduledFor)}</span></div>
      <Link to={editPath} className="rb-text-link">Sửa bản nháp <ArrowRight size={15}/></Link>
    </div>
    <div className="rb-due-body">
      <h4>{row.planName}</h4>
      <div className="rb-meta"><span><Package size={16}/> {row.draft.receiver.name} · {row.draft.parcel.weightGrams.toLocaleString('vi-VN')} g · {row.draft.payer === 'SHOP' ? 'Shop trả phí' : 'Người nhận trả phí'}</span>
      <span><MapPin size={16}/> {row.draft.sender.address} → {row.draft.receiver.address}</span></div>
      <div className="border-t border-border pt-4">
        <Button type="button" disabled={!parsed.success || !scope || query.isFetching || confirming} onClick={() => {setError(''); forceRefresh.current = true; void query.refetch()}}>
          <RefreshCw size={16} className={query.isFetching ? 'animate-spin' : ''}/> {query.isFetching ? 'Đang lấy báo giá…' : 'Lấy báo giá mới'}
        </Button>
      </div>
      {!parsed.success && <p role="status" className="rb-note rb-note-warning">{missingAddress ? 'Thiếu tỉnh/thành hoặc phường/xã. Hãy bổ sung địa chỉ trong bản nháp.' : 'Thông tin bản nháp chưa hợp lệ. Kiểm tra số điện thoại và kiện hàng.'}</p>}
      {query.isError && <p role="alert" className="rb-note rb-note-warning">{failure(query.error)}</p>}
      <QuoteComparison quote={result} input={parsed.success ? parsed.data : undefined} now={now}
        pending={query.isFetching} failed={query.isError} changed={false} outdated={false}
        onSelectRate={!scope || confirming || !result ? undefined : selection => void confirm(selection.rateId)}/>
      {confirming && <p role="status" className="rb-note">Đang kiểm tra báo giá và mở xác nhận…</p>}
      {error && <p role="alert" className="rb-note rb-note-warning">{error}</p>}
    </div>
  </section>
}

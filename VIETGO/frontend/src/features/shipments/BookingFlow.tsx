import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, CalendarClock, Check, ClipboardCheck, MapPin, PackageCheck, Truck } from 'lucide-react'
import { PageHeader } from '@/components/common/PageHeader'
import { BookingStatusBadge, CarrierBadge } from '@/components/domain'
import { Alert, Badge, Button, Card, EmptyState, Spinner } from '@/components/ui'
import { bookingRateIssue } from '@/features/quotes/booking-limits'
import { ApiError } from '@/services/api-client'
import { isBookingRejection, prepareConfirmation, readConfirmation, saveConfirmation, type Confirmation } from './booking-confirmation'
import { BookingIssueDetails, ConfirmedFeeFields, FeeFields, FieldList, ParcelCard, SectionTitle, ShipmentAddresses } from './ShipmentFields'
import type { GhnOrderFees } from './ghn-fees'
import { formatEta, formatMoney, formatRateDeadline, missing, payerLabel, rateDeadline, unknownBookingMessage, unknownBookingTitle } from './shipment-display'
import { type ShipmentContext, useBooking, useGhnOrderFees, useShipment } from './shipment.queries'
import { shipmentErrorCode, shipmentErrorMessage, shipmentErrorText } from './shipment.service'
import type { BookingInput, BookingQuote, BookingStatus, ContactAddress, DbId, Rate, ShipmentDetail } from './shipment.types'

interface BookingFlowProps extends ShipmentContext {
  quote: BookingQuote
  onEditQuote: () => void
  onOpenShipments: () => void
  onOpenShipment: (id: DbId) => void
  onStartNew: () => void
  onBookingSuccess?: (input: BookingInput) => void
  navigation?: {
    step: 'select' | 'review'
    onReview: () => void
    onChoose: () => void
    onBooked: (id: DbId) => void
  }
  initialRateId?: DbId
  localities?: { sender?: string; receiver?: string }
}

const steps = ['Chọn dịch vụ', 'Kiểm tra và xác nhận', 'Kết quả']
const outcome = {
  SUCCESS: { title: 'Tạo vận đơn thành công', text: 'Hãng vận chuyển đã xác nhận tạo đơn. Bạn có thể mở chi tiết để theo dõi.', tone: 'success' },
  FAILED: { title: 'Tạo vận đơn thất bại', text: 'Yêu cầu chưa tạo được vận đơn. Kiểm tra thông tin gửi hàng hoặc lấy báo giá mới.', tone: 'error' },
  PENDING: { title: 'Đang xử lý yêu cầu', text: 'Bạn có thể tải lại trạng thái hoặc xem yêu cầu này trong danh sách vận đơn.', tone: 'info' },
  UNKNOWN: { title: unknownBookingTitle, text: unknownBookingMessage, tone: 'warning' },
} as const satisfies Record<BookingStatus, { title: string; text: string; tone: 'success' | 'error' | 'info' | 'warning' }>

const readClock = () => Date.now()
const addressPreview = (contact: ContactAddress) => `${contact.name} · ${contact.address}`

function getRateState(rate: Rate, now: number) {
  if (!rate.isAvailable) return 'unavailable'
  const deadline = rateDeadline(rate)
  if (!Number.isFinite(deadline)) return 'unavailable'
  return now >= deadline ? 'expired' : 'available'
}

function readDraft(scope: string, quote: BookingQuote) {
  try {
    const saved = readConfirmation(scope, quote.result.id)
    if (saved && saved.input.occurrenceId !== quote.input.occurrenceId) throw new Error('Quote occurrence changed')
    return { saved, blocked: false }
  } catch {
    return { saved: undefined, blocked: true }
  }
}

function isConfirmedSuccess(shipment: ShipmentDetail, confirmation: Confirmation, quoteId: DbId) {
  return shipment.bookingStatus === 'SUCCESS' && shipment.id === confirmation.shipmentId
    && shipment.quoteRequestId === quoteId && shipment.bookingKey === confirmation.input.bookingKey
    && shipment.rateId === confirmation.input.rateId
    && typeof shipment.carrierTrackingCode === 'string' && Boolean(shipment.carrierTrackingCode.trim())
}

export function BookingFlow(props: BookingFlowProps) {
  return <BookingFlowContent key={JSON.stringify([props.scope, props.quote.result.id])} {...props} />
}

function BookingFlowContent(props: BookingFlowProps) {
  const { quote, scope, onEditQuote, onBookingSuccess, initialRateId, navigation } = props
  const [initial] = useState(() => readDraft(scope, quote))
  const [confirmation, setConfirmation] = useState(initial.saved)
  const [chosenId, setChosenId] = useState(initial.saved?.input.rateId ?? initialRateId)
  const [reviewing, setReviewing] = useState(Boolean(initial.saved || initialRateId))
  const [now, setNow] = useState(readClock)
  const [storageError, setStorageError] = useState(initial.blocked)
  const [result, setResult] = useState<ShipmentDetail>()
  const booking = useBooking(props)
  const requestInFlight = useRef(false)
  const shipmentId = result?.id ?? confirmation?.shipmentId
  const detail = useShipment(props, navigation ? undefined : shipmentId)
  const confirmedDetailSuccess = detail.data && confirmation && isConfirmedSuccess(detail.data, confirmation, quote.result.id)
  const shipment = detail.data && (detail.data.bookingStatus !== 'SUCCESS' || confirmedDetailSuccess) ? detail.data : result
  const completedInput = shipment && confirmation && isConfirmedSuccess(shipment, confirmation, quote.result.id)
    ? confirmation.input : undefined
  const orderFees = useGhnOrderFees(props, navigation ? undefined : shipment)
  const selected = quote.result.rates.find((rate) => rate.id === chosenId)
  const selectedIssue = selected && bookingRateIssue(selected, quote.result, quote.input, now)
  const submitted = confirmation?.phase === 'sent'
  const step = navigation ? (navigation.step === 'review' ? 1 : 0) : submitted ? 2 : reviewing && selected ? 1 : 0
  const routed = Boolean(navigation)
  const stepHeading = useRef<HTMLHeadingElement>(null)
  const previousStep = useRef(step)

  useEffect(() => {
    if (submitted) return
    const timer = window.setInterval(() => setNow(readClock()), 1_000)
    return () => window.clearInterval(timer)
  }, [submitted])

  useEffect(() => {
    if (routed || previousStep.current !== step) stepHeading.current?.focus()
    previousStep.current = step
  }, [routed, step])
  useEffect(() => {
    if (confirmedDetailSuccess && confirmation) onBookingSuccess?.(confirmation.input)
  }, [confirmedDetailSuccess, confirmation, onBookingSuccess])
  useEffect(() => {
    if (shipmentId) navigation?.onBooked(shipmentId)
  }, [shipmentId, navigation])

  function prepare(rate: Rate) {
    if (bookingRateIssue(rate, quote.result, quote.input) || storageError || submitted) return
    try {
      const next = prepareConfirmation(scope, quote.result.id, rate.id, quote.input.occurrenceId)
      setConfirmation(next)
      setChosenId(next.input.rateId)
      setReviewing(true)
      navigation?.onReview()
      return next
    } catch {
      setStorageError(true)
    }
  }

  async function submit() {
    if (requestInFlight.current || storageError || shipmentId || confirmation?.rejectionCode) return
    const currentTime = readClock()
    if (!submitted && (!selected || bookingRateIssue(selected, quote.result, quote.input, currentTime))) {
      setNow(currentTime)
      return
    }
    requestInFlight.current = true
    try {
      const draft = confirmation ?? (selected && prepare(selected))
      if (!draft) return
      const sent: Confirmation = { input: draft.input, phase: 'sent' }
      try {
        saveConfirmation(scope, quote.result.id, sent)
      } catch {
        setStorageError(true)
        return
      }
      setConfirmation(sent)
      let response: ShipmentDetail
      try {
        response = await booking.mutateAsync(sent.input)
        if (response.quoteRequestId !== quote.result.id) return
      } catch (error) {
        const code = shipmentErrorCode(error)
        if (isBookingRejection(code)) {
          const rejected: Confirmation = { ...sent, rejectionCode: code }
          setConfirmation(rejected)
          try {
            const stored = readConfirmation(scope, quote.result.id)
            if (stored?.phase === 'sent' && stored.input.bookingKey === sent.input.bookingKey && !stored.shipmentId) {
              saveConfirmation(scope, quote.result.id, rejected)
            }
          } catch {
            setStorageError(true)
          }
        }
        return
      }
      setResult(response)
      const completed = { ...sent, shipmentId: response.id }
      setConfirmation(completed)
      try {
        const stored = readConfirmation(scope, quote.result.id)
        if (stored?.phase === 'sent' && stored.input.bookingKey === sent.input.bookingKey) {
          saveConfirmation(scope, quote.result.id, completed)
        }
      } catch {
        setStorageError(true)
      }
      // The mutation can finish after the route has unmounted.
      if (isConfirmedSuccess(response, completed, quote.result.id)) onBookingSuccess?.(completed.input)
    } finally {
      requestInFlight.current = false
    }
  }

  const rejectionCode = confirmation?.rejectionCode
  const mayReplay = !rejectionCode && (!booking.error || (booking.error instanceof ApiError
    && (booking.error.kind !== 'http' || (booking.error.status ?? 0) >= 500)))
  const canReturnToQuote = rejectionCode === 'BOOKING_UNAVAILABLE' || rejectionCode === 'QUOTE_EXPIRED'
    || rejectionCode === 'RATE_NOT_BOOKABLE' || rejectionCode === 'BOOKING_KEY_CONFLICT'
  const resultError = rejectionCode ? shipmentErrorMessage(rejectionCode)
    : booking.error instanceof ApiError && (booking.error.kind === 'network' || booking.error.kind === 'timeout')
      ? 'Mất kết nối trước khi nhận được kết quả. Hãy kiểm tra danh sách vận đơn hoặc khôi phục bằng cùng yêu cầu đã lưu.'
      : booking.error ? shipmentErrorText(booking.error) : detail.error ? shipmentErrorText(detail.error) : undefined

  return <div className="@container space-y-6">
    <PageHeader title="Tạo vận đơn" description="Chọn dịch vụ và xác nhận thông tin gửi hàng." />
    <BookingStepper step={step} />
    {storageError && <Alert tone="error" title="Không thể lưu xác nhận trong phiên này">Vui lòng kiểm tra quyền lưu trữ của trình duyệt. Yêu cầu đã gửi có thể tra cứu trong danh sách vận đơn.</Alert>}
    <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-4">
        <h2 ref={stepHeading} tabIndex={-1} className="scroll-mt-24 rounded-sm text-xl font-semibold outline-none">{steps[step]}</h2>
        {step === 0 && <>
          {quote.result.attempts.some((attempt) => ['FAILED', 'TIMEOUT', 'INVALID_RESPONSE'].includes(attempt.status)) && <Alert tone="warning" title="Một số hãng chưa trả được báo giá">Bạn vẫn có thể chọn dịch vụ còn khả dụng.</Alert>}
          {quote.result.rates.length ? quote.result.rates.map((rate) => <RateCard key={rate.id} rate={rate} now={now} onSelect={() => prepare(rate)}
            issue={bookingRateIssue(rate, quote.result, quote.input, now)} blocked={storageError} />) : <Card><EmptyState title="Không có dịch vụ khả dụng" action={<Button variant="outline" onClick={onEditQuote}>Về báo giá</Button>} /></Card>}
          <Button variant="outline" onClick={onEditQuote}><ArrowLeft size={16} aria-hidden="true" /> Về báo giá</Button>
        </>}
        {step === 1 && !submitted && selected && <>
          <ShipmentAddresses sender={quote.input.sender} receiver={quote.input.receiver} localities={props.localities ?? {}} />
          <ParcelCard parcel={quote.input.parcel} />
          {selectedIssue && <Alert tone="warning" title="Chưa thể xác nhận vận đơn">{selectedIssue}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={navigation?.onChoose ?? (() => setReviewing(false))}><ArrowLeft size={16} aria-hidden="true" /> Chọn lại dịch vụ</Button>
            <Button variant="ghost" onClick={onEditQuote}>Sửa thông tin gửi hàng</Button>
          </div>
        </>}
        {submitted && (!navigation && shipment ? <BookingResult shipment={shipment} orderFees={orderFees.data} onOpenShipment={props.onOpenShipment} onOpenShipments={props.onOpenShipments}
          onStartNew={completedInput && props.onStartNew} onEditQuote={onEditQuote} onRefresh={() => void detail.refetch()} fetching={detail.isFetching} refreshError={detail.isError ? shipmentErrorText(detail.error) : undefined} /> : <Card className="space-y-4">
          {booking.isPending || (shipmentId && (navigation || detail.isPending)) ? <Spinner label={shipmentId ? 'Đang tải kết quả đặt vận đơn' : 'Đang gửi yêu cầu tạo vận đơn'} /> : <>
            <Alert tone={resultError ? 'error' : 'warning'} title={rejectionCode ? 'Không thể xác nhận yêu cầu' : 'Chưa nhận được kết quả tạo vận đơn'}>
              {resultError ?? 'Hãy kiểm tra danh sách vận đơn hoặc khôi phục bằng cùng yêu cầu đã lưu.'}
              {selected && <BookingIssueDetails carrier={selected.carrier} errorCode={shipmentErrorCode(booking.error ?? detail.error)} />}
            </Alert>
            <div className="flex flex-wrap gap-2">
              {shipmentId ? <Button variant="outline" onClick={() => void detail.refetch()}>Tải lại trạng thái</Button> : (mayReplay && <Button variant="outline" disabled={storageError} onClick={() => void submit()}>Gửi lại cùng yêu cầu</Button>)}
              {canReturnToQuote && <Button variant="outline" onClick={onEditQuote}>Về báo giá</Button>}
              {navigation && <Button variant="outline" onClick={props.onStartNew}>Tạo đơn mới</Button>}
              <Button variant="ghost" onClick={props.onOpenShipments}>Về danh sách vận đơn</Button>
            </div>
          </>}
        </Card>)}
      </div>
      <aside className="min-w-0 space-y-4 @4xl:sticky @4xl:top-24" aria-label="Tóm tắt tạo vận đơn">
        {step === 1 && !submitted && selected ? <Card>
          <SectionTitle icon={ClipboardCheck}>Dịch vụ đã chọn</SectionTitle>
          <CarrierBadge name={selected.carrier} />
          <p className="mb-2 mt-2 text-sm font-semibold">{selected.serviceName}</p>
          <FeeFields rate={selected} />
          <FieldList fields={[
            { label: 'Bên trả phí', value: payerLabel(quote.input.payer) },
            { label: 'Tiền thu hộ (COD)', value: formatMoney(quote.input.codAmount) },
            { label: 'Dự kiến giao', value: formatEta(selected) },
            { label: 'Hiệu lực đến', value: formatRateDeadline(selected) },
          ]} />
          <Button className="mt-4 w-full" loading={booking.isPending} disabled={storageError || Boolean(selectedIssue)} onClick={() => void submit()}>Xác nhận tạo vận đơn <ArrowRight size={16} aria-hidden="true" /></Button>
        </Card> : <Card>
          <SectionTitle icon={MapPin}>Thông tin gửi hàng</SectionTitle>
          <FieldList fields={[
            { label: 'Người gửi', value: addressPreview(quote.input.sender) },
            { label: 'Người nhận', value: addressPreview(quote.input.receiver) },
            { label: 'Kiện hàng', value: `${quote.input.parcel.weightGrams.toLocaleString('vi-VN')} g` },
            { label: 'Tiền thu hộ (COD)', value: formatMoney(quote.input.codAmount) },
          ]} />
        </Card>}
      </aside>
    </div>
  </div>
}

export function BookingStepper({ step }: { step: number }) {
  return <Card className="p-3 @xl:p-4">
    <ol aria-label="Các bước tạo vận đơn" className="grid grid-cols-3 gap-2">
      {steps.map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined} className={`flex min-w-0 flex-col items-center gap-1.5 rounded-lg px-1 py-2 text-center text-xs font-semibold @xl:flex-row @xl:gap-3 @xl:px-3 @xl:text-left @xl:text-sm ${index === step ? 'bg-accent text-accent-foreground' : 'text-muted-foreground'}`}>
        <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full ${index === step ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}>{index < step ? <Check size={15} /> : index + 1}</span>
        {label}
      </li>)}
    </ol>
  </Card>
}

export function BookingResultScreen({ context, shipment, onRetry, fetching, error, ...actions }: {
  context: ShipmentContext
  shipment?: ShipmentDetail
  onRetry: () => void
  fetching: boolean
  error?: string
  onOpenShipment: (id: DbId) => void
  onOpenShipments: () => void
  onStartNew: () => void
  onEditQuote: () => void
}) {
  const fees = useGhnOrderFees(context, shipment)
  return <div className="@container space-y-6">
    <PageHeader title="Tạo vận đơn" description="Chọn dịch vụ và xác nhận thông tin gửi hàng." />
    <BookingStepper step={2} />
    <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-4">
        <h2 className="text-xl font-semibold">{steps[2]}</h2>
        {shipment ? <BookingResult {...actions} shipment={shipment} orderFees={fees.data} onRefresh={onRetry} fetching={fetching} refreshError={error} /> : <Card className="space-y-4">
          {fetching ? <Spinner label="Đang tải kết quả đặt vận đơn" /> : <>
            <Alert tone="error" title="Không thể tải kết quả vận đơn">{error}</Alert>
            <Button variant="outline" onClick={onRetry}>Tải lại trạng thái</Button>
          </>}
          <Button variant="ghost" onClick={actions.onStartNew}>Tạo đơn mới</Button>
        </Card>}
      </div>
      {shipment && <aside className="min-w-0 space-y-4 @4xl:sticky @4xl:top-24" aria-label="Tóm tắt tạo vận đơn">
        <Card>
          <SectionTitle icon={MapPin}>Thông tin gửi hàng</SectionTitle>
          <FieldList fields={[
            { label: 'Người gửi', value: addressPreview(shipment.sender) },
            { label: 'Người nhận', value: addressPreview(shipment.receiver) },
            { label: 'Kiện hàng', value: `${shipment.parcel.weightGrams.toLocaleString('vi-VN')} g` },
            { label: 'Tiền thu hộ (COD)', value: formatMoney(shipment.codAmount) },
          ]} />
        </Card>
      </aside>}
    </div>
  </div>
}

function RateCard({ rate, now, onSelect, blocked, issue }: { rate: Rate; now: number; onSelect: () => void; blocked: boolean; issue?: string }) {
  const state = getRateState(rate, now)
  return <Card className="space-y-4" aria-label={`${rate.carrier} ${rate.serviceName}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><CarrierBadge name={rate.carrier} /><h3 className="mt-2 break-words text-base font-semibold">{rate.serviceName}</h3></div>
      <Badge tone={state === 'available' ? 'success' : state === 'expired' ? 'warning' : 'neutral'}>{state === 'available' ? 'Khả dụng' : state === 'expired' ? 'Hết hạn' : 'Không khả dụng'}</Badge>
    </div>
    <FeeFields rate={rate} />
    <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-lg bg-muted px-3 py-2.5 text-xs text-foreground">
      <span className="inline-flex items-center gap-2"><Truck size={15} aria-hidden="true" /> Dự kiến giao <span>{formatEta(rate)}</span></span>
      <span className="inline-flex items-center gap-2"><CalendarClock size={15} aria-hidden="true" /> Hiệu lực đến {formatRateDeadline(rate)}</span>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground">{issue ?? `Mã dịch vụ ${rate.serviceCode}`}</span>
      <Button aria-label={`Chọn ${rate.carrier} ${rate.serviceName}`} disabled={Boolean(issue) || blocked} onClick={onSelect}>Chọn dịch vụ <ArrowRight size={16} aria-hidden="true" /></Button>
    </div>
  </Card>
}

function BookingResult({ shipment, orderFees, onOpenShipment, onOpenShipments, onStartNew, onEditQuote, onRefresh, fetching, refreshError }: {
  shipment: ShipmentDetail
  orderFees?: GhnOrderFees
  onOpenShipment: (id: DbId) => void
  onOpenShipments: () => void
  onStartNew?: () => void
  onEditQuote: () => void
  onRefresh: () => void
  fetching: boolean
  refreshError?: string
}) {
  const simulated = shipment.carrierTrackingCode?.startsWith('DEMO-')
  const state = simulated && shipment.bookingStatus === 'SUCCESS'
    ? { title: 'Đã tạo vận đơn mô phỏng', text: 'VietGo đã lưu vận đơn trong cơ sở dữ liệu demo.', tone: 'success' as const }
    : outcome[shipment.bookingStatus]
  const active = shipment.bookingStatus === 'PENDING' || shipment.bookingStatus === 'UNKNOWN'
  const attempt = shipment.bookingAttempts.at(-1)
  return <Card className="space-y-4">
    <Alert title={state.title} tone={state.tone}>
      <p>{state.text}</p>
      {(shipment.bookingStatus === 'FAILED' || shipment.bookingStatus === 'UNKNOWN') &&
        <BookingIssueDetails carrier={shipment.carrier} errorCode={attempt?.errorCode} apiDiagnostic={attempt?.apiDiagnostic} />}
    </Alert>
    <FieldList fields={[
      { label: 'Trạng thái tạo đơn', value: <BookingStatusBadge status={shipment.bookingStatus} /> },
      { label: 'Mã VietGo', value: shipment.vietgoTrackingCode },
      { label: 'Mã vận đơn hãng', value: shipment.carrierTrackingCode ?? missing },
      { label: 'Hãng vận chuyển', value: shipment.carrier },
      { label: 'Dịch vụ', value: shipment.selectedRate.serviceName },
      ...(shipment.bookingStatus === 'SUCCESS' && shipment.carrier === 'GHN'
        ? [{ label: 'Dự kiến giao', value: formatEta(shipment.selectedRate, shipment.confirmedEtaExpectedAt) }] : []),
      { label: 'Bên trả phí', value: payerLabel(shipment.payer) },
      { label: 'Tiền thu hộ (COD)', value: formatMoney(shipment.codAmount) },
    ]} />
    {shipment.bookingStatus === 'SUCCESS' && <ConfirmedFeeFields shipment={shipment} orderFees={orderFees} />}
    {refreshError && <Alert title="Chưa cập nhật được kết quả" tone="error">{refreshError}</Alert>}
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => onOpenShipment(shipment.id)}><PackageCheck size={16} aria-hidden="true" /> Xem chi tiết</Button>
      {onStartNew && <Button variant="outline" onClick={onStartNew}>Tạo đơn mới</Button>}
      {active && <Button variant="outline" loading={fetching} onClick={onRefresh}>Tải lại trạng thái</Button>}
      {shipment.bookingStatus === 'FAILED' && <Button variant="outline" onClick={onEditQuote}>Về báo giá</Button>}
      <Button variant="ghost" onClick={onOpenShipments}>Danh sách vận đơn</Button>
    </div>
  </Card>
}

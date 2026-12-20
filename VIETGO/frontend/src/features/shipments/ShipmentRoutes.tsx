import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Alert, Button, Spinner } from '@/components/ui'
import { useSession } from '@/features/auth/session'
import { QuotesRoute } from '@/features/quotes/QuotesRoute'
import { addressCatalogKey, catalogAddress, type AddressCatalog } from '@/features/quotes/address-catalog'
import { bookingRateIssue } from '@/features/quotes/booking-limits'
import { quoteInputSchema, type BookingSelection, type QuoteInput } from '@/features/quotes/schema'
import { quoteFromDraft, repeatBoxApi } from '@/features/repeatbox/repeatbox.service'
import { TrackingPanel } from '@/features/tracking/TrackingPage'
import { ApiError } from '@/services/api-client'
import { BookingFlow, BookingResultScreen, BookingStepper } from './BookingFlow'
import { prepareConfirmation, readConfirmation, saveConfirmation } from './booking-confirmation'
import { linkedHandoff, readHandoff, saveHandoff, settleHandoff } from './booking-handoff'
import { ShipmentDetailPage } from './ShipmentDetailPage'
import { ShipmentsPage } from './ShipmentsPage'
import { useShipment } from './shipment.queries'
import { shipmentApiService, shipmentErrorText } from './shipment.service'
import type { ShipmentDetail } from './shipment.types'

const shipmentList = '/app/van-don'
const shipmentPath = (id: string) => shipmentList + '/' + encodeURIComponent(id)
const createShipmentPath = '/app/tao-van-don'
const resultPath = (id: string) => `${createShipmentPath}/ket-qua/${encodeURIComponent(id)}`
type BookingStep = 'select' | 'review'

function bookingPath(step: BookingStep, occurrenceId?: string, quoteId?: string) {
  const params = new URLSearchParams()
  if (occurrenceId) params.set('occurrenceId', occurrenceId)
  if (quoteId) params.set('quoteId', quoteId)
  const query = params.toString()
  return `${createShipmentPath}/${step === 'select' ? 'chon-dich-vu' : 'xac-nhan'}${query ? `?${query}` : ''}`
}

function readSavedConfirmation(scope: string, quoteId: string) {
  try { return readConfirmation(scope, quoteId) } catch { return undefined }
}

function localityName(catalog: AddressCatalog | undefined, contact: QuoteInput['sender']) {
  if (!catalog) return
  const { provinceCode, wardCode } = catalogAddress(catalog, contact.provinceCode, contact.wardCode)
  const province = catalog.provinces.find(item => item.code === provinceCode)
  const ward = catalog.wards.find(item => item.code === wardCode && item.provinceCode === provinceCode)
  if (!province || !ward) return
  const district = catalog.districts.find(item => item.code === ward.districtCode && item.provinceCode === provinceCode)
  return [ward.name, district?.name, province.name].filter(Boolean).join(', ')
}

export function CreateShipmentEntry() {
  const [params] = useSearchParams()
  return <Navigate replace to={bookingPath('select', params.get('occurrenceId') ?? undefined)} />
}

export function CreateShipmentPage({ step }: { step: BookingStep }) {
  const ownerId = useSession()?.session?.user.id
  const scope = `api:${ownerId ?? 'anonymous'}`
  const [params] = useSearchParams()
  const occurrenceId = params.get('occurrenceId') ?? undefined
  const quoteId = params.get('quoteId')
  const location = useLocation()
  const navigate = useNavigate()
  const selectedInput = quoteInputSchema.safeParse(location.state?.prefill)
  const prefill = selectedInput.success && selectedInput.data.occurrenceId === occurrenceId ? selectedInput.data : undefined

  async function openReview(id: string) {
    // Replace the form entry with this quote so Back can recover its rates.
    await navigate(bookingPath('select', occurrenceId, id), { replace: true })
    void navigate(bookingPath('review', occurrenceId, id))
  }

  if (quoteId) return <SavedBookingStep key={JSON.stringify([scope, occurrenceId, quoteId, step])}
    scope={scope} step={step} occurrenceId={occurrenceId} quoteId={quoteId} />
  if (step === 'review') return <Navigate replace to={bookingPath('select', occurrenceId)} />
  if (occurrenceId) return <OccurrenceQuoteEntry key={JSON.stringify([scope, occurrenceId, location.key])}
    scope={scope} id={occurrenceId} prefill={prefill} onSelected={openReview} />
  return <QuoteEntry key={`${scope}:${location.key}`} scope={scope} prefill={prefill} onSelected={openReview} />
}

function OccurrenceQuoteEntry({ scope, id, prefill, onSelected }: {
  scope: string; id: string; prefill?: QuoteInput; onSelected: (id: string) => Promise<void>
}) {
  const saved = linkedHandoff(scope, id)
  const confirmation = saved && readSavedConfirmation(scope, saved.quoteId)
  const query = useQuery({ queryKey: ['repeatbox', scope, 'quote-occurrence', id],
    queryFn: ({ signal }) => repeatBoxApi.occurrence(id, signal) })

  if (query.data?.status === 'SHIPMENT_CREATED' && query.data.shipmentId) {
    return <Alert title="Kỳ gửi đã có vận đơn"><Link to={resultPath(query.data.shipmentId)} className="underline">Xem vận đơn</Link></Alert>
  }
  if (saved && confirmation?.phase === 'sent' && !confirmation.rejectionCode && confirmation.input.occurrenceId === id) {
    return <div className="@container space-y-6">
      <BookingStepper step={0} />
      <Alert title="Kỳ gửi có yêu cầu tạo vận đơn đã lưu">
        <Link to={confirmation.shipmentId ? resultPath(confirmation.shipmentId) : bookingPath('review', id, saved.quoteId)} className="underline">Mở yêu cầu của kỳ gửi</Link>
        <Button variant="ghost" asChild><Link to={bookingPath('select')}>Tạo đơn mới</Link></Button>
      </Alert>
    </div>
  }
  if (query.isPending || (query.isFetching && !query.isFetchedAfterMount)) return <Spinner />
  if (query.isError || query.data.status !== 'DRAFT_READY') {
    return <Alert title="Bản nháp không còn khả dụng"><Link to="/app/repeatbox" className="underline">Về RepeatBox</Link></Alert>
  }
  return <div className="space-y-6">
    <Alert title="Báo giá cho kỳ RepeatBox">
      Khi cần đổi thông tin gửi hàng, hãy lưu thay đổi trong bản nháp trước.
      <Button variant="ghost" asChild><Link to="/app/repeatbox">Về RepeatBox</Link></Button>
    </Alert>
    <QuoteEntry scope={scope} occurrenceId={id} prefill={prefill ?? { ...quoteFromDraft(query.data.draft), occurrenceId: id }}
      onSelected={onSelected} />
  </div>
}

function QuoteEntry({ scope, occurrenceId, prefill, onSelected }: {
  scope: string; occurrenceId?: string; prefill?: QuoteInput; onSelected: (id: string) => Promise<void>
}) {
  const client = useQueryClient()
  const [selectionError, setSelectionError] = useState<string>()
  const legacy = !occurrenceId ? linkedHandoff(scope) : undefined
  const legacyConfirmation = legacy && readSavedConfirmation(scope, legacy.quoteId)

  function selectRate(value: BookingSelection) {
    if (value.input.occurrenceId !== occurrenceId) return
    try {
      if (prepareConfirmation(scope, value.quoteId, value.rateId, occurrenceId).phase === 'sent') {
        setSelectionError('Báo giá này đã có yêu cầu tạo vận đơn. Hãy lấy báo giá mới cho đơn khác.')
        return
      }
      const catalog = client.getQueryData<AddressCatalog>(addressCatalogKey)
      saveHandoff(scope, { ...value, localities: {
        sender: localityName(catalog, value.input.sender), receiver: localityName(catalog, value.input.receiver),
      } })
    } catch {
      setSelectionError('Kiểm tra quyền lưu trữ của trình duyệt để có thể khôi phục yêu cầu khi tải lại trang.')
      return
    }
    void onSelected(value.quoteId)
  }

  return <div className="@container space-y-6">
    <BookingStepper step={0} />
    {selectionError && <Alert tone="error" title="Không thể tiếp tục với báo giá">{selectionError}</Alert>}
    {legacy && legacyConfirmation?.phase === 'sent' && !legacyConfirmation.shipmentId && !legacyConfirmation.rejectionCode &&
      <Link className="underline" to={bookingPath('review', undefined, legacy.quoteId)}>Mở yêu cầu đã gửi trước đây</Link>}
    <QuotesRoute prefill={prefill} onSelectRate={selectRate} />
  </div>
}

function SavedBookingStep({ scope, occurrenceId, quoteId, step }: {
  scope: string; occurrenceId?: string; quoteId: string; step: BookingStep
}) {
  const navigate = useNavigate()
  const [handoff] = useState(() => readHandoff(scope, quoteId, occurrenceId))
  const [confirmation] = useState(() => readSavedConfirmation(scope, quoteId))
  const confirmRate = handoff?.result.rates.find(rate => rate.id === confirmation?.input.rateId)
  const choose = bookingPath('select', occurrenceId)

  if (step === 'review' && confirmation?.shipmentId && confirmation.input.occurrenceId === occurrenceId) {
    return <Navigate replace to={resultPath(confirmation.shipmentId)} />
  }
  if (!handoff || !confirmation || confirmation.input.occurrenceId !== occurrenceId || !confirmRate
    || (step === 'select' && confirmation.phase === 'sent')
    || (step === 'review' && confirmation.phase === 'draft' && bookingRateIssue(confirmRate, handoff.result, handoff.input))) {
    return <Navigate replace to={choose} />
  }

  return <BookingFlow scope={scope} service={shipmentApiService} quote={{ input: handoff.input, result: handoff.result }}
    initialRateId={handoff.rateId} localities={handoff.localities}
    navigation={{ step, onReview: () => void navigate(bookingPath('review', occurrenceId, quoteId)),
      onChoose: () => void navigate(bookingPath('select', occurrenceId, quoteId)),
      onBooked: id => void navigate(resultPath(id), { replace: true }),
    }}
    onEditQuote={() => void navigate(choose, { state: { prefill: handoff.input } })}
    onOpenShipments={() => void navigate(shipmentList)}
    onOpenShipment={id => void navigate(shipmentPath(id))}
    onStartNew={() => void navigate(bookingPath('select'))}
    onBookingSuccess={input => { try { settleHandoff(scope, quoteId, input, true) } catch { /* The result can retry cleanup on reload. */ } }} />
}

function matchesShipment(shipment: ShipmentDetail, previous: ShipmentDetail) {
  return previous.bookingKey === shipment.bookingKey && previous.rateId === shipment.rateId
    && previous.quoteRequestId === shipment.quoteRequestId
}

export function ShipmentBookingResultPage() {
  const ownerId = useSession()?.session?.user.id
  const { shipmentId } = useParams()
  const navigate = useNavigate()
  const id = shipmentId && /^-?\d+$/.test(shipmentId) ? shipmentId : undefined
  const scope = `api:${ownerId ?? 'anonymous'}`
  const context = { scope, service: shipmentApiService }
  const detail = useShipment(context, ownerId ? id : undefined, (shipment, previous) => {
    if (shipment.ownerUserId !== ownerId) throw new ApiError('http', 'Shipment access denied', 403, { error: { code: 'FORBIDDEN' } })
    const confirmation = readSavedConfirmation(scope, shipment.quoteRequestId)
    const matchesConfirmation = !confirmation || confirmation.shipmentId !== id || (confirmation.input.bookingKey === shipment.bookingKey
      && confirmation.input.rateId === shipment.rateId)
    if (shipment.id !== id || !Array.isArray(shipment.bookingAttempts) || (previous && !matchesShipment(shipment, previous))
      || !matchesConfirmation || !['SUCCESS', 'FAILED', 'PENDING', 'UNKNOWN'].includes(shipment.bookingStatus)
      || (shipment.bookingStatus === 'SUCCESS' && !shipment.carrierTrackingCode?.trim())) {
      throw new ApiError('invalid_response', 'Shipment result does not match the requested booking')
    }
  })
  const denied = detail.error instanceof ApiError && [401, 403, 404].includes(detail.error.status ?? 0)
  const shipment = !denied && detail.data?.ownerUserId === ownerId ? detail.data : undefined

  useEffect(() => {
    if (!shipment) return
    try {
      const quoteId = shipment.quoteRequestId
      const confirmation = readConfirmation(scope, quoteId)
      if (confirmation?.phase !== 'sent' || confirmation.input.bookingKey !== shipment.bookingKey
        || confirmation.input.rateId !== shipment.rateId || (confirmation.shipmentId && confirmation.shipmentId !== shipment.id)) return
      if (!confirmation.shipmentId) saveConfirmation(scope, quoteId, { ...confirmation, shipmentId: shipment.id })
      if (shipment.bookingStatus === 'FAILED' || (shipment.bookingStatus === 'SUCCESS' && shipment.carrierTrackingCode?.trim())) {
        settleHandoff(scope, quoteId, confirmation.input, shipment.bookingStatus === 'SUCCESS')
      }
    } catch { /* The result remains available via the shipment API. */ }
  }, [scope, shipment])

  function editQuote() {
    const quoteId = shipment?.quoteRequestId
    const confirmation = quoteId ? readSavedConfirmation(scope, quoteId) : undefined
    const occurrenceId = confirmation?.input.occurrenceId
    const handoff = quoteId ? readHandoff(scope, quoteId, occurrenceId) : undefined
    void navigate(bookingPath('select', occurrenceId), { state: { prefill: handoff?.input } })
  }

  return <BookingResultScreen context={context} shipment={shipment} fetching={detail.isFetching}
    error={!id ? 'Không tìm thấy vận đơn được yêu cầu.' : detail.error ? shipmentErrorText(detail.error) : undefined}
    onRetry={() => { if (id && ownerId) void detail.refetch() }} onEditQuote={editQuote}
    onOpenShipment={value => void navigate(shipmentPath(value))} onOpenShipments={() => void navigate(shipmentList)}
    onStartNew={() => void navigate(bookingPath('select'))} />
}

export function ShipmentBrowser() {
  const session = useSession()?.session
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const route = useParams()
  const id = route.shipmentId ?? params.get('shipmentId')
  const context = { scope: 'api:' + (session?.user.id ?? 'preview'), service: shipmentApiService }
  if (id) return <ShipmentDetailPage {...context} id={id} defaultHistoryOpen onBack={() => void navigate(shipmentList)}
    renderTrackingHistory={shipment => <TrackingPanel id={shipment.id} scope={context.scope} carrier={shipment.carrier} demo={Boolean(shipment.carrierTrackingCode?.startsWith('DEMO-'))} />} />
  return <ShipmentsPage {...context} onOpenShipment={value => void navigate(shipmentPath(value))}
    onCreate={() => void navigate(createShipmentPath)} />
}

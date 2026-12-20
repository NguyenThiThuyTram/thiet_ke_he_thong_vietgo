import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Spinner } from '@/components/ui'
import { quoteFromDraft, repeatBoxApi } from '@/features/repeatbox/repeatbox.service'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useSession } from '@/features/auth/session'
import { QuotesRoute } from '@/features/quotes/QuotesRoute'
import { addressCatalogKey, catalogAddress, type AddressCatalog } from '@/features/quotes/address-catalog'
import { quoteInputSchema, quoteResultSchema, type BookingSelection, type QuoteInput } from '@/features/quotes/schema'
import { TrackingPanel } from '@/features/tracking/TrackingPage'
import { BookingFlow } from './BookingFlow'
import { prepareConfirmation, readConfirmation } from './booking-confirmation'
import { ShipmentDetailPage } from './ShipmentDetailPage'
import { ShipmentsPage } from './ShipmentsPage'
import { shipmentApiService } from './shipment.service'

const shipmentList = '/app/van-don'
const shipmentPath = (id: string) => shipmentList + '/' + encodeURIComponent(id)
const createShipmentPath = '/app/tao-van-don'
const handoffKey = (scope: string, occurrenceId?: string) => 'vietgo:booking-handoff:' + scope + (occurrenceId ? ':repeat:' + occurrenceId : '')
type BookingHandoff = BookingSelection & { localities?: { sender?: string; receiver?: string } }

function readHandoff(scope: string, occurrenceId?: string): BookingHandoff | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(handoffKey(scope, occurrenceId)) ?? 'null') as BookingHandoff | null
    if (!saved) return
    const result = quoteResultSchema.parse(saved.result)
    const rate = result.rates.find(item => item.id === saved.rateId)
    const input = quoteInputSchema.parse(saved.input)
    if (!rate || saved.quoteId !== result.id || saved.isMock || input.occurrenceId !== occurrenceId) return
    return { ...saved, result, rate, input, localities: {
      sender: typeof saved.localities?.sender === 'string' ? saved.localities.sender : undefined,
      receiver: typeof saved.localities?.receiver === 'string' ? saved.localities.receiver : undefined,
    } }
  } catch { return undefined }
}

function localityName(catalog: AddressCatalog | undefined, contact: QuoteInput['sender']): string | undefined {
  if (!catalog) return
  const { provinceCode, wardCode } = catalogAddress(catalog, contact.provinceCode, contact.wardCode)
  const province = catalog.provinces.find(item => item.code === provinceCode)
  const ward = catalog.wards.find(item => item.code === wardCode && item.provinceCode === provinceCode)
  if (!province || !ward) return
  const district = catalog.districts.find(item => item.code === ward.districtCode && item.provinceCode === provinceCode)
  return [ward.name, district?.name, province.name].filter(Boolean).join(', ')
}

export function CreateShipmentPage() {
  const session = useSession()?.session
  const scope = session ? `api:${session.user.id}` : 'api:anonymous'
  const [params] = useSearchParams()
  const id = params.get('occurrenceId')
  return id ? <OccurrenceShipmentFlow key={`${scope}:${id}`} scope={scope} id={id} /> : <CreateShipmentFlow key={scope} scope={scope} />
}

function OccurrenceShipmentFlow({ scope, id }: { scope: string; id: string }) {
  const [recovering] = useState(() => {
    const handoff = readHandoff(scope, id)
    if (!handoff) return false
    try { return readConfirmation(scope, handoff.quoteId)?.phase === 'sent' } catch { return true }
  })
  const query = useQuery({ queryKey: ['repeatbox', scope, 'quote-occurrence', id],
    queryFn: ({ signal }) => repeatBoxApi.occurrence(id, signal), enabled: !recovering })
  if (recovering) return <CreateShipmentFlow scope={scope} occurrenceId={id} />
  if (query.isPending) return <Spinner />
  if (query.isError || (query.data.status !== 'DRAFT_READY' && query.data.status !== 'SHIPMENT_CREATED')) {
    return <Alert title="Bản nháp không còn khả dụng"><Link to="/app/repeatbox" className="underline">Về RepeatBox</Link></Alert>
  }
  if (query.data.status === 'SHIPMENT_CREATED' && query.data.shipmentId) {
    return <Alert title="Kỳ gửi đã có vận đơn"><Link to={shipmentPath(query.data.shipmentId)} className="underline">Xem vận đơn</Link></Alert>
  }
  return <>
    <Alert title="Báo giá cho kỳ RepeatBox">
      Khi cần đổi thông tin gửi hàng, hãy lưu thay đổi trong bản nháp trước.
      <Button variant="ghost" asChild><Link to="/app/repeatbox">Về RepeatBox</Link></Button>
    </Alert>
    <CreateShipmentFlow scope={scope} occurrenceId={id} draft={{ ...quoteFromDraft(query.data.draft), occurrenceId: id }} />
  </>
}

function CreateShipmentFlow({ scope, occurrenceId, draft }: { scope: string; occurrenceId?: string; draft?: QuoteInput }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const storageKey = handoffKey(scope, occurrenceId)
  const [selection, setSelection] = useState(() => readHandoff(scope, occurrenceId))
  const [prefill, setPrefill] = useState<QuoteInput | undefined>(draft)
  const [storageError, setStorageError] = useState(false)

  function clearHandoff() {
    try {
      sessionStorage.removeItem(storageKey)
      setStorageError(false)
      setSelection(undefined)
      return true
    } catch {
      setStorageError(true)
      return false
    }
  }

  return <>
    {storageError && <Alert tone="error" title="Không thể lưu hoặc cập nhật xác nhận">Kiểm tra quyền lưu trữ của trình duyệt để có thể khôi phục yêu cầu khi tải lại trang.</Alert>}
    {selection ? <BookingFlow scope={scope} service={shipmentApiService}
      quote={{ input: selection.input, result: selection.result }} initialRateId={selection.rateId} localities={selection.localities}
      onEditQuote={() => { if (clearHandoff()) setPrefill(selection.input) }}
      onOpenShipments={() => void navigate(shipmentList)}
      onOpenShipment={id => void navigate(shipmentPath(id))}
      onStartNew={() => {
        if (!clearHandoff()) return
        setPrefill(undefined)
        if (occurrenceId) void navigate(createShipmentPath)
      }} /> : <QuotesRoute prefill={prefill} onSelectRate={value => {
      if (value.input.occurrenceId !== occurrenceId) return
      try {
        prepareConfirmation(scope, value.quoteId, value.rateId, occurrenceId)
        const catalog = client.getQueryData<AddressCatalog>(addressCatalogKey)
        const handoff: BookingHandoff = { ...value, localities: {
          sender: localityName(catalog, value.input.sender), receiver: localityName(catalog, value.input.receiver),
        } }
        sessionStorage.setItem(storageKey, JSON.stringify(handoff))
        setStorageError(false)
        setSelection(handoff)
      } catch {
        setStorageError(true)
      }
    }} />}
  </>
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

import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Spinner } from '@/components/ui'
import { quoteFromDraft, repeatBoxApi } from '@/features/repeatbox/repeatbox.service'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { env } from '@/config/env'
import { useSession } from '@/features/auth/session'
import { QuotesRoute } from '@/features/quotes/QuotesRoute'
import { quoteInputSchema, quoteResultSchema, type BookingSelection, type QuoteInput } from '@/features/quotes/schema'
import { TrackingPanel } from '@/features/tracking/TrackingPage'
import { BookingFlow } from './BookingFlow'
import { ShipmentDetailPage } from './ShipmentDetailPage'
import { ShipmentsPage } from './ShipmentsPage'
import { shipmentApiService } from './shipment.service'

const demoInput: QuoteInput = {
  sender: { name: 'Shop VietGo', phone: '0900000001', address: 'Điểm gửi minh họa', provinceCode: 'DEMO-HCM', wardCode: 'DEMO-A' },
  receiver: { name: 'Người nhận demo', phone: '0900000002', address: 'Điểm nhận minh họa', provinceCode: 'DEMO-HCM', wardCode: 'DEMO-B' },
  parcel: { description: 'Áo mẫu', weightGrams: 500, lengthCm: 20, widthCm: 15, heightCm: 10 },
  codAmount: '150000', payer: 'SHOP',
}

const shipmentList = '/app/van-don'
const shipmentPath = (id: string) => shipmentList + '/' + encodeURIComponent(id)

function readHandoff(key: string): BookingSelection | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null') as BookingSelection | null
    if (!saved) return
    const result = quoteResultSchema.parse(saved.result)
    const rate = result.rates.find(item => item.id === saved.rateId)
    if (!rate || saved.quoteId !== result.id || (saved.isMock && !env.carrierDemo)) return
    return { ...saved, result, rate, input: quoteInputSchema.parse(saved.input) }
  } catch { return undefined }
}

export function CreateShipmentPage() {
  const session = useSession()?.session
  const scope = session ? `api:${session.user.id}` : env.apiMode
  const [params] = useSearchParams()
  const id = params.get('occurrenceId')
  return id ? <OccurrenceShipmentFlow key={id} scope={scope} id={id} /> : <CreateShipmentFlow key={scope} scope={scope} />
}

function OccurrenceShipmentFlow({ scope, id }: { scope: string; id: string }) {
  const query = useQuery({ queryKey: ['repeatbox', scope, 'quote-occurrence', id],
    queryFn: ({ signal }) => repeatBoxApi.occurrence(id, signal) })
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
    <CreateShipmentFlow scope={scope} draft={{ ...quoteFromDraft(query.data.draft), occurrenceId: id }} />
  </>
}

function CreateShipmentFlow({ scope, draft }: { scope: string; draft?: QuoteInput }) {
  const navigate = useNavigate()
  const storageKey = 'vietgo:booking-handoff:' + scope + (draft?.occurrenceId ? ':repeat:' + draft.occurrenceId : '')
  const [selection, setSelection] = useState(() => readHandoff(storageKey))
  const [prefill, setPrefill] = useState<QuoteInput | undefined>(draft ?? (env.carrierDemo ? demoInput : undefined))

  function clearHandoff() {
    try { sessionStorage.removeItem(storageKey) } catch { /* The active flow remains usable in memory. */ }
    setSelection(undefined)
  }

  if (selection) return <BookingFlow scope={scope} service={shipmentApiService}
    quote={{ input: selection.input, result: selection.result }} initialRateId={selection.rateId}
    onEditQuote={() => { setPrefill(selection.input); clearHandoff() }}
    onOpenShipments={() => { clearHandoff(); void navigate(shipmentList) }}
    onOpenShipment={id => { clearHandoff(); void navigate(shipmentPath(id)) }} />

  return <QuotesRoute prefill={prefill} onSelectRate={value => {
    try { sessionStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* BookingFlow reports its own recovery state. */ }
    setSelection(value)
  }} />
}

export function ShipmentBrowser() {
  const session = useSession()?.session
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const route = useParams()
  const id = route.shipmentId ?? params.get('shipmentId')
  const context = { scope: 'api:' + (session?.user.id ?? 'preview'), service: shipmentApiService }
  if (id) return <ShipmentDetailPage {...context} id={id} onBack={() => void navigate(shipmentList)}
    renderTrackingHistory={shipment => <TrackingPanel id={shipment.id} scope={context.scope} demo={Boolean(shipment.carrierTrackingCode?.startsWith('DEMO-'))} />} />
  return <ShipmentsPage {...context} onOpenShipment={value => void navigate(shipmentPath(value))}
    onCreate={() => void navigate('/app/tao-van-don')} />
}

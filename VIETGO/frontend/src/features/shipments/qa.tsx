import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import './preview.css'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { HashRouter, Link, Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { PortalLayout } from '@/components/layout/PortalLayout'
import { Alert, Button, Card, Spinner } from '@/components/ui'
import { env } from '@/config/env'
import { setAuthTokenProvider } from '@/services/api-client'
import { BookingFlow } from './BookingFlow'
import { ShipmentDetailPage } from './ShipmentDetailPage'
import { ShipmentsPage } from './ShipmentsPage'
import type { ShipmentContext } from './shipment.queries'
import { createShipmentApiService, shipmentApiService } from './shipment.service'
import type { BookingQuote } from './shipment.types'

const createPath = '/app/tao-van-don'
const listPath = '/app/van-don'
const actor = new URLSearchParams(location.search).get('user') === 'other' ? 'other' : 'owner'
const qaReady = import.meta.env.DEV && import.meta.env.VITE_SHIPMENT_QA === '1'
  && env.apiMode === 'api' && env.apiBaseUrl === `${location.origin}/api/v1` && location.hostname === '127.0.0.1'
const shortBookingClient = createShipmentApiService(300)
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })

async function testInput<T>(path: 'session' | 'quote', params: URLSearchParams, signal?: AbortSignal): Promise<T> {
  params.set('user', actor)
  const response = await fetch(`/__shipment_qa/${path}?${params}`, { signal, headers: { 'X-VietGo-QA': 'shipment' } })
  if (!response.ok) throw new Error('Không tải được dữ liệu QA')
  return response.json() as Promise<T>
}

function BookingQa({ context }: { context: ShipmentContext }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const scenario = params.get('case') ?? 'success'
  const slot = params.get('slot') ?? 'review'
  const quote = useQuery({
    queryKey: ['qa-quote', context.scope, scenario, slot], staleTime: Infinity,
    queryFn: ({ signal }) => testInput<BookingQuote>('quote', new URLSearchParams({ case: scenario, slot }), signal),
  })
  if (quote.isPending) return <Card><Spinner label="Đang tải báo giá QA" /></Card>
  if (quote.isError) return <Card><Alert title="Không tải được báo giá QA" tone="error" /><Button className="mt-3" onClick={() => void quote.refetch()}>Tải lại báo giá</Button></Card>
  const rateId = quote.data.result.rates.find(({ carrier }) => carrier === params.get('carrier'))?.id
  return <BookingFlow {...context} service={scenario === 'browser-timeout' ? shortBookingClient : context.service} quote={quote.data} initialRateId={rateId}
    onEditQuote={() => void navigate(`/app/bao-gia-qa?${new URLSearchParams({ case: scenario })}`)} onOpenShipments={() => void navigate(listPath)}
    onOpenShipment={(id) => void navigate(`${listPath}?${new URLSearchParams({ shipmentId: id })}`)} />
}

function ShipmentsQa({ context }: { context: ShipmentContext }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const id = params.get('shipmentId')
  function setShipment(nextId?: string) {
    const next = new URLSearchParams(params)
    if (nextId) next.set('shipmentId', nextId)
    else next.delete('shipmentId')
    setParams(next)
  }
  if (id) return <ShipmentDetailPage {...context} id={id} onBack={() => setShipment()} />
  return <ShipmentsPage {...context} onOpenShipment={setShipment} onCreate={() => void navigate(createPath)} />
}

function QuoteQa() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  return <Card className="space-y-4">
    <Alert title="Điểm nối Quote trong QA">Dùng báo giá thử mới để kiểm tra một lần xác nhận khác.</Alert>
    <Button onClick={() => void navigate(`${createPath}?${new URLSearchParams({ case: params.get('case') ?? 'success', slot: crypto.randomUUID() })}`)}>Lấy báo giá QA mới</Button>
  </Card>
}

function ComplaintQa() {
  const [params] = useSearchParams()
  return <Card className="space-y-4">
    <Alert title="Điểm nối Khiếu nại">Mã ID vận đơn đã chuyển đến route của Hân.</Alert>
    <p>ID vận đơn {params.get('shipmentId')}</p>
    <Button asChild variant="outline"><Link to={listPath}>Về danh sách</Link></Button>
  </Card>
}

export function ShipmentQa({ context }: { context: ShipmentContext }) {
  return <QueryClientProvider client={queryClient}>
    <HashRouter>
      <Routes>
        <Route path="/app" element={<PortalLayout portal="shop" />}>
          <Route path="tao-van-don" element={<BookingQa context={context} />} />
          <Route path="van-don" element={<ShipmentsQa context={context} />} />
          <Route path="bao-gia-qa" element={<QuoteQa />} />
          <Route path="khieu-nai" element={<ComplaintQa />} />
          <Route index element={<Navigate to={listPath} replace />} />
          <Route path="*" element={<Card><Alert title="Màn hình thuộc module khác" /></Card>} />
        </Route>
        <Route path="*" element={<Navigate to={createPath} replace />} />
      </Routes>
    </HashRouter>
  </QueryClientProvider>
}

async function mountQa() {
  const root = createRoot(document.getElementById('root')!)
  if (!qaReady) { root.render(<Alert title="Hãy khởi động Full-stack QA để mở trang này" />); return }
  root.render(<Spinner label="Đang mở phiên QA" />)
  try {
    const session = await testInput<{ userId: string; sessionKey: string; token: string }>('session', new URLSearchParams())
    setAuthTokenProvider(() => session.token)
    root.render(<ShipmentQa context={{ service: shipmentApiService, scope: `api:qa:${session.sessionKey}:${session.userId}` }} />)
  } catch {
    root.render(<Alert title="Không mở được phiên QA" tone="error">Kiểm tra dịch vụ Full-stack QA rồi tải lại trang.</Alert>)
  }
}

void mountQa()

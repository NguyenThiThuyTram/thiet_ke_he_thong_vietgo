import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import './preview.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Outlet, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { TrackingTimeline } from '@/components/domain'
import { PortalLayout } from '@/components/layout/PortalLayout'
import { Alert, Badge, Button, Card, EmptyState, Label, Select } from '@/components/ui'
import { BookingFlow } from './BookingFlow'
import { clearPreviewConfirmation, readConfirmation, saveConfirmation } from './booking-confirmation'
import { ShipmentDetailPage } from './ShipmentDetailPage'
import { ShipmentsPage } from './ShipmentsPage'
import { bookedDemoId, createPreviewQuote, createPreviewService, previewCases, type PreviewCase } from './shipment.fixtures'

const screens = ['select', 'confirm', 'result', 'list', 'detail'] as const
const params = new URLSearchParams(location.search)
const scenario = previewCases.find((value) => value === params.get('case')) ?? 'success'
const requestedScreen = screens.find((value) => value === params.get('screen')) ?? 'select'
const resultCases: PreviewCase[] = ['success', 'failed', 'pending', 'unknown']
const screen = requestedScreen === 'result' && !resultCases.includes(scenario) ? 'select' : requestedScreen
const bookingScope = `mock:shop-preview:${scenario}`
const resultScope = `${bookingScope}:result`
const scope = screen === 'result' ? resultScope : bookingScope
const labels: Record<PreviewCase, string> = {
  success: 'Booking thành công', failed: 'Booking thất bại', pending: 'Booking đang xử lý', unknown: 'Booking đang xác minh',
  expired: 'Rate hết hạn', empty: 'Danh sách trống', loading: 'Đang tải dữ liệu', error: 'Lỗi tải dữ liệu',
}

function previewClock() {
  const key = `vietgo:shipment-preview-clock:${scenario}`
  const now = Date.now()
  try {
    const saved = Number(sessionStorage.getItem(key))
    if (saved > 0) return saved
    sessionStorage.setItem(key, String(now))
  } catch { /* BookingFlow reports storage access errors when needed. */ }
  return now
}

const clock = previewClock()
const quote = createPreviewQuote(scenario, clock)
const service = createPreviewService(quote, scenario, scope, clock)
const context = { scope, service }

if (screen === 'result' && import.meta.env.DEV) {
  try {
    if (!readConfirmation(scope, quote.result.id)) saveConfirmation(scope, quote.result.id, {
      phase: 'sent', input: { rateId: '31', bookingKey: '00000000-0000-4000-8000-000000000901' }, shipmentId: bookedDemoId,
    })
  } catch { /* The mock still allows direct review of the other screens. */ }
}

const listPath = '/app/van-don'
const bookingPath = '/app/tao-van-don'
const initialPath = screen === 'detail' ? `${listPath}?shipmentId=101` : screen === 'list' ? listPath : bookingPath

const previewUrl = (nextScreen: typeof screen, nextCase = scenario) => `?${new URLSearchParams({ screen: nextScreen, case: nextCase })}`

function PreviewControls() {
  function changeCase(value: string) {
    const next = previewCases.find((item) => item === value) ?? 'success'
    location.assign(previewUrl(['empty', 'loading', 'error'].includes(next) ? 'list' : 'select', next))
  }

  function reset() {
    try {
      clearPreviewConfirmation(bookingScope, quote.result.id)
      clearPreviewConfirmation(resultScope, quote.result.id)
      sessionStorage.removeItem(`vietgo:shipment-preview-clock:${scenario}`)
    } catch { /* Reload still lets the preview report the storage issue. */ }
    location.assign(previewUrl('select'))
  }

  return <>
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-border bg-surface p-3 sm:px-4" aria-label="Công cụ xem trước">
      <div className="flex flex-wrap items-center gap-1.5"><Badge tone="info">Dữ liệu minh họa</Badge><Button asChild variant="ghost" className="px-2"><a href={previewUrl('select')} aria-label="Tạo vận đơn minh họa">Tạo đơn</a></Button><Button asChild variant="ghost" className="px-2"><a href={previewUrl('list')} aria-label="Danh sách vận đơn minh họa">Danh sách</a></Button></div>
      <div className="flex w-full min-w-0 items-end gap-2 sm:w-auto">
        <div className="min-w-0 flex-1"><Label htmlFor="preview-case" className="text-xs">Kịch bản xem trước</Label><Select id="preview-case" value={scenario} onChange={(event) => changeCase(event.target.value)}>{previewCases.map((item) => <option key={item} value={item}>{labels[item]}</option>)}</Select></div>
        <Button variant="outline" aria-label="Đặt lại lượt thử" className="shrink-0" onClick={reset}>Đặt lại</Button>
      </div>
    </div>
    <Outlet />
  </>
}

function PreviewBooking() {
  const navigate = useNavigate()
  return <BookingFlow {...context} quote={quote} initialRateId={screen === 'confirm' ? '31' : undefined}
    onEditQuote={() => void navigate('/app/bao-gia-minh-hoa')} onOpenShipments={() => void navigate(listPath)}
    onOpenShipment={(id) => void navigate(`${listPath}?${new URLSearchParams({ shipmentId: id })}`)} />
}

function PreviewShipments() {
  const navigate = useNavigate()
  const [search, setSearch] = useSearchParams()
  const id = search.get('shipmentId')
  function changeShipment(nextId?: string) {
    const next = new URLSearchParams(search)
    if (nextId) next.set('shipmentId', nextId)
    else next.delete('shipmentId')
    setSearch(next)
  }

  if (id) return <ShipmentDetailPage {...context} id={id} onBack={() => changeShipment()}
    renderTrackingHistory={(shipment) => <TrackingTimeline events={shipment.bookingStatus === 'SUCCESS' && shipment.id === '101' ? [
      { id: '1', title: 'Chờ hãng lấy hàng', time: new Date(shipment.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }), source: `${shipment.carrier} · minh họa` },
    ] : []} />} />
  return <ShipmentsPage {...context} onOpenShipment={(nextId) => changeShipment(nextId)} onCreate={() => void navigate(bookingPath)} />
}

function PreviewIntegration({ title }: { title: string }) {
  const [search] = useSearchParams()
  return <Card className="space-y-4">
    <Alert title={title}>Đây là điểm nối sang module của thành viên phụ trách. Preview dừng ở điểm bàn giao.</Alert>
    {search.has('shipmentId') && <p className="text-sm">ID vận đơn {search.get('shipmentId')}</p>}
    <Button asChild variant="outline"><a href={previewUrl('select')}>Về tạo vận đơn minh họa</a></Button>
  </Card>
}

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })

export function ShipmentPreview() {
  return <QueryClientProvider client={queryClient}>
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/app" element={<PortalLayout portal="shop" />}>
          <Route element={<PreviewControls />}>
            <Route path="tao-van-don" element={<PreviewBooking />} />
            <Route path="van-don" element={<PreviewShipments />} />
            <Route path="bao-gia-minh-hoa" element={<PreviewIntegration title="Quay lại thông tin báo giá" />} />
            <Route path="khieu-nai" element={<PreviewIntegration title="Chuyển sang khiếu nại" />} />
            <Route path="*" element={<Card><EmptyState title="Màn hình thuộc module khác" action={<Button asChild><a href={previewUrl('select')}>Về xem trước Shipment</a></Button>} /></Card>} />
          </Route>
        </Route>
        <Route path="*" element={<Card><Button asChild><a href={previewUrl('select')}>Về xem trước Shipment</a></Button></Card>} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>
}

createRoot(document.getElementById('root')!).render(import.meta.env.DEV ? <ShipmentPreview /> : <p>Trang này dùng để duyệt giao diện trên Vite dev.</p>)

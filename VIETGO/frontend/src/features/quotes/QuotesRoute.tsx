import { useEffect, useState } from 'react'
import { Alert, Card } from '@/components/ui'
import { env } from '@/config/env'
import { setAuthTokenProvider } from '@/services/api-client'
import { QuotesPage, type QuoteAddressOption } from './QuotesPage'
import { canSelect, quoteInputSchema, type BookingSelection, type QuoteInput } from './schema'

// The composition owner can mount the existing BookingFlow using this callback.
// No booking request, token storage or replacement Auth implementation lives here.
export function QuotesRoute({ onSelectRate }: { onSelectRate?: (selection: BookingSelection) => void }) {
  const [selection, setSelection] = useState<BookingSelection>()
  const [addresses, setAddresses] = useState<QuoteAddressOption[]>()
  const [initialInput, setInitialInput] = useState<QuoteInput>()
  const [sessionStatus, setSessionStatus] = useState<'loading' | 'ready' | 'failed' | 'expired'>('loading')
  const localSessionUrl = import.meta.env.DEV ? import.meta.env.VITE_QUOTES_LOCAL_SESSION_URL as string | undefined : undefined
  useEffect(() => {
    if (!localSessionUrl) return
    const controller = new AbortController()
    let expiryTimer: ReturnType<typeof setTimeout> | undefined
    let token: string | undefined
    const load = async () => {
      const target = new URL(localSessionUrl)
      if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1' || target.port !== '3031' || target.pathname !== '/session' || target.username || target.password || target.search || target.hash) throw new Error('Invalid local session endpoint')
      const response = await fetch(target, { signal: controller.signal, cache: 'no-store', credentials: 'omit' })
      if (!response.ok) throw new Error('Local test session unavailable')
      const value = await response.json() as { token: string; expiresAt: string; authenticationMode: string; addresses: QuoteAddressOption[]; initialInput?: unknown }
      const expires = Date.parse(value.expiresAt)
      if (value.authenticationMode !== 'LOCAL_TEST_SESSION' || typeof value.token !== 'string' || !Number.isFinite(expires) || expires <= Date.now()) throw new Error('Invalid local test session')
      token = value.token
      setAuthTokenProvider(() => token)
      if (Array.isArray(value.addresses)) setAddresses(value.addresses)
      if (value.initialInput) setInitialInput(quoteInputSchema.parse(value.initialInput))
      setSessionStatus('ready')
      expiryTimer = setTimeout(() => { token = undefined; setAuthTokenProvider(); setSessionStatus('expired') }, expires - Date.now())
    }
    void load().catch(() => { if (!controller.signal.aborted) setSessionStatus('failed') })
    return () => { controller.abort(); clearTimeout(expiryTimer); token = undefined; setAuthTokenProvider() }
  }, [localSessionUrl])
  useEffect(() => {
    const controller = new AbortController()
    const url = import.meta.env.VITE_QUOTE_ADDRESS_CATALOG_URL as string | undefined
    if (!url) return
    // Public static catalog only; never fetch carrier credentials or a private backend file.
    const target = new URL(url, window.location.origin)
    if (target.origin !== window.location.origin) return
    void fetch(target, { signal: controller.signal }).then(async response => {
      if (!response.ok) return
      const value: unknown = await response.json()
      if (Array.isArray(value) && value.every(a => a && ['provinceCode', 'wardCode', 'provinceName', 'wardName'].every(key => typeof a[key] === 'string' && a[key].trim()))) setAddresses(value)
    }).catch(() => { /* Manual verified-code entry stays available; no fabricated catalog fallback. */ })
    return () => controller.abort()
  }, [])
  if (env.apiMode !== 'api') return <Alert tone="warning" title="Chưa bật API thật">Đặt VITE_API_MODE=api và khởi động lại frontend để dùng trang tra cứu cước của ứng dụng. Bản preview mock được giữ riêng.</Alert>
  if (localSessionUrl && sessionStatus !== 'ready') return <Alert tone="warning" title="Phiên USER kiểm thử cục bộ">{sessionStatus === 'loading' ? 'Đang kết nối phiên ngắn hạn trên localhost…' : 'Phiên chưa sẵn sàng hoặc đã hết hạn. Khởi động lại công cụ phiên kiểm thử; không có fallback mock.'}</Alert>
  return <>
    <Alert title={localSessionUrl ? 'Phiên USER kiểm thử · API carrier thật' : 'Kết nối Backend VietGo'}>{localSessionUrl
      ? 'Xác thực kiểm thử cục bộ 15 phút; vẫn qua JWT, role USER và ownership. Chưa phải đăng nhập E2E qua Auth chính thức. Không tạo vận đơn.'
      : 'Trang sử dụng API thật, không chuyển sang mock khi lỗi. Phiên JWT do module Auth cung cấp qua setAuthTokenProvider; đăng nhập chưa được tích hợp ở foundation hiện tại.'}</Alert>
    <QuotesPage initialInput={initialInput} addresses={addresses} onSelectRate={value => {
      if (value.isMock || !canSelect(value.rate)) return
      setSelection(value)
      onSelectRate?.(value)
    }}/>
    {selection && <Card><h2 className="font-semibold">Đã chọn dịch vụ</h2><p>{selection.rate.carrier} · {selection.rate.serviceName}</p><p>Mã báo giá: {selection.quoteId} · Mã dịch vụ đã lưu: {selection.rateId}</p>
      {!onSelectRate && <p>Đã giữ lựa chọn trong phiên trang. Chờ wrapper Booking của nhóm tích hợp; chưa tạo vận đơn.</p>}</Card>}
  </>
}

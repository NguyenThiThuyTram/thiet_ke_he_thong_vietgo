import React, { useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import '@fontsource/be-vietnam-pro/vietnamese-400.css'
import '@fontsource/be-vietnam-pro/vietnamese-600.css'
import '@fontsource/be-vietnam-pro/vietnamese-700.css'
import '@/styles/globals.css'
import { SessionProvider } from '@/features/auth/SessionProvider'
import { useSession } from '@/features/auth/session'
import { Alert, Button, Card, Spinner } from '@/components/ui'
import { TrackingControlPage } from '@/features/tracking/TrackingControlPage'

export function ControlApp() {
  const auth = useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function login(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try { await auth?.login(email, password); setError('') }
    catch { setError('Không đăng nhập được. Kiểm tra tài khoản và API local.') }
    finally { setBusy(false) }
  }
  return <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
    <a className="text-sm font-medium text-brand-dark underline" href="/app/van-don">Về web VietGo</a>
    {auth?.loading ? <Spinner /> : auth?.session ? <TrackingControlPage /> : <Card>
      <form className="space-y-4" onSubmit={event => void login(event)}>
        <h1 className="text-xl font-bold">Đăng nhập công cụ Tracking</h1>
        <input className="w-full rounded-lg border border-border p-3" type="email" placeholder="Email VietGo" value={email} onChange={event => setEmail(event.target.value)} required />
        <input className="w-full rounded-lg border border-border p-3" type="password" placeholder="Mật khẩu" value={password} onChange={event => setPassword(event.target.value)} required />
        {error && <Alert title={error} tone="error" />}
        <Button type="submit" loading={busy}>Đăng nhập</Button>
      </form>
    </Card>}
  </main>
}

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
createRoot(document.getElementById('root')!).render(
  <React.StrictMode><QueryClientProvider client={client}><SessionProvider><BrowserRouter>
    <ControlApp />
  </BrowserRouter></SessionProvider></QueryClientProvider></React.StrictMode>,
)

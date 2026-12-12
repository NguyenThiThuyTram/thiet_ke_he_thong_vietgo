import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Alert, Button, Card, Input, Label, Spinner } from '@/components/ui'
import { PortalLayout } from '@/components/layout/PortalLayout'
import { env } from '@/config/env'
import { ApiError, apiClient } from '@/services/api-client'
import { useSession } from './session'

export function AuthPage({ register = false }: { register?: boolean }) {
  const auth = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  if (env.apiMode === 'mock') return <Card className="mx-auto my-12 max-w-md">
    <h1 className="mb-3 text-2xl font-bold">{register ? 'Đăng ký' : 'Đăng nhập'}</h1>
    <Alert title="Bản xem trước">Bật chế độ API để sử dụng tài khoản VietGo.</Alert>
    <Button asChild className="mt-4"><Link to="/app">Xem giao diện Shop</Link></Button>
  </Card>
  if (!auth || auth.loading) return <Spinner label="Đang kiểm tra phiên đăng nhập" />
  if (auth.session) return <Navigate to={auth.session.user.role === 'ADMIN' ? '/admin' : '/app'} replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!auth || pending) return
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email')).trim()
    const password = String(form.get('password'))
    setPending(true)
    setError('')
    try {
      if (register) {
        await apiClient.request('/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fullName: String(form.get('fullName')).trim(), email, password }) })
        void navigate('/dang-nhap', { replace: true, state: { registered: true } })
      } else {
        const user = await auth.login(email, password)
        const from = typeof location.state?.from === 'string' ? location.state.from as string : ''
        const prefix = user.role === 'ADMIN' ? '/admin' : '/app'
        void navigate(from === prefix || from.startsWith(prefix + '/') ? from : prefix, { replace: true })
      }
    } catch (cause) {
      const status = cause instanceof ApiError ? cause.status : undefined
      setError(status === 409 ? 'Email đã được đăng ký.' : status === 401 ? 'Email hoặc mật khẩu không đúng.' : status === 400 ? 'Hãy kiểm tra thông tin đã nhập.' : 'Không kết nối được với VietGo. Hãy thử lại.')
    } finally { setPending(false) }
  }

  return <Card className="mx-auto my-12 max-w-md space-y-5">
    <h1 className="text-2xl font-bold">{register ? 'Đăng ký tài khoản' : 'Đăng nhập'}</h1>
    {!register && location.state?.registered && <Alert title="Tài khoản đã được tạo" tone="success">Đăng nhập để dùng VietGo.</Alert>}
    <form onSubmit={event => void submit(event)} className="space-y-4">
      {register && <div><Label htmlFor="auth-name">Họ và tên</Label><Input id="auth-name" name="fullName" required maxLength={100} autoComplete="name" /></div>}
      <div><Label htmlFor="auth-email">Email</Label><Input id="auth-email" name="email" type="email" required maxLength={255} autoComplete="email" /></div>
      <div><Label htmlFor="auth-password">Mật khẩu</Label><Input id="auth-password" name="password" type="password" required maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} /></div>
      {error && <Alert title={error} tone="error" />}
      <Button type="submit" loading={pending} className="w-full">{register ? 'Tạo tài khoản' : 'Đăng nhập'}</Button>
    </form>
    <Link className="text-sm font-semibold underline" to={register ? '/dang-nhap' : '/dang-ky'}>{register ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'}</Link>
  </Card>
}

export function ProtectedPortal({ portal }: { portal: 'shop' | 'admin' }) {
  const auth = useSession()
  const location = useLocation()
  if (env.apiMode === 'mock') return <PortalLayout portal={portal} />
  if (auth?.loading) return <Spinner label="Đang kiểm tra phiên đăng nhập" />
  if (!auth?.session) return <Navigate to="/dang-nhap" state={{ from: location.pathname + location.search }} replace />
  if ((auth.session.user.role === 'ADMIN') !== (portal === 'admin')) {
    return <Navigate to={auth.session.user.role === 'ADMIN' ? '/admin' : '/app'} replace />
  }
  return <PortalLayout portal={portal} />
}

export function AccountPage() {
  const auth = useSession()
  if (!auth?.session) return <Alert title="Cần đăng nhập" />
  const { user } = auth.session
  return <Card className="space-y-3">
    <h1 className="text-xl font-bold">Tài khoản</h1>
    <dl className="grid gap-1 text-sm"><dt>Họ và tên</dt><dd className="mb-2 font-semibold">{user.fullName}</dd>
      <dt>Email</dt><dd className="font-semibold">{user.email}</dd></dl>
    <Button variant="outline" onClick={() => void auth.logout()}>Đăng xuất</Button>
  </Card>
}

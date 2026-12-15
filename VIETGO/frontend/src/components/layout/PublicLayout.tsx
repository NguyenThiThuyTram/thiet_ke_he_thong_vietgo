import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { BrandLogo } from '@/components/common/BrandLogo'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/session'
import { publicNav } from './navigation'

export function PublicLayout() {
  const [open, setOpen] = useState(false)
  const session = useSession()?.session
  const portalPath = session?.user.role === 'ADMIN' ? '/admin' : '/app'
  const portalLabel = session?.user.role === 'ADMIN' ? 'Vào Admin' : 'Vào Shop Portal'

  return (
    <div className="min-h-screen bg-background text-foreground">
      <a href="#main-content" className="skip-link">Đến nội dung chính</a>
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-5 px-5 sm:px-8">
          <BrandLogo />
          <nav aria-label="Điều hướng chính" className="hidden items-center gap-8 md:flex">
            {publicNav.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                end
                className={({ isActive }) =>
                  `py-6 text-sm font-semibold ${isActive ? 'text-brand-dark' : 'text-muted-foreground hover:text-foreground'}`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            {session ? (
              <Button asChild><Link to={portalPath}>{portalLabel}</Link></Button>
            ) : (
              <>
                <Button asChild variant="outline"><Link to="/dang-nhap">Đăng nhập</Link></Button>
                <Button asChild><Link to="/dang-ky">Bắt đầu ngay</Link></Button>
              </>
            )}
          </div>
          <button
            type="button"
            className="rounded-lg p-2 text-foreground md:hidden"
            aria-label={open ? 'Đóng điều hướng' : 'Mở điều hướng'}
            aria-expanded={open}
            aria-controls="public-mobile-nav"
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {open && (
          <nav id="public-mobile-nav" aria-label="Điều hướng di động" className="border-t border-border px-5 pb-5 md:hidden">
            <div className="flex flex-col gap-1 py-3">
              {publicNav.map(item => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-3 text-sm font-medium ${isActive ? 'bg-accent text-accent-foreground' : 'text-foreground'}`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
            <div className="flex gap-2">
              {session ? (
                <Button asChild><Link to={portalPath} onClick={() => setOpen(false)}>{portalLabel}</Link></Button>
              ) : (
                <>
                  <Button asChild variant="outline"><Link to="/dang-nhap" onClick={() => setOpen(false)}>Đăng nhập</Link></Button>
                  <Button asChild><Link to="/dang-ky" onClick={() => setOpen(false)}>Đăng ký</Link></Button>
                </>
              )}
            </div>
          </nav>
        )}
      </header>
      <main id="main-content" tabIndex={-1}><Outlet /></main>
      <footer className="border-t border-border bg-surface">
        <div className="mx-auto grid max-w-7xl gap-6 px-5 py-9 sm:px-8 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <BrandLogo />
            <p className="max-w-sm text-sm leading-7 text-muted-foreground">
              Một nơi để chuẩn bị, theo dõi và quản lý hành trình gửi hàng của bạn.
            </p>
          </div>
          <div className="flex flex-wrap gap-5 text-sm text-muted-foreground">
            <Link to="/tinh-nang">Tính năng</Link>
            <Link to="/gioi-thieu">Giới thiệu</Link>
            {session ? (
              <Link to={portalPath}>{portalLabel}</Link>
            ) : (
              <>
                <Link to="/dang-nhap">Đăng nhập</Link>
                <Link to="/dang-ky">Đăng ký</Link>
              </>
            )}
          </div>
        </div>
        <div className="mx-auto max-w-7xl border-t border-border px-5 py-4 text-xs text-muted-foreground sm:px-8">© VietGo</div>
      </footer>
    </div>
  )
}

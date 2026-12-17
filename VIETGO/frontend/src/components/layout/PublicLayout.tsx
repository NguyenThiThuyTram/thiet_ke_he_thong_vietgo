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
  const ctaPath = session ? (session.user.role === 'ADMIN' ? '/admin' : '/app') : '/dang-nhap'
  const ctaLabel = session ? (session.user.role === 'ADMIN' ? 'Vào Admin' : 'Vào Shop Portal') : 'Bắt đầu cùng VietGo'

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
            <Button asChild><Link to={ctaPath}>{ctaLabel}</Link></Button>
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
              <Button asChild className="w-full"><Link to={ctaPath} onClick={() => setOpen(false)}>{ctaLabel}</Link></Button>
            </div>
          </nav>
        )}
      </header>
      <main id="main-content" tabIndex={-1}><Outlet /></main>
      <footer className="border-t border-border bg-surface">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <BrandLogo />
            <p className="mt-3 max-w-sm text-sm leading-7 text-muted-foreground">
              Nền tảng hỗ trợ shop chuẩn bị đơn hàng, so sánh cước GHN & GHTK, tạo vận đơn, theo dõi hành trình, đối soát COD và xử lý khiếu nại tập trung.
            </p>
          </div>
          <div className="space-y-3 text-sm">
            <p className="font-semibold text-foreground">Nền tảng</p>
            <ul className="space-y-2 text-muted-foreground">
              <li><Link className="hover:text-foreground" to="/">Trang chủ</Link></li>
              <li><Link className="hover:text-foreground" to="/tinh-nang">Tính năng</Link></li>
              <li><Link className="hover:text-foreground" to="/gioi-thieu">Giới thiệu</Link></li>
            </ul>
          </div>
          <div className="space-y-3 text-sm">
            <p className="font-semibold text-foreground">Truy cập</p>
            <ul className="space-y-2 text-muted-foreground">
              {session ? (
                <li><Link className="hover:text-foreground" to={ctaPath}>{ctaLabel}</Link></li>
              ) : (
                <>
                  <li><Link className="hover:text-foreground" to="/dang-nhap">Đăng nhập</Link></li>
                  <li><Link className="hover:text-foreground" to="/dang-ky">Đăng ký tài khoản</Link></li>
                </>
              )}
            </ul>
          </div>
        </div>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-4 text-xs text-muted-foreground sm:px-8">
          <span>© 2026 VietGo. Một nền tảng cho luồng vận chuyển mỗi ngày.</span>
          <span>GHN & GHTK · Báo giá · Vận đơn · Tracking · COD</span>
        </div>
      </footer>
    </div>
  )
}

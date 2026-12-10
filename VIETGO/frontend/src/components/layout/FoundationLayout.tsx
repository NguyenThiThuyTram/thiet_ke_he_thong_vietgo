import { NavLink, Outlet } from 'react-router-dom'
import { Wordmark } from '@/components/common/Wordmark'

const navigation = [
  { to: '/', label: 'Public' },
  { to: '/app', label: 'Shop Portal' },
  { to: '/admin', label: 'Admin / CSKH' },
]

export function FoundationLayout() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <a href="#main-content" className="skip-link">Đến nội dung chính</a>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-5 px-6 py-5">
          <NavLink to="/" aria-label="VietGo — trang nền tảng"><Wordmark /></NavLink>
          <nav aria-label="Khu vực ứng dụng" className="flex flex-wrap gap-2">
            {navigation.map(({ to, label }) => (
              <NavLink key={to} to={to} end className={({ isActive }) => `rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>{label}</NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main id="main-content" className="mx-auto max-w-6xl px-6 py-12 md:py-20" tabIndex={-1}><Outlet /></main>
      <footer className="mx-auto max-w-6xl border-t border-border px-6 py-6 text-xs leading-6 text-muted-foreground">VietGo · Phase 01 / Milestone 01 · Chưa có xác thực, dữ liệu nghiệp vụ hoặc kết nối hãng vận chuyển.</footer>
    </div>
  )
}

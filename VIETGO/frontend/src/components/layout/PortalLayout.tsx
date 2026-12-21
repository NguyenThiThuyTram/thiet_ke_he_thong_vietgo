import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ChevronDown, ChevronLeft, ChevronRight, LogOut, Menu, X } from 'lucide-react'
import { BrandLogo } from '@/components/common/BrandLogo'
import { Breadcrumb } from '@/components/common/PageHeader'
import { useSession } from '@/features/auth/session'
import { adminNav, shopNav, shopNavGroups, shopPrimaryAction, type NavGroup, type NavItem } from './navigation'

function resolveActiveItem(items: NavItem[], pathname: string): NavItem | undefined {
  return items.find(item => item.to === pathname)
    ?? items.find(item => item.to !== '/app' && item.to !== '/admin' && pathname.startsWith(`${item.to}/`))
}

export function PortalLayout({ portal }: { portal: 'shop' | 'admin' }) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const modalRef = useRef<HTMLDialogElement>(null)
  const openerRef = useRef<HTMLButtonElement>(null)
  const auth = useSession()
  const user = auth?.session?.user
  const location = useLocation()
  const items = portal === 'shop' ? shopNav : adminNav
  const groups: NavGroup[] = portal === 'shop' ? shopNavGroups : [{ items: adminNav }]
  const active = resolveActiveItem(items, location.pathname)

  useEffect(() => {
    const dialog = modalRef.current
    if (!dialog) return
    if (mobileOpen && !dialog.open) dialog.showModal()
    if (!mobileOpen && dialog.open) dialog.close()
  }, [mobileOpen])

  const closeDrawer = () => {
    setMobileOpen(false)
    openerRef.current?.focus()
  }

  const renderPrimaryCta = (mobile = false) => {
    if (portal !== 'shop') return null
    const PrimaryIcon = shopPrimaryAction.icon
    return (
      <NavLink
        to={shopPrimaryAction.to}
        onClick={mobile ? closeDrawer : undefined}
        title={collapsed && !mobile ? shopPrimaryAction.label : undefined}
        aria-label={collapsed && !mobile ? shopPrimaryAction.label : undefined}
        className={({ isActive }) =>
          `mb-4 flex min-h-11 items-center justify-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold shadow-sm transition-colors ${
            isActive
              ? 'bg-brand-dark text-white'
              : 'bg-brand text-white hover:bg-brand-dark'
          }`
        }
      >
        <PrimaryIcon size={19} className="shrink-0" aria-hidden="true" />
        {(!collapsed || mobile) && <span>{shopPrimaryAction.label}</span>}
      </NavLink>
    )
  }

  const renderNav = (mobile = false) => (
    <nav aria-label={portal === 'shop' ? 'Điều hướng Shop Portal' : 'Điều hướng Admin'} className="space-y-4">
      {renderPrimaryCta(mobile)}
      {groups.map((group, groupIndex) => (
        <div key={group.heading ?? `group-${groupIndex}`} className="space-y-1">
          {group.heading && (!collapsed || mobile) && (
            <p className="px-3 pt-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              {group.heading}
            </p>
          )}
          {group.items.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/app' || to === '/admin'}
              aria-label={collapsed && !mobile ? label : undefined}
              onClick={mobile ? closeDrawer : undefined}
              title={collapsed && !mobile ? label : undefined}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`
              }
            >
              <Icon size={19} className="shrink-0" aria-hidden="true" />
              {(!collapsed || mobile) && <span className="flex-1">{label}</span>}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )

  const renderLogoutButton = (mobile = false) => {
    if (!user) return null
    return (
      <button
        type="button"
        onClick={() => {
          if (mobile) closeDrawer()
          void auth?.logout()
        }}
        title={collapsed && !mobile ? 'Đăng xuất' : undefined}
        aria-label={collapsed && !mobile ? 'Đăng xuất' : undefined}
        className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <LogOut size={18} className="shrink-0" aria-hidden="true" />
        {(!collapsed || mobile) && <span>Đăng xuất</span>}
      </button>
    )
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <a href="#main-content" className="skip-link">Đến nội dung chính</a>
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border bg-surface p-4 transition-[width] md:flex ${
          collapsed ? 'w-20' : 'w-64'
        }`}
        aria-label="Thanh bên"
      >
        <div className="mb-5 flex items-center justify-between">
          <BrandLogo compact={collapsed} />
          {!collapsed && (
            <span className="rounded-full bg-muted px-2 py-1 text-[10px] font-bold text-foreground">
              {portal === 'shop' ? 'SHOP' : 'ADMIN'}
            </span>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{renderNav()}</div>
        <div className="mt-3 space-y-1 border-t border-border pt-3">
          {renderLogoutButton()}
          <button
            type="button"
            className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground hover:bg-muted"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Mở rộng sidebar' : 'Thu gọn sidebar'}
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            {!collapsed && 'Thu gọn'}
          </button>
        </div>
      </aside>

      <dialog
        ref={modalRef}
        onClose={() => {
          setMobileOpen(false)
          openerRef.current?.focus()
        }}
        onCancel={() => setMobileOpen(false)}
        className="fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-72 max-w-[85vw] overflow-y-auto border-0 bg-surface p-4 shadow-xl md:hidden"
        aria-label="Điều hướng di động"
      >
        <div className="mb-5 flex items-center justify-between">
          <BrandLogo />
          <button type="button" aria-label="Đóng thanh điều hướng" onClick={closeDrawer} className="rounded-lg p-2">
            <X size={20} />
          </button>
        </div>
        {renderNav(true)}
        {user && <div className="mt-4 border-t border-border pt-3">{renderLogoutButton(true)}</div>}
      </dialog>

      <div className={`min-h-screen transition-[margin] ${collapsed ? 'md:ml-20' : 'md:ml-64'}`}>
        <header className="sticky top-0 z-20 flex min-h-18 items-center justify-between gap-4 border-b border-border bg-surface px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              ref={openerRef}
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở thanh điều hướng"
              className="rounded-lg p-2 md:hidden"
            >
              <Menu size={21} />
            </button>
            <Breadcrumb
              section={portal === 'shop' ? 'Shop Portal' : 'Admin / CSKH'}
              current={active?.label ?? 'Không tìm thấy trang'}
            />
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <details className="relative">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg p-1.5">
                <span className="flex size-9 items-center justify-center rounded-full bg-muted text-xs font-bold text-foreground">
                  VG
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block text-xs font-semibold">
                    {user?.fullName ?? (portal === 'shop' ? 'Shop VietGo' : 'Quản trị viên')}
                  </span>
                  <span className="block text-[11px] text-muted-foreground">{user?.email ?? 'Chưa đăng nhập'}</span>
                </span>
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <div className="absolute right-0 top-full mt-2 w-52 rounded-xl border border-border bg-surface p-2 text-sm shadow-lg">
                {portal === 'shop' && user && (
                  <Link to="/app/cai-dat" className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-muted">
                    Tài khoản
                  </Link>
                )}
                {user ? (
                  <button
                    type="button"
                    onClick={() => void auth.logout()}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 hover:bg-muted"
                  >
                    <LogOut size={16} /> Đăng xuất
                  </button>
                ) : (
                  <Link to="/" className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-muted">
                    <LogOut size={16} /> Về trang chủ
                  </Link>
                )}
              </div>
            </details>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className={`mx-auto px-4 py-7 sm:px-8 sm:py-9 ${location.pathname === '/app/van-don' ? 'w-full' : 'max-w-7xl'}`}>
          <Outlet />
        </main>
        <footer className="px-4 py-6 text-center text-xs text-muted-foreground">VietGo</footer>
      </div>
    </div>
  )
}

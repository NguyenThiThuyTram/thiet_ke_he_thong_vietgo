import { CircleHelp, ClipboardList, CreditCard, LayoutDashboard, PackageCheck, PackagePlus, Repeat2, Settings, ShieldCheck, Truck, Users, Webhook, type LucideIcon } from 'lucide-react'

export type NavItem = { to: string; label: string; icon: LucideIcon }
export type NavGroup = { heading?: string; items: NavItem[] }

export const publicNav = [
  { to: '/', label: 'Trang chủ' },
  { to: '/gioi-thieu', label: 'Giới thiệu' },
  { to: '/tinh-nang', label: 'Tính năng' },
]

export const shopPrimaryAction: NavItem = {
  to: '/app/tao-van-don',
  label: 'Tạo vận đơn',
  icon: PackagePlus,
}

export const shopNavGroups: NavGroup[] = [
  {
    items: [
      { to: '/app', label: 'Tổng quan', icon: LayoutDashboard },
    ],
  },
  {
    heading: 'Vận chuyển',
    items: [
      { to: '/app/van-don', label: 'Quản lý vận đơn', icon: ClipboardList },
      { to: '/app/theo-doi', label: 'Theo dõi vận đơn', icon: Truck },
      { to: '/app/cod', label: 'Thông tin COD', icon: CreditCard },
    ],
  },
  {
    heading: 'Gửi định kỳ',
    items: [
      { to: '/app/repeatbox', label: 'RepeatBox', icon: Repeat2 },
    ],
  },
  {
    heading: 'Hỗ trợ',
    items: [
      { to: '/app/khieu-nai', label: 'Khiếu nại', icon: CircleHelp },
    ],
  },
  {
    items: [
      { to: '/app/cai-dat', label: 'Tài khoản', icon: Settings },
    ],
  },
]

export const shopNav: NavItem[] = [
  shopPrimaryAction,
  ...shopNavGroups.flatMap(group => group.items),
]

export const adminNav: NavItem[] = [
  { to: '/admin', label: 'Tổng quan', icon: LayoutDashboard },
  { to: '/admin/van-don', label: 'Vận đơn', icon: PackageCheck },
  { to: '/admin/tich-hop', label: 'Tích hợp hãng', icon: Webhook },
  { to: '/admin/khieu-nai', label: 'Khiếu nại', icon: CircleHelp },
]

export const accountIcon = Users
export const adminIcon = ShieldCheck

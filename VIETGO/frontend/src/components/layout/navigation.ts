import { CircleHelp, ClipboardList, CreditCard, LayoutDashboard, PackageCheck, PackagePlus, Repeat2, Settings, ShieldCheck, Truck, Users, Webhook } from 'lucide-react'

export const publicNav = [
  { to: '/', label: 'Trang chủ' },
  { to: '/gioi-thieu', label: 'Giới thiệu' },
  { to: '/tinh-nang', label: 'Tính năng' },
]
export const shopNav = [
  { to: '/app', label: 'Tổng quan', icon: LayoutDashboard },
  { to: '/app/tao-van-don', label: 'Tạo vận đơn', icon: PackagePlus },
  { to: '/app/van-don', label: 'Quản lý vận đơn', icon: ClipboardList },
  { to: '/app/theo-doi', label: 'Theo dõi vận đơn', icon: Truck },
  { to: '/app/cod', label: 'Thông tin COD', icon: CreditCard },
  { to: '/app/repeatbox', label: 'RepeatBox', icon: Repeat2, priority: 'P1' },
  { to: '/app/khieu-nai', label: 'Khiếu nại', icon: CircleHelp, priority: 'P1' },
  { to: '/app/cai-dat', label: 'Tài khoản', icon: Settings },
]
export const adminNav = [
  { to: '/admin', label: 'Tổng quan', icon: LayoutDashboard },
  { to: '/admin/van-don', label: 'Giám sát vận đơn', icon: PackageCheck },
  { to: '/admin/tich-hop', label: 'Tích hợp hãng', icon: Webhook },
  { to: '/admin/khieu-nai', label: 'Khiếu nại', icon: CircleHelp },
]
// User management is intentionally omitted pending detailed scope and permissions.
export const accountIcon = Users
export const adminIcon = ShieldCheck

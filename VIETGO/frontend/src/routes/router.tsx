import { PublicLayout } from '@/components/layout/PublicLayout'
import { PortalLayout } from '@/components/layout/PortalLayout'
import { LandingPage, PublicInfo } from '@/features/preview/PublicPages'
import { DashboardPreview, PlaceholderPage } from '@/features/preview/PortalPages'
import { DesignSystemPage } from '@/features/showcase/DesignSystemPage'
import { NotFoundPage, RouteError } from '@/features/foundation/RouteStates'

export const routes = [
  { element: <PublicLayout/>, errorElement: <RouteError/>, children: [
    { path: '/', element: <LandingPage/> },
    { path: '/gioi-thieu', element: <PublicInfo type="about"/> },
    { path: '/tinh-nang', element: <PublicInfo type="features"/> },
    { path: '/dang-nhap', element: <PublicInfo type="login"/> },
    { path: '/dang-ky', element: <PublicInfo type="register"/> },
    { path: '/design-system', element: <DesignSystemPage/> },
    { path: '*', element: <NotFoundPage/> },
  ]},
  { path: '/app', element: <PortalLayout portal="shop"/>, errorElement: <RouteError/>, children: [
    { index: true, element: <DashboardPreview/> },
    { path: 'tao-van-don', element: <PlaceholderPage title="Tạo vận đơn" description="Chuẩn bị thông tin gửi hàng và tra cứu cước."/> },
    { path: 'van-don', element: <PlaceholderPage title="Quản lý vận đơn" description="Xem và lọc các vận đơn của bạn."/> },
    { path: 'theo-doi', element: <PlaceholderPage title="Theo dõi vận đơn" description="Xem tiến trình và lịch sử vận chuyển."/> },
    { path: 'cod', element: <PlaceholderPage title="Thông tin COD" description="Theo dõi thông tin thu hộ do hãng cung cấp."/> },
    { path: 'repeatbox', element: <PlaceholderPage title="RepeatBox" description="Chuẩn bị bản nháp gửi hàng định kỳ." priority="P1"/> },
    { path: 'khieu-nai', element: <PlaceholderPage title="Khiếu nại" description="Theo dõi yêu cầu hỗ trợ cho vận đơn." priority="P1"/> },
    { path: 'cai-dat', element: <PlaceholderPage title="Tài khoản" description="Thông tin tài khoản và cài đặt."/> },
    { path: '*', element: <NotFoundPage/> },
  ]},
  { path: '/admin', element: <PortalLayout portal="admin"/>, errorElement: <RouteError/>, children: [
    { index: true, element: <DashboardPreview admin/> },
    { path: 'van-don', element: <PlaceholderPage admin title="Giám sát vận đơn" description="Theo dõi vận đơn toàn hệ thống." priority="P1"/> },
    { path: 'tich-hop', element: <PlaceholderPage admin title="Tích hợp hãng" description="Theo dõi trạng thái và lỗi tích hợp." priority="P1"/> },
    { path: 'khieu-nai', element: <PlaceholderPage admin title="Quản lý khiếu nại" description="Tiếp nhận và theo dõi yêu cầu hỗ trợ." priority="P1"/> },
    { path: '*', element: <NotFoundPage/> },
  ]},
]

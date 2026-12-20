import { PublicLayout } from '@/components/layout/PublicLayout'
import { LandingPage, PublicInfo } from '@/features/preview/PublicPages'
import { RepeatBoxPage } from '@/features/repeatbox/RepeatBoxPage'
import { DesignSystemPage } from '@/features/showcase/DesignSystemPage'
import { NotFoundPage, RouteError } from '@/features/foundation/RouteStates'
import { AccountPage, AuthPage, ProtectedPortal } from '@/features/auth/AuthPages'
import { AdminComplaintsPage } from '@/features/admin/AdminComplaintsPage'
import { AdminIntegrationPage } from '@/features/admin/AdminIntegrationPage'
import { AdminShipmentsPage } from '@/features/admin/AdminShipmentsPage'
import { CreateComplaintPage } from '@/features/complaints/CreateComplaintPage'
import { ShopComplaintDetail } from '@/features/complaints/ShopComplaintDetail'
import { ComplaintsPage } from '@/features/complaints/ComplaintsPage'
import { CreateShipmentPage, ShipmentBrowser } from '@/features/shipments/ShipmentRoutes'
import { TrackingPage } from '@/features/tracking/TrackingPage'
import { AdminHome, OperationsPage, ShopHome } from './IntegratedPages'

export const routes = [
  { element: <PublicLayout/>, errorElement: <RouteError/>, children: [
    { path: '/', element: <LandingPage/> },
    { path: '/gioi-thieu', element: <PublicInfo type="about"/> },
    { path: '/tinh-nang', element: <PublicInfo type="features"/> },
    { path: '/dang-nhap', element: <AuthPage key="login"/> },
    { path: '/dang-ky', element: <AuthPage register key="register"/> },
    { path: '/design-system', element: <DesignSystemPage/> },
    { path: '*', element: <NotFoundPage/> },
  ]},
  { path: '/app', element: <ProtectedPortal portal="shop"/>, errorElement: <RouteError/>, children: [
    { index: true, element: <ShopHome/> },
    { path: 'tao-van-don', element: <CreateShipmentPage/> },
    { path: 'van-don', element: <ShipmentBrowser/> },
    { path: 'van-don/:shipmentId', element: <ShipmentBrowser/> },
    { path: 'theo-doi', element: <TrackingPage key="tracking"/> },
    { path: 'cod', element: <TrackingPage cod key="cod"/> },
    { path: 'repeatbox', element: <RepeatBoxPage/> },
    { path: 'khieu-nai', element: <OperationsPage page={ComplaintsPage}/> },
    { path: 'khieu-nai/tao-moi', element: <OperationsPage page={CreateComplaintPage}/> },
    { path: 'khieu-nai/:complaintId', element: <OperationsPage page={ShopComplaintDetail}/> },
    { path: 'cai-dat', element: <AccountPage/> },
    { path: '*', element: <NotFoundPage/> },
  ]},
  { path: '/admin', element: <ProtectedPortal portal="admin"/>, errorElement: <RouteError/>, children: [
    { index: true, element: <AdminHome/> },
    { path: 'van-don', element: <OperationsPage page={AdminShipmentsPage}/> },
    { path: 'van-don/:shipmentId', element: <OperationsPage page={AdminShipmentsPage}/> },
    { path: 'tich-hop', element: <OperationsPage page={AdminIntegrationPage}/> },
    { id: 'admin-complaints', path: 'khieu-nai/:complaintId?', element: <OperationsPage page={AdminComplaintsPage}/> },
    { path: '*', element: <NotFoundPage/> },
  ]},
]

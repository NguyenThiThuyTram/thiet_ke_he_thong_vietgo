import type { ComponentType } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Button, Card } from '@/components/ui'
import { env } from '@/config/env'
import { AdminDashboardPage } from '@/features/admin/AdminDashboardPage'
import { useSession } from '@/features/auth/session'
import { DashboardPreview } from '@/features/preview/PortalPages'
import type { FeatureProps } from '@/features/complaints/feature-ui'
import { apiClient } from '@/services/api-client'

export function OperationsPage({ page: Page }: { page: ComponentType<FeatureProps> }) {
  const session = useSession()?.session
  return <Page session={session ? { userId: session.user.id, sessionKey: String(session.expiresAt) } : null}
    downloadBlob={apiClient.download} />
}

export function ShopHome() {
  const session = useSession()?.session
  if (env.apiMode === 'mock') return <DashboardPreview />
  return <div className="space-y-6">
    <PageHeader title="Tổng quan gửi hàng" description={session?.user.fullName}
      action={<Button asChild><Link to="/app/tao-van-don">Tạo vận đơn</Link></Button>} />
    <div className="grid gap-4 sm:grid-cols-3">
      {([
        ['Quản lý vận đơn', '/app/van-don'],
        ['Theo dõi vận chuyển', '/app/theo-doi'],
        ['Thông tin COD', '/app/cod'],
      ] as const).map(([title, to]) => <Card key={to}><Link className="font-semibold text-brand-dark underline underline-offset-4" to={to}>{title}</Link></Card>)}
    </div>
  </div>
}

export function AdminHome() {
  return env.apiMode === 'mock' ? <DashboardPreview admin /> : <OperationsPage page={AdminDashboardPage} />
}

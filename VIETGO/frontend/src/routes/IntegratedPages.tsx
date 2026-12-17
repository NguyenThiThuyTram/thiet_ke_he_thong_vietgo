import type { ComponentType } from 'react'
import { AdminDashboardPage } from '@/features/admin/AdminDashboardPage'
import { useSession } from '@/features/auth/session'
import type { FeatureProps } from '@/features/complaints/feature-ui'
import { ShopOverviewPage } from '@/features/dashboard/ShopOverviewPage'
import { apiClient } from '@/services/api-client'

export function OperationsPage({ page: Page }: { page: ComponentType<FeatureProps> }) {
  const session = useSession()?.session
  return (
    <Page
      session={session ? { userId: session.user.id, sessionKey: String(session.expiresAt) } : null}
      downloadBlob={apiClient.download}
    />
  )
}

export function ShopHome() {
  return <ShopOverviewPage />
}

export function AdminHome() {
  return <OperationsPage page={AdminDashboardPage} />
}

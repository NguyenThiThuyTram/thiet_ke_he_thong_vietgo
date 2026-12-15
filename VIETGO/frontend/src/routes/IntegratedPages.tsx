import type { ComponentType } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/common/PageHeader'
import { Button, Card } from '@/components/ui'
import { AdminDashboardPage } from '@/features/admin/AdminDashboardPage'
import { useSession } from '@/features/auth/session'
import type { FeatureProps } from '@/features/complaints/feature-ui'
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
  const session = useSession()?.session
  return (
    <div className="space-y-6">
      <PageHeader
        title="Tổng quan gửi hàng"
        description={session?.user.fullName}
        action={<Button asChild><Link to="/app/tao-van-don">Tạo vận đơn</Link></Button>}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {([
          ['Quản lý vận đơn', 'Xem danh sách, trạng thái và chi tiết vận đơn', '/app/van-don'],
          ['Theo dõi vận đơn', 'Kiểm tra tiến độ giao hàng theo mã vận đơn', '/app/theo-doi'],
          ['Thông tin COD', 'Tra cứu tiền thu hộ và trạng thái đối soát', '/app/cod'],
          ['RepeatBox', 'Quản lý mẫu gửi hàng, lịch định kỳ và bản nháp', '/app/repeatbox'],
          ['Khiếu nại', 'Tạo ticket hỗ trợ và theo dõi xử lý', '/app/khieu-nai'],
        ] as const).map(([title, desc, to]) => (
          <Card key={to} className="space-y-1.5">
            <Link className="font-semibold text-brand-dark underline underline-offset-4" to={to}>{title}</Link>
            <p className="text-sm text-muted-foreground">{desc}</p>
          </Card>
        ))}
      </div>
    </div>
  )
}

export function AdminHome() {
  return <OperationsPage page={AdminDashboardPage} />
}

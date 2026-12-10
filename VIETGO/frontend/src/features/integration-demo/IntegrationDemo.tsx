import { Card, ErrorState, Spinner } from '@/components/ui'
import { env } from '@/config/env'
import { useIntegrationDemo } from './useIntegrationDemo'

export function IntegrationDemo() {
  const { data, error, isPending, isError } = useIntegrationDemo()

  return <Card>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">Ví dụ kết nối dữ liệu</h2>
      <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">{env.apiMode === 'mock' ? 'Dữ liệu mock' : 'API contract pending'}</span>
    </div>
    <p className="mt-2 text-sm text-muted-foreground">Ví dụ kỹ thuật dùng React Query và service, không phải dữ liệu vận chuyển.</p>
    <div className="mt-4" aria-live="polite">
      {isPending && <Spinner label="Đang tải dữ liệu minh họa" />}
      {isError && <ErrorState title="Chưa thể tải ví dụ" description={error instanceof Error ? error.message : 'Vui lòng kiểm tra cấu hình.'} />}
      {data && <ul className="list-inside list-disc space-y-2 text-sm">{data.map(item => <li key={item.id}>{item.label}</li>)}</ul>}
    </div>
  </Card>
}

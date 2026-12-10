import { env } from '@/config/env'

// Dữ liệu ví dụ kỹ thuật, không phải DTO hay endpoint trong D08.
export type IntegrationDemoItem = { id: string; label: string }

const mockItems: IntegrationDemoItem[] = [
  { id: 'demo-01', label: 'Kết nối giao diện với service' },
  { id: 'demo-02', label: 'Hiển thị dữ liệu minh họa' },
]

export async function getIntegrationDemoItems(): Promise<IntegrationDemoItem[]> {
  if (env.apiMode === 'api') {
    throw new Error('Ví dụ này chưa có API contract được xác nhận trong D08.')
  }
  return mockItems.map(item => ({ ...item }))
}

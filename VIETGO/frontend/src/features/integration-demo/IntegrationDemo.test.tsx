import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { IntegrationDemo } from './IntegrationDemo'

const config = vi.hoisted(() => ({ apiMode: 'mock' as 'mock' | 'api', apiBaseUrl: 'http://localhost:3000/api/v1' }))
vi.mock('@/config/env', () => ({ env: config }))

function renderDemo() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><IntegrationDemo /></QueryClientProvider>)
}

afterEach(() => {
  config.apiMode = 'mock'
  vi.restoreAllMocks()
})

describe('Ví dụ tích hợp', () => {
  it('hiển thị dữ liệu mock qua React Query và service', async () => {
    renderDemo()
    expect(await screen.findByText('Kết nối giao diện với service')).toBeInTheDocument()
    expect(screen.getByText('Dữ liệu mock')).toBeInTheDocument()
  })

  it('báo contract chưa chốt ở API mode, không gọi endpoint hoặc fallback mock', async () => {
    config.apiMode = 'api'
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    renderDemo()
    expect(await screen.findByText('Ví dụ này chưa có API contract được xác nhận trong D08.')).toBeInTheDocument()
    expect(screen.queryByText('Kết nối giao diện với service')).not.toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

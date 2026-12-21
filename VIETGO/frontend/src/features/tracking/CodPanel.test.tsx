import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { CodFields, CodPanel } from './CodPanel'
import type { CodInfo } from '@/features/shipments/shipment.types'
import { apiClient } from '@/services/api-client'

const base: CodInfo = { shipmentId: '42', amount: '180000', dataStatus: 'PENDING', status: null,
  source: null, carrierStatus: null, updatedAt: null }
afterEach(() => vi.restoreAllMocks())
it('show pending independent of shipping status and no misleading collection', () => {
  render(<CodFields data={base} />)
  expect(screen.getAllByText('Chưa có dữ liệu trạng thái COD').length).toBeGreaterThan(0)
  expect(screen.getByText('180.000 ₫')).toBeInTheDocument()
  expect(screen.queryByText('Đã thu hộ')).not.toBeInTheDocument()
})
it('mark seeded values as synthetic and zero COD as not applicable', () => {
  render(<CodFields data={{ ...base, amount: '0', dataStatus: 'NOT_APPLICABLE', source: 'DEMO' }} />)
  expect(screen.getByText('Không thu hộ COD')).toBeInTheDocument()
  expect(screen.getByText('Dữ liệu mô phỏng', { selector: 'dd' })).toBeInTheDocument()
})
it('keep last trusted status visibly stale and retry the same shipment', async () => {
  const request = vi.spyOn(apiClient, 'request')
    .mockResolvedValueOnce({ ...base, dataStatus: 'ERROR', status: 'COLLECTED', source: 'GHN_SANDBOX' })
    .mockResolvedValueOnce({ ...base, dataStatus: 'AVAILABLE', status: 'COLLECTED', source: 'GHN_SANDBOX' })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter><CodPanel id="42" scope="test-user" /></MemoryRouter></QueryClientProvider>)
  expect(await screen.findByText('Trạng thái đã lưu')).toBeInTheDocument()
  expect(screen.getByText('Đã thu hộ')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Xem chi tiết vận đơn và cước phí' })).toHaveAttribute('href', '/app/van-don/42')
  await userEvent.click(screen.getByRole('button', { name: 'Làm mới COD' }))
  expect(await screen.findByText('Trạng thái COD')).toBeInTheDocument()
  expect(request).toHaveBeenCalledTimes(2)
  expect(request.mock.calls[1]?.[0]).toBe('/shipments/42/cod')
})

it('shows a plain pending status without a banner or technical code on the detail page', () => {
  render(<CodFields detailed data={{ ...base, carrierStatus: 'TEST_RAW_CODE' }} />)
  expect(screen.getByText('Chưa có thông tin xác nhận thu hộ')).toBeInTheDocument()
  expect(screen.queryByText('Tình trạng thông tin COD')).not.toBeInTheDocument()
  expect(screen.queryByText('Mã dữ liệu hãng')).not.toBeInTheDocument()
  expect(screen.queryByText(/VietGo chưa biết hãng đã thu tiền hay chưa/)).not.toBeInTheDocument()
})

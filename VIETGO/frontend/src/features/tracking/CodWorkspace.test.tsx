import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { shipmentApiService } from '@/features/shipments/shipment.service'
import type { Shipment } from '@/features/shipments/shipment.types'
import { apiClient } from '@/services/api-client'
import { CodWorkspace } from './CodWorkspace'

afterEach(() => vi.restoreAllMocks())

it('finds a carrier tracking code beyond the first page and shows the selected shipment', async () => {
  const shipment: Shipment = {
    id: '42', vietgoTrackingCode: 'VG-42', carrierTrackingCode: 'GHN-OLDER-ORDER', carrier: 'GHN',
    rateId: '8', bookingKey: 'fixture', bookingStatus: 'SUCCESS', shipmentStatus: null,
    confirmedShippingFee: '25000', confirmedTotalFee: '25000', codAmount: '180000',
    statusUpdatedAt: null, createdAt: '2026-12-19T00:00:00Z',
  }
  const list = vi.spyOn(shipmentApiService, 'list').mockImplementation(async ({ page, pageSize }) => ({
    items: page === 2 ? [shipment] : [], page, pageSize, total: 101,
  }))
  const request = vi.spyOn(apiClient, 'request').mockResolvedValue({
    shipmentId: '42', amount: '180000', dataStatus: 'PENDING', status: null,
    carrierStatus: null, source: null, updatedAt: null,
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const user = userEvent.setup()
  render(<QueryClientProvider client={client}><MemoryRouter><CodWorkspace scope="test-user" /></MemoryRouter></QueryClientProvider>)

  await user.type(screen.getByLabelText('Tìm theo mã vận đơn'), ' older ')
  await user.click(await screen.findByRole('button', { name: /VG-42/ }))

  expect(list).toHaveBeenCalledWith({ page: 2, pageSize: 100 }, expect.any(AbortSignal))
  expect(await screen.findByRole('heading', { name: 'VG-42' })).toBeInTheDocument()
  expect(await screen.findByText('180.000 ₫', { selector: 'strong' })).toBeInTheDocument()
  expect(request).toHaveBeenCalledWith('/shipments/42/cod', expect.anything())

  await user.selectOptions(screen.getByLabelText('Số dòng mỗi trang'), '50')
  expect(screen.getByRole('button', { name: 'VG-42' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Xóa từ khóa' }))

  expect(screen.getByLabelText('Tìm theo mã vận đơn')).toHaveValue('')
  expect(screen.getByLabelText('Tìm theo mã vận đơn')).toHaveFocus()
  expect(list).toHaveBeenCalledWith({ page: 1, pageSize: 50 }, expect.any(AbortSignal))
  expect(screen.queryByRole('button', { name: 'VG-42' })).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'VG-42' })).toBeInTheDocument()
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { shipmentApiService } from '@/features/shipments/shipment.service'
import type { Shipment, ShipmentDetail } from '@/features/shipments/shipment.types'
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
  const cod = {
    shipmentId: '42', amount: '180000', dataStatus: 'PENDING' as const, status: null,
    carrierStatus: null, source: null, updatedAt: null,
  }
  vi.spyOn(shipmentApiService, 'detail').mockResolvedValue({ ...shipment, cod } as ShipmentDetail)
  const request = vi.spyOn(apiClient, 'request').mockResolvedValue(cod)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const user = userEvent.setup()
  render(<QueryClientProvider client={client}><MemoryRouter><CodWorkspace scope="test-user" /></MemoryRouter></QueryClientProvider>)

  await user.type(screen.getByLabelText('Tìm theo mã vận đơn'), ' older ')
  expect(await screen.findByRole('link', { name: 'VG-42' })).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Ngày tạo từ'), { target: { value: '2026-12-20' } })
  expect(await screen.findByText('Không có vận đơn phù hợp với bộ lọc.')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Ngày tạo từ'), { target: { value: '2026-12-19' } })
  await user.selectOptions(screen.getByLabelText('Trạng thái COD đã lưu'), 'NOT_COLLECTED')
  expect(await screen.findByText('Không có vận đơn phù hợp với bộ lọc.')).toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Trạng thái COD đã lưu'), 'PENDING')
  expect(await screen.findByRole('link', { name: 'VG-42' })).toBeInTheDocument()
  expect(request).not.toHaveBeenCalled()
  await user.click(screen.getByRole('link', { name: 'VG-42' }))
  expect(screen.queryByRole('table')).not.toBeInTheDocument()

  expect(list).toHaveBeenCalledWith({ page: 2, pageSize: 100 }, expect.any(AbortSignal))
  expect(await screen.findByRole('heading', { name: 'GHN-OLDER-ORDER' })).toBeInTheDocument()
  expect(screen.queryByText('Mã VietGo', { exact: true })).not.toBeInTheDocument()
  expect(await screen.findByText('180.000 ₫', { selector: 'strong' })).toBeInTheDocument()
  expect(request).toHaveBeenCalledWith('/shipments/42/cod', expect.anything())

  await user.click(screen.getByRole('link', { name: /Về danh sách COD/ }))
  expect(screen.getByLabelText('Tìm theo mã vận đơn')).toHaveValue(' older ')
  expect(screen.getByLabelText('Trạng thái COD đã lưu')).toHaveValue('PENDING')
  await user.selectOptions(screen.getByLabelText('Trạng thái COD đã lưu'), '')
  fireEvent.change(screen.getByLabelText('Ngày tạo từ'), { target: { value: '' } })
  await user.selectOptions(screen.getByLabelText('Số dòng mỗi trang'), '50')
  expect(screen.getByRole('link', { name: 'VG-42' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Xóa từ khóa' }))

  expect(screen.getByLabelText('Tìm theo mã vận đơn')).toHaveValue('')
  expect(screen.getByLabelText('Tìm theo mã vận đơn')).toHaveFocus()
  expect(list).toHaveBeenCalledWith({ page: 1, pageSize: 50 }, expect.any(AbortSignal))
  expect(screen.queryByRole('link', { name: 'VG-42' })).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Vận đơn của tôi' })).toBeInTheDocument()
})

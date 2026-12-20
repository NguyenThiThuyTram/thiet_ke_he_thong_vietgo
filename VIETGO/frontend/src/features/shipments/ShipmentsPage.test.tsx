import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { ShipmentsPage } from './ShipmentsPage'
import type { Shipment, ShipmentFilters } from './shipment.types'
import type { ShipmentService } from './shipment.service'

it('filters by shipment status and opens the shipment by its code', async () => {
  const row = { id: '42', vietgoTrackingCode: 'VG-42', carrier: 'GHN', bookingStatus: 'SUCCESS',
    shipmentStatus: 'IN_TRANSIT', createdAt: '2026-12-20T01:00:00Z' } as Shipment
  const service = {
    list: vi.fn(async (filters: ShipmentFilters) => ({ items: [row], total: 1, page: filters.page, pageSize: filters.pageSize })),
    detail: vi.fn(), book: vi.fn(),
  } satisfies ShipmentService
  const onOpen = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter>
    <ShipmentsPage service={service} scope="test" onOpenShipment={onOpen} onCreate={vi.fn()} />
  </MemoryRouter></QueryClientProvider>)
  const user = userEvent.setup()
  await screen.findAllByText('VG-42')
  await user.click(screen.getByRole('button', { name: 'Đang vận chuyển' }))
  expect(screen.getByRole('button', { name: 'Đang vận chuyển' })).toHaveAttribute('aria-pressed', 'true')
  await waitFor(() => expect(service.list).toHaveBeenLastCalledWith(
    expect.objectContaining({ shipmentStatus: 'IN_TRANSIT' }), expect.any(AbortSignal),
  ))
  await user.click(screen.getAllByRole('button', { name: 'VG-42' })[0]!)
  expect(onOpen).toHaveBeenCalledWith('42')
})

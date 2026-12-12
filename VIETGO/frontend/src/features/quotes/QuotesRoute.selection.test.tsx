import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { QuotesRoute } from './QuotesRoute'
import type { QuoteResult } from './schema'
import * as service from './service'
vi.mock('@/config/env', () => ({ env: { apiMode: 'api', apiBaseUrl: 'http://localhost:3000/api/v1' } }))
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })
async function selected(fakeClock = false) {
  const quote: QuoteResult = { id: '21', createdAt: new Date().toISOString(), attempts: [{ carrier: 'GHN', status: 'SUCCESS', errorCode: null, isMock: false }], rates: [{ id: '42', carrier: 'GHN', serviceCode: 'TEST', serviceName: 'Synthetic service', shippingFee: '30000', totalFee: '30000', surchargeFee: null, serviceFee: null, feeDataStatus: 'PARTIAL', etaMinDays: null, etaMaxDays: null, etaExpectedAt: null, isAvailable: true, quotedAt: new Date().toISOString(), expiresAt: new Date(Date.now()+60000).toISOString() }] }
  const create = vi.spyOn(service, 'createQuote').mockResolvedValue(quote)
  const callback = vi.fn()
  render(<QueryClientProvider client={new QueryClient()}><QuotesRoute onSelectRate={callback}/></QueryClientProvider>)
  for (const [id, value] of Object.entries({ 'sender.name': 'Synthetic sender', 'sender.phone': '0000000001', 'sender.address': 'Synthetic A', 'sender.provinceCode': '79', 'sender.wardCode': '26734', 'receiver.name': 'Synthetic receiver', 'receiver.phone': '0000000002', 'receiver.address': 'Synthetic B', 'receiver.provinceCode': '01', 'receiver.wardCode': '00001' })) fireEvent.change(document.getElementById(id)!, { target: { value } })
  fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
  if (fakeClock) await act(async () => { await vi.advanceTimersByTimeAsync(10) })
  if (fakeClock) expect(screen.getByText('GHN · Synthetic service')).toBeInTheDocument()
  else await screen.findByText('GHN · Synthetic service')
  fireEvent.click(screen.getByRole('button', { name: 'Chọn dịch vụ' }))
  expect(screen.getByRole('heading', { name: 'Đã chọn dịch vụ' })).toBeInTheDocument()
  expect(callback).toHaveBeenCalledOnce()
  return { create, callback }
}
it('editing shipment invalidates route selection and reverting does not resurrect it', async () => {
  await selected()
  fireEvent.change(document.getElementById('sender.address')!, { target: { value: 'Changed route' } })
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Đã chọn dịch vụ' })).not.toBeInTheDocument())
  fireEvent.change(document.getElementById('sender.address')!, { target: { value: 'Synthetic A' } })
  expect(screen.queryByRole('heading', { name: 'Đã chọn dịch vụ' })).not.toBeInTheDocument()
})
it('requesting a new quote clears selection even while pending and after failure', async () => {
  const { create } = await selected()
  let reject!: (error: Error) => void
  create.mockImplementationOnce(() => new Promise((_, r) => { reject = r }))
  fireEvent.click(screen.getByRole('button', { name: 'Lấy báo giá mới' }))
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole('heading', { name: 'Đã chọn dịch vụ' })).not.toBeInTheDocument()
  await act(async () => { reject(new Error('Synthetic failure')) })
  expect(screen.queryByRole('heading', { name: 'Đã chọn dịch vụ' })).not.toBeInTheDocument()
})
it('selected rate expiry clears the route selection without another click', async () => {
  vi.useFakeTimers()
  const { callback } = await selected(true)
  await act(async () => { await vi.advanceTimersByTimeAsync(60001) })
  expect(screen.queryByRole('heading', { name: 'Đã chọn dịch vụ' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Chọn dịch vụ' })).toBeDisabled()
  expect(callback).toHaveBeenCalledOnce()
})

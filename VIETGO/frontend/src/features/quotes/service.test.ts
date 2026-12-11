import { afterEach, expect, it, vi } from 'vitest'
import { apiClient } from '@/services/api-client'
import { createQuote, getQuote } from './service'
import type { QuoteInput } from './schema'

const mode = vi.hoisted(() => ({ apiMode: 'api' }))
vi.mock('@/config/env', () => ({ env: mode }))
const input: QuoteInput = { sender: { name: 'A', phone: '1', address: 'A', provinceCode: '79', wardCode: '26734' },
  receiver: { name: 'B', phone: '2', address: 'B', provinceCode: '01', wardCode: '00001' }, parcel: { weightGrams: 500 }, payer: 'SHOP', codAmount: '0' }
afterEach(() => { mode.apiMode = 'api'; vi.restoreAllMocks() })
it('uses API path, exact JSON payload and timeout above carrier limit', async () => {
  const quote = { id: '21', createdAt: new Date().toISOString(), rates: [], attempts: [] }
  const request = vi.spyOn(apiClient, 'request').mockResolvedValue(quote)
  expect(await createQuote(input)).toEqual(quote)
  expect(request).toHaveBeenCalledWith('/quotes', expect.objectContaining({ method: 'POST', timeoutMs: 25000, body: JSON.stringify(input) }))
  await getQuote('21'); expect(request).toHaveBeenLastCalledWith('/quotes/21')
})
it('API errors never fall back to mock', async () => {
  vi.spyOn(apiClient, 'request').mockRejectedValue(new Error('offline'))
  await expect(createQuote(input)).rejects.toThrow('offline')
})
it('rejects malformed API response at runtime', async () => {
  vi.spyOn(apiClient, 'request').mockResolvedValue({ id: 21 })
  await expect(createQuote(input)).rejects.toThrow()
})
it('mock mode is explicit and its quotes can be reloaded within the same session', async () => {
  mode.apiMode = 'mock'
  const request = vi.spyOn(apiClient, 'request')
  const quote = await createQuote(input)
  expect(quote.attempts.every(a => a.isMock)).toBe(true)
  expect(await getQuote(quote.id)).toEqual(quote)
  expect(request).not.toHaveBeenCalled()
})

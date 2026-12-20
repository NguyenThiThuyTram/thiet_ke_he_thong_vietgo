import { fireEvent, render, screen, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { AddressSelector } from './AddressSelector'
import { addressCatalogSchema, searchText, useAddressCatalog } from './address-catalog'
import { testCatalog } from './address-catalog.test-data'
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

function Selector() {
  const [value, set] = useState({ provinceCode: '79', wardCode: '26734' })
  return <><AddressSelector side="sender" catalog={testCatalog} value={value} onChange={set}/><output data-testid="value">{JSON.stringify(value)}</output></>
}
it('search supports Vietnamese accents; changing province resets ward and cannot select a foreign child', () => {
  render(<Selector/>); expect(searchText('Phường Thủ Đức')).toBe('phuong thu duc')
  const provinceInput = screen.getByRole('combobox', { name: 'Tỉnh/thành *' })
  fireEvent.focus(provinceInput)
  fireEvent.change(provinceInput, { target: { value: 'synthetic b' } })
  fireEvent.click(screen.getByRole('option', { name: 'Synthetic B' }))
  expect(screen.getByTestId('value')).toHaveTextContent('"wardCode":""')
  const wardInput = screen.getByRole('combobox', { name: 'Phường/xã *' })
  expect(wardInput).toHaveValue('')
  fireEvent.focus(wardInput)
  fireEvent.change(wardInput, { target: { value: 'thu duc' } })
  expect(screen.getByRole('option', { name: 'Phường Thủ Đức' })).toBeInTheDocument()
})
it('legacy districts scope duplicate ward names and reset the selected ward on district/model changes', () => {
  render(<Selector/>)
  fireEvent.change(screen.getByLabelText('Địa giới hành chính'), { target: { value: 'legacy' } })
  fireEvent.focus(screen.getByRole('combobox', { name: 'Tỉnh/thành *' }))
  fireEvent.click(screen.getByRole('option', { name: 'Synthetic old' }))
  fireEvent.focus(screen.getByRole('combobox', { name: 'Quận/huyện *' }))
  fireEvent.click(screen.getByRole('option', { name: 'Huyện Một' }))
  fireEvent.focus(screen.getByRole('combobox', { name: 'Phường/xã *' }))
  fireEvent.click(screen.getByRole('option', { name: 'Xã Trùng Tên' }))
  expect(screen.getByTestId('value')).toHaveTextContent('"wardCode":"old-w1"')
  fireEvent.focus(screen.getByRole('combobox', { name: 'Quận/huyện *' }))
  fireEvent.click(screen.getByRole('option', { name: 'Huyện Hai' }))
  expect(screen.getByTestId('value')).toHaveTextContent('"wardCode":""')
  fireEvent.focus(screen.getByRole('combobox', { name: 'Phường/xã *' }))
  fireEvent.click(screen.getByRole('option', { name: 'Xã Trùng Tên' }))
  expect(screen.getByTestId('value')).toHaveTextContent('"wardCode":"old-w2"')
  fireEvent.change(screen.getByLabelText('Địa giới hành chính'), { target: { value: 'new' } })
  expect(screen.getByTestId('value')).toHaveTextContent('"provinceCode":""')
})
it('rejects duplicate/orphan catalogue entries rather than guessing parents', () => {
  expect(addressCatalogSchema.safeParse(testCatalog).success).toBe(true)
  expect(addressCatalogSchema.safeParse({ ...testCatalog, wards: [...testCatalog.wards, testCatalog.wards[0]] }).success).toBe(false)
  expect(addressCatalogSchema.safeParse({ ...testCatalog, wards: [{ ...testCatalog.wards[0], provinceCode: 'missing' }] }).success).toBe(false)
})
it('keeps a GHN-locked ward selectable for the independent GHTK resolver', () => {
  render(<AddressSelector side="sender" catalog={{ ...testCatalog, wards: [...testCatalog.wards,
    { code: 'locked', provinceCode: '79', name: 'Phường bị khóa', ghnVerified: true, ghnUnavailable: true, ghtkVerified: false }] }}
    value={{ provinceCode: '79', wardCode: '' }} onChange={vi.fn()}/>)
  fireEvent.focus(screen.getByRole('combobox', { name: 'Phường/xã *' }))
  expect(screen.getByRole('option', { name: 'Phường bị khóa · Cần kiểm tra dịch vụ GHN khi báo giá' })).toBeEnabled()
})
it('deduplicates simultaneous catalogue refreshes', async () => {
  let resolve!: (response: Response) => void
  const fetchMock = vi.fn().mockImplementation(() => new Promise<Response>(r => { resolve = r }))
  vi.stubGlobal('fetch', fetchMock)
  const { provinceQuery } = await import('./address-catalog')
  const client = new QueryClient()
  const first = client.fetchQuery(provinceQuery), second = client.fetchQuery(provinceQuery)
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  const result = { revision: '1', environment: testCatalog.environment, provinces: testCatalog.provinces }
  resolve(Response.json(result))
  await expect(Promise.all([first, second])).resolves.toEqual([result, result])
})

it('cancels stale children, handles load failure, retries and resolves an alias for prefill', async () => {
  const client = new QueryClient()
  const alias = { provinceCode: 'alias', wardCode: 'draft', targetProvinceCode: '01', targetWardCode: '00001' }
  let fail = true, cancelled = false
  vi.stubGlobal('fetch', vi.fn(async (input: URL, init: RequestInit) => {
    const url = new URL(input)
    if (url.pathname.endsWith('/provinces')) return Response.json({ revision: 'a', environment: 'SANDBOX', provinces: testCatalog.provinces })
    if (url.searchParams.get('provinceCode') === '79') {
      return new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => {
        cancelled = true
        reject(new DOMException('Cancelled', 'AbortError'))
      }))
    }
    if (fail) return Response.json({}, { status: 503 })
    return Response.json({ revision: 'a', wards: [testCatalog.wards[1]], alias })
  }))
  const { result, rerender } = renderHook((contact: { provinceCode: string; wardCode: string }) =>
    useAddressCatalog(undefined, contact), {
    initialProps: { provinceCode: '79', wardCode: '' },
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  rerender({ provinceCode: 'alias', wardCode: 'draft' })
  await waitFor(() => expect(result.current.isError).toBe(true))
  expect(cancelled).toBe(true)
  fail = false
  result.current.retry()
  await waitFor(() => expect(result.current.catalog?.aliases).toEqual([alias]))
  expect(result.current.catalog?.wards.map(w => w.code)).toEqual(['00001'])
})

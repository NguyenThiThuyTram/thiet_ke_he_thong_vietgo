import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { AddressSelector } from './AddressSelector'
import { addressCatalogSchema, searchText } from './address-catalog'
import { testCatalog } from './address-catalog.test-data'
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('retains mixed carrier environments and disables legacy mode without verified legacy data', () => {
  const catalog = { ...testCatalog, environment: 'SANDBOX', carrierEnvironments: { GHN: 'SANDBOX', GHTK: 'PRODUCTION' },
    provinces: testCatalog.provinces.filter(p => p.model !== 'legacy'), districts: [],
    wards: testCatalog.wards.filter(w => !w.code.startsWith('old-')) }
  const parsed = addressCatalogSchema.parse(catalog)
  expect(parsed.carrierEnvironments).toEqual({ GHN: 'SANDBOX', GHTK: 'PRODUCTION' })
  render(<AddressSelector side="sender" catalog={parsed} value={{ provinceCode: '', wardCode: '' }} onChange={vi.fn()}/>)
  expect(document.querySelector('option[value="legacy"]')).toBeDisabled()
})

function Selector() {
  const [value, set] = useState({ provinceCode: '79', wardCode: '26734' })
  return <><AddressSelector side="sender" catalog={testCatalog} value={value} onChange={set}/><output data-testid="value">{JSON.stringify(value)}</output></>
}
it('search supports Vietnamese accents; changing province resets ward and cannot select a foreign child', () => {
  render(<Selector/>); expect(searchText('Phường Thủ Đức')).toBe('phuong thu duc')
  fireEvent.change(screen.getByLabelText('Tỉnh/thành *'), { target: { value: '01' } })
  expect(screen.getByTestId('value')).toHaveTextContent('"wardCode":""')
  expect(screen.getByLabelText('Phường/xã *')).toHaveValue('')
  const wards = screen.getByLabelText('Phường/xã *') as HTMLSelectElement
  expect([...wards.options].some(o => o.value === '26734')).toBe(false)
  fireEvent.change(screen.getByLabelText('Tìm phường/xã gửi'), { target: { value: 'thu duc' } })
  expect([...wards.options].some(o => o.value === '00001')).toBe(true)
})
it('legacy districts scope duplicate ward names and reset the selected ward on district/model changes', () => {
  render(<Selector/>); fireEvent.change(screen.getByLabelText('Địa giới hành chính'), { target: { value: 'legacy' } })
  fireEvent.change(screen.getByLabelText('Tỉnh/thành *'), { target: { value: 'old-79' } })
  fireEvent.change(screen.getByLabelText('Quận/huyện *'), { target: { value: 'old-d1' } })
  fireEvent.change(screen.getByLabelText('Phường/xã *'), { target: { value: 'old-w1' } })
  fireEvent.change(screen.getByLabelText('Quận/huyện *'), { target: { value: 'old-d2' } })
  expect(screen.getByTestId('value')).toHaveTextContent('"wardCode":""')
  expect([...(screen.getByLabelText('Phường/xã *') as HTMLSelectElement).options].map(o => o.value)).toEqual(['', 'old-w2'])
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
  expect(screen.getByRole('option', { name: 'Phường bị khóa · GHN chưa phục vụ' })).toBeEnabled()
})
it('deduplicates simultaneous catalogue refreshes', async () => {
  vi.resetModules()
  const { loadAddressCatalog } = await import('./address-catalog')
  let release!: (response: Response) => void
  const fetch = vi.fn().mockImplementation(() => new Promise<Response>(resolve => { release = resolve })); vi.stubGlobal('fetch', fetch)
  const first = loadAddressCatalog(true), second = loadAddressCatalog(true)
  expect(fetch).toHaveBeenCalledOnce()
  release(new Response(JSON.stringify(testCatalog)))
  expect(await first).toEqual(testCatalog); expect(await second).toEqual(testCatalog)
})
it('caches validated snapshots and retains last-known-good after network or empty-refresh errors', async () => {
  vi.resetModules()
  const { loadAddressCatalog } = await import('./address-catalog')
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(testCatalog))); vi.stubGlobal('fetch', fetch)
  expect(await loadAddressCatalog()).toEqual(testCatalog)
  expect(await loadAddressCatalog()).toEqual(testCatalog); expect(fetch).toHaveBeenCalledOnce()
  fetch.mockRejectedValueOnce(new Error('network'))
  await expect(loadAddressCatalog(true)).rejects.toThrow('network')
  expect(await loadAddressCatalog()).toEqual(testCatalog)
  fetch.mockResolvedValueOnce(new Response(JSON.stringify({ ...testCatalog, wards: [] })))
  await expect(loadAddressCatalog(true)).rejects.toThrow()
  expect(await loadAddressCatalog()).toEqual(testCatalog)
  expect(fetch.mock.calls[0]![1]).toMatchObject({ credentials: 'omit', redirect: 'error' })
})

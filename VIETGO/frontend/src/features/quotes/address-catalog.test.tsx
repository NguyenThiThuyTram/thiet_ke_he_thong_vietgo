import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { AddressSelector } from './AddressSelector'
import { addressCatalogSchema, searchText } from './address-catalog'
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
  const { loadAddressCatalog } = await import('./address-catalog')
  const first = loadAddressCatalog(true), second = loadAddressCatalog(true)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  resolve(new Response(JSON.stringify(testCatalog), { status: 200 }))
  await expect(Promise.all([first, second])).resolves.toEqual([testCatalog, testCatalog])
})

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { canAccessPortal } from '@/app/access'
import { routes } from '@/routes/router'

describe('Foundation routing', () => {
  it('offers the skip link as the first keyboard stop and a focusable main target', async () => {
    const user = userEvent.setup()
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/'] })} />)
    await user.tab()
    expect(screen.getByRole('link', { name: 'Đến nội dung chính' })).toHaveFocus()
    expect(screen.getByRole('link', { name: 'Đến nội dung chính' })).toHaveAttribute('href', '#main-content')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content')
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1')
  })

  it('navigates from public to Shop and Admin without a full reload', async () => {
    const user = userEvent.setup()
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/'] })} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Gửi hàng gọn hơn')
    await user.click(screen.getByRole('link', { name: 'Shop Portal' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tổng quan')
    await user.click(screen.getByRole('link', { name: 'Về trang chủ' }))
    await user.click(screen.getByRole('link', { name: 'Admin / CSKH' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tổng quan hệ thống')
  })

  it('handles a direct unknown URL and provides a recovery link', async () => {
    const user = userEvent.setup()
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/not-found'] })} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Không tìm thấy trang')
    await user.click(screen.getByRole('link', { name: 'Về trang nền tảng' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Gửi hàng gọn hơn')
  })
})

describe('Access policy configuration (not security enforcement)', () => {
  it('keeps administrative permissions separate without adding a CSKH role', () => {
    expect(canAccessPortal('USER', 'admin')).toBe(false)
    expect(canAccessPortal('ADMIN', 'admin')).toBe(true)
    expect(canAccessPortal('USER', 'shop')).toBe(true)
  })
})

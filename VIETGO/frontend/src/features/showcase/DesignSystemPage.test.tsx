import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { DesignSystemPage } from './DesignSystemPage'

describe('Design system showcase', () => {
  it('allows visitors to inspect interactive examples', async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={queryClient}><MemoryRouter><DesignSystemPage /></MemoryRouter></QueryClientProvider>)

    await user.click(screen.getByRole('switch', { name: 'Bật thông báo minh họa' }))
    expect(screen.getByRole('switch', { name: 'Bật thông báo minh họa' })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('button', { name: 'Hiện toast' }))
    expect(screen.getByText('Đây là thông báo minh họa.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sau' }))
    expect(screen.getByText('DEMO-002')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Chi tiết' }))
    expect(screen.getByText('Nội dung chi tiết minh họa.')).toBeVisible()
  })
})

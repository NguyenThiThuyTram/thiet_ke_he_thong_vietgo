import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Pagination, Switch, Tabs } from './primitives'
import { Tooltip } from './overlays'

describe('reusable interactive controls', () => {
  it('switches tabs using the keyboard and exposes the selected panel', async () => {
    const user = userEvent.setup()
    render(<Tabs items={[{ value: 'first', label: 'Tổng quan', content: 'Nội dung tổng quan' }, { value: 'second', label: 'Chi tiết', content: 'Nội dung chi tiết' }]} />)
    const first = screen.getByRole('tab', { name: 'Tổng quan' })
    first.focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Chi tiết' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'Chi tiết' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Nội dung chi tiết')
  })

  it('exposes the current switch state and updates it on activation', async () => {
    const user = userEvent.setup()
    function Example() {
      const [checked, setChecked] = useState(false)
      return <Switch label="Bật thông báo" checked={checked} onCheckedChange={setChecked} />
    }
    render(<Example />)
    const toggle = screen.getByRole('switch', { name: 'Bật thông báo' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-checked', 'true')
  })

  it('prevents navigation before the first page', async () => {
    const onPageChange = vi.fn()
    render(<Pagination page={1} totalPages={2} onPageChange={onPageChange} />)
    expect(screen.getByRole('button', { name: 'Trước' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Sau' }))
    expect(onPageChange).toHaveBeenCalledWith(2)
  })

  it('attaches tooltip text to the interactive trigger without an extra tab stop', () => {
    render(<Tooltip text="Thông tin thêm"><button type="button">Trợ giúp</button></Tooltip>)
    const trigger = screen.getByRole('button', { name: 'Trợ giúp' })
    const tooltip = screen.getByRole('tooltip', { hidden: true })
    expect(trigger).toHaveAttribute('aria-describedby', tooltip.id)
    expect(trigger.parentElement).not.toHaveAttribute('tabindex')
  })
})

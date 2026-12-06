import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { axe } from 'vitest-axe'
import { SlotGrid } from './SlotPicker'

const slots = [
  { startsAt: '2026-12-08T08:00:00.000Z', endsAt: '2026-12-08T08:30:00.000Z', staffIds: ['a'] },
  { startsAt: '2026-12-08T08:15:00.000Z', endsAt: '2026-12-08T08:45:00.000Z', staffIds: ['a'] },
]

describe('SlotGrid', () => {
  it('shows free times in the business timezone and marks the chosen one', async () => {
    const onChange = vi.fn()
    const { container } = render(<SlotGrid zone="Europe/Belgrade" slots={slots} value={slots[1].startsAt} onChange={onChange} loading={false} error={null} onRetry={() => {}} />)
    const first = screen.getByRole('radio', { name: '09:00' })
    expect(first).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('radio', { name: '09:15' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(first)
    expect(onChange).toHaveBeenCalledWith(slots[0].startsAt)
    expect((await axe(container, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([])
  })

  it('says so when a day has no free times', () => {
    render(<SlotGrid zone="Europe/Belgrade" slots={[]} value={null} onChange={() => {}} loading={false} error={null} onRetry={() => {}} />)
    expect(screen.getByText('No free times on this day.')).toBeInTheDocument()
  })
})

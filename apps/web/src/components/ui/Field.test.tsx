import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { axe } from 'vitest-axe'
import { StatusBadge } from './Feedback'
import { TextField } from './Field'

describe('TextField', () => {
  it('links label, hint and error to the input', async () => {
    const { container } = render(<TextField label="E-mail" hint="We never share it." error="Enter a valid e-mail" />)
    const input = screen.getByLabelText('E-mail')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription(/Enter a valid e-mail/)
    expect((await axe(container, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([])
  })
})

describe('StatusBadge', () => {
  it('always shows the status in words, not only colour', () => {
    render(<StatusBadge status="NO_SHOW" />)
    expect(screen.getByText('No-show')).toBeInTheDocument()
  })
})

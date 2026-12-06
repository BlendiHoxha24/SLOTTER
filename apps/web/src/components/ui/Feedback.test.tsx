import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../../lib/api'
import { ErrorText } from './Feedback'

describe('ErrorText', () => {
  it('lists every validation detail of an API error', () => {
    const e = new ApiError(422, 'VALIDATION', 'Please check the form', [
      { path: 'name', message: 'Name is required' },
      { path: 'durationMin', message: 'At least 5 minutes' },
    ])
    render(<ErrorText error={e} />)
    expect(screen.getByText('Please check the form')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Name is required', 'At least 5 minutes'])
  })
  it('shows plain strings as they are', () => {
    render(<ErrorText error="Add at least one service." />)
    expect(screen.getByText('Add at least one service.')).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
  })
})

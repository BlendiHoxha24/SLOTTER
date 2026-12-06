import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { ApiError, errorMessage } from './api'

/**
 * Puts server validation errors on the matching form fields. Returns a message for anything that
 * could not be placed on a field (to show in a form-level notice).
 */
export function applyServerErrors<T extends FieldValues>(e: unknown, setError: UseFormSetError<T>, fields: readonly string[]): string | null {
  if (e instanceof ApiError && e.details.length) {
    const unplaced: string[] = []
    for (const d of e.details) {
      if (fields.includes(d.path)) setError(d.path as Path<T>, { type: 'server', message: d.message })
      else unplaced.push(d.message)
    }
    return unplaced.length ? unplaced.join(' ') : null
  }
  return errorMessage(e)
}

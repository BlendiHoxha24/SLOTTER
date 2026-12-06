import { STATUS_TRANSITIONS, type AppointmentAction, type AppointmentDto } from '@slotter/shared'
import { DateTime } from 'luxon'
import { ApiError } from '../../lib/api'
import { useMembership } from '../../lib/auth'
import { useBusiness } from './api'

export const isForbidden = (e: unknown) => e instanceof ApiError && e.status === 403
export const isNotFound = (e: unknown) => e instanceof ApiError && e.status === 404

export function useIsOwner() {
  return useMembership()?.role === 'OWNER'
}

/** Business timezone and currency (from the cached business detail). */
export function useBizZone() {
  const b = useBusiness()
  return { zone: b.data?.timezone ?? 'Europe/Belgrade', currency: b.data?.currency ?? 'EUR', ready: Boolean(b.data) }
}

/** Actions valid for the appointment right now (mirrors the API's STATUS_TRANSITIONS rules). */
export function validActions(a: Pick<AppointmentDto, 'status' | 'startsAt'>, now = Date.now()): AppointmentAction[] {
  return (Object.keys(STATUS_TRANSITIONS) as AppointmentAction[]).filter((k) => {
    const rule = STATUS_TRANSITIONS[k]
    if (!rule.from.includes(a.status)) return false
    if (rule.requiresStarted && Date.parse(a.startsAt) > now) return false
    return true
  })
}

/** Local business wall time "yyyy-MM-ddTHH:mm" → ISO instant with offset. */
export function localToIso(local: string, zone: string): string | null {
  const dt = DateTime.fromISO(local, { zone })
  return dt.isValid ? dt.toISO({ suppressMilliseconds: true }) : null
}

/** ISO instant → "yyyy-MM-ddTHH:mm" in the business zone (for datetime-local inputs). */
export function isoToLocal(iso: string, zone: string): string {
  return DateTime.fromISO(iso, { zone }).toFormat("yyyy-MM-dd'T'HH:mm")
}

/** Start of a business-local date as an ISO instant. */
export function dayStartIso(date: string, zone: string, plusDays = 0): string {
  return DateTime.fromISO(date, { zone }).startOf('day').plus({ days: plusDays }).toISO()!
}

export function cents(value: number) {
  return Math.round(value * 100)
}

/** Lead time in minutes shown as hours when it divides evenly. */
export function minutesLabel(min: number): string {
  if (min === 0) return '0 min'
  if (min % 1440 === 0) return `${min / 1440} d`
  if (min % 60 === 0) return `${min / 60} h`
  return `${min} min`
}

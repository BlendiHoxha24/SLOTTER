import { hhmmToMinutes, minutesToHHMM, WEEKDAYS } from '@slotter/shared'
import { t } from '../../i18n'
import type { WeeklyBreak, WeeklyInterval } from './api'

export interface Row {
  start: string
  end: string
  label?: string
}
/** Editable week: weekday (1–7) → intervals as HH:MM strings. */
export type Week = Record<number, Row[]>

export function toWeek(items: (WeeklyInterval | WeeklyBreak)[]): Week {
  const w: Week = {}
  for (const d of WEEKDAYS) w[d] = []
  for (const i of items) w[i.weekday].push({ start: minutesToHHMM(i.startMin), end: i.endMin === 1440 ? '24:00' : minutesToHHMM(i.endMin), label: 'label' in i ? i.label : undefined })
  return w
}

/** Returns an error message per "weekday:index" for invalid rows. */
export function validateWeek(w: Week, kind: 'hours' | 'breaks'): Record<string, string> {
  const errs: Record<string, string> = {}
  for (const d of WEEKDAYS) {
    w[d].forEach((r, i) => {
      const s = hhmmToMinutes(r.start)
      const e = hhmmToMinutes(r.end)
      if (Number.isNaN(s) || Number.isNaN(e) || s >= 1440) errs[`${d}:${i}`] = t('business.schedule.errTime')
      else if (s === e) errs[`${d}:${i}`] = t('business.schedule.errSame')
      else if (kind === 'breaks' && e < s) errs[`${d}:${i}`] = t('business.schedule.errBreak')
    })
  }
  return errs
}

export function fromWeek(w: Week): WeeklyInterval[] {
  return WEEKDAYS.flatMap((d) => w[d].map((r) => ({ weekday: d, startMin: hhmmToMinutes(r.start), endMin: hhmmToMinutes(r.end) })))
}
export function breaksFromWeek(w: Week): WeeklyBreak[] {
  return WEEKDAYS.flatMap((d) => w[d].map((r) => ({ weekday: d, startMin: hhmmToMinutes(r.start), endMin: hhmmToMinutes(r.end), label: r.label?.trim() || 'Break' })))
}


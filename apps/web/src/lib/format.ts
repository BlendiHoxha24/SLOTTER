import { formatMoney, minutesToHHMM } from '@slotter/shared'
import { DateTime } from 'luxon'
import { getLocale } from '../i18n'

export { formatMoney, minutesToHHMM }

export const money = (cents: number, currency: string) => formatMoney(cents, currency, getLocale())

export function inZone(iso: string, zone: string) {
  return DateTime.fromISO(iso, { zone }).setLocale(getLocale())
}

/** "Wed 9 Dec · 09:30" in the business timezone. */
export function dateTime(iso: string, zone: string) {
  return inZone(iso, zone).toFormat("ccc d LLL · HH:mm")
}

export function longDate(iso: string, zone: string) {
  return inZone(iso, zone).toFormat('cccc d LLLL yyyy')
}

export function time(iso: string, zone: string) {
  return inZone(iso, zone).toFormat('HH:mm')
}

export function duration(min: number) {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

export function relative(iso: string) {
  return DateTime.fromISO(iso).setLocale(getLocale()).toRelative() ?? ''
}

export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Today's date (YYYY-MM-DD) in a timezone. */
export const todayIn = (zone: string) => DateTime.now().setZone(zone).toISODate()!

export function zoneLabel(zone: string) {
  if (zone === 'Europe/Belgrade') return 'Kosovo / Central Europe (Europe/Belgrade)'
  return zone.replace(/_/g, ' ')
}

/** A span of minutes as people say it: "45 min", "2 hours", "1 day". */
export function span(min: number) {
  if (min < 60) return `${min} min`
  if (min < 1440 || min % 1440 !== 0) {
    const h = Math.round((min / 60) * 10) / 10
    return h === 1 ? '1 hour' : `${h} hours`
  }
  const d = min / 1440
  return d === 1 ? '1 day' : `${d} days`
}

import { DateTime } from 'luxon'
import { getLocale } from '../../../i18n'

export { relative } from '../../../lib/format'

/** "6 Dec 2026, 14:05" in the viewer's own timezone (notifications are not tied to one business). */
export const absoluteTime = (iso: string) => DateTime.fromISO(iso).setLocale(getLocale()).toFormat('d LLL yyyy, HH:mm')

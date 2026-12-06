import type { Membership, NotificationDto } from '@slotter/shared'
import type { MessageKey } from '../../../i18n'

/** Sent only to the people who run a business (see notifications.service.ts and its callers). */
const BUSINESS_ONLY = new Set(['NEW_BOOKING', 'STAFF_JOINED', 'BUSINESS_STATUS'])
/** Sent only to the customer who booked. */
const CUSTOMER_ONLY = new Set(['BOOKING_CREATED', 'BOOKING_PENDING', 'REMINDER'])

export interface NotificationTarget {
  to: string
  label: MessageKey
}

/**
 * Where a notification leads. Status changes (cancelled, rescheduled, expired…) go to both sides
 * with the same type, so a notification about a business the person works for is treated as
 * business-facing; everything else about an appointment opens the customer's own booking.
 */
export function notificationTarget(n: NotificationDto, memberships: Membership[]): NotificationTarget | null {
  const member = n.businessId ? memberships.some((m) => m.businessId === n.businessId) : false
  const businessFacing = BUSINESS_ONLY.has(n.type) || (member && !CUSTOMER_ONLY.has(n.type))
  if (businessFacing && n.businessId && member) {
    if (n.type === 'STAFF_JOINED') return { to: `/biz/${n.businessId}/staff`, label: 'account.notifications.openStaff' }
    if (n.type === 'BUSINESS_STATUS') return { to: `/biz/${n.businessId}`, label: 'account.notifications.openBusiness' }
    return { to: `/biz/${n.businessId}/appointments`, label: 'account.notifications.openBusiness' }
  }
  if (!businessFacing && n.appointmentId) return { to: `/me/appointments/${n.appointmentId}`, label: 'account.notifications.openAppointment' }
  return null
}

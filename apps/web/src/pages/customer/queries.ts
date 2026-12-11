import type { AppointmentDto, NotificationDto } from '@slotter/shared'
import { queryOptions } from '@tanstack/react-query'
import { get } from '../../lib/api'

// Shared by the pages and the route loaders (router.tsx), so a prefetch fills the entry the page reads.
export type Scope = 'upcoming' | 'past'
export const scopeFrom = (search: URLSearchParams): Scope => (search.get('scope') === 'past' ? 'past' : 'upcoming')
export const myAppointmentsQuery = (scope: Scope) =>
  queryOptions({ queryKey: ['appointments', 'mine', scope], queryFn: ({ signal }) => get<AppointmentDto[]>(`/me/appointments?scope=${scope}`, signal) })

export interface NotificationList {
  items: NotificationDto[]
  unread: number
}

export const notificationsKey = ['notifications'] as const
export const notificationsQuery = queryOptions({ queryKey: notificationsKey, queryFn: ({ signal }) => get<NotificationList>('/notifications', signal) })

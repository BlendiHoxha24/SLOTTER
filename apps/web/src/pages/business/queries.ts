import { queryOptions, type QueryKey } from '@tanstack/react-query'
import { get } from '../../lib/api'
import type { BusinessDetail, StatsResponse } from './api'

// Kept apart from api.ts so the router can import these (for prefetching) without pulling the whole
// dashboard API module into the main bundle.

/** Every business query key starts with ['biz', businessId], so a mutation can refresh them all. */
export const bizKey = (id: string, ...rest: unknown[]): QueryKey => ['biz', id, ...rest]

export const manageBase = (id: string) => `/manage/${id}`

/** Shared with the route loader, which starts this request while the dashboard's code is still loading. */
export const businessDetailQuery = (id: string) => queryOptions({ queryKey: bizKey(id, 'detail'), queryFn: ({ signal }) => get<BusinessDetail>(manageBase(id), signal) })

export const statsQuery = (id: string, days: number) => queryOptions({ queryKey: bizKey(id, 'stats', days), queryFn: ({ signal }) => get<StatsResponse>(`${manageBase(id)}/stats?days=${days}`, signal) })

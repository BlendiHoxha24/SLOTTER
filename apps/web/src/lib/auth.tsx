import type { CurrentUser, Membership } from '@slotter/shared'
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Navigate, useLocation, useParams } from 'react-router'
import { Spinner } from '../components/ui/Feedback'
import { ApiError, get, post } from './api'

export const meKey = ['me'] as const

async function fetchMe(): Promise<CurrentUser | null> {
  try {
    // 200 with { user: null } when signed out, so a visitor's page load logs no failed request.
    return (await get<{ user: CurrentUser | null }>('/auth/session')).user
  } catch (e) {
    // An API deployed before this endpoint existed: fall back to /auth/me (401 = signed out).
    if (!(e instanceof ApiError && e.status === 404)) throw e
  }
  try {
    return await get<CurrentUser>('/auth/me')
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null
    throw e
  }
}

export const meQuery = queryOptions({ queryKey: meKey, queryFn: fetchMe, staleTime: 60_000, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 })

export function useMe() {
  return useQuery(meQuery)
}

export function useSignOut() {
  const qc = useQueryClient()
  return async () => {
    await post('/auth/logout')
    qc.clear()
    qc.setQueryData(meKey, null)
  }
}

/** Client-side convenience only — the API enforces every permission. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const me = useMe()
  const loc = useLocation()
  if (me.isPending) return <Spinner />
  if (!me.data) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  return <>{children}</>
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const me = useMe()
  if (me.isPending) return <Spinner />
  if (!me.data) return <Navigate to="/login?next=/admin" replace />
  if (me.data.platformRole !== 'ADMIN') return <Navigate to="/" replace />
  return <>{children}</>
}

/** Current membership for /biz/:businessId routes. */
export function useMembership(): Membership | null {
  const me = useMe()
  const { businessId } = useParams()
  return me.data?.memberships.find((m) => m.businessId === businessId) ?? null
}

export function safeNext(next: string | null, fallback = '/me') {
  // Same-origin paths only: reject `//host` and `/\host`, which browsers treat as another origin.
  return next && /^\/(?![/\\])/.test(next) ? next : fallback
}

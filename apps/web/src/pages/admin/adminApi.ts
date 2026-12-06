import type { Paged, PlatformRole } from '@slotter/shared'
import { DateTime } from 'luxon'
import { useEffect } from 'react'
import { useSearchParams } from 'react-router'
import { getLocale } from '../../i18n'

/* ---------- Response shapes of /admin/* (mirrors admin.controller.ts) ---------- */

export interface AdminStats {
  users: number
  businesses: number
  published: number
  deactivated: number
  appointmentsLast30Days: number
  upcomingAppointments: number
  businessesByCategory: { name: string; count: number }[]
}

export interface AdminUser {
  id: string
  name: string
  email: string
  platformRole: PlatformRole
  isActive: boolean
  isDemo: boolean
  createdAt: string
  memberships: number
  appointments: number
}

export interface AdminBusiness {
  id: string
  name: string
  slug: string
  city: string
  status: 'DRAFT' | 'PUBLISHED'
  isActive: boolean
  isDemo: boolean
  deactivatedReason: string | null
  createdAt: string
  description: string
  category: { name: string } | null
  owners: { name: string; email: string }[]
  counts: { appointments: number; services: number; staff: number }
}

export interface AdminCategory {
  id: string
  slug: string
  name: string
  isActive: boolean
  sortOrder: number
  businessCount: number
}

export interface AuditEntry {
  id: string
  action: string
  entityType: string
  entityId: string | null
  actor: { name: string; email: string } | null
  business: string | null
  metadata: unknown
  createdAt: string
}

export type AdminPage<T> = Paged<T>

export const adminKeys = {
  all: ['admin'] as const,
  stats: ['admin', 'stats'] as const,
  users: (q: string, page: number) => ['admin', 'users', { q, page }] as const,
  businesses: (q: string, page: number) => ['admin', 'businesses', { q, page }] as const,
  categories: ['admin', 'categories'] as const,
  audit: ['admin', 'audit'] as const,
}

/* ---------- URL-backed search + paging ---------- */

/** `q` and `page` live in the URL so the back button and shared links keep the list position. */
export function useListParams() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const update = (next: { q?: string; page?: number }) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        if (next.q !== undefined) {
          if (next.q) p.set('q', next.q)
          else p.delete('q')
          p.delete('page')
        }
        if (next.page !== undefined) {
          if (next.page > 1) p.set('page', String(next.page))
          else p.delete('page')
        }
        return p
      },
      { replace: next.q !== undefined },
    )
  return { q, page, setQuery: (v: string) => update({ q: v }), setPage: (n: number) => update({ page: n }) }
}

export const absolute = (iso: string) => DateTime.fromISO(iso).setLocale(getLocale()).toFormat('d LLL yyyy, HH:mm')
export const shortDate = (iso: string) => DateTime.fromISO(iso).setLocale(getLocale()).toFormat('d LLL yyyy')

export function plural(count: number, one: string, many: string) {
  return count === 1 ? one : many
}

/** "Users · Admin · SLOTTER" */
export function useAdminTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Admin · SLOTTER`
  }, [title])
}

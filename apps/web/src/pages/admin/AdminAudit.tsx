import { useInfiniteQuery } from '@tanstack/react-query'
import { Building2, ScrollText, UserRound } from 'lucide-react'
import { useMemo } from 'react'
import { Button } from '../../components/ui/Button'
import { EmptyState, ErrorState, Notice, PageHeader, Skeleton } from '../../components/ui/Feedback'
import { t, type MessageKey } from '../../i18n'
import { errorMessage, get, qs } from '../../lib/api'
import { adminKeys, useAdminTitle, type AuditEntry } from './adminApi'
import { When } from './adminUi'

const PAGE_SIZE = 50

export default function AdminAudit() {
  useAdminTitle(t('admin.audit.title'))
  const log = useInfiniteQuery({
    queryKey: adminKeys.audit,
    queryFn: ({ pageParam, signal }) => get<AuditEntry[]>(`/admin/audit${qs({ page: pageParam })}`, signal),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.length === PAGE_SIZE ? all.length + 1 : undefined),
  })
  // Offset pages shift when new entries are logged between fetches; drop the repeats.
  const entries = useMemo(() => {
    const seen = new Set<string>()
    return (log.data?.pages.flat() ?? []).filter((e) => {
      if (seen.has(e.id)) return false
      seen.add(e.id)
      return true
    })
  }, [log.data])

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('admin.audit.title')} lead={t('admin.audit.lead')} />

      {log.isError && !log.data ? (
        <div className="surface">
          <ErrorState error={log.error} onRetry={() => log.refetch()} />
        </div>
      ) : log.isPending ? (
        <div className="surface flex flex-col gap-5 p-5" aria-busy="true" aria-label={t('common.states.loading')}>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-52" />
              <Skeleton className="h-3 w-80 max-w-full" />
            </div>
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="surface">
          <EmptyState icon={<ScrollText className="size-7" aria-hidden />} title={t('admin.audit.emptyTitle')} body={t('admin.audit.emptyBody')} />
        </div>
      ) : (
        <>
          <ol className="surface divide-y divide-[rgb(70_52_34/0.07)] overflow-hidden">
            {entries.map((e) => (
              <AuditRow key={e.id} e={e} />
            ))}
          </ol>
          <div className="flex flex-col items-center gap-3">
            <p className="tabular text-sm text-ink-muted" aria-live="polite">
              {t('admin.audit.shown', { count: entries.length })}
            </p>
            {log.isFetchNextPageError && <Notice tone="error">{errorMessage(log.error)}</Notice>}
            {log.hasNextPage ? (
              <Button onClick={() => log.fetchNextPage()} loading={log.isFetchingNextPage}>
                {t('admin.audit.loadMore')}
              </Button>
            ) : (
              <p className="text-sm text-ink-muted">{t('admin.audit.end')}</p>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function actionLabel(action: string) {
  const key = `admin.audit.actions.${action.replace(/\./g, '_')}` as MessageKey
  const label = t(key)
  if (label !== key) return label
  // Unknown action: make the raw code readable instead of hiding it.
  const text = action.replace(/[._]/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function metaLabel(key: string) {
  const k = `admin.audit.meta.${key}` as MessageKey
  const label = t(k)
  if (label !== k) return label
  const words = key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function metaValue(key: string, v: unknown): string {
  if (key === 'platformRole' && (v === 'ADMIN' || v === 'USER')) return v === 'ADMIN' ? t('admin.users.roleAdmin') : t('admin.users.roleUser')
  if (typeof v === 'boolean') return v ? t('admin.audit.yes') : t('admin.audit.no')
  if (typeof v === 'string') return v.length > 140 ? `${v.slice(0, 140)}…` : v
  if (typeof v === 'number') return String(v)
  const json = JSON.stringify(v)
  return json.length > 140 ? `${json.slice(0, 140)}…` : json
}

/** Key/value pairs worth showing; empty values are left out. */
function metaPairs(metadata: unknown): [string, string][] {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return []
  return Object.entries(metadata as Record<string, unknown>)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => [metaLabel(k), metaValue(k, v)])
}

function AuditRow({ e }: { e: AuditEntry }) {
  const pairs = metaPairs(e.metadata)
  return (
    <li className="flex flex-col gap-2 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6 sm:px-5">
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="font-medium text-ink">{actionLabel(e.action)}</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-soft">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <UserRound className="size-4 shrink-0 text-ink-muted" aria-hidden />
            <span className="sr-only">{t('admin.audit.actor')}: </span>
            {e.actor ? (
              <span className="min-w-0 break-words">
                {e.actor.name} <span className="text-ink-muted">({e.actor.email})</span>
              </span>
            ) : (
              <span className="text-ink-muted">{t('admin.audit.system')}</span>
            )}
          </span>
          {e.business && (
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="size-4 shrink-0 text-ink-muted" aria-hidden />
              <span className="sr-only">{t('admin.audit.business')}: </span>
              {e.business}
            </span>
          )}
        </p>
        {pairs.length > 0 && (
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {pairs.map(([k, v]) => (
              <div key={k} className="flex min-w-0 gap-1.5">
                <dt className="text-ink-muted">{k}:</dt>
                <dd className="min-w-0 break-words text-ink-soft">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="font-mono text-xs text-ink-muted">
          {e.entityType}
          {e.entityId && ` ${e.entityId.slice(0, 8)}`}
        </p>
      </div>
      <When iso={e.createdAt} stacked className="shrink-0 text-sm sm:text-right" />
    </li>
  )
}

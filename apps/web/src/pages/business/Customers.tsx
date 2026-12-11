import { Search, UsersRound } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { EmptyState, ErrorState, PageHeader, Pagination, Spinner } from '../../components/ui/Feedback'
import { t } from '../../i18n'
import { cn } from '../../lib/cn'
import { longDate, relative } from '../../lib/format'
import { useCustomers } from './api'
import { NoAccess } from './ui'
import { isForbidden, useBizZone } from './util'

export default function Customers() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const [search, setSearch] = useState(q)
  // Follow the URL when it changes from outside (back button), so the debounce does not re-push.
  const [prevQ, setPrevQ] = useState(q)
  if (q !== prevQ) {
    setPrevQ(q)
    setSearch(q)
  }
  const searchId = useId()
  const { zone } = useBizZone()
  const list = useCustomers(q, page)

  useEffect(() => {
    if (search.trim() === q) return
    const h = setTimeout(() => setParams(search.trim() ? { q: search.trim() } : {}, { replace: true }), 350)
    return () => clearTimeout(h)
  }, [search, q, setParams])

  if (list.isError && isForbidden(list.error)) return <NoAccess text={t('business.customers.forbidden')} />

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('business.customers.title')} lead={t('business.customers.lead')} />
      <form role="search" className="surface p-4" onSubmit={(e) => {
          e.preventDefault()
          setParams(search.trim() ? { q: search.trim() } : {})
        }}>
        <label htmlFor={searchId} className="mb-1.5 block text-sm font-medium text-ink-soft">
          {t('business.customers.search')}
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
          <input id={searchId} type="search" className="field-input pl-9" maxLength={80} placeholder={t('business.customers.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </form>
      {list.isPending ? (
        <Spinner />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.items.length === 0 ? (
        <div className="surface">
          <EmptyState icon={<UsersRound className="size-7" aria-hidden />} title={q ? t('business.customers.noMatch') : t('business.customers.empty')} body={q ? t('business.customers.noMatchBody') : t('business.customers.emptyBody')} />
        </div>
      ) : (
        <div className={cn('transition-opacity', list.isPlaceholderData && 'opacity-60')}>
          <p className="tabular mb-2 text-sm text-ink-muted" aria-live="polite">
            {t('business.customers.count', { n: list.data.total })}
          </p>
          <ul className="flex flex-col gap-2">
            {list.data.items.map((c) => (
              <li key={c.userId}>
                <Link to={c.userId} className="surface-flat flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-clay-100">
                  <span className="min-w-0 flex-1 basis-full sm:basis-60">
                    <span className="block truncate font-medium text-ink">{c.name}</span>
                    <span className="block truncate text-sm text-ink-muted">
                      {c.email}
                      {c.phone ? ` · ${c.phone}` : ''}
                    </span>
                  </span>
                  <span className="tabular text-sm text-ink-soft">{t('business.customers.bookings', { n: c.bookingsCount })}</span>
                  <span className="text-sm text-ink-muted" title={longDate(c.lastBookedAt, zone)}>
                    {t('business.customers.lastBooked', { when: relative(c.lastBookedAt) })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={list.data.pageSize} total={list.data.total} onPage={(p) => setParams({ ...(q ? { q } : {}), page: String(p) })} />
        </div>
      )}
    </div>
  )
}

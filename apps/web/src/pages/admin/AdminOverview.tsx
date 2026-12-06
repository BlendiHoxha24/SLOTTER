import { useQuery } from '@tanstack/react-query'
import { ArrowRight } from 'lucide-react'
import { ButtonLink } from '../../components/ui/Button'
import { EmptyState, ErrorState, PageHeader, Skeleton } from '../../components/ui/Feedback'
import { t, type MessageKey } from '../../i18n'
import { get } from '../../lib/api'
import { adminKeys, useAdminTitle, type AdminStats } from './adminApi'

const TILES: { key: keyof Omit<AdminStats, 'businessesByCategory'>; label: MessageKey; hint: MessageKey; to?: string }[] = [
  { key: 'users', label: 'admin.overview.users', hint: 'admin.overview.usersHint', to: '/admin/users' },
  { key: 'businesses', label: 'admin.overview.businesses', hint: 'admin.overview.businessesHint', to: '/admin/businesses' },
  { key: 'published', label: 'admin.overview.published', hint: 'admin.overview.publishedHint' },
  { key: 'deactivated', label: 'admin.overview.deactivated', hint: 'admin.overview.deactivatedHint' },
  { key: 'appointmentsLast30Days', label: 'admin.overview.appointments30', hint: 'admin.overview.appointments30Hint' },
  { key: 'upcomingAppointments', label: 'admin.overview.upcoming', hint: 'admin.overview.upcomingHint' },
]

export default function AdminOverview() {
  useAdminTitle(t('admin.overview.title'))
  const stats = useQuery({ queryKey: adminKeys.stats, queryFn: ({ signal }) => get<AdminStats>('/admin/stats', signal) })

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t('admin.overview.title')} lead={t('admin.overview.lead')} />

      {stats.isError ? (
        <div className="surface">
          <ErrorState error={stats.error} onRetry={() => stats.refetch()} />
        </div>
      ) : (
        <>
          <section aria-labelledby="totals-title">
            <h2 id="totals-title" className="sr-only">
              {t('admin.overview.title')}
            </h2>
            <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
              {TILES.map((tile) => (
                <div key={tile.key} className="surface-flat flex flex-col gap-1 p-4 sm:p-5">
                  <dt className="text-sm font-medium text-ink-soft">{t(tile.label)}</dt>
                  <dd className="order-first">
                    {stats.data ? (
                      <span className="tabular font-display text-3xl leading-none text-ink sm:text-4xl">{stats.data[tile.key].toLocaleString()}</span>
                    ) : (
                      <Skeleton className="h-9 w-16" />
                    )}
                  </dd>
                  <dd className="text-xs text-ink-muted">{t(tile.hint)}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="by-category-title" className="surface p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="by-category-title" className="text-2xl text-ink">
                  {t('admin.overview.byCategory')}
                </h2>
                <p className="mt-1 text-sm text-ink-muted">{t('admin.overview.byCategoryLead')}</p>
              </div>
              <ButtonLink to="/admin/categories" variant="ghost" icon={<ArrowRight className="size-4" aria-hidden />} className="-ml-5 flex-row-reverse sm:ml-0">
                {t('admin.overview.manageCategories')}
              </ButtonLink>
            </div>
            {!stats.data ? (
              <div className="flex flex-col gap-3" aria-busy="true">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-8" />
                ))}
              </div>
            ) : stats.data.businessesByCategory.length === 0 ? (
              <EmptyState title={t('admin.overview.noCategories')} />
            ) : (
              <CategoryTable rows={stats.data.businessesByCategory} />
            )}
          </section>
        </>
      )}
    </div>
  )
}

function CategoryTable({ rows }: { rows: AdminStats['businessesByCategory'] }) {
  const total = rows.reduce((s, r) => s + r.count, 0)
  const max = Math.max(1, ...rows.map((r) => r.count))
  return (
    <table className="w-full border-collapse text-sm">
      <caption className="sr-only">{t('admin.overview.byCategory')}</caption>
      <thead>
        <tr className="border-b border-[rgb(70_52_34/0.1)] text-left text-ink-muted">
          <th scope="col" className="py-2 pr-3 font-medium">
            {t('admin.overview.category')}
          </th>
          <th scope="col" className="w-[45%] py-2 pr-3 font-medium max-sm:hidden">
            <span className="sr-only">{t('admin.overview.share')}</span>
          </th>
          <th scope="col" className="py-2 text-right font-medium">
            {t('admin.overview.count')}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name} className="border-b border-[rgb(70_52_34/0.06)] last:border-0">
            <th scope="row" className="py-3 pr-3 text-left font-normal text-ink">
              {r.name}
            </th>
            <td className="py-3 pr-3 max-sm:hidden" aria-hidden>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-clay-200 shadow-[var(--shadow-inset)]">
                <div className="h-full rounded-full bg-ink-soft" style={{ width: `${(r.count / max) * 100}%`, minWidth: r.count ? '0.625rem' : 0 }} />
              </div>
            </td>
            <td className="tabular py-3 text-right text-ink">
              {r.count}
              {total > 0 && <span className="ml-2 text-ink-muted">{Math.round((r.count / total) * 100)}%</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

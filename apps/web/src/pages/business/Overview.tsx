import { ArrowRight, Check, Circle } from 'lucide-react'
import { DateTime } from 'luxon'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button, ButtonLink } from '../../components/ui/Button'
import { EmptyState, ErrorState, Notice, PageHeader, Skeleton, Spinner } from '../../components/ui/Feedback'
import { t, type MessageKey } from '../../i18n'
import { ApiError, post } from '../../lib/api'
import { useMembership } from '../../lib/auth'
import { cn } from '../../lib/cn'
import { money } from '../../lib/format'
import { manageUrl, useAppointments, useBizMutation, useBizId, useBusiness, useStats, type BusinessChecklist, type BusinessDetail, type Stats } from './api'
import { AppointmentDrawer } from './AppointmentDrawer'
import { useApptParam } from './useApptParam'
import { AppointmentItem } from './AppointmentItem'
import { Panel } from './ui'
import { dayStartIso } from './util'

export default function Overview() {
  const membership = useMembership()
  const business = useBusiness()
  const appt = useApptParam()
  const owner = membership?.role === 'OWNER'
  // Fixed at mount so the query key stays stable between renders.
  const [now] = useState(() => new Date().toISOString())
  // The owner's figures and upcoming list do not depend on the business record: request them
  // together with it instead of after it (OwnerOverview reads the same cache entries).
  useStats(30, owner)
  useAppointments({ from: now, pageSize: 40 }, owner)

  if (business.isPending) return <Spinner />
  if (business.isError) return <ErrorState error={business.error} onRetry={() => void business.refetch()} />
  const b = business.data

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={owner ? t('business.overview.title') : t('business.overview.yourDayTitle')} lead={owner ? t('business.overview.lead') : t('business.overview.yourDayLead')} />
      {owner ? <OwnerOverview b={b} now={now} onOpen={appt.open} /> : <YourDay zone={b.timezone} onOpen={appt.open} />}
      <AppointmentDrawer id={appt.id} onClose={appt.close} />
    </div>
  )
}

const STEPS: { key: keyof BusinessChecklist; label: MessageKey; path: string }[] = [
  { key: 'profile', label: 'business.overview.steps.profile', path: 'settings' },
  { key: 'staff', label: 'business.overview.steps.staff', path: 'staff' },
  { key: 'services', label: 'business.overview.steps.services', path: 'services' },
  { key: 'assignments', label: 'business.overview.steps.assignments', path: 'staff' },
  { key: 'hours', label: 'business.overview.steps.hours', path: 'schedule' },
]

function OwnerOverview({ b, now, onOpen }: { b: BusinessDetail; now: string; onOpen: (id: string) => void }) {
  const [days, setDays] = useState(30)
  const stats = useStats(days)
  const upcoming = useAppointments({ from: now, pageSize: 40 })
  const nextItems = (upcoming.data?.items ?? []).filter((a) => a.status === 'PENDING' || a.status === 'CONFIRMED').slice(0, 5)
  return (
    <>
      <Checklist b={b} />
      <section aria-labelledby="stats-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="stats-title" className="text-2xl text-ink">
              {t('business.overview.figures')}
            </h2>
            <p className="text-sm text-ink-muted">{t('business.overview.figuresLead')}</p>
          </div>
          <div role="group" aria-label={t('business.overview.periodLabel')} className="flex gap-2">
            {[7, 30, 90].map((d) => (
              <button key={d} type="button" className="pebble tabular text-sm" aria-pressed={days === d} onClick={() => setDays(d)}>
                {t('business.overview.daysN', { n: d })}
              </button>
            ))}
          </div>
        </div>
        {stats.isPending ? (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-24 rounded-[var(--radius-md)]" />
            ))}
          </div>
        ) : stats.isError ? (
          <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
        ) : (
          <StatsView s={stats.data} zone={b.timezone} />
        )}
      </section>
      <Panel
        title={t('business.overview.next')}
        id="next"
        actions={
          <ButtonLink to="appointments" size="sm" variant="ghost">
            {t('business.overview.allAppointments')}
            <ArrowRight className="size-4" aria-hidden />
          </ButtonLink>
        }
      >
        {upcoming.isPending ? (
          <Spinner />
        ) : upcoming.isError ? (
          <ErrorState error={upcoming.error} onRetry={() => void upcoming.refetch()} />
        ) : nextItems.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('business.overview.noUpcoming')}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {nextItems.map((a) => (
              <AppointmentItem key={a.id} a={a} onOpen={onOpen} />
            ))}
          </div>
        )}
      </Panel>
    </>
  )
}

function Checklist({ b }: { b: BusinessDetail }) {
  const bid = useBizId()
  const [notReady, setNotReady] = useState<string[] | null>(null)
  const publish = useBizMutation((action: 'publish' | 'unpublish', id) => post(manageUrl(id, `/${action}`)), {
    success: (_r, action) => (action === 'publish' ? t('business.overview.publishedToast') : t('business.overview.unpublishedToast')),
    quiet: true,
  })
  const done = STEPS.filter((s) => b.checklist[s.key]).length
  const published = b.status === 'PUBLISHED'
  const run = (action: 'publish' | 'unpublish') => {
    setNotReady(null)
    publish.mutate(action, {
      onError: (e) => setNotReady(e instanceof ApiError && e.details.length ? e.details.map((d) => d.message) : [e instanceof Error ? e.message : String(e)]),
    })
  }
  return (
    <Panel
      id="setup"
      title={published ? t('business.overview.liveTitle') : t('business.overview.setupTitle')}
      description={published ? t('business.overview.liveLead', { slug: b.slug }) : t('business.overview.setupLead', { done, total: STEPS.length })}
      actions={
        published ? (
          <>
            <a href={`/b/${b.slug}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center px-3 text-sm font-medium text-ink-soft underline underline-offset-4 hover:text-ink">
              {t('business.overview.viewPublic')}
            </a>
            <Button loading={publish.isPending} onClick={() => run('unpublish')}>
              {t('business.overview.unpublish')}
            </Button>
          </>
        ) : (
          <Button variant="primary" loading={publish.isPending} disabled={!b.isActive} onClick={() => run('publish')}>
            {t('business.overview.publish')}
          </Button>
        )
      }
    >
      {!b.isActive && (
        <Notice tone="warning" className="mb-4">
          {t('business.overview.deactivatedPublish')}
        </Notice>
      )}
      {notReady && (
        <Notice tone="error" title={t('business.overview.notReady')} className="mb-4">
          <ul className="list-disc pl-5">
            {notReady.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Notice>
      )}
      {done === STEPS.length ? (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-2 text-ink-soft">{t('business.overview.allDone', { total: STEPS.length })}</summary>
          <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {STEPS.map((s) => {
              const ok = b.checklist[s.key]
              return (
                <li key={s.key}>
                  <Link to={`/biz/${bid}/${s.path}`} className="surface-flat flex min-h-11 items-center gap-3 px-4 py-2.5 text-sm hover:bg-clay-100">
                    {ok ? <Check className="size-4 shrink-0 text-confirmed" aria-hidden /> : <Circle className="size-4 shrink-0 text-ink-muted" aria-hidden />}
                    <span className={cn('flex-1', ok ? 'text-ink-soft' : 'font-medium text-ink')}>{t(s.label)}</span>
                    <span className="sr-only">{ok ? t('business.overview.stepDone') : t('business.overview.stepTodo')}</span>
                    <ArrowRight className="size-4 shrink-0 text-ink-muted" aria-hidden />
                  </Link>
                </li>
              )
            })}
          </ol>
        </details>
      ) : (
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((s) => {
            const ok = b.checklist[s.key]
            return (
              <li key={s.key}>
                <Link to={`/biz/${bid}/${s.path}`} className="surface-flat flex min-h-11 items-center gap-3 px-4 py-2.5 text-sm hover:bg-clay-100">
                  {ok ? <Check className="size-4 shrink-0 text-confirmed" aria-hidden /> : <Circle className="size-4 shrink-0 text-ink-muted" aria-hidden />}
                  <span className={cn('flex-1', ok ? 'text-ink-soft' : 'font-medium text-ink')}>{t(s.label)}</span>
                  <span className="sr-only">{ok ? t('business.overview.stepDone') : t('business.overview.stepTodo')}</span>
                  <ArrowRight className="size-4 shrink-0 text-ink-muted" aria-hidden />
                </Link>
              </li>
            )
          })}
        </ol>
      )}
    </Panel>
  )
}

function Figure({ label, value, hint, to }: { label: string; value: string | number; hint?: string; to?: string }) {
  const body = (
    <>
      <span className="text-sm text-ink-muted">{label}</span>
      <span className="tabular font-display text-3xl text-ink">{value}</span>
      {hint && <span className="text-xs text-ink-muted">{hint}</span>}
    </>
  )
  const cls = 'surface-flat flex min-h-24 flex-col gap-1 px-4 py-3'
  return to ? (
    <Link to={to} className={cn(cls, 'hover:bg-clay-100')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

function StatsView({ s, zone }: { s: Stats; zone: string }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label={t('business.overview.today')} value={s.today} hint={t('business.overview.todayHint')} />
        <Figure label={t('business.overview.upcoming')} value={s.upcoming} hint={t('business.overview.upcomingHint')} />
        <Figure label={t('business.overview.pending')} value={s.pending} hint={s.pending > 0 ? t('business.overview.pendingReview') : t('business.overview.pendingNone')} to="appointments?status=PENDING" />
        <Figure label={t('business.overview.bookedValue')} value={money(s.upcomingBookedCents, s.currency)} hint={t('business.overview.bookedValueHint')} />
        <Figure label={t('business.overview.revenue')} value={money(s.revenueCents, s.currency)} hint={t('business.overview.revenueHint', { n: s.days })} />
        <Figure label={t('business.overview.completed')} value={s.period.completed} hint={t('business.overview.lastNDays', { n: s.days })} />
        <Figure label={t('business.overview.cancelled')} value={s.period.cancelled + s.period.rejected} hint={t('business.overview.cancelledHint', { n: s.period.rejected })} />
        <Figure label={t('business.overview.noShow')} value={s.period.noShow} hint={t('business.overview.lastNDays', { n: s.days })} />
      </div>
      <Trend s={s} zone={zone} />
      <div className="grid gap-3 lg:grid-cols-12">
        <PopularServices s={s} />
        <StaffPerformance s={s} />
        <Customers s={s} />
      </div>
    </div>
  )
}

function PopularServices({ s }: { s: Stats }) {
  const max = Math.max(1, ...s.topServices.map((x) => x.count))
  return (
    <section aria-labelledby="popular-title" className="surface-flat p-4 sm:p-5 lg:col-span-4">
      <h3 id="popular-title" className="font-medium text-ink">
        {t('business.overview.popularTitle')}
      </h3>
      <p className="mb-3 text-sm text-ink-muted">{t('business.overview.popularLead', { n: s.days })}</p>
      {s.topServices.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('business.overview.popularEmpty')}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {s.topServices.map((x) => (
            <li key={x.name} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-ink">{x.name}</span>
                <span className="tabular shrink-0 text-ink-muted">{t('business.overview.bookedN', { n: x.count })}</span>
              </div>
              <div aria-hidden className="h-1.5 rounded-full bg-[rgb(70_52_34/0.08)]">
                <div className="h-full rounded-full bg-ink-soft/70" style={{ width: `${(x.count / max) * 100}%` }} />
              </div>
              <span className="tabular text-xs text-ink-muted">{money(x.revenueCents, s.currency)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function StaffPerformance({ s }: { s: Stats }) {
  return (
    <section aria-labelledby="staffperf-title" className="surface-flat p-4 sm:p-5 lg:col-span-5">
      <h3 id="staffperf-title" className="font-medium text-ink">
        {t('business.overview.staffTitle')}
      </h3>
      <p className="mb-3 text-sm text-ink-muted">{t('business.overview.staffLead', { n: s.days })}</p>
      {s.staff.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('business.overview.staffEmpty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabular w-full text-left text-sm">
            <thead>
              <tr className="text-ink-muted">
                <th scope="col" className="py-1 pr-3 font-medium">{t('business.overview.staffName')}</th>
                <th scope="col" className="py-1 pr-3 text-right font-medium">{t('business.overview.staffBooked')}</th>
                <th scope="col" className="py-1 pr-3 text-right font-medium">{t('business.overview.staffCompleted')}</th>
                <th scope="col" className="py-1 pr-3 text-right font-medium">{t('business.overview.staffNoShow')}</th>
                <th scope="col" className="py-1 text-right font-medium">{t('business.overview.staffRevenue')}</th>
              </tr>
            </thead>
            <tbody>
              {s.staff.map((x) => (
                <tr key={x.id} className="border-t border-[rgb(70_52_34/0.07)]">
                  <th scope="row" className="max-w-40 truncate py-1.5 pr-3 font-normal text-ink">{x.name}</th>
                  <td className="py-1.5 pr-3 text-right">{x.booked}</td>
                  <td className="py-1.5 pr-3 text-right">{x.completed}</td>
                  <td className="py-1.5 pr-3 text-right">{x.noShow}</td>
                  <td className="py-1.5 text-right">{money(x.revenueCents, s.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function Customers({ s }: { s: Stats }) {
  const { total, new: fresh } = s.customers
  const returning = Math.max(0, total - fresh)
  return (
    <section aria-labelledby="customers-title" className="surface-flat flex flex-col p-4 sm:p-5 lg:col-span-3">
      <h3 id="customers-title" className="font-medium text-ink">
        {t('business.overview.customersTitle')}
      </h3>
      <p className="mb-3 text-sm text-ink-muted">{t('business.overview.customersLead', { n: s.days })}</p>
      <span className="tabular font-display text-3xl text-ink">{total}</span>
      {total > 0 && (
        <div aria-hidden className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-[rgb(70_52_34/0.08)]">
          <div className="h-full bg-ink-soft/70" style={{ width: `${(returning / total) * 100}%` }} />
        </div>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-ink-muted">{t('business.overview.customersReturning')}</dt>
          <dd className="tabular text-lg text-ink">{returning}</dd>
          <dd className="text-xs text-ink-muted">{t('business.overview.customersReturningHint')}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">{t('business.overview.customersNew')}</dt>
          <dd className="tabular text-lg text-ink">{fresh}</dd>
          <dd className="text-xs text-ink-muted">{t('business.overview.customersNewHint')}</dd>
        </div>
      </dl>
    </section>
  )
}

function Trend({ s, zone }: { s: Stats; zone: string }) {
  const [metric, setMetric] = useState<'count' | 'revenue'>('count')
  const end = DateTime.now().setZone(zone).startOf('day')
  const start = end.minus({ days: s.days })
  const map = new Map(s.trend.map((p) => [p.day, metric === 'count' ? p.count : p.revenueCents]))
  const series: { day: string; count: number }[] = []
  for (let d = start; d <= end; d = d.plus({ days: 1 })) series.push({ day: d.toISODate()!, count: map.get(d.toISODate()!) ?? 0 })
  const max = Math.max(1, ...series.map((p) => p.count))
  const total = series.reduce((n, p) => n + p.count, 0)
  const busiest = series.reduce((a, p) => (p.count > a.count ? p : a), series[0])
  const fmt = (day: string) => DateTime.fromISO(day).toFormat('d LLL')
  const value = (n: number) => (metric === 'count' ? String(n) : money(n, s.currency))

  return (
    <figure className="surface-flat p-4 sm:p-5">
      <figcaption className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <span className="flex flex-col gap-0.5">
          <span className="font-medium text-ink">{metric === 'count' ? t('business.overview.trendTitle', { n: s.days }) : t('business.overview.trendRevenueTitle', { n: s.days })}</span>
          <span className="text-sm text-ink-muted">
            {total === 0
              ? t('business.overview.trendEmpty')
              : metric === 'count'
                ? t('business.overview.trendSummary', { total, day: fmt(busiest.day), count: busiest.count })
                : t('business.overview.trendRevenueSummary', { total: value(total), day: fmt(busiest.day), amount: value(busiest.count) })}
          </span>
        </span>
        <span role="group" aria-label={t('business.overview.trendMetric')} className="flex gap-2">
          {(['count', 'revenue'] as const).map((m) => (
            <button key={m} type="button" className="pebble text-sm" aria-pressed={metric === m} onClick={() => setMetric(m)}>
              {m === 'count' ? t('business.overview.metricCount') : t('business.overview.metricRevenue')}
            </button>
          ))}
        </span>
      </figcaption>
      {total > 0 && (
        <>
          <div aria-hidden className="relative flex h-36 items-end gap-px border-b border-[rgb(70_52_34/0.2)]">
            <span className="tabular absolute inset-x-0 top-0 border-t border-dashed border-[rgb(70_52_34/0.12)] pt-0.5 text-xs text-ink-muted">
              {t('business.overview.trendMax')} {value(max)}
            </span>
            {series.map((p) => (
              <div key={p.day} className="group relative flex h-full flex-1 items-end" title={`${fmt(p.day)}: ${value(p.count)}`}>
                <div className={cn('w-full rounded-t-[3px] bg-ink-soft/70', p.count === 0 && 'bg-transparent')} style={{ height: `${(p.count / max) * 100}%` }} />
              </div>
            ))}
          </div>
          <div aria-hidden className="tabular mt-1.5 flex justify-between text-xs text-ink-muted">
            <span>{fmt(series[0].day)}</span>
            <span>{fmt(series[series.length - 1].day)}</span>
          </div>
      <details className="mt-3 text-sm">
        <summary className="min-h-11 cursor-pointer py-2 text-ink-soft">{t('business.overview.trendTable')}</summary>
        <div className="max-h-64 overflow-y-auto">
          <table className="tabular w-full text-left text-sm">
            <thead>
              <tr className="text-ink-muted">
                <th scope="col" className="py-1 font-medium">
                  {t('business.overview.trendDay')}
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  {metric === 'count' ? t('business.overview.trendCount') : t('business.overview.trendRevenue')}
                </th>
              </tr>
            </thead>
            <tbody>
              {series.map((p) => (
                <tr key={p.day} className="border-t border-[rgb(70_52_34/0.07)]">
                  <td className="py-1">{DateTime.fromISO(p.day).toFormat('ccc d LLL yyyy')}</td>
                  <td className="py-1 text-right">{value(p.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
        </>
      )}
    </figure>
  )
}

function YourDay({ zone, onOpen }: { zone: string; onOpen: (id: string) => void }) {
  const today = DateTime.now().setZone(zone).toISODate()!
  const q = useAppointments({ from: dayStartIso(today, zone), to: dayStartIso(today, zone, 8), pageSize: 100 })
  if (q.isPending) return <Spinner />
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />
  const items = q.data.items
  const tomorrow = Date.parse(dayStartIso(today, zone, 1))
  const todays = items.filter((a) => Date.parse(a.startsAt) < tomorrow)
  const later = items.filter((a) => Date.parse(a.startsAt) >= tomorrow)
  return (
    <div className="flex flex-col gap-6">
      <Panel id="today" title={t('business.overview.todayList')}>
        {todays.length === 0 ? (
          <EmptyState title={t('business.overview.nothingToday')} body={t('business.overview.nothingTodayBody')} />
        ) : (
          <div className="flex flex-col gap-2">
            {todays.map((a) => (
              <AppointmentItem key={a.id} a={a} onOpen={onOpen} showDate={false} />
            ))}
          </div>
        )}
      </Panel>
      <Panel id="week" title={t('business.overview.nextWeek')}>
        {later.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('business.overview.noUpcoming')}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {later.map((a) => (
              <AppointmentItem key={a.id} a={a} onOpen={onOpen} />
            ))}
          </div>
        )}
      </Panel>
    </div>
  )
}

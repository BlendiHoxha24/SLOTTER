import type { AppointmentDto } from '@slotter/shared'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ButtonLink } from '../../components/ui/Button'
import { EmptyState, ErrorState, PageHeader, Skeleton, StatusBadge } from '../../components/ui/Feedback'
import { t } from '../../i18n'
import { get } from '../../lib/api'
import { cn } from '../../lib/cn'
import { dateTime, inZone, time } from '../../lib/format'

type Scope = 'upcoming' | 'past'

export default function MyAppointments() {
  const [params, setParams] = useSearchParams()
  const scope: Scope = params.get('scope') === 'past' ? 'past' : 'upcoming'
  const list = useQuery({ queryKey: ['appointments', 'mine', scope], queryFn: ({ signal }) => get<AppointmentDto[]>(`/me/appointments?scope=${scope}`, signal) })

  useEffect(() => {
    document.title = `${t('customer.list.title')} · SLOTTER`
  }, [])

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader title={t('customer.list.title')} />
      <div role="tablist" aria-label={t('customer.list.title')} className="flex gap-2">
        {(['upcoming', 'past'] as const).map((s) => (
          <button key={s} type="button" role="tab" aria-selected={scope === s} data-selected={scope === s} onClick={() => setParams(s === 'past' ? { scope: 'past' } : {}, { replace: true })} className="pebble">
            {t(`customer.list.${s}`)}
          </button>
        ))}
      </div>

      <section role="tabpanel" aria-busy={list.isFetching}>
        {list.isPending ? (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-24 rounded-[var(--radius-lg)]" />
            ))}
          </div>
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        ) : list.data.length === 0 ? (
          scope === 'upcoming' ? (
            <EmptyState title={t('customer.list.emptyUpcoming')} body={t('customer.list.emptyUpcomingBody')} action={<ButtonLink to="/discover" variant="primary">{t('customer.list.find')}</ButtonLink>} />
          ) : (
            <EmptyState title={t('customer.list.emptyPast')} />
          )
        ) : (
          <ul className="flex flex-col gap-3">
            {list.data.map((a) => (
              <AppointmentRow key={a.id} a={a} />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function AppointmentRow({ a }: { a: AppointmentDto }) {
  const zone = a.businessTimezone
  const start = inZone(a.startsAt, zone)
  const muted = a.status === 'CANCELLED' || a.status === 'REJECTED'
  return (
    <li className={cn('surface relative flex items-center gap-4 p-4 sm:p-5', muted && 'opacity-80')}>
      <div className="well flex w-16 shrink-0 flex-col items-center rounded-[var(--radius-md)] py-2 text-center">
        <span className="text-xs text-ink-muted">{start.toFormat('LLL')}</span>
        <span className="tabular font-display text-2xl leading-none text-ink">{start.day}</span>
        <span className="text-xs text-ink-muted">{start.toFormat('ccc')}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <Link to={`/me/appointments/${a.id}`} className="font-medium text-ink after:absolute after:inset-0 after:rounded-[var(--radius-lg)] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ember-600">
            {a.serviceName}
          </Link>
          <StatusBadge status={a.status} />
        </p>
        <p className="mt-0.5 text-sm text-ink-soft">
          {a.businessName} · {t('customer.list.with', { name: a.staffName })}
        </p>
        <p className="tabular mt-0.5 text-sm text-ink-muted">
          {time(a.startsAt, zone)}–{time(a.endsAt, zone)}
          {a.status === 'PENDING' && a.expiresAt && <> · {t('customer.list.pendingUntil', { time: dateTime(a.expiresAt, zone) })}</>}
        </p>
      </div>
      <ChevronRight className="size-5 shrink-0 text-ink-muted" aria-hidden />
    </li>
  )
}

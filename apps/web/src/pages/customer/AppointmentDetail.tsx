import type { AppointmentDto, AppointmentEventDto, AvailabilityDto } from '@slotter/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarPlus, Mail, Phone } from 'lucide-react'
import { DateTime } from 'luxon'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { DayStrip, SlotGrid } from '../../components/booking/SlotPicker'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { EmptyState, ErrorState, ErrorText, Notice, Skeleton, StatusBadge } from '../../components/ui/Feedback'
import { TextField } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { t } from '../../i18n'
import { ApiError, get, post, qs } from '../../lib/api'
import { dateTime, duration, longDate, money, span, time, todayIn, zoneLabel } from '../../lib/format'
import { usePublicBusiness } from '../public/queries'

type Detail = AppointmentDto & { events: AppointmentEventDto[] }

export default function AppointmentDetail() {
  const { id = '' } = useParams()
  const key = ['appointments', 'mine', 'detail', id]
  const q = useQuery({ queryKey: key, queryFn: ({ signal }) => get<Detail>(`/me/appointments/${id}`, signal) })

  useEffect(() => {
    if (q.data) document.title = `${q.data.serviceName} · SLOTTER`
  }, [q.data])

  if (q.isPending)
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-10 sm:px-6">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-64 rounded-[var(--radius-lg)]" />
      </div>
    )
  if (q.isError)
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        {q.error instanceof ApiError && q.error.status === 404 ? (
          <EmptyState title={t('customer.detail.notFound')} action={<ButtonLink to="/me">{t('customer.detail.back')}</ButtonLink>} />
        ) : (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        )}
      </div>
    )
  return <DetailView a={q.data} />
}

function DetailView({ a }: { a: Detail }) {
  const zone = a.businessTimezone
  const biz = usePublicBusiness(a.businessSlug)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const active = a.status === 'PENDING' || a.status === 'CONFIRMED'
  const future = new Date(a.startsAt) > new Date()
  const changeClosed = active && future && !a.canCancel

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 lg:py-12">
      <Link to="/me" className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        {t('customer.detail.back')}
      </Link>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl text-ink sm:text-5xl">{a.serviceName}</h1>
          <StatusBadge status={a.status} />
        </div>
        <p className="text-lg text-ink-soft">
          <Link to={`/b/${a.businessSlug}`} className="underline-offset-4 hover:underline">
            {a.businessName}
          </Link>{' '}
          · {a.staffName}
        </p>
      </header>

      {a.status === 'PENDING' && a.expiresAt && <Notice tone="info">{t('customer.list.pendingUntil', { time: dateTime(a.expiresAt, zone) })}</Notice>}

      <section className="surface flex flex-col gap-5 p-5 sm:p-6" aria-label="Details">
        <dl className="grid gap-4 sm:grid-cols-2">
          <Row label={t('customer.detail.when')}>
            <span className="text-ink">{longDate(a.startsAt, zone)}</span>
            <span className="tabular block text-ink">
              {time(a.startsAt, zone)}–{time(a.endsAt, zone)} ({duration(a.durationMin)})
            </span>
            <span className="block text-xs text-ink-muted">{t('customer.detail.timezone', { zone: zoneLabel(zone) })}</span>
          </Row>
          <Row label={t('customer.detail.price')}>
            <span className="tabular text-ink">{money(a.priceCents, a.currency)}</span>
            <span className="block text-xs text-ink-muted">{t('customer.detail.payNote')}</span>
          </Row>
          <Row label={t('customer.detail.staff')}>{a.staffName}</Row>
          {biz.data && (biz.data.addressLine || biz.data.city) && <Row label={t('customer.detail.where')}>{[biz.data.addressLine, biz.data.city].filter(Boolean).join(', ')}</Row>}
          {a.customerNote && <Row label={t('customer.detail.yourNote')}>{a.customerNote}</Row>}
          {a.cancelReason && <Row label={t('customer.detail.reason')}>{a.cancelReason}</Row>}
        </dl>

        {changeClosed && <Notice tone="warning">{t('customer.detail.tooLate', { notice: biz.data ? span(biz.data.cancellationNoticeMinutes) : '…' })}</Notice>}

        <div className="flex flex-wrap gap-3 border-t border-[rgb(70_52_34/0.08)] pt-5">
          {a.canReschedule && a.serviceId && (
            <Button variant="primary" onClick={() => setMoveOpen(true)}>
              {t('customer.detail.reschedule')}
            </Button>
          )}
          {a.canCancel && <Button onClick={() => setCancelOpen(true)}>{t('customer.detail.cancel')}</Button>}
          {a.status !== 'REJECTED' && a.status !== 'CANCELLED' && (
            <a href={`/api/v1/me/appointments/${a.id}/ics`} download className="inline-flex min-h-11 items-center gap-2 rounded-full px-5 font-medium text-ink-soft hover:bg-clay-200/60 hover:text-ink">
              <CalendarPlus className="size-4" aria-hidden />
              {t('customer.detail.ics')}
            </a>
          )}
        </div>
      </section>

      {biz.data && (biz.data.phone || biz.data.email) && (
        <section className="surface-flat flex flex-col gap-2 p-5" aria-labelledby="contact">
          <h2 id="contact" className="text-lg text-ink">
            {t('customer.detail.contactBusiness', { name: a.businessName })}
          </h2>
          <div className="flex flex-wrap gap-2">
            {biz.data.phone && (
              <a href={`tel:${biz.data.phone.replace(/\s+/g, '')}`} className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-ink-soft hover:bg-clay-200/60 hover:text-ink">
                <Phone className="size-4" aria-hidden />
                {biz.data.phone}
              </a>
            )}
            {biz.data.email && (
              <a href={`mailto:${biz.data.email}`} className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-ink-soft hover:bg-clay-200/60 hover:text-ink">
                <Mail className="size-4" aria-hidden />
                {biz.data.email}
              </a>
            )}
          </div>
        </section>
      )}

      <History a={a} />

      <CancelDialog a={a} open={cancelOpen} onClose={() => setCancelOpen(false)} />
      {moveOpen && <RescheduleDialog a={a} onClose={() => setMoveOpen(false)} />}
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-ink-soft">{children}</dd>
    </div>
  )
}

function eventLabel(e: AppointmentEventDto) {
  if (e.type === 'created') return t('customer.detail.events.created')
  if (e.type === 'rescheduled') return t('customer.detail.events.rescheduled')
  if (e.type === 'expired') return t('customer.detail.events.expired')
  if (e.type === 'note') return t('customer.detail.events.note')
  if (e.toStatus) return t('customer.detail.events.status', { status: t(`common.status.${e.toStatus}`) })
  return e.type
}

function History({ a }: { a: Detail }) {
  const zone = a.businessTimezone
  if (!a.events.length) return null
  return (
    <section aria-labelledby="history" className="flex flex-col gap-3">
      <h2 id="history" className="text-xl text-ink">
        {t('customer.detail.history')}
      </h2>
      <ol className="flex flex-col gap-0 border-l border-[rgb(70_52_34/0.15)] pl-5">
        {a.events.map((e) => (
          <li key={e.id} className="relative pb-4">
            <span aria-hidden className="absolute -left-[1.6rem] top-1.5 size-2.5 rounded-full bg-clay-400" />
            <p className="text-ink">
              {eventLabel(e)}
              {e.actorName && <span className="text-ink-muted"> · {e.actorName}</span>}
            </p>
            {e.type === 'rescheduled' && e.fromStartsAt && e.toStartsAt && (
              <p className="tabular text-sm text-ink-soft">
                {dateTime(e.fromStartsAt, zone)} → {dateTime(e.toStartsAt, zone)}
              </p>
            )}
            {e.note && <p className="text-sm text-ink-soft">{e.note}</p>}
            <p className="tabular text-xs text-ink-muted">{dateTime(e.createdAt, zone)}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

function useRefreshAppointment(id: string) {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: ['appointments'] })
    void qc.invalidateQueries({ queryKey: ['availability'] })
    void qc.invalidateQueries({ queryKey: ['me'] })
    void qc.invalidateQueries({ queryKey: ['appointments', 'mine', 'detail', id] })
  }
}

function CancelDialog({ a, open, onClose }: { a: Detail; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const refresh = useRefreshAppointment(a.id)
  const [reason, setReason] = useState('')
  const cancel = useMutation({
    mutationFn: () => post<AppointmentDto>(`/me/appointments/${a.id}/cancel`, { reason: reason.trim(), expectedVersion: a.version }),
    onSuccess: () => {
      toast.show(t('customer.detail.cancelled'))
      refresh()
      onClose()
    },
    onError: (e) => {
      // Any conflict (stale version, status changed, too late) means our copy is out of date.
      if (e instanceof ApiError && e.status === 409) refresh()
    },
  })
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('customer.detail.cancelTitle')}
      description={t('customer.detail.cancelBody')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('customer.detail.keep')}
          </Button>
          <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>
            {t('customer.detail.cancelConfirm')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {cancel.isError && <Notice tone="error">{cancel.error instanceof ApiError && cancel.error.code === 'VERSION_CONFLICT' ? t('customer.detail.stale') : <ErrorText error={cancel.error} />}</Notice>}
        <TextField label={t('customer.detail.cancelReason')} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} optional />
      </div>
    </Dialog>
  )
}

function RescheduleDialog({ a, onClose }: { a: Detail; onClose: () => void }) {
  const toast = useToast()
  const refresh = useRefreshAppointment(a.id)
  const zone = a.businessTimezone
  const biz = usePublicBusiness(a.businessSlug)
  const [date, setDate] = useState(() => {
    const d = DateTime.fromISO(a.startsAt, { zone }).toISODate()!
    return d < todayIn(zone) ? todayIn(zone) : d
  })
  const [pick, setPick] = useState<string | null>(null)
  // Times for this booking specifically: same staff, its own duration/prep/buffer, its own slot
  // not counted as busy. 409 (no longer active, too late, business or service unavailable) means
  // the appointment cannot be moved any more.
  const slots = useQuery({
    queryKey: ['me', 'appointments', a.id, 'slots', date],
    queryFn: ({ signal }) => get<AvailabilityDto>(`/me/appointments/${a.id}/slots${qs({ date })}`, signal),
    staleTime: 15_000,
  })
  const blocked = slots.error instanceof ApiError && slots.error.status === 409 ? slots.error : null
  const move = useMutation({
    mutationFn: () => post<AppointmentDto>(`/me/appointments/${a.id}/reschedule`, { startsAt: pick!, staffId: a.staffId, expectedVersion: a.version }),
    onSuccess: () => {
      toast.show(t('customer.detail.rescheduled'))
      refresh()
      onClose()
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'SLOT_UNAVAILABLE') {
        setPick(null)
        void slots.refetch()
      }
      if (e instanceof ApiError && e.status === 409) refresh()
    },
  })
  const visible = slots.data?.slots.filter((s) => s.startsAt !== a.startsAt)
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t('customer.detail.rescheduleTitle')}
      description={t('customer.detail.rescheduleBody')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.actions.cancel')}
          </Button>
          <Button variant="primary" disabled={!pick || Boolean(blocked)} loading={move.isPending} onClick={() => move.mutate()}>
            {pick ? t('customer.detail.rescheduleConfirm', { time: `${dateTime(pick, zone)}` }) : t('customer.detail.reschedule')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {move.isError && (
          <Notice tone={move.error instanceof ApiError && move.error.code === 'SLOT_UNAVAILABLE' ? 'warning' : 'error'}>
            {move.error instanceof ApiError && move.error.code === 'VERSION_CONFLICT' ? t('customer.detail.stale') : <ErrorText error={move.error} />}
          </Notice>
        )}
        <DayStrip
          zone={zone}
          value={date}
          maxDays={biz.data?.maxAdvanceDays ?? 60}
          onChange={(d) => {
            setDate(d)
            setPick(null)
          }}
        />
        {blocked ? (
          <Notice tone="warning">
            <p>{blocked.message}</p>
            <Button
              size="sm"
              className="mt-2"
              onClick={() => {
                refresh()
                onClose()
              }}
            >
              {t('customer.detail.closeAndReload')}
            </Button>
          </Notice>
        ) : (
          <SlotGrid zone={zone} slots={visible} value={pick} onChange={setPick} loading={slots.isPending} error={slots.error} onRetry={() => slots.refetch()} />
        )}
        <p className="text-xs text-ink-muted">{t('customer.detail.timezone', { zone: zoneLabel(zone) })}</p>
      </div>
    </Dialog>
  )
}

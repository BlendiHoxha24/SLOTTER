import type { AppointmentDto, PublicBusinessDto } from '@slotter/shared'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarPlus, CheckCircle2, Clock, Hourglass } from 'lucide-react'
import { DateTime } from 'luxon'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { DayStrip, SlotGrid } from '../../components/booking/SlotPicker'
import { Button, ButtonLink } from '../../components/ui/Button'
import { EmptyState, ErrorState, ErrorText, Notice, Skeleton } from '../../components/ui/Feedback'
import { TextArea, TextField } from '../../components/ui/Field'
import { t } from '../../i18n'
import { ApiError, post } from '../../lib/api'
import { useMe } from '../../lib/auth'
import { cn } from '../../lib/cn'
import { duration, longDate, money, time, todayIn, zoneLabel } from '../../lib/format'
import { useAvailability, usePublicBusiness } from './queries'

/**
 * Booking flow. Every choice lives in the URL (service, staff, date, time) so a customer who has
 * to sign in comes back to exactly the same choice. The page never decides availability; it only
 * shows what /availability returns, and the server re-checks everything when booking.
 */
export default function Book() {
  const { slug = '' } = useParams()
  const biz = usePublicBusiness(slug)

  if (biz.isPending)
    return (
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-10 sm:px-6">
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-64 rounded-[var(--radius-lg)]" />
      </div>
    )
  if (biz.isError) {
    const missing = biz.error instanceof ApiError && biz.error.status === 404
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        {missing ? <EmptyState title={t('site.business.notFound')} body={t('site.business.notFoundBody')} action={<ButtonLink to="/discover">{t('site.notFound.discover')}</ButtonLink>} /> : <ErrorState error={biz.error} onRetry={() => biz.refetch()} />}
      </div>
    )
  }
  return <BookFlow b={biz.data} />
}

function BookFlow({ b }: { b: PublicBusinessDto }) {
  const me = useMe()
  const qc = useQueryClient()
  const loc = useLocation()
  const [params, setParams] = useSearchParams()
  const zone = b.timezone

  const service = b.services.find((s) => s.id === params.get('service')) ?? null
  const staffOptions = useMemo(() => (service ? b.staff.filter((s) => service.staffIds.includes(s.id)) : []), [b.staff, service])
  const anyAllowed = b.allowAnyStaff && staffOptions.length > 1
  const staffParam = params.get('staff')
  const staffId: string | null = staffOptions.length === 1 ? staffOptions[0].id : staffParam === 'any' && anyAllowed ? 'any' : staffOptions.some((s) => s.id === staffParam) ? staffParam : null
  const date = params.get('date') ?? firstOpenDay(b)
  const startsAt = params.get('time')

  const availability = useAvailability(b.slug, service?.id ?? null, staffId ?? 'any', staffId ? date : null)
  const slot = availability.data?.slots.find((s) => s.startsAt === startsAt) ?? null

  const [taken, setTaken] = useState(false)
  const [note, setNote] = useState('')
  const [phone, setPhone] = useState('')
  useEffect(() => {
    if (me.data?.phone) setPhone((p) => p || me.data!.phone!)
  }, [me.data])

  useEffect(() => {
    document.title = `${t('site.book.title', { name: b.name })} · SLOTTER`
  }, [b.name])

  const set = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v)
      else p.delete(k)
    }
    setParams(p, { replace: true })
  }

  const book = useMutation({
    mutationFn: () => post<AppointmentDto>('/bookings', { businessSlug: b.slug, serviceId: service!.id, staffId: staffId!, startsAt: startsAt!, customerNote: note.trim(), phone: phone.trim() || undefined }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['appointments'] })
      void qc.invalidateQueries({ queryKey: ['availability', b.slug] })
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'SLOT_UNAVAILABLE') {
        setTaken(true)
        set({ time: null })
        void availability.refetch()
      }
    },
  })

  const timeRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (taken) timeRef.current?.focus()
  }, [taken])

  if (book.data) return <Done b={b} appt={book.data} />

  const closedWeekdays = [1, 2, 3, 4, 5, 6, 7].filter((d) => !b.openingHours.some((h) => h.weekday === d))
  const staffName = staffId && staffId !== 'any' ? b.staff.find((s) => s.id === staffId)?.displayName : null
  const nextUrl = `${loc.pathname}${loc.search}`

  if (!b.services.length)
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <EmptyState title={t('site.book.unavailable')} action={<ButtonLink to={`/b/${b.slug}`}>{b.name}</ButtonLink>} />
      </div>
    )

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 lg:py-12">
      <div>
        <Link to={`/b/${b.slug}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full text-sm text-ink-soft hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden />
          {b.name}
        </Link>
        <h1 className="mt-1 text-3xl text-ink sm:text-5xl">{t('site.book.title', { name: b.name })}</h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
        <div className="flex flex-col gap-5">
          {/* 1. Service */}
          <Step n={1} title={t('site.book.chooseService')} done={service ? `${service.name} · ${duration(service.durationMin)}` : null} onChange={() => set({ service: null, staff: null, time: null })}>
            <div className="flex flex-col gap-2">
              {b.services.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setTaken(false)
                    set({ service: s.id, staff: null, time: null })
                  }}
                  className="surface-flat flex min-h-11 items-center justify-between gap-4 px-4 py-3 text-left hover:bg-clay-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-600"
                >
                  <span>
                    <span className="block font-medium text-ink">{s.name}</span>
                    <span className="flex items-center gap-1 text-sm text-ink-muted">
                      <Clock className="size-3.5" aria-hidden />
                      {duration(s.durationMin)}
                    </span>
                  </span>
                  <span className="tabular text-ink">{money(s.priceCents, b.currency)}</span>
                </button>
              ))}
            </div>
          </Step>

          {/* 2. Staff */}
          {service && staffOptions.length > 1 && (
            <Step n={2} title={t('site.book.chooseStaff')} done={staffId ? (staffId === 'any' ? t('site.book.anyStaff') : staffName ?? '') : null} onChange={() => set({ staff: null, time: null })}>
              <div className="grid gap-2 sm:grid-cols-2">
                {anyAllowed && (
                  <ChoiceCard onClick={() => set({ staff: 'any', time: null })} title={t('site.book.anyStaff')} body={t('site.book.anyStaffHint')} />
                )}
                {staffOptions.map((s) => (
                  <ChoiceCard key={s.id} onClick={() => set({ staff: s.id, time: null })} title={s.displayName} body={s.title} />
                ))}
              </div>
            </Step>
          )}

          {/* 3. Day and time */}
          {service && staffId && (
            <section className="surface flex flex-col gap-5 p-5 sm:p-6" aria-labelledby="step-time">
              <h2 id="step-time" ref={timeRef} tabIndex={-1} className="flex items-center gap-3 text-xl text-ink outline-none">
                <StepNumber n={staffOptions.length > 1 ? 3 : 2} />
                {t('site.book.chooseDate')}
              </h2>
              <DayStrip zone={zone} value={date} maxDays={b.maxAdvanceDays} closedWeekdays={closedWeekdays} onChange={(d) => set({ date: d, time: null })} />
              <div className="flex flex-col gap-3">
                <h3 className="font-sans text-base font-medium text-ink-soft">{t('site.book.chooseTime', { date: longDate(DateTime.fromISO(date, { zone }).toISO()!, zone) })}</h3>
                {taken && (
                  <Notice tone="warning" title={t('site.book.takenTitle')}>
                    {t('site.book.takenBody')}
                  </Notice>
                )}
                <SlotGrid
                  zone={zone}
                  slots={availability.data?.slots}
                  value={startsAt}
                  onChange={(s) => {
                    setTaken(false)
                    book.reset()
                    set({ time: s })
                  }}
                  loading={availability.isPending}
                  error={availability.error}
                  onRetry={() => availability.refetch()}
                />
                <p className="text-xs text-ink-muted">{t('site.business.timezone', { zone: zoneLabel(zone) })}</p>
              </div>
            </section>
          )}
        </div>

        {/* Summary + confirm */}
        <aside className="surface flex flex-col gap-4 p-5 sm:p-6 lg:sticky lg:top-24" aria-labelledby="summary">
          <h2 id="summary" className="text-xl text-ink">
            {t('site.book.summary')}
          </h2>
          {service ? (
            <dl className="flex flex-col gap-2 text-sm">
              <SummaryRow label={t('site.book.stepService')} value={`${service.name} · ${money(service.priceCents, b.currency)}`} />
              {staffId && <SummaryRow label={t('site.book.stepStaff')} value={staffId === 'any' ? t('site.book.assigned') : staffName ?? ''} />}
              {slot && <SummaryRow label={t('site.book.stepTime')} value={`${longDate(slot.startsAt, zone)}, ${time(slot.startsAt, zone)}–${time(slot.endsAt, zone)}`} />}
            </dl>
          ) : (
            <p className="text-sm text-ink-muted">{t('site.book.chooseService')}</p>
          )}

          {slot &&
            (me.data ? (
              <form
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault()
                  book.mutate()
                }}
              >
                <TextArea label={t('site.book.note')} placeholder={t('site.book.notePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} optional rows={2} />
                <TextField label={t('site.book.phone')} hint={t('site.book.phoneHint')} type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={32} optional />
                {b.confirmationMode === 'MANUAL' && <p className="text-sm text-ink-soft">{t('site.book.manualNote')}</p>}
                {book.isError && !(book.error instanceof ApiError && book.error.code === 'SLOT_UNAVAILABLE') && <Notice tone="error"><ErrorText error={book.error} /></Notice>}
                <Button type="submit" variant="primary" size="lg" loading={book.isPending}>
                  {b.confirmationMode === 'MANUAL' ? t('site.book.request') : t('site.book.confirm')}
                </Button>
              </form>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-ink-soft">{t('site.book.signInLead')}</p>
                <ButtonLink to={`/login?next=${encodeURIComponent(nextUrl)}`} variant="primary" size="lg">
                  {t('site.book.signInToBook')}
                </ButtonLink>
                <ButtonLink to={`/register?next=${encodeURIComponent(nextUrl)}`} size="lg">
                  {t('common.nav.signUp')}
                </ButtonLink>
              </div>
            ))}
        </aside>
      </div>
    </div>
  )
}

/** Today, or the next weekday the business is normally open (within a week), in its timezone. */
function firstOpenDay(b: PublicBusinessDto) {
  const today = DateTime.fromISO(todayIn(b.timezone), { zone: b.timezone })
  for (let i = 0; i < 7; i++) {
    const d = today.plus({ days: i })
    if (b.openingHours.some((h) => h.weekday === d.weekday)) return d.toISODate()!
  }
  return today.toISODate()!
}

function StepNumber({ n }: { n: number }) {
  return (
    <span aria-hidden className="well tabular grid size-8 shrink-0 place-items-center rounded-full font-sans text-sm text-ink-soft">
      {n}
    </span>
  )
}

function Step({ n, title, done, onChange, children }: { n: number; title: string; done: string | null; onChange: () => void; children: ReactNode }) {
  return (
    <section className={cn(done ? 'surface-flat' : 'surface', 'flex flex-col gap-4 p-5 sm:p-6')} aria-label={title}>
      <div className="flex items-center gap-3">
        <StepNumber n={n} />
        {done ? (
          <>
            <p className="min-w-0 flex-1 truncate font-medium text-ink">{done}</p>
            <Button variant="ghost" size="sm" onClick={onChange}>
              {t('site.book.change')}
            </Button>
          </>
        ) : (
          <h2 className="text-xl text-ink">{title}</h2>
        )}
      </div>
      {!done && children}
    </section>
  )
}

function ChoiceCard({ title, body, onClick }: { title: string; body?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="surface-flat flex min-h-11 flex-col items-start gap-0.5 px-4 py-3 text-left hover:bg-clay-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-600">
      <span className="font-medium text-ink">{title}</span>
      {body && <span className="text-sm text-ink-muted">{body}</span>}
    </button>
  )
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  )
}

function Done({ b, appt }: { b: PublicBusinessDto; appt: AppointmentDto }) {
  const pending = appt.status === 'PENDING'
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => headingRef.current?.focus(), [])
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <section className="surface flex flex-col items-start gap-5 p-6 motion-safe:animate-rise sm:p-10">
        <span className="well grid size-14 place-items-center rounded-full">
          {pending ? <Hourglass className="size-7 text-pending" aria-hidden /> : <CheckCircle2 className="size-7 text-confirmed" aria-hidden />}
        </span>
        <h1 ref={headingRef} tabIndex={-1} className="text-4xl text-ink outline-none">
          {pending ? t('site.book.donePending') : t('site.book.doneConfirmed')}
        </h1>
        <p className="text-lg text-ink-soft">
          {appt.serviceName} · {t('site.book.with', { name: appt.staffName })}
          <br />
          <span className="text-ink">
            {longDate(appt.startsAt, appt.businessTimezone)}, {time(appt.startsAt, appt.businessTimezone)}–{time(appt.endsAt, appt.businessTimezone)}
          </span>
        </p>
        <p className="text-ink-soft">{pending ? t('site.book.donePendingBody', { name: b.name }) : t('site.book.doneBody')}</p>
        <div className="flex flex-wrap gap-3">
          <ButtonLink to={`/me/appointments/${appt.id}`} variant="primary">
            {t('site.book.viewAppointment')}
          </ButtonLink>
          <a href={`/api/v1/me/appointments/${appt.id}/ics`} className="inline-flex min-h-11 items-center gap-2 rounded-full px-5 font-medium text-ink-soft hover:bg-clay-200/60 hover:text-ink" download>
            <CalendarPlus className="size-4" aria-hidden />
            {t('site.book.addToCalendar')}
          </a>
        </div>
      </section>
    </div>
  )
}

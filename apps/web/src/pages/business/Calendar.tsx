import type { AppointmentDto, AppointmentStatus } from '@slotter/shared'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DateTime } from 'luxon'
import { useId, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { Button, IconButton } from '../../components/ui/Button'
import { ErrorState, PageHeader, Spinner } from '../../components/ui/Feedback'
import { t } from '../../i18n'
import { useMembership } from '../../lib/auth'
import { cn } from '../../lib/cn'
import { useCalendar, type CalendarData } from './api'
import { AppointmentDrawer } from './AppointmentDrawer'
import { useApptParam } from './useApptParam'
import { AppointmentItem } from './AppointmentItem'
import { useBizZone } from './util'

type View = 'day' | 'week' | 'month'
const HOUR_PX = 56

const STATUS_BLOCK: Record<AppointmentStatus, string> = {
  PENDING: 'bg-pending-tint text-pending border-pending',
  CONFIRMED: 'bg-confirmed-tint text-confirmed border-confirmed',
  REJECTED: 'bg-rejected-tint text-rejected border-rejected border-dashed',
  CANCELLED: 'bg-cancelled-tint text-cancelled border-cancelled border-dashed',
  COMPLETED: 'bg-completed-tint text-completed border-completed',
  NO_SHOW: 'bg-noshow-tint text-noshow border-noshow border-dashed',
}

export default function Calendar() {
  const { zone, ready } = useBizZone()
  const membership = useMembership()
  const [params, setParams] = useSearchParams()
  const appt = useApptParam()
  const staffSelectId = useId()

  const view = (['day', 'week', 'month'].includes(params.get('view') ?? '') ? params.get('view') : 'week') as View
  const today = DateTime.now().setZone(zone).toISODate()!
  const dateParam = params.get('date')
  const date = dateParam && DateTime.fromISO(dateParam).isValid ? dateParam : today
  const staffId = params.get('staff') ?? undefined
  const canFilter = Boolean(membership?.canManageAllAppointments)

  const anchor = DateTime.fromISO(date, { zone })
  const [start, end] =
    view === 'day'
      ? [anchor, anchor]
      : view === 'week'
        ? [anchor.startOf('week'), anchor.endOf('week').startOf('day')]
        : [anchor.startOf('month').startOf('week'), anchor.endOf('month').endOf('week').startOf('day')]
  const days: string[] = []
  for (let d = start; d <= end; d = d.plus({ days: 1 })) days.push(d.toISODate()!)

  const cal = useCalendar(days[0], days[days.length - 1], canFilter ? staffId : undefined)

  const set = (next: Record<string, string | null>) =>
    setParams((p) => {
      for (const [k, v] of Object.entries(next)) {
        if (v === null) p.delete(k)
        else p.set(k, v)
      }
      return p
    })
  const step = (dir: 1 | -1) => set({ date: anchor.plus(view === 'day' ? { days: dir } : view === 'week' ? { weeks: dir } : { months: dir }).toISODate()! })

  const title =
    view === 'day'
      ? anchor.toFormat('cccc d LLLL yyyy')
      : view === 'week'
        ? `${start.toFormat(start.month === end.month ? 'd' : 'd LLL')}–${end.toFormat('d LLL yyyy')}`
        : anchor.toFormat('LLLL yyyy')

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('business.calendar.title')} lead={t('business.calendar.lead')} />

      <div className="surface flex flex-col gap-3 p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <IconButton label={t('business.calendar.previous')} onClick={() => step(-1)}>
            <ChevronLeft className="size-5" aria-hidden />
          </IconButton>
          <Button size="sm" onClick={() => set({ date: today })} disabled={date === today && view === 'day'}>
            {t('business.calendar.today')}
          </Button>
          <IconButton label={t('business.calendar.next')} onClick={() => step(1)}>
            <ChevronRight className="size-5" aria-hidden />
          </IconButton>
          <h2 className="tabular ml-1 text-xl text-ink" aria-live="polite">
            {title}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t('business.calendar.viewLabel')} className="flex gap-1.5">
            {(['day', 'week', 'month'] as View[]).map((v) => (
              <button key={v} type="button" className="pebble px-4 text-sm" aria-pressed={view === v} onClick={() => set({ view: v })}>
                {t(`business.calendar.views.${v}`)}
              </button>
            ))}
          </div>
          {canFilter && cal.data && (
            <div className="flex items-center gap-2">
              <label htmlFor={staffSelectId} className="sr-only">
                {t('business.calendar.staffFilter')}
              </label>
              <select id={staffSelectId} className="field-input w-auto min-w-40" value={staffId ?? ''} onChange={(e) => set({ staff: e.target.value || null })}>
                <option value="">{t('business.calendar.allStaff')}</option>
                {cal.data.staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName}
                    {s.isActive ? '' : ` (${t('business.common.inactive')})`}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      <Legend />

      {!ready || cal.isPending ? (
        <Spinner />
      ) : cal.isError ? (
        <ErrorState error={cal.error} onRetry={() => void cal.refetch()} />
      ) : view === 'month' ? (
        <MonthGrid data={cal.data} days={days} month={anchor.month} today={today} zone={zone} onDay={(d) => set({ view: 'day', date: d })} onOpen={appt.open} />
      ) : (
        <div className={cn('transition-opacity', cal.isPlaceholderData && 'opacity-60')}>
          <div className="hidden md:block">
            <TimeGrid data={cal.data} days={days} view={view} zone={zone} today={today} onOpen={appt.open} onDay={(d) => set({ view: 'day', date: d })} />
          </div>
          <div className="md:hidden">
            <Agenda data={cal.data} days={days} zone={zone} onOpen={appt.open} />
          </div>
        </div>
      )}
      <AppointmentDrawer id={appt.id} onClose={appt.close} />
    </div>
  )
}

function Legend() {
  const statuses: AppointmentStatus[] = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW']
  return (
    <ul aria-label={t('business.calendar.legend')} className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="h-3.5 w-5 rounded-[3px] bg-clay-50 shadow-[inset_0_0_0_1px_rgb(70_52_34/0.15)]" />
        {t('business.calendar.available')}
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="h-3.5 w-5 rounded-[3px] bg-clay-300/70" />
        {t('business.calendar.unavailable')}
      </li>
      {statuses.map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <span aria-hidden className={cn('h-3.5 w-5 rounded-[3px] border-l-[3px] shadow-[inset_0_0_0_1px_rgb(70_52_34/0.12)]', STATUS_BLOCK[s])} />
          {t(`common.status.${s}`)}
        </li>
      ))}
    </ul>
  )
}

/** Minutes since local midnight of `day`, clamped to the day (0..1440). */
function minuteOf(iso: string, day: string, zone: string): number {
  const dt = DateTime.fromISO(iso, { zone })
  const d = dt.toISODate()!
  if (d < day) return 0
  if (d > day) return 1440
  return dt.hour * 60 + dt.minute
}

interface Placed {
  a: AppointmentDto
  top: number
  bottom: number
  lane: number
  lanes: number
}

/** Side-by-side lanes for overlapping appointments. */
function placeInLanes(items: { a: AppointmentDto; top: number; bottom: number }[]): Placed[] {
  const sorted = [...items].sort((x, y) => x.top - y.top || y.bottom - x.bottom)
  const out: Placed[] = []
  let cluster: Placed[] = []
  let clusterEnd = -1
  const flush = () => {
    const lanes = Math.max(1, ...cluster.map((p) => p.lane + 1))
    for (const p of cluster) p.lanes = lanes
    out.push(...cluster)
    cluster = []
  }
  for (const it of sorted) {
    if (it.top >= clusterEnd && cluster.length) flush()
    const used = new Set(cluster.filter((p) => p.bottom > it.top).map((p) => p.lane))
    let lane = 0
    while (used.has(lane)) lane++
    cluster.push({ ...it, lane, lanes: 1 })
    clusterEnd = Math.max(clusterEnd, it.bottom)
  }
  if (cluster.length) flush()
  return out
}

function TimeGrid({ data, days, view, zone, today, onOpen, onDay }: { data: CalendarData; days: string[]; view: View; zone: string; today: string; onOpen: (id: string) => void; onDay: (d: string) => void }) {
  // Columns: one per day (week) or one per staff member (day).
  const columns = useMemo(
    () =>
      view === 'week'
        ? days.map((d) => ({ key: d, day: d, staffId: null as string | null, label: DateTime.fromISO(d).toFormat('ccc d') }))
        : (data.staff.length ? data.staff : [{ id: '', displayName: t('business.calendar.noStaff'), isActive: true }]).map((s) => ({ key: s.id, day: days[0], staffId: s.id as string | null, label: s.displayName })),
    [view, days, data.staff],
  )

  // Hour range: 07–22 by default, widened to fit working time and appointments on these days.
  const [startHour, endHour] = useMemo(() => {
    let lo = 7 * 60
    let hi = 22 * 60
    const consider = (s: string, e: string) => {
      for (const d of days) {
        const a = minuteOf(s, d, zone)
        const b = minuteOf(e, d, zone)
        if (b <= a) continue
        lo = Math.min(lo, a)
        hi = Math.max(hi, b)
      }
    }
    for (const w of data.windows) consider(w.start, w.end)
    for (const a of data.appointments) consider(a.startsAt, a.endsAt)
    return [Math.floor(lo / 60), Math.ceil(hi / 60)]
  }, [data, days, zone])

  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i)
  const height = hours.length * HOUR_PX
  const y = (min: number) => ((min - startHour * 60) / 60) * HOUR_PX

  return (
    <div className="surface overflow-hidden p-0">
      <div className="max-h-[75dvh] overflow-auto">
        <div className="grid" style={{ gridTemplateColumns: `3.5rem repeat(${columns.length}, minmax(${view === 'week' ? '7.5rem' : '10rem'}, 1fr))` }}>
          {/* Header row */}
          <div className="sticky left-0 top-0 z-20 border-b border-[rgb(70_52_34/0.1)] bg-clay-100" />
          {columns.map((c) => (
            <div key={c.key} className="sticky top-0 z-10 border-b border-l border-[rgb(70_52_34/0.1)] bg-clay-100 px-2 py-2 text-center text-sm">
              {view === 'week' ? (
                <button type="button" onClick={() => onDay(c.day)} className={cn('tabular min-h-9 rounded-full px-3 font-medium hover:bg-clay-200/70', c.day === today ? 'text-ember-700 underline underline-offset-4' : 'text-ink')}>
                  {c.label}
                  <span className="sr-only">, {t('business.calendar.openDayHint')}</span>
                </button>
              ) : (
                <span className="font-medium text-ink">{c.label}</span>
              )}
            </div>
          ))}

          {/* Hour gutter */}
          <div className="sticky left-0 z-10 bg-clay-100" style={{ height }}>
            {hours.map((h) => (
              <div key={h} className="tabular relative border-t border-[rgb(70_52_34/0.06)] pr-2 text-right text-xs text-ink-muted" style={{ height: HOUR_PX }}>
                <span className="relative top-0.5">{String(h % 24).padStart(2, '0')}:00</span>
              </div>
            ))}
          </div>

          {columns.map((c) => {
            const windows = data.windows
              .filter((w) => (c.staffId === null || w.staffId === c.staffId))
              .map((w) => ({ top: minuteOf(w.start, c.day, zone), bottom: minuteOf(w.end, c.day, zone) }))
              .filter((w) => w.bottom > w.top)
            const appts = placeInLanes(
              data.appointments
                .filter((a) => c.staffId === null || a.staffId === c.staffId)
                .map((a) => ({ a, top: minuteOf(a.startsAt, c.day, zone), bottom: minuteOf(a.endsAt, c.day, zone) }))
                .filter((p) => p.bottom > p.top),
            )
            return (
              <div key={c.key} className="relative border-l border-[rgb(70_52_34/0.1)] bg-clay-300/50" style={{ height }}>
                {windows.map((w, i) => (
                  <div key={i} aria-hidden className="absolute inset-x-0 bg-clay-50" style={{ top: y(w.top), height: y(w.bottom) - y(w.top) }} />
                ))}
                {hours.map((h) => (
                  <div key={h} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-[rgb(70_52_34/0.08)]" style={{ top: y(h * 60) }} />
                ))}
                {appts.map((p) => {
                  const height = Math.max(22, y(p.bottom) - y(p.top) - 2)
                  // One text line tall: show the customer next to the time instead of on a hidden line.
                  const oneLine = height < 34
                  return (
                  <button
                    key={p.a.id}
                    type="button"
                    onClick={() => onOpen(p.a.id)}
                    title={`${p.a.customerName} · ${p.a.serviceName} · ${t(`common.status.${p.a.status}`)}`}
                    // Column wrap: lines that do not fit the block's height move to a hidden second
                    // column, so a short appointment shows whole lines instead of a half-cut one.
                    className={cn('absolute flex flex-col flex-wrap content-start gap-x-4 overflow-hidden rounded-[8px] border-l-[3px] px-1.5 py-1 text-left text-xs leading-tight shadow-[var(--shadow-raised-sm)] hover:z-10 focus-visible:z-10 [&>span]:w-full', STATUS_BLOCK[p.a.status])}
                    style={{ top: y(p.top) + 1, height, left: `calc(${(p.lane / p.lanes) * 100}% + 2px)`, width: `calc(${100 / p.lanes}% - 4px)` }}
                  >
                    <span className={cn('tabular block font-semibold', oneLine && 'truncate')}>
                      {DateTime.fromISO(p.a.startsAt, { zone }).toFormat('HH:mm')}
                      <span className="sr-only">–{DateTime.fromISO(p.a.endsAt, { zone }).toFormat('HH:mm')},</span>
                      {oneLine && <span className="font-normal text-ink"> {p.a.customerName}</span>}
                    </span>
                    {!oneLine && <span className="block truncate text-ink">{p.a.customerName}</span>}
                    <span className="block truncate text-ink-soft">{p.a.serviceName}</span>
                    {view === 'week' && data.staff.length > 1 ? <span className="block truncate text-ink-muted">{p.a.staffName}</span> : <span className="sr-only">{p.a.staffName}</span>}
                    <span className="block truncate font-medium">{t(`common.status.${p.a.status}`)}</span>
                  </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function workingSummary(data: CalendarData, day: string, zone: string): string | null {
  const ws = data.windows
    .map((w) => ({ top: minuteOf(w.start, day, zone), bottom: minuteOf(w.end, day, zone) }))
    .filter((w) => w.bottom > w.top)
  if (!ws.length) return null
  const lo = Math.min(...ws.map((w) => w.top))
  const hi = Math.max(...ws.map((w) => w.bottom))
  const f = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  return `${f(lo)}–${f(hi)}`
}

/** Mobile day/week view: a list per day. */
function Agenda({ data, days, zone, onOpen }: { data: CalendarData; days: string[]; zone: string; onOpen: (id: string) => void }) {
  return (
    <div className="flex flex-col gap-5">
      {days.map((d) => {
        const items = data.appointments.filter((a) => DateTime.fromISO(a.startsAt, { zone }).toISODate() === d)
        const hours = workingSummary(data, d, zone)
        return (
          <section key={d} aria-label={DateTime.fromISO(d).toFormat('cccc d LLLL')} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-lg text-ink">{DateTime.fromISO(d).toFormat('cccc d LLL')}</h3>
              <span className="tabular text-xs text-ink-muted">{hours ? t('business.calendar.workingHours', { hours }) : t('business.calendar.notWorking')}</span>
            </div>
            {items.length === 0 ? (
              <p className="surface-flat px-4 py-3 text-sm text-ink-muted">{t('business.calendar.noAppointmentsDay')}</p>
            ) : (
              items.map((a) => <AppointmentItem key={a.id} a={a} onOpen={onOpen} showDate={false} />)
            )}
          </section>
        )
      })}
    </div>
  )
}

function MonthGrid({ data, days, month, today, zone, onDay, onOpen }: { data: CalendarData; days: string[]; month: number; today: string; zone: string; onDay: (d: string) => void; onOpen: (id: string) => void }) {
  const byDay = useMemo(() => {
    const m = new Map<string, AppointmentDto[]>()
    for (const a of data.appointments) {
      const d = DateTime.fromISO(a.startsAt, { zone }).toISODate()!
      m.set(d, [...(m.get(d) ?? []), a])
    }
    return m
  }, [data.appointments, zone])
  const working = useMemo(() => new Set(days.filter((d) => workingSummary(data, d, zone))), [data, days, zone])
  const weekdays = days.slice(0, 7).map((d) => DateTime.fromISO(d))

  return (
    <div className="surface overflow-hidden p-0">
      <div className="grid grid-cols-7 border-b border-[rgb(70_52_34/0.1)]">
        {weekdays.map((d) => (
          <div key={d.weekday} className="py-2 text-center text-xs font-medium text-ink-muted">
            <span className="sm:hidden" aria-hidden>
              {d.toFormat('ccccc')}
            </span>
            <span className="hidden sm:inline">{d.toFormat('ccc')}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const dt = DateTime.fromISO(d)
          const items = byDay.get(d) ?? []
          const active = items.filter((a) => a.status === 'PENDING' || a.status === 'CONFIRMED' || a.status === 'COMPLETED')
          const inMonth = dt.month === month
          return (
            <div key={d} className={cn('flex min-h-16 flex-col gap-1 border-b border-l border-[rgb(70_52_34/0.08)] p-1 sm:min-h-28 sm:p-1.5', working.has(d) ? 'bg-clay-50' : 'bg-clay-300/40')}>
              <button
                type="button"
                onClick={() => onDay(d)}
                className={cn('tabular flex min-h-9 w-full items-center justify-between gap-1 rounded-[8px] px-1.5 text-left text-sm hover:bg-clay-200/70', d === today ? 'font-semibold text-ember-700' : inMonth ? 'text-ink' : 'text-ink-muted')}
              >
                <span>
                  <span className="sr-only">{dt.toFormat('cccc')} </span>
                  {dt.day}
                  <span className="sr-only"> {dt.toFormat('LLLL')}</span>
                </span>
                {items.length > 0 && (
                  <span className="rounded-full bg-clay-200 px-1.5 text-xs text-ink-soft">
                    {items.length}
                    <span className="sr-only"> {t('business.calendar.countLabel', { n: items.length }).replace(/^\d+\s*/, '')}</span>
                  </span>
                )}
              </button>
              <div className="hidden flex-col gap-0.5 sm:flex">
                {items.slice(0, 2).map((a) => (
                  <button key={a.id} type="button" onClick={() => onOpen(a.id)} className={cn('truncate rounded-[6px] border-l-2 px-1.5 py-0.5 text-left text-xs', STATUS_BLOCK[a.status])} title={`${a.customerName} · ${a.serviceName} · ${t(`common.status.${a.status}`)}`}>
                    <span className="tabular">{DateTime.fromISO(a.startsAt, { zone }).toFormat('HH:mm')}</span> <span className="text-ink">{a.customerName}</span>
                    <span className="sr-only">, {t(`common.status.${a.status}`)}</span>
                  </button>
                ))}
                {items.length > 2 && (
                  <button type="button" onClick={() => onDay(d)} className="rounded px-1.5 text-left text-xs text-ink-muted hover:text-ink">
                    {t('business.calendar.more', { n: items.length - 2 })}
                  </button>
                )}
              </div>
              {active.length === 0 && items.length === 0 ? null : <span className="sr-only">{t('business.calendar.activeCount', { n: active.length })}</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

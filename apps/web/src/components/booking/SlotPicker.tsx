import type { SlotDto } from '@slotter/shared'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DateTime } from 'luxon'
import { t } from '../../i18n'
import { getLocale } from '../../i18n'
import { cn } from '../../lib/cn'
import { time } from '../../lib/format'
import { IconButton } from '../ui/Button'
import { EmptyState, ErrorState, Skeleton } from '../ui/Feedback'

/**
 * A week of days as pebbles. Dates are YYYY-MM-DD in the business timezone; `closedWeekdays`
 * (1 = Monday) only adds a hint — special opening hours can still open such a day.
 */
export function DayStrip({ zone, value, onChange, maxDays, closedWeekdays = [] }: { zone: string; value: string; onChange: (date: string) => void; maxDays: number; closedWeekdays?: number[] }) {
  const today = DateTime.now().setZone(zone).startOf('day')
  const last = today.plus({ days: maxDays })
  const selected = DateTime.fromISO(value, { zone })
  const offset = Math.max(0, Math.floor(selected.diff(today, 'days').days / 7) * 7)
  const days = Array.from({ length: 7 }, (_, i) => today.plus({ days: offset + i })).filter((d) => d <= last)
  const go = (deltaWeeks: number) => {
    const start = today.plus({ days: Math.max(0, offset + deltaWeeks * 7) })
    onChange((start > last ? last : start).toISODate()!)
  }
  return (
    <div className="flex items-center gap-1 sm:gap-2">
      <IconButton label={t('site.book.prevDays')} onClick={() => go(-1)} disabled={offset === 0}>
        <ChevronLeft className="size-5" aria-hidden />
      </IconButton>
      <div role="radiogroup" aria-label={t('site.book.chooseDate')} className="grid flex-1 grid-cols-7 gap-1 sm:gap-2">
        {days.map((d) => {
          const iso = d.toISODate()!
          const on = iso === value
          const closed = closedWeekdays.includes(d.weekday)
          return (
            <button
              key={iso}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(iso)}
              aria-label={`${d.setLocale(getLocale()).toFormat('cccc d LLLL')}${closed ? ' (usually closed)' : ''}`}
              className={cn('pebble flex-col !gap-0 !rounded-[var(--radius-md)] !px-0 py-2', closed && !on && '!shadow-none text-ink-muted')}
            >
              <span className="text-xs text-ink-muted">{d.setLocale(getLocale()).toFormat('ccc')}</span>
              <span className={cn('tabular text-lg leading-tight', closed && !on && 'line-through decoration-1')}>{d.day}</span>
            </button>
          )
        })}
      </div>
      <IconButton label={t('site.book.nextDays')} onClick={() => go(1)} disabled={offset + 7 > maxDays}>
        <ChevronRight className="size-5" aria-hidden />
      </IconButton>
    </div>
  )
}

export function SlotGrid({
  zone,
  slots,
  value,
  onChange,
  loading,
  error,
  onRetry,
}: {
  zone: string
  slots: SlotDto[] | undefined
  value: string | null
  onChange: (startsAt: string) => void
  loading: boolean
  error: unknown
  onRetry: () => void
}) {
  if (loading)
    return (
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" aria-busy="true" aria-label={t('site.book.slotsLoading')}>
        {Array.from({ length: 10 }, (_, i) => (
          <Skeleton key={i} className="h-11 rounded-full" />
        ))}
      </div>
    )
  if (error) return <ErrorState error={error} onRetry={onRetry} />
  if (!slots?.length) return <EmptyState title={t('site.book.noSlots')} body={t('site.book.noSlotsBody')} />
  return (
    <div role="radiogroup" aria-label={t('site.book.stepTime')} className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {slots.map((s) => (
        <button key={s.startsAt} type="button" role="radio" aria-checked={s.startsAt === value} onClick={() => onChange(s.startsAt)} className="pebble tabular">
          {time(s.startsAt, zone)}
        </button>
      ))}
    </div>
  )
}

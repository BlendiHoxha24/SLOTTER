import { hhmmToMinutes, WEEKDAYS } from '@slotter/shared'
import { Plus, X } from 'lucide-react'
import { Button, IconButton } from '../../components/ui/Button'
import { t } from '../../i18n'
import { cn } from '../../lib/cn'
import { WEEKDAY_NAMES } from '../../lib/format'
import { breakEndMin, type Row, type Week } from './week'

/**
 * Weekly intervals editor. `kind="hours"`: an empty day is closed; an end at or before the start
 * means the shift ends the next day. `kind="breaks"`: optional pauses within a day.
 */
export function WeekEditor({ value, onChange, kind, errors, disabled, idPrefix }: { value: Week; onChange: (w: Week) => void; kind: 'hours' | 'breaks'; errors: Record<string, string>; disabled?: boolean; idPrefix: string }) {
  const setDay = (d: number, rows: Row[]) => onChange({ ...value, [d]: rows })
  const defaults: Row = kind === 'hours' ? { start: '09:00', end: '17:00' } : { start: '12:00', end: '12:30', label: '' }

  return (
    <div className="flex flex-col divide-y divide-[rgb(70_52_34/0.08)]">
      {WEEKDAYS.map((d) => {
        const rows = value[d]
        const dayName = WEEKDAY_NAMES[d - 1]
        return (
          <div key={d} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:gap-4">
            <div className="flex min-h-11 items-center justify-between gap-3 sm:w-36 sm:shrink-0">
              <span className="font-medium text-ink">{dayName}</span>
              {kind === 'hours' && rows.length === 0 && <span className="text-sm text-ink-muted sm:hidden">{t('business.schedule.closed')}</span>}
            </div>
            <div className="flex flex-1 flex-col gap-2">
              {rows.length === 0 && kind === 'hours' && <span className="hidden min-h-11 items-center text-sm text-ink-muted sm:flex">{t('business.schedule.closed')}</span>}
              {rows.length === 0 && kind === 'breaks' && <span className="flex min-h-11 items-center text-sm text-ink-muted">{t('business.schedule.noBreaks')}</span>}
              {rows.map((r, i) => {
                const err = errors[`${d}:${i}`]
                const s = hhmmToMinutes(r.start)
                const e = kind === 'breaks' ? breakEndMin(r.end) : hhmmToMinutes(r.end)
                // An end at midnight closes the day; it is not an overnight shift.
                const overnight = kind === 'hours' && !err && !Number.isNaN(s) && !Number.isNaN(e) && e !== 0 && e <= s
                const rowId = `${idPrefix}-${d}-${i}`
                const update = (patch: Partial<Row>) => setDay(d, rows.map((x, j) => (j === i ? { ...x, ...patch } : x)))
                return (
                  <div key={i} className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <label htmlFor={`${rowId}-s`} className="sr-only">
                        {t('business.schedule.startOf', { day: dayName })}
                      </label>
                      <input id={`${rowId}-s`} type="time" className="field-input tabular w-[8.75rem]" value={r.start} disabled={disabled} aria-invalid={Boolean(err) || undefined} onChange={(ev) => update({ start: ev.target.value })} />
                      <span aria-hidden className="text-ink-muted">
                        –
                      </span>
                      <label htmlFor={`${rowId}-e`} className="sr-only">
                        {t('business.schedule.endOf', { day: dayName })}
                      </label>
                      <input id={`${rowId}-e`} type="time" className="field-input tabular w-[8.75rem]" value={r.end === '24:00' ? '00:00' : r.end} disabled={disabled} aria-invalid={Boolean(err) || undefined} onChange={(ev) => update({ end: ev.target.value })} />
                      {kind === 'breaks' && (
                        <>
                          <label htmlFor={`${rowId}-l`} className="sr-only">
                            {t('business.schedule.breakLabel')}
                          </label>
                          <input id={`${rowId}-l`} className="field-input w-36" placeholder={t('business.schedule.breakPlaceholder')} maxLength={40} value={r.label ?? ''} disabled={disabled} onChange={(ev) => update({ label: ev.target.value })} />
                        </>
                      )}
                      {!disabled && (
                        <IconButton label={t('business.schedule.removeInterval', { day: dayName })} onClick={() => setDay(d, rows.filter((_, j) => j !== i))}>
                          <X className="size-4" aria-hidden />
                        </IconButton>
                      )}
                    </div>
                    {overnight && <p className="text-xs text-ink-muted">{t('business.schedule.overnight')}</p>}
                    {err && (
                      <p className="text-xs font-medium text-rejected" role="alert">
                        {err}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
            {!disabled && (
              <div className={cn('flex gap-2 sm:justify-end')}>
                <Button size="sm" variant="ghost" icon={<Plus className="size-4" aria-hidden />} onClick={() => setDay(d, [...rows, rows.length && kind === 'hours' ? { start: '14:00', end: '18:00' } : defaults])}>
                  {kind === 'hours' ? (rows.length ? t('business.schedule.addInterval') : t('business.schedule.open')) : t('business.schedule.addBreak')}
                  <span className="sr-only">: {dayName}</span>
                </Button>
                {kind === 'hours' && rows.length > 0 && (
                  <Button size="sm" variant="ghost" onClick={() => setDay(d, [])}>
                    {t('business.schedule.markClosed')}
                    <span className="sr-only">: {dayName}</span>
                  </Button>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

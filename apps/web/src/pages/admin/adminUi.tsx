import { Search, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button, IconButton } from '../../components/ui/Button'
import { t } from '../../i18n'
import { cn } from '../../lib/cn'
import { relative } from '../../lib/format'
import { absolute } from './adminApi'

/** Search box that updates the list as you type (debounced) and on Enter. */
export function SearchBox({ value, onChange, placeholder, label = t('admin.common.searchLabel') }: { value: string; onChange: (v: string) => void; placeholder: string; label?: string }) {
  const [draft, setDraft] = useState(value)
  const id = useId()
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })
  // Follow outside changes (back/forward navigation) without an extra effect pass.
  const [seen, setSeen] = useState(value)
  if (seen !== value) {
    setSeen(value)
    setDraft(value)
  }
  useEffect(() => {
    const trimmed = draft.trim()
    if (trimmed === value) return
    const timer = setTimeout(() => onChangeRef.current(trimmed), 350)
    return () => clearTimeout(timer)
  }, [draft, value])

  return (
    <form
      role="search"
      className="flex w-full items-end gap-2 sm:max-w-md"
      onSubmit={(e) => {
        e.preventDefault()
        onChange(draft.trim())
      }}
    >
      <div className="relative min-w-0 flex-1">
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
        <input id={id} type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} className="field-input pl-10 pr-11 [&::-webkit-search-cancel-button]:hidden" maxLength={80} autoComplete="off" />
        {draft && (
          <IconButton label={t('admin.common.clearSearch')} className="absolute right-0 top-1/2 -translate-y-1/2" onClick={() => { setDraft(''); onChange('') }}>
            <X className="size-4" aria-hidden />
          </IconButton>
        )}
      </div>
      <Button type="submit" className="max-sm:hidden">
        {t('admin.common.searchButton')}
      </Button>
    </form>
  )
}

export function ResultCount({ total, loading }: { total: number | undefined; loading?: boolean }) {
  return (
    <p className="tabular text-sm text-ink-muted" aria-live="polite">
      {loading || total === undefined ? ' ' : total === 1 ? t('admin.common.resultCountOne') : t('admin.common.resultCount', { count: total })}
    </p>
  )
}

/* ---------- Small presentational pieces ---------- */

const tones = {
  good: 'bg-confirmed-tint text-confirmed',
  bad: 'bg-rejected-tint text-rejected',
  neutral: 'bg-cancelled-tint text-cancelled',
  info: 'bg-completed-tint text-completed',
}

/** Status pill: tint + text (never colour alone). */
export function Pill({ tone, children, icon, className }: { tone: keyof typeof tones; children: ReactNode; icon?: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone], className)}>{icon ?? <span aria-hidden className="size-1.5 rounded-full bg-current" />}{children}</span>
}

export function ActivePill({ active }: { active: boolean }) {
  return active ? <Pill tone="good">{t('admin.common.active')}</Pill> : <Pill tone="bad">{t('admin.common.deactivated')}</Pill>
}

/** Relative time with the absolute time beside it (local time of the viewer). */
export function When({ iso, className, stacked }: { iso: string; className?: string; stacked?: boolean }) {
  const abs = absolute(iso)
  return (
    <time dateTime={iso} title={abs} className={cn('tabular', stacked ? 'flex flex-col' : 'inline', className)}>
      <span className="text-ink-soft">{relative(iso)}</span>
      {stacked ? <span className="text-xs text-ink-muted">{abs}</span> : <span className="text-ink-muted"> · {abs}</span>}
    </time>
  )
}

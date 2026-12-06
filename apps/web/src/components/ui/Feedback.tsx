import type { AppointmentStatus } from '@slotter/shared'
import { AlertTriangle, CircleDashed, Loader2, RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { t } from '../../i18n'
import { ApiError, errorMessage } from '../../lib/api'
import { cn } from '../../lib/cn'
import { Button } from './Button'

const STATUS_STYLE: Record<AppointmentStatus, string> = {
  PENDING: 'bg-pending-tint text-pending',
  CONFIRMED: 'bg-confirmed-tint text-confirmed',
  REJECTED: 'bg-rejected-tint text-rejected',
  CANCELLED: 'bg-cancelled-tint text-cancelled',
  COMPLETED: 'bg-completed-tint text-completed',
  NO_SHOW: 'bg-noshow-tint text-noshow',
}

/** Status pill: colour + text label (never colour alone). */
export function StatusBadge({ status, className }: { status: AppointmentStatus; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold', STATUS_STYLE[status], className)}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {t(`common.status.${status}`)}
    </span>
  )
}

export function Spinner({ label = t('common.states.loading'), className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cn('flex items-center justify-center gap-3 py-10 text-sm text-ink-muted', className)}>
      <Loader2 className="size-5 animate-spin" aria-hidden />
      <span>{label}</span>
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('rounded-md bg-clay-200/80', className)} />
}

export function EmptyState({ title, body, action, icon }: { title: string; body?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <div className="well grid size-16 place-items-center rounded-full text-ink-muted">{icon ?? <CircleDashed className="size-7" aria-hidden />}</div>
      <h3 className="text-xl text-ink">{title}</h3>
      {body && <p className="max-w-sm text-sm text-ink-muted">{body}</p>}
      {action}
    </div>
  )
}

export function ErrorState({ error, onRetry, title = t('common.states.error') }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <AlertTriangle className="size-7 text-rejected" aria-hidden />
      <p className="font-medium text-ink">{title}</p>
      <p className="max-w-md text-sm text-ink-muted">{errorMessage(error)}</p>
      {onRetry && (
        <Button size="sm" onClick={onRetry} icon={<RotateCw className="size-4" aria-hidden />}>
          {t('common.actions.retry')}
        </Button>
      )}
    </div>
  )
}

/**
 * Text of an error for a `Notice`: the message, plus every validation detail when the API sent
 * several (a 422 can). Plain strings are shown as they are.
 */
export function ErrorText({ error }: { error: unknown }) {
  const details = error instanceof ApiError ? error.details : []
  return (
    <>
      {typeof error === 'string' ? error : errorMessage(error)}
      {details.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {details.map((d, i) => (
            <li key={`${d.path}:${i}`}>{d.message}</li>
          ))}
        </ul>
      )}
    </>
  )
}

/** Inline message box. */
export function Notice({ tone = 'info', title, children, className }: { tone?: 'info' | 'warning' | 'error' | 'success'; title?: string; children?: ReactNode; className?: string }) {
  const tones = {
    info: 'bg-clay-50 text-ink-soft outline-[rgb(70_52_34/0.1)]',
    warning: 'bg-pending-tint text-pending outline-pending/20',
    error: 'bg-rejected-tint text-rejected outline-rejected/20',
    success: 'bg-confirmed-tint text-confirmed outline-confirmed/20',
  }
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('rounded-[var(--radius-md)] px-4 py-3 text-sm outline outline-1', tones[tone], className)}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
    </div>
  )
}

export function PageHeader({ title, lead, actions, eyebrow }: { title: string; lead?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-sm text-ink-muted">{eyebrow}</div>}
        <h1 className="text-3xl leading-tight text-ink sm:text-4xl">{title}</h1>
        {lead && <p className="mt-2 max-w-2xl text-ink-muted">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  )
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-center gap-3 text-sm">
      <Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <span className="tabular text-ink-muted">
        Page {page} of {pages}
      </span>
      <Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </nav>
  )
}

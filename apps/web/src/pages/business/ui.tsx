import { Check, Copy, Lock } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/Feedback'
import { Dialog } from '../../components/ui/Dialog'
import { useToast } from '../../components/ui/Toast'
import { t } from '../../i18n'
import { cn } from '../../lib/cn'
import { isForbidden } from './util'

/** A titled raised section. */
export function Panel({ title, description, actions, children, className, id }: { title?: string; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={cn('surface p-5 sm:p-6', className)} aria-labelledby={title && id ? `${id}-title` : undefined}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 id={id ? `${id}-title` : undefined} className="text-xl text-ink">
                {title}
              </h2>
            )}
            {description && <p className="mt-1 max-w-2xl text-sm text-ink-muted">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

/** Neutral pill for non-appointment states (never uses status colours). */
export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full bg-clay-200 px-2.5 py-0.5 text-xs font-medium text-ink-soft', className)}>{children}</span>
}

/** Loading / error wrapper for a single query. 403 becomes a friendly "no access" message. */
export function QueryView<T>({ query, children, forbiddenText }: { query: { isPending: boolean; isError: boolean; error: unknown; data: T | undefined; refetch: () => unknown }; children: (data: T) => ReactNode; forbiddenText?: string }) {
  if (query.isPending) return <Spinner />
  if (query.isError || query.data === undefined) {
    if (isForbidden(query.error)) return <NoAccess text={forbiddenText} />
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  }
  return <>{children(query.data)}</>
}

export function NoAccess({ text }: { text?: string }) {
  return <EmptyState icon={<Lock className="size-7" aria-hidden />} title={t('business.common.noAccessTitle')} body={text ?? t('business.common.noAccessBody')} />
}

export function ConfirmDialog({ open, onClose, title, body, confirmLabel, onConfirm, loading, danger, children }: { open: boolean; onClose: () => void; title: string; body?: ReactNode; confirmLabel: string; onConfirm: () => void; loading?: boolean; danger?: boolean; children?: ReactNode }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.actions.cancel')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {body && <div className="text-sm text-ink-soft">{body}</div>}
      {children}
    </Dialog>
  )
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const toast = useToast()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.show(t('business.common.copyFailed'), 'error')
    }
  }
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-ink-soft">{label}</span>
      <div className="flex gap-2">
        <input readOnly value={value} aria-label={label} className="field-input min-w-0 flex-1 font-mono text-sm" onFocus={(e) => e.currentTarget.select()} />
        <Button onClick={copy} icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}>
          {copied ? t('common.actions.copied') : t('common.actions.copy')}
        </Button>
      </div>
    </div>
  )
}

/** Small label/value row used in detail views. */
export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-3 py-1.5 text-sm sm:grid-cols-[10rem_1fr]">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words text-ink">{children}</dd>
    </div>
  )
}

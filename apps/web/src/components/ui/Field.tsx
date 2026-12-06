import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

interface FieldShellProps {
  label: string
  hint?: ReactNode
  error?: string
  children: (ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode
  className?: string
  optional?: boolean
}

/** Label + control + hint/error, wired with aria attributes. */
export function FieldShell({ label, hint, error, children, className, optional }: FieldShellProps) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink-soft">
        {label}
        {optional && <span className="ml-1 font-normal text-ink-muted">(optional)</span>}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint && !error && (
        <p id={hintId} className="text-xs text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs font-medium text-rejected" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string; optional?: boolean; wrapperClassName?: string }

export const TextField = forwardRef<HTMLInputElement, InputProps>(function TextField({ label, hint, error, optional, wrapperClassName, className, ...rest }, ref) {
  return (
    <FieldShell label={label} hint={hint} error={error} optional={optional} className={wrapperClassName}>
      {({ id, describedBy, invalid }) => <input ref={ref} id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn('field-input', className)} {...rest} />}
    </FieldShell>
  )
})

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: ReactNode; error?: string; optional?: boolean; wrapperClassName?: string }

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaProps>(function TextArea({ label, hint, error, optional, wrapperClassName, className, rows = 3, ...rest }, ref) {
  return (
    <FieldShell label={label} hint={hint} error={error} optional={optional} className={wrapperClassName}>
      {({ id, describedBy, invalid }) => <textarea ref={ref} id={id} rows={rows} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn('field-input resize-y', className)} {...rest} />}
    </FieldShell>
  )
})

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: ReactNode; error?: string; optional?: boolean; wrapperClassName?: string }

export const SelectField = forwardRef<HTMLSelectElement, SelectProps>(function SelectField({ label, hint, error, optional, wrapperClassName, className, children, ...rest }, ref) {
  return (
    <FieldShell label={label} hint={hint} error={error} optional={optional} className={wrapperClassName}>
      {({ id, describedBy, invalid }) => (
        <select ref={ref} id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cn('field-input appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%23453d37%27 stroke-width=%272%27%3E%3Cpath d=%27m4 6 4 4 4-4%27/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_0.9rem_center] bg-no-repeat pr-10', className)} {...rest}>
          {children}
        </select>
      )}
    </FieldShell>
  )
})

/** Accessible switch built on a checkbox. */
export const Toggle = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; description?: ReactNode }>(function Toggle({ label, description, className, ...rest }, ref) {
  const id = useId()
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      <label htmlFor={id} className="flex flex-col gap-0.5">
        <span className="text-sm font-medium text-ink">{label}</span>
        {description && <span className="text-xs text-ink-muted">{description}</span>}
      </label>
      <span className="relative inline-flex shrink-0">
        <input ref={ref} id={id} type="checkbox" role="switch" className="peer sr-only" {...rest} />
        <span aria-hidden className="h-7 w-12 rounded-full bg-clay-200 shadow-[var(--shadow-inset)] outline outline-1 outline-[rgb(70_52_34/0.1)] peer-checked:bg-ember-600 peer-focus-visible:outline-3 peer-focus-visible:outline-ember-600 peer-focus-visible:outline-offset-2 peer-disabled:opacity-50" />
        <span aria-hidden className="pointer-events-none absolute left-1 top-1 size-5 rounded-full bg-clay-50 shadow-[var(--shadow-raised-sm)] transition-transform duration-150 peer-checked:translate-x-5" />
      </span>
    </div>
  )
})

export function Checkbox({ label, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  const id = useId()
  return (
    <label htmlFor={id} className={cn('flex cursor-pointer items-center gap-3 text-sm text-ink', className)}>
      <input id={id} type="checkbox" className="size-5 shrink-0 cursor-pointer accent-ember-600" {...rest} />
      <span>{label}</span>
    </label>
  )
}

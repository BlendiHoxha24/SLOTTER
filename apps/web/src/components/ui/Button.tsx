import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router'
import { cn } from '../../lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const base =
  'inline-flex items-center justify-center gap-2 rounded-full font-medium select-none transition-transform duration-150 ease-[var(--ease-out)] active:translate-y-px active:scale-[0.98] disabled:pointer-events-none disabled:opacity-55 whitespace-nowrap'

const variants: Record<ButtonVariant, string> = {
  // Ember: reserved for the one primary action of a view.
  primary: 'bg-ember-600 text-white shadow-[var(--shadow-raised-sm)] hover:bg-ember-700',
  // Raised clay: secondary actions.
  secondary: 'bg-clay-100 text-ink shadow-[var(--shadow-raised-sm)] outline outline-1 outline-[rgb(70_52_34/0.08)] hover:bg-clay-50',
  ghost: 'text-ink-soft hover:bg-clay-200/70 hover:text-ink',
  danger: 'bg-clay-100 text-rejected shadow-[var(--shadow-raised-sm)] outline outline-1 outline-rejected/25 hover:bg-rejected-tint',
}

const sizes: Record<Size, string> = {
  sm: 'min-h-9 px-3.5 text-sm',
  md: 'min-h-11 px-5 text-[0.95rem]',
  lg: 'min-h-13 px-7 text-base',
}

export function buttonClass(variant: ButtonVariant = 'secondary', size: Size = 'md', className?: string) {
  return cn(base, variants[variant], sizes[size], className)
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: Size
  loading?: boolean
  icon?: ReactNode
}

export function Button({ variant = 'secondary', size = 'md', loading, icon, children, className, disabled, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
}

export function ButtonLink({ variant = 'secondary', size = 'md', className, icon, children, ...rest }: LinkProps & { variant?: ButtonVariant; size?: Size; icon?: ReactNode }) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
    </Link>
  )
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn('inline-flex size-11 items-center justify-center rounded-full text-ink-soft transition-transform duration-150 hover:bg-clay-200/70 hover:text-ink active:scale-95', className)}
      {...rest}
    >
      {children}
    </button>
  )
}

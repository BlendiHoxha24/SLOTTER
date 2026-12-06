import { cn } from '../../lib/cn'

/** Wordmark: a sculpted pebble with a slot cut through it. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn('size-9', className)} aria-hidden>
      <defs>
        <radialGradient id="lm-body" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#fbf8f3" />
          <stop offset="0.55" stopColor="#e9e1d4" />
          <stop offset="1" stopColor="#cdbfac" />
        </radialGradient>
      </defs>
      <ellipse cx="21" cy="35.5" rx="13" ry="2.2" fill="#8c765c" opacity="0.25" />
      <path d="M20 3c9.5 0 16 6.6 16 15.6C36 28 29 34 20 34S4 28 4 18.6C4 9.6 10.5 3 20 3Z" fill="url(#lm-body)" />
      <rect x="11" y="16.2" width="18" height="4.6" rx="2.3" fill="#a83d26" />
      <rect x="11" y="16.2" width="18" height="2" rx="1" fill="#8a301d" opacity="0.6" />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className="font-display text-[1.45rem] font-semibold tracking-tight text-ink">slotter</span>
    </span>
  )
}

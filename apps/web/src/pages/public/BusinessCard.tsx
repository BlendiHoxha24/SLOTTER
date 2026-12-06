import type { BusinessCardDto } from '@slotter/shared'
import { MapPin } from 'lucide-react'
import { Link } from 'react-router'
import { t } from '../../i18n'
import { money } from '../../lib/format'

/** Initials on a clay disc when a business has no logo. */
export function BusinessMark({ name, logoUrl, size = 'md' }: { name: string; logoUrl: string | null; size?: 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'size-20 text-2xl' : 'size-12 text-base'
  if (logoUrl) return <img src={logoUrl} alt="" className={`${cls} shrink-0 rounded-full object-cover shadow-[var(--shadow-raised-sm)]`} />
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
  return (
    <span aria-hidden className={`${cls} well grid shrink-0 place-items-center rounded-full font-display text-ink-soft`}>
      {initials}
    </span>
  )
}

export function BusinessCard({ b }: { b: BusinessCardDto }) {
  return (
    <li className="surface group relative flex flex-col gap-4 p-5 transition-transform duration-200 ease-[var(--ease-out)] hover:-translate-y-0.5">
      <div className="flex items-start gap-4">
        <BusinessMark name={b.name} logoUrl={b.logoUrl} />
        <div className="min-w-0">
          <h3 className="text-xl leading-tight text-ink">
            <Link to={`/b/${b.slug}`} className="after:absolute after:inset-0 after:rounded-[var(--radius-lg)] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ember-600">
              {b.name}
            </Link>
          </h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
            {b.category && <span>{b.category.name}</span>}
            {b.category && b.city && <span aria-hidden>·</span>}
            {b.city && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" aria-hidden />
                {b.city}
              </span>
            )}
          </p>
        </div>
      </div>
      {b.description && <p className="line-clamp-2 text-sm text-ink-soft">{b.description}</p>}
      <p className="mt-auto flex items-center justify-between gap-2 text-sm text-ink-muted">
        <span>{b.serviceCount === 1 ? '1 service' : t('site.discover.services', { count: b.serviceCount })}</span>
        {b.priceFromCents !== null && <span className="tabular">{t('site.discover.from', { price: money(b.priceFromCents, b.currency) })}</span>}
      </p>
    </li>
  )
}

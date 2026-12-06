import type { PublicBusinessDto } from '@slotter/shared'
import { Clock, Globe, Mail, MapPin, Phone } from 'lucide-react'
import { useEffect } from 'react'
import { useParams } from 'react-router'
import { ButtonLink } from '../../components/ui/Button'
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback'
import { t } from '../../i18n'
import { ApiError } from '../../lib/api'
import { duration, minutesToHHMM, money, span, WEEKDAY_NAMES, zoneLabel } from '../../lib/format'
import { BusinessMark } from './BusinessCard'
import { usePublicBusiness } from './queries'

export default function BusinessPage() {
  const { slug = '' } = useParams()
  const biz = usePublicBusiness(slug)

  useEffect(() => {
    if (biz.data) document.title = `${biz.data.name} · SLOTTER`
  }, [biz.data])

  if (biz.isPending)
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
        <Skeleton className="h-40 rounded-[var(--radius-lg)]" />
        <Skeleton className="h-72 rounded-[var(--radius-lg)]" />
      </div>
    )
  if (biz.isError) {
    const missing = biz.error instanceof ApiError && biz.error.status === 404
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        {missing ? (
          <EmptyState title={t('site.business.notFound')} body={t('site.business.notFoundBody')} action={<ButtonLink to="/discover">{t('site.notFound.discover')}</ButtonLink>} />
        ) : (
          <ErrorState error={biz.error} onRetry={() => biz.refetch()} />
        )}
      </div>
    )
  }
  const b = biz.data
  const bookable = b.services.length > 0

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 lg:py-12">
      <header className="surface overflow-hidden">
        {b.coverUrl && <img src={b.coverUrl} alt="" className="h-40 w-full object-cover sm:h-56" />}
        <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-end sm:justify-between sm:p-8">
          <div className="flex items-center gap-5">
            <BusinessMark name={b.name} logoUrl={b.logoUrl} size="lg" />
            <div className="min-w-0">
              <h1 className="text-3xl leading-tight text-ink sm:text-5xl">{b.name}</h1>
              <p className="mt-1 flex flex-wrap gap-x-2 text-ink-muted">
                {b.category && <span>{b.category.name}</span>}
                {b.category && b.city && <span aria-hidden>·</span>}
                {b.city && <span>{b.city}</span>}
              </p>
            </div>
          </div>
          {bookable && (
            <ButtonLink to={`/b/${b.slug}/book`} variant="primary" size="lg">
              {t('site.business.book')}
            </ButtonLink>
          )}
        </div>
        {b.description && <p className="max-w-3xl whitespace-pre-line px-6 pb-8 text-ink-soft sm:px-8">{b.description}</p>}
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-8">
          <section aria-labelledby="services">
            <h2 id="services" className="text-2xl text-ink sm:text-3xl">
              {t('site.business.services')}
            </h2>
            {bookable ? (
              <ul className="mt-4 flex flex-col gap-3">
                {b.services.map((s) => (
                  <li key={s.id} className="surface-flat flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-sans text-lg font-medium text-ink">{s.name}</h3>
                      {s.description && <p className="mt-1 text-sm text-ink-soft">{s.description}</p>}
                      <p className="mt-1.5 flex items-center gap-1.5 text-sm text-ink-muted">
                        <Clock className="size-4" aria-hidden />
                        {duration(s.durationMin)}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <span className="tabular text-lg text-ink">{money(s.priceCents, b.currency)}</span>
                      <ButtonLink to={`/b/${b.slug}/book?service=${s.id}`} size="sm" aria-label={`${t('site.business.bookService')}: ${s.name}`}>
                        {t('site.business.bookService')}
                      </ButtonLink>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-ink-muted">{t('site.business.noServices')}</p>
            )}
          </section>

          {b.staff.length > 0 && (
            <section aria-labelledby="team">
              <h2 id="team" className="text-2xl text-ink sm:text-3xl">
                {t('site.business.team')}
              </h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {b.staff.map((s) => (
                  <li key={s.id} className="surface-flat flex items-start gap-4 p-4">
                    <BusinessMark name={s.displayName} logoUrl={null} />
                    <div>
                      <p className="font-medium text-ink">{s.displayName}</p>
                      {s.title && <p className="text-sm text-ink-muted">{s.title}</p>}
                      {s.bio && <p className="mt-1 text-sm text-ink-soft">{s.bio}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-6">
          <OpeningHours b={b} />
          <Policies b={b} />
          <ContactCard b={b} />
        </aside>
      </div>
    </div>
  )
}

function OpeningHours({ b }: { b: PublicBusinessDto }) {
  return (
    <section aria-labelledby="hours" className="surface-flat p-5">
      <h2 id="hours" className="text-xl text-ink">
        {t('site.business.hours')}
      </h2>
      <dl className="mt-3 flex flex-col gap-1.5 text-sm">
        {WEEKDAY_NAMES.map((day, i) => {
          const ranges = b.openingHours.filter((h) => h.weekday === i + 1)
          return (
            <div key={day} className="flex justify-between gap-4">
              <dt className="text-ink-soft">{day}</dt>
              <dd className="tabular text-right text-ink">
                {ranges.length ? ranges.map((r) => `${minutesToHHMM(r.startMin)}–${minutesToHHMM(r.endMin)}`).join(', ') : <span className="text-ink-muted">{t('site.business.closed')}</span>}
              </dd>
            </div>
          )
        })}
      </dl>
      <p className="mt-3 text-xs text-ink-muted">{t('site.business.timezone', { zone: zoneLabel(b.timezone) })}</p>
    </section>
  )
}

function Policies({ b }: { b: PublicBusinessDto }) {
  return (
    <section aria-labelledby="rules" className="surface-flat p-5">
      <h2 id="rules" className="text-xl text-ink">
        {t('site.business.policies')}
      </h2>
      <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-soft">
        <li>{b.confirmationMode === 'AUTO' ? t('site.business.instant') : t('site.business.manual')}</li>
        <li>{b.cancellationNoticeMinutes > 0 ? t('site.business.notice', { time: span(b.cancellationNoticeMinutes) }) : t('site.business.noticeNone')}</li>
        <li>{t('site.business.advance', { min: span(b.minAdvanceMinutes), days: b.maxAdvanceDays })}</li>
      </ul>
      {b.cancellationPolicyText && <p className="mt-3 whitespace-pre-line text-sm text-ink-soft">{b.cancellationPolicyText}</p>}
    </section>
  )
}

function ContactCard({ b }: { b: PublicBusinessDto }) {
  const rows = [
    b.addressLine || b.city ? { icon: MapPin, label: [b.addressLine, b.city].filter(Boolean).join(', '), href: `https://www.openstreetmap.org/search?query=${encodeURIComponent([b.addressLine, b.city].filter(Boolean).join(', '))}` } : null,
    b.phone ? { icon: Phone, label: b.phone, href: `tel:${b.phone.replace(/\s+/g, '')}` } : null,
    b.email ? { icon: Mail, label: b.email, href: `mailto:${b.email}` } : null,
    b.website ? { icon: Globe, label: t('site.business.website'), href: b.website } : null,
  ].filter((r) => r !== null)
  if (!rows.length) return null
  return (
    <section aria-labelledby="contact" className="surface-flat p-5">
      <h2 id="contact" className="text-xl text-ink">
        {t('site.business.contact')}
      </h2>
      <ul className="mt-3 flex flex-col gap-1 text-sm">
        {rows.map((r) => (
          <li key={r.href}>
            <a href={r.href} target={r.href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="flex min-h-11 items-center gap-3 rounded-[var(--radius-sm)] px-2 text-ink-soft hover:bg-clay-200/60 hover:text-ink">
              <r.icon className="size-4 shrink-0" aria-hidden />
              <span className="break-all">{r.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

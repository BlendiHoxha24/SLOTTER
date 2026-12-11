import { ArrowRight, CalendarCheck2, Check, ListChecks, MousePointerClick, Search } from 'lucide-react'
import { useState, type SubmitEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { HeroScene } from '../../components/brand/HeroScene'
import { Button, ButtonLink } from '../../components/ui/Button'
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback'
import { t } from '../../i18n'
import { useMe } from '../../lib/auth'
import { BusinessCard } from './BusinessCard'
import { useCategories, useFeatured } from './queries'

export default function Home() {
  return (
    <>
      <Hero />
      <HowItWorks />
      <Categories />
      <Featured />
      <ForBusinessBand />
    </>
  )
}

function Hero() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [city, setCity] = useState('')
  const submit = (e: SubmitEvent) => {
    e.preventDefault()
    const p = new URLSearchParams()
    if (q.trim()) p.set('q', q.trim())
    if (city.trim()) p.set('city', city.trim())
    navigate(`/discover${p.size ? `?${p}` : ''}`)
  }
  return (
    <section className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-6 lg:pb-24 lg:pt-16">
      <div className="flex flex-col gap-7 motion-safe:animate-rise">
        <h1 className="text-[2.6rem] leading-[1.02] text-ink sm:text-6xl lg:text-[4.4rem]">
          {t('site.home.title')} <span className="block text-ink-soft italic">{t('site.home.titleAccent')}</span>
        </h1>
        <p className="max-w-xl text-lg text-ink-soft">{t('site.home.lead')}</p>
        <form onSubmit={submit} role="search" className="surface flex flex-col gap-2 p-2 sm:flex-row sm:items-center sm:rounded-full">
          <label className="flex flex-1 items-center gap-2 px-3">
            <Search className="size-5 shrink-0 text-ink-muted" aria-hidden />
            <span className="sr-only">{t('site.home.searchLabel')}</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('site.home.searchPlaceholder')} className="min-h-11 w-full bg-transparent text-ink outline-none placeholder:text-ink-muted" maxLength={80} />
          </label>
          <label className="flex items-center gap-2 border-t border-[rgb(70_52_34/0.1)] px-3 sm:w-36 sm:border-l xl:w-44 sm:border-t-0">
            <span className="sr-only">{t('site.home.cityLabel')}</span>
            <input value={city} onChange={(e) => setCity(e.target.value)} placeholder={t('site.home.cityPlaceholder')} className="min-h-11 w-full bg-transparent text-ink outline-none placeholder:text-ink-muted" maxLength={80} />
          </label>
          <Button type="submit" variant="primary">
            {t('site.home.searchButton')}
          </Button>
        </form>
        <Link to="/for-business" className="inline-flex w-fit items-center gap-1.5 rounded-full text-sm font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline">
          {t('site.home.forBusinessLink')}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
      <HeroScene className="mx-auto w-full max-w-xl" />
    </section>
  )
}

function HowItWorks() {
  const steps = [
    { icon: ListChecks, title: t('site.home.how1Title'), body: t('site.home.how1Body') },
    { icon: MousePointerClick, title: t('site.home.how2Title'), body: t('site.home.how2Body') },
    { icon: CalendarCheck2, title: t('site.home.how3Title'), body: t('site.home.how3Body') },
  ]
  return (
    <section aria-labelledby="how" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <h2 id="how" className="text-3xl text-ink sm:text-4xl">
        {t('site.home.howTitle')}
      </h2>
      <ol className="mt-8 grid gap-5 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="surface-flat flex flex-col gap-3 p-6">
            <div className="flex items-center gap-3">
              <span className="well grid size-11 place-items-center rounded-full text-ink-soft">
                <s.icon className="size-5" aria-hidden />
              </span>
              <span className="tabular text-sm text-ink-muted">{String(i + 1).padStart(2, '0')}</span>
            </div>
            <h3 className="text-xl text-ink">{s.title}</h3>
            <p className="text-ink-soft">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Categories() {
  const cats = useCategories()
  if (cats.isError || (cats.data && cats.data.length === 0)) return null
  return (
    <section aria-labelledby="cats" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <h2 id="cats" className="text-3xl text-ink sm:text-4xl">
        {t('site.home.categoriesTitle')}
      </h2>
      <ul className="mt-6 flex flex-wrap gap-3">
        {cats.isPending
          ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-11 w-36 rounded-full" />)
          : cats.data.map((c) => (
              <li key={c.id}>
                <Link to={`/discover?category=${encodeURIComponent(c.slug)}`} className="pebble">
                  {c.name}
                </Link>
              </li>
            ))}
      </ul>
    </section>
  )
}

function Featured() {
  const featured = useFeatured()
  return (
    <section aria-labelledby="featured" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id="featured" className="text-3xl text-ink sm:text-4xl">
          {t('site.home.featuredTitle')}
        </h2>
        {featured.data && featured.data.length > 0 && (
          <Link to="/discover" className="inline-flex items-center gap-1.5 rounded-full font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline">
            {t('site.home.seeAll')}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
      <div className="mt-6">
        {featured.isPending ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-44 rounded-[var(--radius-lg)]" />
            ))}
          </div>
        ) : featured.isError ? (
          <ErrorState error={featured.error} onRetry={() => featured.refetch()} />
        ) : featured.data.length === 0 ? (
          <EmptyState title={t('site.home.featuredEmpty')} body={t('site.home.featuredEmptyBody')} action={<ButtonLink to="/for-business">{t('site.home.bizMore')}</ButtonLink>} />
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {featured.data.map((b) => (
              <BusinessCard key={b.id} b={b} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function ForBusinessBand() {
  const me = useMe()
  const points = [t('site.home.bizPoints.a'), t('site.home.bizPoints.b'), t('site.home.bizPoints.c'), t('site.home.bizPoints.d')]
  return (
    <section aria-labelledby="biz" className="mx-auto max-w-7xl px-4 pb-20 pt-12 sm:px-6">
      <div className="surface grid gap-8 p-6 sm:p-10 lg:grid-cols-2 lg:gap-12">
        <div className="flex flex-col gap-4">
          <h2 id="biz" className="text-3xl text-ink sm:text-4xl">
            {t('site.home.bizTitle')}
          </h2>
          <p className="text-ink-soft">{t('site.home.bizLead')}</p>
          <div className="mt-2 flex flex-wrap gap-3">
            <ButtonLink to={me.data ? '/onboarding' : '/register?next=/onboarding'} variant="primary">
              {t('site.home.bizCta')}
            </ButtonLink>
            <ButtonLink to="/for-business" variant="ghost">
              {t('site.home.bizMore')}
            </ButtonLink>
          </div>
        </div>
        <ul className="flex flex-col gap-3">
          {points.map((p) => (
            <li key={p} className="flex items-start gap-3 text-ink-soft">
              <span className="well mt-0.5 grid size-7 shrink-0 place-items-center rounded-full">
                <Check className="size-4 text-ink" aria-hidden />
              </span>
              {p}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

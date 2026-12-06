import { Search, X } from 'lucide-react'
import { useEffect, useState, type SubmitEvent } from 'react'
import { useSearchParams } from 'react-router'
import { Button } from '../../components/ui/Button'
import { EmptyState, ErrorState, PageHeader, Pagination, Skeleton } from '../../components/ui/Feedback'
import { SelectField, TextField } from '../../components/ui/Field'
import { t } from '../../i18n'
import { BusinessCard } from './BusinessCard'
import { useCategories, useDiscover } from './queries'

export default function Discover() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const city = params.get('city') ?? ''
  const category = params.get('category') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)

  const [draftQ, setDraftQ] = useState(q)
  const [draftCity, setDraftCity] = useState(city)
  useEffect(() => {
    setDraftQ(q)
    setDraftCity(city)
  }, [q, city])

  const cats = useCategories()
  const list = useDiscover({ q: q || undefined, city: city || undefined, category: category || undefined, page })

  const update = (next: Record<string, string>) => {
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v)
      else p.delete(k)
    }
    if (!('page' in next)) p.delete('page')
    setParams(p)
  }
  const submit = (e: SubmitEvent) => {
    e.preventDefault()
    update({ q: draftQ.trim(), city: draftCity.trim() })
  }
  const filtered = Boolean(q || city || category)

  useEffect(() => {
    document.title = `${t('site.discover.title')} · SLOTTER`
  }, [])

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-10 sm:px-6">
      <PageHeader title={t('site.discover.title')} lead={t('site.discover.lead')} />

      <form onSubmit={submit} role="search" className="surface-flat grid gap-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-[2fr_1fr_1fr_auto] lg:items-end">
        <TextField label={t('site.discover.search')} placeholder={t('site.discover.searchPlaceholder')} value={draftQ} onChange={(e) => setDraftQ(e.target.value)} maxLength={80} />
        <TextField label={t('site.discover.city')} value={draftCity} onChange={(e) => setDraftCity(e.target.value)} maxLength={80} />
        <SelectField label={t('site.discover.category')} value={category} onChange={(e) => update({ category: e.target.value })}>
          <option value="">{t('site.discover.allCategories')}</option>
          {cats.data?.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" icon={<Search className="size-4" aria-hidden />} className="flex-1 lg:flex-none">
            {t('site.discover.apply')}
          </Button>
          {filtered && (
            <Button variant="ghost" icon={<X className="size-4" aria-hidden />} onClick={() => setParams(new URLSearchParams())}>
              <span className="lg:sr-only">{t('site.discover.clear')}</span>
            </Button>
          )}
        </div>
      </form>

      <section aria-live="polite" aria-busy={list.isFetching}>
        {list.isPending ? (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i}>
                <Skeleton className="h-44 rounded-[var(--radius-lg)]" />
              </li>
            ))}
          </ul>
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        ) : list.data.items.length === 0 ? (
          <EmptyState
            title={t('site.discover.noResults')}
            body={t('site.discover.noResultsBody')}
            action={
              filtered ? (
                <Button onClick={() => setParams(new URLSearchParams())}>{t('site.discover.clear')}</Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <p className="mb-4 text-sm text-ink-muted">{list.data.total === 1 ? t('site.discover.oneResult') : t('site.discover.results', { count: list.data.total })}</p>
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {list.data.items.map((b) => (
                <BusinessCard key={b.id} b={b} />
              ))}
            </ul>
            <div className="mt-8">
              <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={(p) => update({ page: String(p) })} />
            </div>
          </>
        )}
      </section>
    </div>
  )
}

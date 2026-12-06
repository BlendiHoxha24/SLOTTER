import { zodResolver } from '@hookform/resolvers/zod'
import { adminBusinessUpdateSchema } from '@slotter/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, ExternalLink, MapPin, Power, PowerOff } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button, buttonClass } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { TextArea } from '../../components/ui/Field'
import { EmptyState, ErrorState, Notice, PageHeader, Pagination, Skeleton } from '../../components/ui/Feedback'
import { useToast } from '../../components/ui/Toast'
import { t } from '../../i18n'
import { errorMessage, get, patch, qs } from '../../lib/api'
import { applyServerErrors } from '../../lib/forms'
import { adminKeys, useAdminTitle, shortDate, useListParams, type AdminBusiness, type AdminPage } from './adminApi'
import { ActivePill, Pill, ResultCount, SearchBox } from './adminUi'

export default function AdminBusinesses() {
  useAdminTitle(t('admin.businesses.title'))
  const { q, page, setQuery, setPage } = useListParams()
  const list = useQuery({
    queryKey: adminKeys.businesses(q, page),
    queryFn: ({ signal }) => get<AdminPage<AdminBusiness>>(`/admin/businesses${qs({ q, page })}`, signal),
    placeholderData: keepPreviousData,
  })
  const [target, setTarget] = useState<AdminBusiness | null>(null)
  const data = list.data

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('admin.businesses.title')} lead={t('admin.businesses.lead')} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <SearchBox value={q} onChange={setQuery} placeholder={t('admin.businesses.searchPlaceholder')} />
        <ResultCount total={data?.total} loading={list.isPending} />
      </div>

      {list.isError ? (
        <div className="surface">
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        </div>
      ) : !data ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label={t('common.states.loading')}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-36 rounded-[var(--radius-lg)]" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <div className="surface">
          {q ? <EmptyState title={t('admin.common.noMatchTitle', { q })} body={t('admin.common.noMatchBody')} /> : <EmptyState icon={<Building2 className="size-7" aria-hidden />} title={t('admin.businesses.emptyTitle')} body={t('admin.businesses.emptyBody')} />}
        </div>
      ) : (
        <div className={list.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined} aria-busy={list.isFetching || undefined}>
          <ul className="flex flex-col gap-3">
            {data.items.map((b) => (
              <BusinessRow key={b.id} b={b} onToggle={() => setTarget(b)} />
            ))}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </div>
      )}

      {target && <ModerationDialog key={target.id} business={target} onClose={() => setTarget(null)} />}
    </div>
  )
}

function BusinessRow({ b, onToggle }: { b: AdminBusiness; onToggle: () => void }) {
  const published = b.status === 'PUBLISHED'
  return (
    <li className="surface-flat flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-start lg:justify-between">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h2 className="text-xl leading-tight text-ink">{b.name}</h2>
          <div className="flex flex-wrap gap-1.5">
            {published ? <Pill tone="info">{t('admin.businesses.published')}</Pill> : <Pill tone="neutral">{t('admin.businesses.draft')}</Pill>}
            <ActivePill active={b.isActive} />
            {b.isDemo && <Pill tone="neutral">{t('admin.demo')}</Pill>}
          </div>
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
          <span>{b.category?.name ?? t('admin.businesses.noCategory')}</span>
          {b.city && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" aria-hidden />
              {b.city}
            </span>
          )}
          <span className="font-mono text-xs">/b/{b.slug}</span>
        </p>
        <p className="text-sm text-ink-soft">
          <span className="text-ink-muted">{t('admin.businesses.owners')}: </span>
          {b.owners.length ? b.owners.map((o) => `${o.name} (${o.email})`).join(', ') : t('admin.businesses.noOwner')}
        </p>
        <p className="tabular text-sm text-ink-muted">
          {t('admin.businesses.services', { count: b.counts.services })} · {t('admin.businesses.staff', { count: b.counts.staff })} · {t('admin.businesses.appointments', { count: b.counts.appointments })} · {t('admin.businesses.created', { date: shortDate(b.createdAt) })}
        </p>
        {!b.isActive && b.deactivatedReason && <p className="mt-1 rounded-[var(--radius-sm)] bg-rejected-tint px-3 py-2 text-sm text-rejected">{t('admin.businesses.reasonShown', { reason: b.deactivatedReason })}</p>}
      </div>
      <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
        {published && b.isActive && (
          <a href={`/b/${b.slug}`} target="_blank" rel="noreferrer" className={buttonClass('ghost')} aria-label={t('admin.businesses.viewPublicFor', { name: b.name })}>
            <ExternalLink className="size-4" aria-hidden />
            {t('admin.businesses.viewPublic')}
          </a>
        )}
        {b.isActive ? (
          <Button variant="danger" onClick={onToggle} icon={<PowerOff className="size-4" aria-hidden />} aria-label={`${t('admin.businesses.deactivate')} ${b.name}`}>
            {t('admin.businesses.deactivate')}
          </Button>
        ) : (
          <Button onClick={onToggle} icon={<Power className="size-4" aria-hidden />} aria-label={`${t('admin.businesses.reactivate')} ${b.name}`}>
            {t('admin.businesses.reactivate')}
          </Button>
        )}
      </div>
    </li>
  )
}

const deactivateSchema = adminBusinessUpdateSchema.extend({
  reason: z.string().trim().min(3, t('admin.businesses.reasonRequired')).max(300),
})

function ModerationDialog({ business, onClose }: { business: AdminBusiness; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const name = business.name
  const deactivating = business.isActive
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm({ resolver: zodResolver(deactivateSchema), defaultValues: { isActive: false, reason: '' } })

  const mutation = useMutation({
    mutationFn: (body: { isActive: boolean; reason: string }) => patch<{ ok: true }>(`/admin/businesses/${business.id}`, body),
    onSuccess: (_r, body) => {
      qc.invalidateQueries({ queryKey: ['admin', 'businesses'] })
      qc.invalidateQueries({ queryKey: adminKeys.stats })
      qc.invalidateQueries({ queryKey: adminKeys.audit })
      toast.show(body.isActive ? t('admin.businesses.reactivatedToast', { name }) : t('admin.businesses.deactivatedToast', { name }))
      onClose()
    },
  })

  if (!deactivating) {
    return (
      <Dialog
        open
        onClose={onClose}
        size="sm"
        title={t('admin.businesses.reactivateTitle', { name })}
        footer={
          <>
            <Button onClick={onClose}>{t('common.actions.cancel')}</Button>
            <Button variant="primary" loading={mutation.isPending} onClick={() => mutation.mutate({ isActive: true, reason: '' })} icon={<Power className="size-4" aria-hidden />}>
              {t('admin.businesses.reactivate')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-ink-soft">{t('admin.businesses.reactivateBody', { name })}</p>
          {business.deactivatedReason && <p className="text-sm text-ink-muted">{t('admin.businesses.reasonShown', { reason: business.deactivatedReason })}</p>}
          {mutation.isError && <Notice tone="error">{errorMessage(mutation.error)}</Notice>}
        </div>
      </Dialog>
    )
  }

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await mutation.mutateAsync({ isActive: false, reason: values.reason })
    } catch (e) {
      setFormError(applyServerErrors(e, form.setError, ['reason']))
    }
  })

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('admin.businesses.deactivateTitle', { name })}
      footer={
        <>
          <Button onClick={onClose}>{t('common.actions.cancel')}</Button>
          <Button type="submit" form="deactivate-form" variant="danger" loading={mutation.isPending} icon={<PowerOff className="size-4" aria-hidden />}>
            {t('admin.businesses.deactivate')}
          </Button>
        </>
      }
    >
      <form id="deactivate-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-ink-soft">{t('admin.businesses.deactivateBody', { name })}</p>
        <TextArea label={t('admin.businesses.reasonLabel')} hint={t('admin.businesses.reasonHint')} error={form.formState.errors.reason?.message} maxLength={300} rows={3} autoFocus {...form.register('reason')} />
        {formError && <Notice tone="error">{formError}</Notice>}
      </form>
    </Dialog>
  )
}

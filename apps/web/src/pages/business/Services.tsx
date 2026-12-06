import { zodResolver } from '@hookform/resolvers/zod'
import { serviceSchema } from '@slotter/shared'
import { Pencil, Plus, Scissors, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { EmptyState, Notice, PageHeader } from '../../components/ui/Feedback'
import { Checkbox, TextArea, TextField, Toggle } from '../../components/ui/Field'
import { t } from '../../i18n'
import { del, patch, post } from '../../lib/api'
import { duration, money } from '../../lib/format'
import { applyServerErrors } from '../../lib/forms'
import { manageUrl, useBizMutation, useResources, useServices, useStaff, type ResourceRow, type ServiceRow, type StaffRow } from './api'
import { ConfirmDialog, NoAccess, Pill, QueryView } from './ui'
import { cents, useBizZone, useIsOwner } from './util'

export default function Services() {
  const owner = useIsOwner()
  const services = useServices()
  const staff = useStaff()
  const resources = useResources()
  const { currency } = useBizZone()
  const [editing, setEditing] = useState<ServiceRow | 'new' | null>(null)
  const [deleting, setDeleting] = useState<ServiceRow | null>(null)
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null)
  const remove = useBizMutation((id: string, bid) => del<{ result: 'retired' | 'deleted'; message?: string }>(manageUrl(bid, `/services/${id}`)), {
    success: (r) => (r.result === 'deleted' ? t('business.services.deleted') : t('business.services.retired')),
  })
  if (!owner) return <NoAccess text={t('business.common.ownerOnly')} />

  const staffById = new Map((staff.data ?? []).map((s) => [s.id, s.displayName]))
  const resById = new Map((resources.data ?? []).map((r) => [r.id, r.name]))

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('business.services.title')}
        lead={t('business.services.lead')}
        actions={
          <Button variant="primary" icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditing('new')}>
            {t('business.services.add')}
          </Button>
        }
      />
      {deleteNotice && (
        <Notice tone="info" title={t('business.services.retiredTitle')}>
          {deleteNotice}
        </Notice>
      )}
      <QueryView query={services}>
        {(rows) =>
          rows.length === 0 ? (
            <div className="surface">
              <EmptyState icon={<Scissors className="size-7" aria-hidden />} title={t('business.services.empty')} body={t('business.services.emptyBody')} />
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {rows.map((s) => (
                <li key={s.id} className="surface flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl text-ink">{s.name}</h2>
                      {!s.isActive && <Pill>{t('business.common.inactive')}</Pill>}
                    </div>
                    {s.description && <p className="mt-1 text-sm text-ink-muted">{s.description}</p>}
                    <p className="tabular mt-2 text-sm text-ink-soft">
                      {duration(s.durationMin)} · {money(s.priceCents, currency)}
                      {s.prepMin > 0 && ` · ${t('business.services.prepShort', { n: s.prepMin })}`}
                      {s.bufferMin > 0 && ` · ${t('business.services.bufferShort', { n: s.bufferMin })}`}
                    </p>
                    <p className="mt-2 text-sm text-ink-muted">
                      {s.staffIds.length ? t('business.services.byStaff', { names: s.staffIds.map((id) => staffById.get(id) ?? '…').join(', ') }) : t('business.services.noStaff')}
                    </p>
                    {s.resourceIds.length > 0 && <p className="text-sm text-ink-muted">{t('business.services.needs', { names: s.resourceIds.map((id) => resById.get(id) ?? '…').join(', ') })}</p>}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button size="sm" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(s)} aria-label={t('business.services.editNamed', { name: s.name })}>
                      {t('common.actions.edit')}
                    </Button>
                    <Button size="sm" variant="ghost" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setDeleting(s)} aria-label={t('business.services.deleteNamed', { name: s.name })}>
                      {t('common.actions.delete')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>

      {editing && <ServiceDialog service={editing === 'new' ? null : editing} staff={staff.data ?? []} resources={resources.data ?? []} currency={currency} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('business.services.deleteTitle', { name: deleting?.name ?? '' })}
        body={deleting && deleting.appointmentCount > 0 ? t('business.services.deleteHasBookings', { n: deleting.appointmentCount }) : t('business.services.deleteBody')}
        confirmLabel={t('common.actions.delete')}
        danger
        loading={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: (r) => {
              setDeleting(null)
              setDeleteNotice(r.result === 'retired' ? (r.message ?? t('business.services.retired')) : null)
            },
          })
        }
      />
    </div>
  )
}

const serviceFormSchema = serviceSchema.omit({ priceCents: true, staffIds: true, resourceIds: true }).extend({
  price: z.number({ error: 'Enter a price' }).min(0, 'Price cannot be negative').max(100_000),
  staffIds: z.array(z.string()),
  resourceIds: z.array(z.string()),
})
type ServiceForm = z.input<typeof serviceFormSchema>
const SERVICE_FIELDS = ['name', 'description', 'durationMin', 'price', 'prepMin', 'bufferMin', 'isActive', 'sortOrder', 'staffIds', 'resourceIds'] as const

function ServiceDialog({ service, staff, resources, currency, onClose }: { service: ServiceRow | null; staff: StaffRow[]; resources: ResourceRow[]; currency: string; onClose: () => void }) {
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm({
    resolver: zodResolver(serviceFormSchema),
    defaultValues: {
      name: service?.name ?? '',
      description: service?.description ?? '',
      durationMin: service?.durationMin ?? 30,
      price: service ? service.priceCents / 100 : 0,
      prepMin: service?.prepMin ?? 0,
      bufferMin: service?.bufferMin ?? 0,
      isActive: service?.isActive ?? true,
      sortOrder: service?.sortOrder ?? 0,
      staffIds: service?.staffIds ?? staff.filter((s) => s.isActive).map((s) => s.id),
      resourceIds: service?.resourceIds ?? [],
    } satisfies ServiceForm,
  })
  const save = useBizMutation(
    (v: z.output<typeof serviceFormSchema>, bid) => {
      const { price, ...rest } = v
      const body = { ...rest, priceCents: cents(price) }
      return service ? patch(manageUrl(bid, `/services/${service.id}`), body) : post(manageUrl(bid, '/services'), body)
    },
    { success: service ? t('business.services.saved') : t('business.services.created'), quiet: true },
  )
  const { register, handleSubmit, formState, control, setValue } = form
  const errors = formState.errors
  const [staffIds, resourceIds] = useWatch({ control, name: ['staffIds', 'resourceIds'] })
  const toggle = (field: 'staffIds' | 'resourceIds', list: string[], id: string, on: boolean) => setValue(field, on ? [...list, id] : list.filter((x) => x !== id), { shouldDirty: true })

  const onSubmit = handleSubmit((v) => {
    setFormError(null)
    save.mutate(v, {
      onSuccess: onClose,
      onError: (e) => {
        // The API names the price field priceCents; show it on the price input.
        const msg = applyServerErrors(e, (path, err) => form.setError((path === 'priceCents' ? 'price' : path) as Parameters<typeof form.setError>[0], err), [...SERVICE_FIELDS, 'priceCents'])
        setFormError(msg)
      },
    })
  })

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={service ? t('business.services.editTitle') : t('business.services.addTitle')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.actions.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="service-form" loading={save.isPending}>
            {t('common.actions.save')}
          </Button>
        </>
      }
    >
      <form id="service-form" onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {formError && <Notice tone="error">{formError}</Notice>}
        <TextField label={t('business.services.name')} {...register('name')} error={errors.name?.message} autoComplete="off" />
        <TextArea label={t('business.services.description')} optional {...register('description')} error={errors.description?.message} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t('business.services.duration')} type="number" inputMode="numeric" min={5} max={720} step={5} {...register('durationMin', { valueAsNumber: true })} error={errors.durationMin?.message} />
          <TextField label={t('business.services.price', { currency })} type="number" inputMode="decimal" min={0} step="0.01" {...register('price', { valueAsNumber: true })} error={errors.price?.message} hint={t('business.services.priceHint')} />
          <TextField label={t('business.services.prep')} type="number" inputMode="numeric" min={0} max={240} {...register('prepMin', { valueAsNumber: true })} error={errors.prepMin?.message} hint={t('business.services.prepHint')} />
          <TextField label={t('business.services.buffer')} type="number" inputMode="numeric" min={0} max={240} {...register('bufferMin', { valueAsNumber: true })} error={errors.bufferMin?.message} hint={t('business.services.bufferHint')} />
          <TextField label={t('business.services.order')} type="number" min={0} max={1000} {...register('sortOrder', { valueAsNumber: true })} error={errors.sortOrder?.message} hint={t('business.staff.orderHint')} />
        </div>
        <Toggle label={t('business.services.active')} description={t('business.services.activeHint')} {...register('isActive')} />
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium text-ink-soft">{t('business.services.staffLegend')}</legend>
          {staff.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('business.services.noStaffYet')}</p>
          ) : (
            staff.map((s) => (
              <Checkbox key={s.id} className="min-h-11" label={s.isActive ? s.displayName : `${s.displayName} (${t('business.common.inactive')})`} checked={staffIds.includes(s.id)} onChange={(e) => toggle('staffIds', staffIds, s.id, e.target.checked)} />
            ))
          )}
          {errors.staffIds?.message && <p className="text-xs font-medium text-rejected">{errors.staffIds.message}</p>}
        </fieldset>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium text-ink-soft">{t('business.services.resourcesLegend')}</legend>
          <p className="mb-1 text-xs text-ink-muted">{t('business.services.resourcesHint')}</p>
          {resources.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('business.services.noResources')}</p>
          ) : (
            resources.map((r) => (
              <Checkbox key={r.id} className="min-h-11" label={r.isActive ? r.name : `${r.name} (${t('business.common.inactive')})`} checked={resourceIds.includes(r.id)} onChange={(e) => toggle('resourceIds', resourceIds, r.id, e.target.checked)} />
            ))
          )}
        </fieldset>
      </form>
    </Dialog>
  )
}

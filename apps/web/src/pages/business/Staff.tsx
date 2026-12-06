import { zodResolver } from '@hookform/resolvers/zod'
import { staffSchema } from '@slotter/shared'
import { Link2, Pencil, Plus, UserMinus, Users } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { EmptyState, Notice, PageHeader } from '../../components/ui/Feedback'
import { Checkbox, TextArea, TextField, Toggle } from '../../components/ui/Field'
import { t } from '../../i18n'
import { del, patch, post, put } from '../../lib/api'
import { longDate } from '../../lib/format'
import { applyServerErrors } from '../../lib/forms'
import { bizKey, manageUrl, useBizId, useBizMutation, useServices, useStaff, type ServiceRow, type StaffRow } from './api'
import { ConfirmDialog, CopyField, NoAccess, Pill, QueryView } from './ui'
import { useBizZone, useIsOwner } from './util'

export default function Staff() {
  const owner = useIsOwner()
  const staff = useStaff()
  const services = useServices()
  const [editing, setEditing] = useState<StaffRow | 'new' | null>(null)
  if (!owner) return <NoAccess text={t('business.common.ownerOnly')} />

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('business.staff.title')}
        lead={t('business.staff.lead')}
        actions={
          <Button variant="primary" icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditing('new')}>
            {t('business.staff.add')}
          </Button>
        }
      />
      <QueryView query={staff}>
        {(rows) =>
          rows.length === 0 ? (
            <div className="surface">
              <EmptyState icon={<Users className="size-7" aria-hidden />} title={t('business.staff.empty')} body={t('business.staff.emptyBody')} />
            </div>
          ) : (
            <ul className="grid gap-4 lg:grid-cols-2">
              {rows.map((s) => (
                <StaffCard key={s.id} s={s} services={services.data ?? []} onEdit={() => setEditing(s)} />
              ))}
            </ul>
          )
        }
      </QueryView>
      {editing && <StaffDialog staff={editing === 'new' ? null : editing} services={services.data ?? []} onClose={() => setEditing(null)} />}
    </div>
  )
}

function StaffCard({ s, services, onEdit }: { s: StaffRow; services: ServiceRow[]; onEdit: () => void }) {
  const { zone } = useBizZone()
  const [invite, setInvite] = useState<{ url: string; expiresAt: string } | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const names = services.filter((x) => s.serviceIds.includes(x.id)).map((x) => x.name)

  const update = useBizMutation((body: Record<string, boolean>, bid) => patch(manageUrl(bid, `/staff/${s.id}`), body), { success: t('business.staff.saved') })
  const createInvite = useBizMutation((_: void, bid) => post<{ url: string; expiresAt: string }>(manageUrl(bid, `/staff/${s.id}/invite`)), { success: t('business.staff.inviteCreated') })
  const removeAccess = useBizMutation((_: void, bid) => del(manageUrl(bid, `/staff/${s.id}/access`)), { success: t('business.staff.accessRemoved') })

  return (
    <li className="surface flex flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-xl text-ink">{s.displayName}</h2>
          {s.title && <p className="text-sm text-ink-muted">{s.title}</p>}
        </div>
        <Button size="sm" variant="ghost" icon={<Pencil className="size-4" aria-hidden />} onClick={onEdit} aria-label={t('business.staff.editNamed', { name: s.displayName })}>
          {t('common.actions.edit')}
        </Button>
      </div>

      <Toggle label={t('business.staff.active')} description={t('business.staff.activeHint')} checked={s.isActive} disabled={update.isPending} onChange={(e) => update.mutate({ isActive: e.target.checked })} />

      <div>
        <p className="mb-1.5 text-sm font-medium text-ink-soft">{t('business.staff.services')}</p>
        {names.length ? (
          <div className="flex flex-wrap gap-1.5">
            {names.map((n) => (
              <Pill key={n}>{n}</Pill>
            ))}
          </div>
        ) : (
          <p className="text-sm text-ink-muted">{t('business.staff.noServices')}</p>
        )}
      </div>

      <div className="surface-flat flex flex-col gap-3 p-4">
        <p className="text-sm font-medium text-ink-soft">{t('business.staff.login')}</p>
        {s.account ? (
          <>
            <p className="text-sm text-ink">
              {t('business.staff.linkedTo', { name: s.account.name, email: s.account.email })} <Pill>{s.account.role === 'OWNER' ? t('business.layout.roleOwner') : t('business.layout.roleStaff')}</Pill>
            </p>
            {s.account.role === 'STAFF' && (
              <>
                <Toggle label={t('business.staff.permAll')} description={t('business.staff.permAllHint')} checked={s.account.canManageAllAppointments} disabled={update.isPending} onChange={(e) => update.mutate({ canManageAllAppointments: e.target.checked })} />
                <Toggle label={t('business.staff.permCustomers')} description={t('business.staff.permCustomersHint')} checked={s.account.canViewCustomers} disabled={update.isPending} onChange={(e) => update.mutate({ canViewCustomers: e.target.checked })} />
                <div>
                  <Button size="sm" variant="danger" icon={<UserMinus className="size-4" aria-hidden />} onClick={() => setConfirmRemove(true)}>
                    {t('business.staff.removeAccess')}
                  </Button>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-ink-muted">{s.pendingInviteExpiresAt ? t('business.staff.invitePending', { date: longDate(s.pendingInviteExpiresAt, zone) }) : t('business.staff.noLogin')}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" icon={<Link2 className="size-4" aria-hidden />} loading={createInvite.isPending} onClick={() => createInvite.mutate(undefined, { onSuccess: (r) => setInvite(r) })}>
                {s.pendingInviteExpiresAt ? t('business.staff.newInvite') : t('business.staff.createInvite')}
              </Button>
              {s.pendingInviteExpiresAt && (
                <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(true)}>
                  {t('business.staff.revokeInvite')}
                </Button>
              )}
            </div>
          </>
        )}
      </div>

      <Dialog open={Boolean(invite)} onClose={() => setInvite(null)} title={t('business.staff.inviteTitle', { name: s.displayName })} description={t('business.staff.inviteLead')} footer={<Button onClick={() => setInvite(null)}>{t('common.actions.close')}</Button>}>
        {invite && (
          <div className="flex flex-col gap-4">
            <CopyField label={t('business.staff.inviteLink')} value={invite.url} />
            <p className="text-sm text-ink-muted">{t('business.staff.inviteExpires', { date: longDate(invite.expiresAt, zone) })}</p>
            <Notice>{t('business.staff.inviteHowTo')}</Notice>
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title={s.account ? t('business.staff.removeTitle', { name: s.displayName }) : t('business.staff.revokeInvite')}
        body={s.account ? t('business.staff.removeBody') : t('business.staff.revokeBody')}
        confirmLabel={s.account ? t('business.staff.removeAccess') : t('business.staff.revokeInvite')}
        danger
        loading={removeAccess.isPending}
        onConfirm={() => removeAccess.mutate(undefined, { onSuccess: () => setConfirmRemove(false) })}
      />
    </li>
  )
}

const staffFormSchema = staffSchema.extend({ serviceIds: z.array(z.string()) })
type StaffForm = z.input<typeof staffFormSchema>
const STAFF_FIELDS = ['displayName', 'title', 'bio', 'isActive', 'sortOrder'] as const

function StaffDialog({ staff, services, onClose }: { staff: StaffRow | null; services: ServiceRow[]; onClose: () => void }) {
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm({
    resolver: zodResolver(staffFormSchema),
    defaultValues: {
      displayName: staff?.displayName ?? '',
      title: staff?.title ?? '',
      bio: staff?.bio ?? '',
      isActive: staff?.isActive ?? true,
      sortOrder: staff?.sortOrder ?? 0,
      serviceIds: staff?.serviceIds ?? [],
    } satisfies StaffForm,
  })
  // Once POST /staff succeeds the member exists: a retry after a failed services PUT must update
  // that member instead of creating a second one.
  const [createdId, setCreatedId] = useState<string | null>(null)
  const bizId = useBizId()
  const qc = useQueryClient()
  const save = useBizMutation(
    async (v: z.output<typeof staffFormSchema>, bid) => {
      const { serviceIds, ...profile } = v
      let id = staff?.id ?? createdId
      if (id) {
        if (staff) await patch(manageUrl(bid, `/staff/${id}`), profile)
      } else {
        id = (await post<{ id: string }>(manageUrl(bid, '/staff'), profile)).id
        setCreatedId(id)
      }
      await put(manageUrl(bid, `/staff/${id}/services`), { serviceIds })
    },
    { success: staff ? t('business.staff.saved') : t('business.staff.created'), quiet: true },
  )
  const { register, handleSubmit, formState, control, setValue } = form
  const selected = useWatch({ control, name: 'serviceIds' })
  const errors = formState.errors

  const onSubmit = handleSubmit((v) => {
    setFormError(null)
    save.mutate(v, {
      onSuccess: onClose,
      onError: (e) => {
        setFormError(applyServerErrors(e, form.setError, STAFF_FIELDS))
        // A partial save (member created, services not) still changed the list.
        void qc.invalidateQueries({ queryKey: bizKey(bizId) })
      },
    })
  })

  return (
    <Dialog
      open
      onClose={onClose}
      title={staff ? t('business.staff.editTitle') : t('business.staff.addTitle')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.actions.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="staff-form" loading={save.isPending}>
            {t('common.actions.save')}
          </Button>
        </>
      }
    >
      <form id="staff-form" onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {formError && <Notice tone="error">{formError}</Notice>}
        <TextField label={t('business.staff.name')} {...register('displayName')} error={errors.displayName?.message} autoComplete="off" />
        <TextField label={t('business.staff.jobTitle')} optional {...register('title')} error={errors.title?.message} />
        <TextArea label={t('business.staff.bio')} optional {...register('bio')} error={errors.bio?.message} hint={t('business.staff.bioHint')} />
        <TextField label={t('business.staff.order')} type="number" min={0} max={1000} {...register('sortOrder', { valueAsNumber: true })} error={errors.sortOrder?.message} hint={t('business.staff.orderHint')} className="max-w-32" />
        <Toggle label={t('business.staff.active')} description={t('business.staff.activeHint')} {...register('isActive')} />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-ink-soft">{t('business.staff.services')}</legend>
          {services.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('business.staff.noServicesYet')}</p>
          ) : (
            services.map((sv) => (
              <Checkbox
                key={sv.id}
                className="min-h-11"
                label={
                  <>
                    {sv.name}
                    {!sv.isActive && <span className="text-ink-muted"> ({t('business.common.inactive')})</span>}
                  </>
                }
                checked={selected.includes(sv.id)}
                onChange={(e) => setValue('serviceIds', e.target.checked ? [...selected, sv.id] : selected.filter((x) => x !== sv.id), { shouldDirty: true })}
              />
            ))
          )}
        </fieldset>
      </form>
    </Dialog>
  )
}

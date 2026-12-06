import { zodResolver } from '@hookform/resolvers/zod'
import { resourceSchema } from '@slotter/shared'
import { Boxes, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { EmptyState, Notice, PageHeader } from '../../components/ui/Feedback'
import { SelectField, TextField, Toggle } from '../../components/ui/Field'
import { t } from '../../i18n'
import { del, patch, post } from '../../lib/api'
import { applyServerErrors } from '../../lib/forms'
import { manageUrl, useBizId, useBizMutation, useResources, useServices, type ResourceRow } from './api'
import { ConfirmDialog, NoAccess, Pill, QueryView } from './ui'
import { useIsOwner } from './util'

const KINDS = ['room', 'equipment', 'chair', 'other'] as const

export default function Resources() {
  const owner = useIsOwner()
  const bid = useBizId()
  const resources = useResources()
  const services = useServices()
  const [editing, setEditing] = useState<ResourceRow | 'new' | null>(null)
  const [deleting, setDeleting] = useState<ResourceRow | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const update = useBizMutation(({ id, isActive }: { id: string; isActive: boolean }, b) => patch(manageUrl(b, `/resources/${id}`), { isActive }), { success: t('business.resources.saved') })
  const remove = useBizMutation((id: string, b) => del<{ result: 'deactivated' | 'deleted'; message?: string }>(manageUrl(b, `/resources/${id}`)), {
    success: (r) => (r.result === 'deleted' ? t('business.resources.deleted') : t('business.resources.deactivated')),
  })
  if (!owner) return <NoAccess text={t('business.common.ownerOnly')} />
  const svcName = new Map((services.data ?? []).map((s) => [s.id, s.name]))

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('business.resources.title')}
        lead={t('business.resources.lead')}
        actions={
          <Button variant="primary" icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditing('new')}>
            {t('business.resources.add')}
          </Button>
        }
      />
      <Notice>{t('business.resources.explain')}</Notice>
      {notice && <Notice title={t('business.resources.deactivatedTitle')}>{notice}</Notice>}
      <QueryView query={resources}>
        {(rows) =>
          rows.length === 0 ? (
            <div className="surface">
              <EmptyState icon={<Boxes className="size-7" aria-hidden />} title={t('business.resources.empty')} body={t('business.resources.emptyBody')} />
            </div>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2">
              {rows.map((r) => (
                <li key={r.id} className="surface flex flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate text-xl text-ink">{r.name}</h2>
                      <p className="text-sm text-ink-muted">{kindLabel(r.kind)}</p>
                    </div>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(r)} aria-label={t('business.resources.editNamed', { name: r.name })}>
                        {t('common.actions.edit')}
                      </Button>
                      <Button size="sm" variant="ghost" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setDeleting(r)} aria-label={t('business.resources.deleteNamed', { name: r.name })}>
                        {t('common.actions.delete')}
                      </Button>
                    </div>
                  </div>
                  <Toggle label={t('business.resources.active')} description={t('business.resources.activeHint')} checked={r.isActive} disabled={update.isPending} onChange={(e) => update.mutate({ id: r.id, isActive: e.target.checked })} />
                  <div>
                    <p className="mb-1.5 text-sm font-medium text-ink-soft">{t('business.resources.usedBy')}</p>
                    {r.serviceIds.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {r.serviceIds.map((id) => (
                          <Pill key={id}>{svcName.get(id) ?? '…'}</Pill>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-ink-muted">{t('business.resources.noServices')}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
      <p className="text-sm text-ink-muted">
        {t('business.resources.linkHint')}{' '}
        <ButtonLink to={`/biz/${bid}/services`} variant="ghost" size="sm">
          {t('business.resources.goServices')}
        </ButtonLink>
      </p>

      {editing && <ResourceDialog resource={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('business.resources.deleteTitle', { name: deleting?.name ?? '' })}
        body={t('business.resources.deleteBody')}
        confirmLabel={t('common.actions.delete')}
        danger
        loading={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: (r) => {
              setDeleting(null)
              setNotice(r.result === 'deactivated' ? (r.message ?? t('business.resources.deactivated')) : null)
            },
          })
        }
      />
    </div>
  )
}

function kindLabel(kind: string) {
  return (KINDS as readonly string[]).includes(kind) ? t(`business.resources.kinds.${kind as (typeof KINDS)[number]}`) : kind
}

const RES_FIELDS = ['name', 'kind', 'isActive'] as const

function ResourceDialog({ resource, onClose }: { resource: ResourceRow | null; onClose: () => void }) {
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm({ resolver: zodResolver(resourceSchema), defaultValues: { name: resource?.name ?? '', kind: resource?.kind ?? 'room', isActive: resource?.isActive ?? true } })
  const save = useBizMutation(
    (v: { name: string; kind: string; isActive: boolean }, bid) => (resource ? patch(manageUrl(bid, `/resources/${resource.id}`), v) : post(manageUrl(bid, '/resources'), v)),
    { success: resource ? t('business.resources.saved') : t('business.resources.created'), quiet: true },
  )
  const { register, handleSubmit, formState } = form
  const custom = resource && !(KINDS as readonly string[]).includes(resource.kind)
  return (
    <Dialog
      open
      onClose={onClose}
      title={resource ? t('business.resources.editTitle') : t('business.resources.addTitle')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.actions.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="resource-form" loading={save.isPending}>
            {t('common.actions.save')}
          </Button>
        </>
      }
    >
      <form
        id="resource-form"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={handleSubmit((v) => {
          setFormError(null)
          save.mutate(v, { onSuccess: onClose, onError: (e) => setFormError(applyServerErrors(e, form.setError, RES_FIELDS)) })
        })}
      >
        {formError && <Notice tone="error">{formError}</Notice>}
        <TextField label={t('business.resources.name')} placeholder={t('business.resources.namePlaceholder')} {...register('name')} error={formState.errors.name?.message} autoComplete="off" />
        <SelectField label={t('business.resources.kind')} {...register('kind')} error={formState.errors.kind?.message}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`business.resources.kinds.${k}`)}
            </option>
          ))}
          {custom && <option value={resource.kind}>{resource.kind}</option>}
        </SelectField>
        <Toggle label={t('business.resources.active')} description={t('business.resources.activeHint')} {...register('isActive')} />
      </form>
    </Dialog>
  )
}

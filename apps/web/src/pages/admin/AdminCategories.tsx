import { zodResolver } from '@hookform/resolvers/zod'
import { categorySchema, slugify } from '@slotter/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Tags, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { TextField, Toggle } from '../../components/ui/Field'
import { EmptyState, ErrorState, Notice, PageHeader, Skeleton } from '../../components/ui/Feedback'
import { useToast } from '../../components/ui/Toast'
import { t } from '../../i18n'
import { ApiError, get, patch, post } from '../../lib/api'
import { applyServerErrors } from '../../lib/forms'
import { adminKeys, useAdminTitle, plural, type AdminCategory } from './adminApi'
import { Pill } from './adminUi'

type Editing = { mode: 'create'; nextOrder: number } | { mode: 'edit'; category: AdminCategory }

export default function AdminCategories() {
  useAdminTitle(t('admin.categories.title'))
  const list = useQuery({ queryKey: adminKeys.categories, queryFn: ({ signal }) => get<AdminCategory[]>('/admin/categories', signal) })
  const [editing, setEditing] = useState<Editing | null>(null)
  const rows = list.data ?? []
  const nextOrder = rows.length ? Math.max(...rows.map((c) => c.sortOrder)) + 1 : 0

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('admin.categories.title')}
        lead={t('admin.categories.lead')}
        actions={
          <Button variant="primary" onClick={() => setEditing({ mode: 'create', nextOrder })} icon={<Plus className="size-4" aria-hidden />} disabled={list.isPending}>
            {t('admin.categories.add')}
          </Button>
        }
      />

      {list.isError ? (
        <div className="surface">
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        </div>
      ) : list.isPending ? (
        <div className="surface flex flex-col gap-4 p-5" aria-busy="true" aria-label={t('common.states.loading')}>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="surface">
          <EmptyState
            icon={<Tags className="size-7" aria-hidden />}
            title={t('admin.categories.emptyTitle')}
            body={t('admin.categories.emptyBody')}
          />
        </div>
      ) : (
        <>
          <div className="surface hidden overflow-hidden md:block">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">{t('admin.categories.title')}</caption>
              <thead>
                <tr className="border-b border-[rgb(70_52_34/0.1)] text-left text-ink-muted">
                  <th scope="col" className="w-20 py-3 pl-5 pr-3 font-medium">{t('admin.categories.order')}</th>
                  <th scope="col" className="px-3 py-3 font-medium">{t('admin.categories.name')}</th>
                  <th scope="col" className="px-3 py-3 font-medium">{t('admin.categories.businessCount')}</th>
                  <th scope="col" className="px-3 py-3 font-medium">{t('admin.categories.status')}</th>
                  <th scope="col" className="py-3 pl-3 pr-5 text-right font-medium"><span className="sr-only">{t('admin.common.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="border-b border-[rgb(70_52_34/0.06)] last:border-0">
                    <td className="tabular py-3 pl-5 pr-3 text-ink-muted">{c.sortOrder}</td>
                    <th scope="row" className="px-3 py-3 text-left font-normal">
                      <span className="block font-medium text-ink">{c.name}</span>
                      <span className="block font-mono text-xs text-ink-muted">{c.slug}</span>
                    </th>
                    <td className="tabular px-3 py-3 text-ink-soft">{c.businessCount}</td>
                    <td className="px-3 py-3"><CategoryState active={c.isActive} /></td>
                    <td className="py-3 pl-3 pr-5 text-right">
                      <Button onClick={() => setEditing({ mode: 'edit', category: c })} icon={<Pencil className="size-4" aria-hidden />} aria-label={t('admin.categories.editFor', { name: c.name })}>
                        {t('admin.categories.edit')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col gap-3 md:hidden">
            {rows.map((c) => (
              <li key={c.id} className="surface-flat flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{c.name}</p>
                  <p className="text-xs text-ink-muted">
                    <span className="font-mono">{c.slug}</span>
                    <span className="tabular"> · {t('admin.categories.order')} {c.sortOrder}</span>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                    <CategoryState active={c.isActive} />
                    <span className="tabular">{plural(c.businessCount, t('admin.categories.businessCountOne'), t('admin.categories.businessCountValue', { count: c.businessCount }))}</span>
                  </div>
                </div>
                <Button onClick={() => setEditing({ mode: 'edit', category: c })} icon={<Pencil className="size-4" aria-hidden />} aria-label={t('admin.categories.editFor', { name: c.name })}>
                  {t('admin.categories.edit')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}

      {editing && <CategoryDialog key={editing.mode === 'edit' ? editing.category.id : 'new'} editing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function CategoryState({ active }: { active: boolean }) {
  return active ? <Pill tone="good">{t('admin.common.active')}</Pill> : <Pill tone="neutral">{t('admin.common.hidden')}</Pill>
}

const FIELDS = ['name', 'slug', 'isActive', 'sortOrder'] as const

function CategoryDialog({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const existing = editing.mode === 'edit' ? editing.category : null
  // A new category follows its name until the slug is edited by hand; an existing slug never changes by itself.
  const [slugFollowsName, setSlugFollowsName] = useState(!existing)
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm({
    resolver: zodResolver(categorySchema),
    defaultValues: existing
      ? { name: existing.name, slug: existing.slug, isActive: existing.isActive, sortOrder: existing.sortOrder }
      : { name: '', slug: '', isActive: true, sortOrder: editing.mode === 'create' ? editing.nextOrder : 0 },
  })
  const { errors, isSubmitting } = form.formState

  const save = useMutation({
    mutationFn: (body: { name: string; slug: string; isActive: boolean; sortOrder: number }) =>
      existing ? patch<unknown>(`/admin/categories/${existing.id}`, body) : post<unknown>('/admin/categories', body),
  })

  const nameField = form.register('name', {
    onChange: (e: { target: { value: string } }) => {
      if (slugFollowsName) form.setValue('slug', slugify(e.target.value), { shouldValidate: form.formState.isSubmitted })
    },
  })
  const slugField = form.register('slug', { onChange: () => setSlugFollowsName(false) })

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await save.mutateAsync(values)
      qc.invalidateQueries({ queryKey: adminKeys.categories })
      qc.invalidateQueries({ queryKey: adminKeys.stats })
      qc.invalidateQueries({ queryKey: adminKeys.audit })
      // Public discovery lists categories too.
      qc.invalidateQueries({ queryKey: ['categories'] })
      toast.show(existing ? t('admin.categories.updated', { name: values.name }) : t('admin.categories.created', { name: values.name }))
      onClose()
    } catch (e) {
      if (e instanceof ApiError && e.code === 'SLUG_TAKEN') form.setError('slug', { type: 'server', message: e.message })
      else setFormError(applyServerErrors(e, form.setError, FIELDS))
    }
  })

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? t('admin.categories.editTitle') : t('admin.categories.createTitle')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.actions.cancel')}</Button>
          <Button type="submit" form="category-form" variant="primary" loading={isSubmitting}>
            {existing ? t('admin.categories.save') : t('admin.categories.create')}
          </Button>
        </>
      }
    >
      <form id="category-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextField label={t('admin.categories.name')} error={errors.name?.message} maxLength={60} autoComplete="off" autoFocus {...nameField} />
        <div className="flex flex-col gap-2">
          <TextField label={t('admin.categories.slug')} hint={t('admin.categories.slugHint')} error={errors.slug?.message} maxLength={60} autoComplete="off" spellCheck={false} className="font-mono text-sm" {...slugField} />
          {!slugFollowsName && (
            <Button
              size="md"
              variant="ghost"
              className="self-start"
              icon={<RotateCcw className="size-4" aria-hidden />}
              onClick={() => {
                form.setValue('slug', slugify(form.getValues('name') ?? ''), { shouldValidate: true })
                setSlugFollowsName(true)
              }}
            >
              {t('admin.categories.slugReset')}
            </Button>
          )}
        </div>
        <TextField
          label={t('admin.categories.order')}
          hint={t('admin.categories.orderHint')}
          error={errors.sortOrder?.message}
          type="number"
          inputMode="numeric"
          min={0}
          max={1000}
          step={1}
          className="tabular sm:max-w-40"
          {...form.register('sortOrder', { valueAsNumber: true })}
        />
        <Toggle label={t('admin.categories.activeLabel')} description={t('admin.categories.activeDescription')} {...form.register('isActive')} />
        {formError && <Notice tone="error">{formError}</Notice>}
      </form>
    </Dialog>
  )
}

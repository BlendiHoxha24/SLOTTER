import { zodResolver } from '@hookform/resolvers/zod'
import { createBusinessSchema, DEFAULT_TIMEZONE, hhmmToMinutes, minutesToHHMM, SUPPORTED_CURRENCIES } from '@slotter/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { z } from 'zod'
import { Button, ButtonLink, IconButton } from '../../components/ui/Button'
import { ErrorState, ErrorText, Notice, PageHeader, Spinner } from '../../components/ui/Feedback'
import { Checkbox, SelectField, TextArea, TextField } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { t } from '../../i18n'
import { get, post, put } from '../../lib/api'
import { meKey, useMe } from '../../lib/auth'
import { cn } from '../../lib/cn'
import { applyServerErrors } from '../../lib/forms'
import { WEEKDAY_NAMES, zoneLabel } from '../../lib/format'
import { useCategories } from '../public/queries'

const STEPS = ['profile', 'services', 'hours', 'publish'] as const
type Step = (typeof STEPS)[number]

export default function Onboarding() {
  const [params, setParams] = useSearchParams()
  const businessId = params.get('b')
  const step: Step = businessId ? ((STEPS as readonly string[]).includes(params.get('step') ?? '') ? (params.get('step') as Step) : 'services') : 'profile'
  const go = (s: Step, id = businessId) => setParams(id ? { b: id, step: s } : {})
  const me = useMe()

  useEffect(() => {
    document.title = `${t('customer.onboarding.title')} · SLOTTER`
  }, [])

  // Team members that could not be added after the business was created (reported, not retried here).
  const [staffFailed, setStaffFailed] = useState<string[]>([])
  const owned = me.data?.memberships.filter((m) => m.role === 'OWNER' && m.businessId !== businessId) ?? []

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader title={t('customer.onboarding.title')} lead={t('customer.onboarding.lead')} />
      <ol className="grid grid-cols-4 gap-2" aria-label="Progress">
        {STEPS.map((s, i) => {
          const idx = STEPS.indexOf(step)
          const done = i < idx
          const current = i === idx
          return (
            <li key={s} aria-current={current ? 'step' : undefined} className={cn('flex flex-col gap-1.5 text-sm', current ? 'text-ink' : 'text-ink-muted')}>
              <span className={cn('h-1.5 rounded-full', done || current ? 'bg-ink-soft' : 'bg-clay-300')} aria-hidden />
              <span className="flex items-center gap-1">
                {done && <Check className="size-3.5" aria-hidden />}
                {t(`customer.onboarding.steps.${s}`)}
              </span>
            </li>
          )
        })}
      </ol>

      {step === 'profile' && owned.length > 0 && (
        <Notice tone="info" title={t('customer.onboarding.resume')}>
          <span className="flex flex-wrap gap-x-3">
            {t('customer.onboarding.resumeBody')}
            {owned.map((m) => (
              <a key={m.businessId} href={`/biz/${m.businessId}`} className="font-medium underline underline-offset-4">
                {m.businessName}
              </a>
            ))}
          </span>
        </Notice>
      )}

      {step === 'services' && staffFailed.length > 0 && <Notice tone="warning">{t('customer.onboarding.staffFailed', { names: staffFailed.join(', ') })}</Notice>}

      {step === 'profile' && (
        <ProfileStep
          onCreated={(id, failed) => {
            setStaffFailed(failed)
            go('services', id)
          }}
        />
      )}
      {step === 'services' && businessId && <ServicesStep businessId={businessId} onDone={() => go('hours')} />}
      {step === 'hours' && businessId && <HoursStep businessId={businessId} onDone={() => go('publish')} />}
      {step === 'publish' && businessId && <PublishStep businessId={businessId} />}
    </div>
  )
}

/* ---------- 1. Business profile ---------- */

const profileForm = createBusinessSchema
  .pick({ name: true, description: true, city: true, addressLine: true, phone: true, timezone: true, currency: true })
  .extend({
    categoryId: z.uuid('Choose a category'),
    mode: z.enum(['justMe', 'team', 'teamNotMe']),
    ownerStaffName: z.string().trim().max(80).optional(),
    staffNames: z.string().max(2000).optional(),
  })
type ProfileForm = z.input<typeof profileForm>

function ProfileStep({ onCreated }: { onCreated: (id: string, staffFailed: string[]) => void }) {
  const me = useMe()
  const qc = useQueryClient()
  const cats = useCategories()
  const zones = useMemo(() => {
    const all = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [DEFAULT_TIMEZONE]
    return all.includes(DEFAULT_TIMEZONE) ? all : [DEFAULT_TIMEZONE, ...all]
  }, [])
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, watch, setError, formState } = useForm<ProfileForm>({
    resolver: zodResolver(profileForm),
    defaultValues: { name: '', description: '', city: '', addressLine: '', phone: '', timezone: DEFAULT_TIMEZONE, currency: 'EUR', mode: 'justMe', ownerStaffName: me.data?.name ?? '', staffNames: '' },
  })
  const mode = watch('mode')
  const e = formState.errors

  const onSubmit = handleSubmit(async ({ mode, staffNames, ownerStaffName, ...profile }) => {
    setFormError(null)
    let created: { id: string; slug: string }
    try {
      created = await post<{ id: string; slug: string }>('/businesses', { ...profile, ownerIsStaff: mode !== 'teamNotMe', ownerStaffName: ownerStaffName || undefined })
    } catch (err) {
      setFormError(applyServerErrors(err, setError, ['name', 'description', 'city', 'addressLine', 'phone', 'timezone', 'currency', 'categoryId']))
      return
    }
    // The business exists from here on: whatever happens with the team members, move on to ?b=<id>
    // so submitting again cannot create a second business.
    const names = mode === 'justMe' ? [] : (staffNames ?? '').split('\n').map((n) => n.trim()).filter(Boolean).slice(0, 30)
    const failed: string[] = []
    for (const displayName of names) {
      try {
        await post(`/manage/${created.id}/staff`, { displayName: displayName.slice(0, 80) })
      } catch {
        failed.push(displayName)
      }
    }
    await Promise.all([qc.invalidateQueries({ queryKey: meKey }), qc.invalidateQueries({ queryKey: ['biz', created.id] })])
    onCreated(created.id, failed)
  })

  return (
    <form onSubmit={onSubmit} noValidate className="surface flex flex-col gap-5 p-5 sm:p-7">
      <h2 className="text-2xl text-ink">{t('customer.onboarding.profileTitle')}</h2>
      {formError && <Notice tone="error">{formError}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t('customer.onboarding.name')} autoFocus error={e.name?.message} {...register('name')} wrapperClassName="sm:col-span-2" />
        <SelectField label={t('customer.onboarding.category')} error={e.categoryId?.message} defaultValue="" {...register('categoryId')}>
          <option value="" disabled>
            {t('customer.onboarding.chooseCategory')}
          </option>
          {cats.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <TextField label={t('customer.onboarding.city')} error={e.city?.message} {...register('city')} />
        <TextField label={t('customer.onboarding.address')} optional error={e.addressLine?.message} {...register('addressLine')} />
        <TextField label={t('customer.onboarding.phone')} type="tel" optional error={e.phone?.message} {...register('phone')} />
        <SelectField label={t('customer.onboarding.timezone')} error={e.timezone?.message} {...register('timezone')}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {zoneLabel(z)}
            </option>
          ))}
        </SelectField>
        <SelectField label={t('customer.onboarding.currency')} error={e.currency?.message} {...register('currency')}>
          {SUPPORTED_CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </SelectField>
        <TextArea label={t('customer.onboarding.description')} hint={t('customer.onboarding.descriptionHint')} optional error={e.description?.message} {...register('description')} wrapperClassName="sm:col-span-2" />
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium text-ink">{t('customer.onboarding.whoWorks')}</legend>
        {(['justMe', 'team', 'teamNotMe'] as const).map((m) => (
          <label key={m} className={cn('surface-flat flex cursor-pointer items-start gap-3 p-4', mode === m && 'ring-2 ring-ember-600')}>
            <input type="radio" value={m} {...register('mode')} className="mt-1 size-4 accent-ember-600" />
            <span>
              <span className="block font-medium text-ink">{t(`customer.onboarding.${m}`)}</span>
              <span className="text-sm text-ink-muted">{t(`customer.onboarding.${m}Hint`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {mode !== 'teamNotMe' && <TextField label={t('customer.onboarding.yourStaffName')} error={e.ownerStaffName?.message} {...register('ownerStaffName')} />}
      {mode !== 'justMe' && <TextArea label={t('customer.onboarding.staffNames')} hint={t('customer.onboarding.staffNamesHint')} rows={4} error={e.staffNames?.message} {...register('staffNames')} />}

      <Button type="submit" variant="primary" size="lg" loading={formState.isSubmitting} className="self-start">
        {t('customer.onboarding.createBusiness')}
      </Button>
    </form>
  )
}

/* ---------- 2. Services ---------- */

interface StaffRow {
  id: string
  displayName: string
}
interface ServiceDraft {
  key: number
  name: string
  duration: string
  price: string
}

function ServicesStep({ businessId, onDone }: { businessId: string; onDone: () => void }) {
  const qc = useQueryClient()
  const staff = useQuery({ queryKey: ['biz', businessId, 'staff'], queryFn: ({ signal }) => get<StaffRow[]>(`/manage/${businessId}/staff`, signal) })
  const existing = useQuery({ queryKey: ['biz', businessId, 'services'], queryFn: ({ signal }) => get<{ id: string; name: string }[]>(`/manage/${businessId}/services`, signal) })
  const biz = useQuery({ queryKey: ['biz', businessId, 'profile'], queryFn: ({ signal }) => get<{ currency: string }>(`/manage/${businessId}`, signal) })
  const [rows, setRows] = useState<ServiceDraft[]>([{ key: 1, name: '', duration: '30', price: '' }])
  const [error, setError] = useState<unknown>(null)
  const [saving, setSaving] = useState(false)

  if (staff.isPending || existing.isPending) return <Spinner />
  if (staff.isError) return <ErrorState error={staff.error} onRetry={() => staff.refetch()} />

  const update = (key: number, patch: Partial<ServiceDraft>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const save = async () => {
    setError(null)
    const filled = rows.filter((r) => r.name.trim())
    if (!filled.length && !existing.data?.length) return setError(t('customer.onboarding.needOne'))
    for (const r of filled) {
      const d = Number(r.duration)
      const p = Number(r.price.replace(',', '.') || '0')
      if (!Number.isInteger(d) || d < 5 || d > 720) return setError(t('customer.onboarding.badDuration', { name: r.name }))
      if (!Number.isFinite(p) || p < 0) return setError(t('customer.onboarding.badPrice', { name: r.name }))
    }
    setSaving(true)
    try {
      const staffIds = staff.data.map((s) => s.id)
      for (const r of filled) {
        await post(`/manage/${businessId}/services`, { name: r.name.trim(), durationMin: Number(r.duration), priceCents: Math.round(Number(r.price.replace(',', '.') || '0') * 100), staffIds })
        // Created: drop the row so a retry after a later failure does not create it twice.
        setRows((rs) => {
          const rest = rs.filter((x) => x.key !== r.key)
          return rest.length ? rest : [{ key: Date.now(), name: '', duration: '30', price: '' }]
        })
      }
      onDone()
    } catch (e) {
      setError(e)
    } finally {
      setSaving(false)
      void qc.invalidateQueries({ queryKey: ['biz', businessId] })
    }
  }

  return (
    <section className="surface flex flex-col gap-5 p-5 sm:p-7" aria-labelledby="svc">
      <div>
        <h2 id="svc" className="text-2xl text-ink">
          {t('customer.onboarding.servicesTitle')}
        </h2>
        <p className="mt-1 text-ink-soft">{t('customer.onboarding.servicesLead')}</p>
      </div>
      {existing.data && existing.data.length > 0 && (
        <p className="text-sm text-ink-muted">
          {t('customer.onboarding.alreadyAdded', { list: existing.data.map((s) => s.name).join(', ') })}
        </p>
      )}
      {Boolean(error) && (
        <Notice tone="error">
          <ErrorText error={error} />
        </Notice>
      )}
      <ul className="flex flex-col gap-3">
        {rows.map((r, i) => (
          <li key={r.key} className="surface-flat grid grid-cols-[1fr_auto] items-end gap-3 p-3 sm:grid-cols-[1fr_6rem_7rem_auto]">
            <TextField label={t('customer.onboarding.serviceName')} value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} maxLength={100} wrapperClassName="col-span-2 sm:col-span-1" autoFocus={i === 0} />
            <TextField label={t('customer.onboarding.duration')} inputMode="numeric" value={r.duration} onChange={(e) => update(r.key, { duration: e.target.value })} />
            <TextField label={`${t('customer.onboarding.price')} (${biz.data?.currency ?? 'EUR'})`} inputMode="decimal" value={r.price} onChange={(e) => update(r.key, { price: e.target.value })} />
            <IconButton label={t('customer.onboarding.removeService')} disabled={rows.length === 1} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
              <Trash2 className="size-5" aria-hidden />
            </IconButton>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setRows((rs) => [...rs, { key: Date.now(), name: '', duration: '30', price: '' }])} disabled={rows.length >= 20}>
          {t('customer.onboarding.addService')}
        </Button>
        <Button variant="primary" loading={saving} onClick={save}>
          {t('customer.onboarding.saveServices')}
        </Button>
      </div>
    </section>
  )
}

/* ---------- 3. Hours ---------- */

interface Interval {
  weekday: number
  startMin: number
  endMin: number
}
interface ScheduleDto {
  business: { hours: Interval[]; breaks: (Interval & { label: string })[] }
}
interface DayDraft {
  open: boolean
  from: string
  to: string
}

function HoursStep({ businessId, onDone }: { businessId: string; onDone: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const schedule = useQuery({ queryKey: ['biz', businessId, 'schedule'], queryFn: ({ signal }) => get<ScheduleDto>(`/manage/${businessId}/schedule`, signal) })
  const [days, setDays] = useState<DayDraft[] | null>(null)
  useEffect(() => {
    if (schedule.data && !days) {
      setDays(
        WEEKDAY_NAMES.map((_, i) => {
          const h = schedule.data.business.hours.find((x) => x.weekday === i + 1)
          return h ? { open: true, from: minutesToHHMM(h.startMin), to: minutesToHHMM(h.endMin % 1440) } : { open: false, from: '09:00', to: '17:00' }
        }),
      )
    }
  }, [schedule.data, days])
  const save = useMutation({
    mutationFn: () => {
      const hours = days!.flatMap((d, i) => {
        if (!d.open) return []
        const startMin = hhmmToMinutes(d.from)
        const endMin = hhmmToMinutes(d.to)
        return [{ weekday: i + 1, startMin, endMin: endMin === 0 ? 1440 : endMin }]
      })
      return put(`/manage/${businessId}/schedule`, { staffId: null, customHours: true, hours, breaks: schedule.data!.business.breaks })
    },
    onSuccess: () => {
      toast.show(t('common.actions.saved'))
      onDone()
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['biz', businessId] }),
  })

  if (schedule.isPending || !days) return schedule.isError ? <ErrorState error={schedule.error} onRetry={() => schedule.refetch()} /> : <Spinner />

  return (
    <section className="surface flex flex-col gap-5 p-5 sm:p-7" aria-labelledby="hrs">
      <div>
        <h2 id="hrs" className="text-2xl text-ink">
          {t('customer.onboarding.hoursTitle')}
        </h2>
        <p className="mt-1 text-ink-soft">{t('customer.onboarding.hoursLead')}</p>
      </div>
      {save.isError && (
        <Notice tone="error">
          <ErrorText error={save.error} />
        </Notice>
      )}
      <ul className="flex flex-col gap-2">
        {days.map((d, i) => {
          const overnight = d.open && d.to !== '00:00' && hhmmToMinutes(d.to) <= hhmmToMinutes(d.from)
          return (
            <li key={WEEKDAY_NAMES[i]} className="surface-flat flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
              <div className="w-36">
                <Checkbox label={WEEKDAY_NAMES[i]} checked={d.open} onChange={(e) => setDays((ds) => ds!.map((x, j) => (j === i ? { ...x, open: e.target.checked } : x)))} />
              </div>
              {d.open ? (
                <div className="flex items-center gap-2">
                  <label className="sr-only" htmlFor={`from-${i}`}>
                    {WEEKDAY_NAMES[i]} {t('customer.onboarding.from')}
                  </label>
                  <input id={`from-${i}`} type="time" step={300} value={d.from} onChange={(e) => setDays((ds) => ds!.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} className="field-input tabular w-[8.75rem]" required />
                  <span aria-hidden>–</span>
                  <label className="sr-only" htmlFor={`to-${i}`}>
                    {WEEKDAY_NAMES[i]} {t('customer.onboarding.to')}
                  </label>
                  <input id={`to-${i}`} type="time" step={300} value={d.to} onChange={(e) => setDays((ds) => ds!.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} className="field-input tabular w-[8.75rem]" required />
                  {overnight && <span className="text-sm text-ink-muted">{t('customer.onboarding.overnight')}</span>}
                </div>
              ) : (
                <span className="text-sm text-ink-muted">{t('site.business.closed')}</span>
              )}
            </li>
          )
        })}
      </ul>
      <Button variant="primary" className="self-start" loading={save.isPending} onClick={() => save.mutate()} disabled={days.some((d) => d.open && (!d.from || !d.to || d.from === d.to))}>
        {t('customer.onboarding.saveHours')}
      </Button>
    </section>
  )
}

/* ---------- 4. Publish ---------- */

function PublishStep({ businessId }: { businessId: string }) {
  const qc = useQueryClient()
  const biz = useQuery({ queryKey: ['biz', businessId, 'profile'], queryFn: ({ signal }) => get<{ slug: string; name: string; status: string }>(`/manage/${businessId}`, signal) })
  const publish = useMutation({
    mutationFn: () => post(`/manage/${businessId}/publish`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['biz', businessId] })
      void qc.invalidateQueries({ queryKey: ['featured'] })
    },
  })
  if (biz.isPending) return <Spinner />
  if (biz.isError) return <ErrorState error={biz.error} onRetry={() => biz.refetch()} />
  const live = publish.isSuccess || biz.data.status === 'PUBLISHED'
  const pageUrl = `${window.location.origin}/b/${biz.data.slug}`
  return (
    <section className="surface flex flex-col gap-5 p-5 sm:p-7" aria-labelledby="pub">
      <h2 id="pub" className="text-2xl text-ink">
        {live ? t('customer.onboarding.published') : t('customer.onboarding.publishTitle')}
      </h2>
      <p className="text-ink-soft">{live ? t('customer.onboarding.publishedBody') : t('customer.onboarding.publishLead')}</p>
      {live && <p className="well break-all rounded-sm px-4 py-3 text-ink">{pageUrl}</p>}
      {publish.isError && (
        <Notice tone="error">
          <ErrorText error={publish.error} />
        </Notice>
      )}
      <div className="flex flex-wrap gap-3">
        {live ? (
          <>
            <ButtonLink to={`/biz/${businessId}`} variant="primary">
              {t('customer.onboarding.openDashboard')}
            </ButtonLink>
            <ButtonLink to={`/b/${biz.data.slug}`}>{t('customer.onboarding.viewPage')}</ButtonLink>
          </>
        ) : (
          <>
            <Button variant="primary" loading={publish.isPending} onClick={() => publish.mutate()}>
              {t('customer.onboarding.publish')}
            </Button>
            <ButtonLink to={`/biz/${businessId}`} variant="ghost">
              {t('customer.onboarding.later')}
            </ButtonLink>
          </>
        )}
      </div>
    </section>
  )
}

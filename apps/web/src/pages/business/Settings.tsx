import { zodResolver } from '@hookform/resolvers/zod'
import { ALLOWED_IMAGE_TYPES, businessProfileSchema, MAX_IMAGE_BYTES, SLOT_INTERVALS, SUPPORTED_CURRENCIES } from '@slotter/shared'
import { ExternalLink, ImageUp } from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '../../components/ui/Button'
import { Notice, PageHeader, Spinner, ErrorState, Skeleton } from '../../components/ui/Feedback'
import { SelectField, TextArea, TextField, Toggle } from '../../components/ui/Field'
import { t } from '../../i18n'
import { patch, post } from '../../lib/api'
import { zoneLabel } from '../../lib/format'
import { applyServerErrors } from '../../lib/forms'
import { manageUrl, useBizMutation, useBusiness, useCategories, useIntegrations, type BusinessDetail } from './api'
import { CopyField, NoAccess, Panel } from './ui'
import { minutesLabel, useIsOwner } from './util'

export default function Settings() {
  const owner = useIsOwner()
  const business = useBusiness()
  if (!owner) return <NoAccess text={t('business.common.ownerOnly')} />
  if (business.isPending) return <Spinner />
  if (business.isError) return <ErrorState error={business.error} onRetry={() => void business.refetch()} />
  const b = business.data
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('business.settings.title')} lead={t('business.settings.lead')} />
      <PublicLink b={b} />
      <ProfileForm b={b} />
      <Images b={b} />
      <PolicyForm b={b} />
    </div>
  )
}

function PublicLink({ b }: { b: BusinessDetail }) {
  const url = `${window.location.origin}/b/${b.slug}`
  return (
    <Panel id="public" title={t('business.settings.publicTitle')} description={b.status === 'PUBLISHED' ? t('business.settings.publicLive') : t('business.settings.publicDraft')}>
      <div className="flex flex-col gap-3">
        <CopyField label={t('business.settings.publicLink')} value={url} />
        <a href={`/b/${b.slug}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-medium text-ink-soft underline underline-offset-4 hover:text-ink">
          <ExternalLink className="size-4" aria-hidden />
          {t('business.settings.openPublic')}
        </a>
      </div>
    </Panel>
  )
}

const profileFormSchema = businessProfileSchema.extend({ categoryId: z.string() })
const PROFILE_FIELDS = ['name', 'description', 'categoryId', 'addressLine', 'city', 'country', 'phone', 'email', 'website', 'timezone', 'currency'] as const

function timeZones(current: string): string[] {
  let all: string[] = []
  try {
    all = Intl.supportedValuesOf('timeZone')
  } catch {
    all = []
  }
  const set = new Set(all)
  set.add(current)
  set.add('Europe/Belgrade')
  return [...set].sort()
}

function ProfileForm({ b }: { b: BusinessDetail }) {
  const categories = useCategories()
  const zones = useMemo(() => timeZones(b.timezone), [b.timezone])
  const [formError, setFormError] = useState<string | null>(null)
  const defaults = useMemo(
    () => ({ name: b.name, description: b.description, categoryId: b.categoryId ?? '', addressLine: b.addressLine, city: b.city, country: b.country, phone: b.phone, email: b.email, website: b.website, timezone: b.timezone, currency: b.currency as (typeof SUPPORTED_CURRENCIES)[number] }),
    [b],
  )
  const form = useForm({ resolver: zodResolver(profileFormSchema), defaultValues: defaults })
  const { register, handleSubmit, formState, reset } = form
  // Take fresh server values only while there are no unsaved edits (a refetch caused by the other
  // form must not wipe this one); after this form's own save, reset(v) clears dirtiness first.
  const { isDirty } = formState
  useEffect(() => {
    if (!isDirty) reset(defaults)
  }, [defaults, isDirty, reset])
  const save = useBizMutation((body: Record<string, unknown>, bid) => patch(manageUrl(bid), body), { success: t('business.settings.profileSaved'), quiet: true, refreshMe: true })
  const e = formState.errors

  return (
    <Panel id="profile" title={t('business.settings.profileTitle')} description={t('business.settings.profileLead')}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={handleSubmit((v) => {
          setFormError(null)
          save.mutate({ ...v, categoryId: v.categoryId || null }, { onSuccess: () => reset(v), onError: (err) => setFormError(applyServerErrors(err, form.setError, PROFILE_FIELDS)) })
        })}
      >
        {formError && <Notice tone="error">{formError}</Notice>}
        <div className="grid gap-4 md:grid-cols-2">
          <TextField label={t('business.settings.name')} {...register('name')} error={e.name?.message} />
          {categories.isPending ? (
            <Skeleton className="h-[4.6rem] rounded-[var(--radius-sm)]" />
          ) : (
          <SelectField label={t('business.settings.category')} {...register('categoryId')} error={e.categoryId?.message} hint={categories.isError ? t('business.settings.categoriesFailed') : t('business.settings.categoryHint')}>
            <option value="">{t('business.settings.chooseCategory')}</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            {b.category && !(categories.data ?? []).some((c) => c.id === b.category?.id) && <option value={b.category.id}>{b.category.name}</option>}
          </SelectField>
          )}
        </div>
        <TextArea label={t('business.settings.description')} optional rows={4} {...register('description')} error={e.description?.message} hint={t('business.settings.descriptionHint')} />
        <div className="grid gap-4 md:grid-cols-2">
          <TextField label={t('business.settings.address')} optional autoComplete="street-address" {...register('addressLine')} error={e.addressLine?.message} />
          <TextField label={t('business.settings.city')} optional autoComplete="address-level2" {...register('city')} error={e.city?.message} />
          <TextField label={t('business.settings.country')} maxLength={2} {...register('country')} error={e.country?.message} hint={t('business.settings.countryHint')} className="uppercase" />
          <TextField label={t('business.settings.phone')} optional type="tel" autoComplete="tel" {...register('phone')} error={e.phone?.message} />
          <TextField label={t('business.settings.email')} optional type="email" autoComplete="email" {...register('email')} error={e.email?.message} />
          <TextField label={t('business.settings.website')} optional type="url" placeholder="https://" {...register('website')} error={e.website?.message} />
          <SelectField label={t('business.settings.timezone')} {...register('timezone')} error={e.timezone?.message} hint={t('business.settings.timezoneHint')}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {zoneLabel(z)}
              </option>
            ))}
          </SelectField>
          <SelectField label={t('business.settings.currency')} {...register('currency')} error={e.currency?.message} hint={t('business.settings.currencyHint')}>
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="flex justify-end">
          <Button variant="primary" type="submit" loading={save.isPending} disabled={!formState.isDirty}>
            {t('business.settings.saveProfile')}
          </Button>
        </div>
      </form>
    </Panel>
  )
}

function Images({ b }: { b: BusinessDetail }) {
  return (
    <Panel id="images" title={t('business.settings.imagesTitle')} description={t('business.settings.imagesLead')}>
      <div className="grid gap-5 md:grid-cols-[1fr_2fr]">
        <ImageUpload kind="logo" current={b.logoUrl} />
        <ImageUpload kind="cover" current={b.coverUrl} />
      </div>
    </Panel>
  )
}

function ImageUpload({ kind, current }: { kind: 'logo' | 'cover'; current: string | null }) {
  const id = useId()
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [inputKey, setInputKey] = useState(0)
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])
  const upload = useBizMutation(
    (f: File, bid) => {
      const fd = new FormData()
      fd.append('file', f)
      return post(manageUrl(bid, `/media/${kind}`), fd)
    },
    { success: kind === 'logo' ? t('business.settings.logoSaved') : t('business.settings.coverSaved'), quiet: true },
  )
  const pick = (f: File | undefined) => {
    setError(null)
    if (!f) return setFile(null)
    if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(f.type)) {
      setFile(null)
      return setError(t('business.settings.imageType'))
    }
    if (f.size > MAX_IMAGE_BYTES) {
      setFile(null)
      return setError(t('business.settings.imageSize', { kb: Math.round(f.size / 1024) }))
    }
    setFile(f)
  }
  const shown = preview ?? current
  const label = kind === 'logo' ? t('business.settings.logo') : t('business.settings.cover')
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium text-ink-soft">{label}</p>
      <div className={kind === 'logo' ? 'well grid aspect-square w-32 place-items-center overflow-hidden' : 'well grid aspect-[3/1] w-full place-items-center overflow-hidden'}>
        {shown ? <img src={shown} alt={preview ? t('business.settings.previewAlt', { what: label }) : t('business.settings.currentAlt', { what: label })} className="size-full object-cover" /> : <ImageUp className="size-7 text-ink-muted" aria-hidden />}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm text-ink-soft">
          {t('business.settings.chooseImage')}
        </label>
        <input
          key={inputKey}
          id={id}
          type="file"
          accept={ALLOWED_IMAGE_TYPES.join(',')}
          className="block w-full text-sm text-ink-soft file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border-0 file:bg-clay-50 file:px-4 file:text-sm file:font-medium file:text-ink file:shadow-[var(--shadow-raised-sm)]"
          onChange={(e) => pick(e.target.files?.[0])}
          aria-describedby={`${id}-hint`}
        />
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {kind === 'logo' ? t('business.settings.logoHint') : t('business.settings.coverHint')}
        </p>
      </div>
      {error && (
        <p className="text-xs font-medium text-rejected" role="alert">
          {error}
        </p>
      )}
      {file && (
        <div className="flex gap-2">
          <Button
            size="sm"
            loading={upload.isPending}
            onClick={() =>
              upload.mutate(file, {
                onSuccess: () => {
                  setFile(null)
                  setInputKey((k) => k + 1)
                },
                onError: (err) => setError(err instanceof Error ? err.message : String(err)),
              })
            }
          >
            {t('business.settings.upload')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setFile(null)
              setInputKey((k) => k + 1)
            }}
          >
            {t('common.actions.cancel')}
          </Button>
        </div>
      )}
    </div>
  )
}

const policyFormSchema = z.object({
  confirmationMode: z.enum(['AUTO', 'MANUAL']),
  pendingExpiryMinutes: z.int('Whole minutes').min(5, 'At least 5 minutes').max(10080, 'At most 7 days'),
  minAdvanceValue: z.number('Enter a number').min(0),
  minAdvanceUnit: z.enum(['minutes', 'hours']),
  maxAdvanceDays: z.int('Whole days').min(1, 'At least 1 day').max(730, 'At most 730 days'),
  cancellationNoticeMinutes: z.int('Whole minutes').min(0).max(43200, 'At most 30 days'),
  slotIntervalMinutes: z.number(),
  allowAnyStaff: z.boolean(),
  cancellationPolicyText: z.string().trim().max(1000),
  notifyOwnerOnBooking: z.boolean(),
  emailCustomers: z.boolean(),
})
type PolicyForm = z.input<typeof policyFormSchema>

function PolicyForm({ b }: { b: BusinessDetail }) {
  const integrations = useIntegrations()
  const [formError, setFormError] = useState<string | null>(null)
  const radioName = useId()
  const defaults = useMemo<PolicyForm>(() => {
    const hours = b.minAdvanceMinutes % 60 === 0 && b.minAdvanceMinutes > 0
    return {
      confirmationMode: b.confirmationMode,
      pendingExpiryMinutes: b.pendingExpiryMinutes,
      minAdvanceValue: hours ? b.minAdvanceMinutes / 60 : b.minAdvanceMinutes,
      minAdvanceUnit: hours ? 'hours' : 'minutes',
      maxAdvanceDays: b.maxAdvanceDays,
      cancellationNoticeMinutes: b.cancellationNoticeMinutes,
      slotIntervalMinutes: b.slotIntervalMinutes,
      allowAnyStaff: b.allowAnyStaff,
      cancellationPolicyText: b.cancellationPolicyText,
      notifyOwnerOnBooking: b.notifyOwnerOnBooking,
      emailCustomers: b.emailCustomers,
    }
  }, [b])
  const form = useForm({ resolver: zodResolver(policyFormSchema), defaultValues: defaults })
  const { register, handleSubmit, formState, control, reset } = form
  // Take fresh server values only while there are no unsaved edits (a refetch caused by the other
  // form must not wipe this one); after this form's own save, reset(v) clears dirtiness first.
  const { isDirty } = formState
  useEffect(() => {
    if (!isDirty) reset(defaults)
  }, [defaults, isDirty, reset])
  const save = useBizMutation((body: Record<string, unknown>, bid) => patch(manageUrl(bid, '/policy'), body), { success: t('business.settings.policySaved'), quiet: true })
  const e = formState.errors
  const [mode, pending, notice] = useWatch({ control, name: ['confirmationMode', 'pendingExpiryMinutes', 'cancellationNoticeMinutes'] })
  const mailPossible = integrations.data ? integrations.data.smtpAvailable || Boolean(integrations.data.google?.gmailEnabled && integrations.data.google.status === 'ACTIVE') : null

  return (
    <Panel id="policy" title={t('business.settings.policyTitle')} description={t('business.settings.policyLead')}>
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={handleSubmit((v) => {
          setFormError(null)
          const { minAdvanceValue, minAdvanceUnit, ...rest } = v
          const body = { ...rest, minAdvanceMinutes: Math.round(minAdvanceUnit === 'hours' ? minAdvanceValue * 60 : minAdvanceValue) }
          save.mutate(body, {
            onSuccess: () => reset(v),
            onError: (err) => setFormError(applyServerErrors(err, (path, er) => form.setError((path === 'minAdvanceMinutes' ? 'minAdvanceValue' : path) as Parameters<typeof form.setError>[0], er), [...Object.keys(policyFormSchema.shape), 'minAdvanceMinutes'])),
          })
        })}
      >
        {formError && <Notice tone="error">{formError}</Notice>}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-ink-soft">{t('business.settings.confirmation')}</legend>
          <div className="grid gap-2 md:grid-cols-2">
            {(['AUTO', 'MANUAL'] as const).map((m) => (
              <label key={m} className="surface-flat flex min-h-11 cursor-pointer items-start gap-3 px-4 py-3">
                <input type="radio" name={radioName} value={m} className="mt-1 size-4 accent-ember-600" checked={mode === m} onChange={() => form.setValue('confirmationMode', m, { shouldDirty: true })} />
                <span>
                  <span className="block text-sm font-medium text-ink">{m === 'AUTO' ? t('business.settings.auto') : t('business.settings.manual')}</span>
                  <span className="block text-xs text-ink-muted">{m === 'AUTO' ? t('business.settings.autoHint') : t('business.settings.manualHint')}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 md:grid-cols-2">
          {mode === 'MANUAL' && (
            <TextField label={t('business.settings.pendingExpiry')} type="number" min={5} max={10080} {...register('pendingExpiryMinutes', { valueAsNumber: true })} error={e.pendingExpiryMinutes?.message} hint={t('business.settings.pendingExpiryHint', { label: Number.isFinite(pending) ? minutesLabel(Number(pending)) : '' })} />
          )}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-end gap-2">
              <TextField label={t('business.settings.minAdvance')} type="number" min={0} {...register('minAdvanceValue', { valueAsNumber: true })} error={e.minAdvanceValue?.message} wrapperClassName="flex-1" />
              <SelectField label={t('business.settings.unit')} {...register('minAdvanceUnit')} wrapperClassName="w-36">
                <option value="minutes">{t('business.settings.minutes')}</option>
                <option value="hours">{t('business.settings.hours')}</option>
              </SelectField>
            </div>
            <p className="text-xs text-ink-muted">{t('business.settings.minAdvanceHint')}</p>
          </div>
          <TextField label={t('business.settings.maxAdvance')} type="number" min={1} max={730} {...register('maxAdvanceDays', { valueAsNumber: true })} error={e.maxAdvanceDays?.message} hint={t('business.settings.maxAdvanceHint')} />
          <TextField label={t('business.settings.cancelNotice')} type="number" min={0} max={43200} {...register('cancellationNoticeMinutes', { valueAsNumber: true })} error={e.cancellationNoticeMinutes?.message} hint={t('business.settings.cancelNoticeHint', { label: Number.isFinite(notice) ? minutesLabel(Number(notice)) : '' })} />
          <SelectField label={t('business.settings.slotInterval')} {...register('slotIntervalMinutes', { setValueAs: (v) => Number(v) })} error={e.slotIntervalMinutes?.message} hint={t('business.settings.slotIntervalHint')}>
            {SLOT_INTERVALS.map((n) => (
              <option key={n} value={n}>
                {t('business.settings.everyN', { n })}
              </option>
            ))}
          </SelectField>
        </div>
        <TextArea label={t('business.settings.policyText')} optional rows={3} maxLength={1000} {...register('cancellationPolicyText')} error={e.cancellationPolicyText?.message} hint={t('business.settings.policyTextHint')} />
        <div className="flex flex-col gap-4">
          <Toggle label={t('business.settings.anyStaff')} description={t('business.settings.anyStaffHint')} {...register('allowAnyStaff')} />
          <Toggle label={t('business.settings.notifyOwner')} description={t('business.settings.notifyOwnerHint')} {...register('notifyOwnerOnBooking')} />
          <Toggle label={t('business.settings.emailCustomers')} description={mailPossible === false ? t('business.settings.emailCustomersNoMail') : t('business.settings.emailCustomersHint')} {...register('emailCustomers')} />
        </div>
        <div className="flex justify-end">
          <Button type="submit" loading={save.isPending} disabled={!formState.isDirty}>
            {t('business.settings.savePolicy')}
          </Button>
        </div>
      </form>
    </Panel>
  )
}

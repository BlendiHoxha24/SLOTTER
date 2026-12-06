import { zodResolver } from '@hookform/resolvers/zod'
import { changePasswordSchema, updateProfileSchema, type CurrentUser } from '@slotter/shared'
import { useQueryClient } from '@tanstack/react-query'
import { Download, KeyRound } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/Field'
import { ErrorState, Notice, PageHeader, Spinner } from '../../components/ui/Feedback'
import { useDocumentTitle } from './account/useDocumentTitle'
import { useToast } from '../../components/ui/Toast'
import { t } from '../../i18n'
import { ApiError, errorMessage, get, patch, post } from '../../lib/api'
import { meKey, useMe } from '../../lib/auth'
import { applyServerErrors } from '../../lib/forms'
import { DeleteAccountSection } from './account/DeleteAccountSection'
import { Section } from './account/Section'

export default function Profile() {
  useDocumentTitle(t('account.profile.title'))
  const me = useMe()
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <PageHeader title={t('account.profile.title')} lead={t('account.profile.lead')} />
      {me.isError ? (
        <div className="surface">
          <ErrorState error={me.error} onRetry={() => me.refetch()} />
        </div>
      ) : !me.data ? (
        <Spinner />
      ) : (
        <>
          <DetailsSection me={me.data} />
          <PasswordSection />
          <ExportSection />
          <DeleteAccountSection me={me.data} />
        </>
      )}
    </div>
  )
}

function DetailsSection({ me }: { me: CurrentUser }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm({ resolver: zodResolver(updateProfileSchema), defaultValues: { name: me.name, phone: me.phone ?? '' } })
  const { errors, isSubmitting, isDirty } = form.formState

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      const updated = await patch<CurrentUser>('/account', { name: values.name, phone: values.phone ?? '' })
      qc.setQueryData(meKey, updated)
      await qc.invalidateQueries({ queryKey: meKey })
      form.reset({ name: updated.name, phone: updated.phone ?? '' })
      toast.show(t('account.profile.saved'))
    } catch (e) {
      setFormError(applyServerErrors(e, form.setError, ['name', 'phone']))
    }
  })

  return (
    <Section id="details-title" title={t('account.profile.detailsTitle')} lead={t('account.profile.detailsLead')}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextField label={t('account.profile.email')} value={me.email} readOnly disabled hint={t('account.profile.emailHint')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t('account.profile.name')} autoComplete="name" maxLength={80} error={errors.name?.message} {...form.register('name')} />
          <TextField label={t('account.profile.phone')} optional type="tel" autoComplete="tel" maxLength={32} hint={t('account.profile.phoneHint')} error={errors.phone?.message} {...form.register('phone')} />
        </div>
        {formError && <Notice tone="error">{formError}</Notice>}
        <div>
          <Button type="submit" variant="primary" loading={isSubmitting} disabled={!isDirty && !isSubmitting}>
            {t('account.profile.save')}
          </Button>
        </div>
      </form>
    </Section>
  )
}

function PasswordSection() {
  const [formError, setFormError] = useState<string | null>(null)
  const [changed, setChanged] = useState(false)
  const form = useForm({ resolver: zodResolver(changePasswordSchema), defaultValues: { currentPassword: '', newPassword: '' } })
  const { errors, isSubmitting } = form.formState

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    setChanged(false)
    try {
      await post('/account/password', values)
      form.reset()
      setChanged(true)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'INVALID_CREDENTIALS') form.setError('currentPassword', { type: 'server', message: e.message }, { shouldFocus: true })
      else setFormError(applyServerErrors(e, form.setError, ['currentPassword', 'newPassword']))
    }
  })

  return (
    <Section id="password-title" title={t('account.profile.passwordTitle')} lead={t('account.profile.passwordLead')}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t('account.profile.currentPassword')} type="password" autoComplete="current-password" maxLength={128} error={errors.currentPassword?.message} {...form.register('currentPassword')} />
          <TextField label={t('account.profile.newPassword')} type="password" autoComplete="new-password" maxLength={128} hint={t('common.auth.passwordHint')} error={errors.newPassword?.message} {...form.register('newPassword')} />
        </div>
        {formError && <Notice tone="error">{formError}</Notice>}
        {changed && <Notice tone="success">{t('account.profile.passwordChangedNotice')}</Notice>}
        <div>
          <Button type="submit" loading={isSubmitting} icon={<KeyRound className="size-4" aria-hidden />}>
            {t('account.profile.changePassword')}
          </Button>
        </div>
      </form>
    </Section>
  )
}

function ExportSection() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const download = async () => {
    setBusy(true)
    setError(null)
    try {
      const data = await get<unknown>('/account/export')
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `slotter-account-export-${new Date().toISOString().slice(0, 10)}.json`
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.show(t('account.profile.downloaded'))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section id="data-title" title={t('account.profile.dataTitle')} lead={t('account.profile.dataLead')}>
      <div className="flex flex-col items-start gap-3">
        <Button onClick={download} loading={busy} icon={<Download className="size-4" aria-hidden />}>
          {busy ? t('account.profile.downloading') : t('account.profile.download')}
        </Button>
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Section>
  )
}

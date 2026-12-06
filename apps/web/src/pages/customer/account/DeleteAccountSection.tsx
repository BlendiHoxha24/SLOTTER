import { zodResolver } from '@hookform/resolvers/zod'
import { deleteAccountSchema, type CurrentUser } from '@slotter/shared'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { z } from 'zod'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { TextField } from '../../../components/ui/Field'
import { Notice } from '../../../components/ui/Feedback'
import { useToast } from '../../../components/ui/Toast'
import { t } from '../../../i18n'
import { ApiError, del } from '../../../lib/api'
import { meKey } from '../../../lib/auth'
import { applyServerErrors } from '../../../lib/forms'
import { Section } from './Section'

const schema = deleteAccountSchema.extend({
  password: z.string().min(1, t('account.profile.passwordRequired')).max(128),
  confirm: z.literal('DELETE', { error: t('account.profile.deleteConfirmError') }),
})

export function DeleteAccountSection({ me }: { me: CurrentUser }) {
  const [open, setOpen] = useState(false)
  const owned = me.memberships.filter((m) => m.role === 'OWNER')
  return (
    <Section id="delete-title" title={t('account.profile.deleteTitle')} lead={t('account.profile.deleteLead')} tone="danger">
      <ul className="mb-5 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-soft marker:text-ink-muted">
        <li>{t('account.profile.deleteConsequence1')}</li>
        <li>{t('account.profile.deleteConsequence2')}</li>
        <li>{t('account.profile.deleteConsequence3')}</li>
        <li>{t('account.profile.deleteConsequence4')}</li>
      </ul>
      <Button variant="danger" onClick={() => setOpen(true)} icon={<Trash2 className="size-4" aria-hidden />}>
        {t('account.profile.deleteOpen')}
      </Button>
      {open && <DeleteDialog owned={owned} onClose={() => setOpen(false)} />}
    </Section>
  )
}

function DeleteDialog({ owned, onClose }: { owned: CurrentUser['memberships']; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const [formError, setFormError] = useState<string | null>(null)
  const [ownsPublished, setOwnsPublished] = useState(false)
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { password: '', confirm: '' as 'DELETE' } })
  const { errors, isSubmitting } = form.formState

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    setOwnsPublished(false)
    try {
      await del('/account', { password: values.password, confirm: 'DELETE' })
      // The session is gone: drop every cached query so nothing personal lingers.
      qc.clear()
      qc.setQueryData(meKey, null)
      toast.show(t('account.profile.deleted'))
      navigate('/', { replace: true })
    } catch (e) {
      if (e instanceof ApiError && e.code === 'OWNS_PUBLISHED_BUSINESS') setOwnsPublished(true)
      else if (e instanceof ApiError && e.code === 'INVALID_CREDENTIALS') form.setError('password', { type: 'server', message: e.message })
      else setFormError(applyServerErrors(e, form.setError, ['password', 'confirm']))
    }
  })

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('account.profile.deleteDialogTitle')}
      description={t('account.profile.deleteDialogLead')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.actions.cancel')}</Button>
          <Button type="submit" form="delete-account-form" variant="danger" loading={isSubmitting} icon={<Trash2 className="size-4" aria-hidden />}>
            {t('account.profile.deleteButton')}
          </Button>
        </>
      }
    >
      <form id="delete-account-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextField label={t('account.profile.deletePassword')} type="password" autoComplete="current-password" maxLength={128} autoFocus error={errors.password?.message} {...form.register('password')} />
        <TextField label={t('account.profile.deleteConfirm')} hint={t('account.profile.deleteConfirmHint')} autoComplete="off" autoCapitalize="characters" spellCheck={false} error={errors.confirm?.message} {...form.register('confirm')} />
        {ownsPublished && (
          <Notice tone="error">
            <p>{t('account.profile.ownsPublished')}</p>
            {owned.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1">
                {owned.map((m) => (
                  <li key={m.businessId}>
                    <Link to={`/biz/${m.businessId}/settings`} className="inline-flex min-h-11 items-center gap-1.5 font-medium underline underline-offset-2">
                      {m.businessName}
                      <ArrowRight className="size-4" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Notice>
        )}
        {formError && <Notice tone="error">{formError}</Notice>}
      </form>
    </Dialog>
  )
}

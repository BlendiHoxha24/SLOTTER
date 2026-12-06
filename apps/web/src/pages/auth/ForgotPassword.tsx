import { zodResolver } from '@hookform/resolvers/zod'
import { forgotPasswordSchema } from '@slotter/shared'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import type { z } from 'zod'
import { Button } from '../../components/ui/Button'
import { Notice } from '../../components/ui/Feedback'
import { TextField } from '../../components/ui/Field'
import { t } from '../../i18n'
import { post } from '../../lib/api'
import { applyServerErrors } from '../../lib/forms'
import { AuthShell } from './AuthShell'

export default function ForgotPassword() {
  const [sent, setSent] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, setError, formState } = useForm<z.input<typeof forgotPasswordSchema>>({ resolver: zodResolver(forgotPasswordSchema) })

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      await post('/auth/forgot-password', values)
      setSent(true)
    } catch (e) {
      setFormError(applyServerErrors(e, setError, ['email']))
    }
  })

  return (
    <AuthShell
      title={t('common.auth.forgotTitle')}
      lead={sent ? undefined : t('common.auth.forgotLead')}
      footer={
        <Link to="/login" className="font-medium text-ink underline underline-offset-4">
          {t('common.nav.signIn')}
        </Link>
      }
    >
      {sent ? (
        <Notice tone="success">{t('common.auth.forgotDone')}</Notice>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {formError && <Notice tone="error">{formError}</Notice>}
          <TextField label={t('common.auth.email')} type="email" autoComplete="email" autoFocus error={formState.errors.email?.message} {...register('email')} />
          <Button type="submit" variant="primary" size="lg" loading={formState.isSubmitting}>
            {t('common.auth.forgotButton')}
          </Button>
        </form>
      )}
    </AuthShell>
  )
}

import { zodResolver } from '@hookform/resolvers/zod'
import { registerSchema, type CurrentUser, type RegisterInput } from '@slotter/shared'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { Button } from '../../components/ui/Button'
import { Notice } from '../../components/ui/Feedback'
import { TextField } from '../../components/ui/Field'
import { t } from '../../i18n'
import { post } from '../../lib/api'
import { meKey, safeNext, useMe } from '../../lib/auth'
import { applyServerErrors } from '../../lib/forms'
import { AuthShell, homeFor } from './AuthShell'

export default function Register() {
  const me = useMe()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next')
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, setError, formState } = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) })

  if (me.data && !formState.isSubmitSuccessful) return <Navigate to={safeNext(next, homeFor(me.data))} replace />

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      const user = await post<CurrentUser>('/auth/register', values)
      qc.setQueryData(meKey, user)
      navigate(safeNext(next, '/me'), { replace: true })
    } catch (e) {
      setFormError(applyServerErrors(e, setError, ['name', 'email', 'password', 'phone']))
    }
  })

  return (
    <AuthShell
      title={t('common.auth.registerTitle')}
      lead={t('common.auth.registerLead')}
      footer={
        <>
          {t('common.auth.haveAccount')}{' '}
          <Link to={next ? `/login?next=${encodeURIComponent(next)}` : '/login'} className="font-medium text-ink underline underline-offset-4">
            {t('common.nav.signIn')}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && <Notice tone="error">{formError}</Notice>}
        <TextField label={t('common.auth.name')} autoComplete="name" autoFocus error={formState.errors.name?.message} {...register('name')} />
        <TextField label={t('common.auth.email')} type="email" autoComplete="email" error={formState.errors.email?.message} {...register('email')} />
        <TextField label={t('common.auth.password')} type="password" autoComplete="new-password" hint={t('common.auth.passwordHint')} error={formState.errors.password?.message} {...register('password')} />
        <TextField label={t('common.auth.phone')} type="tel" autoComplete="tel" error={formState.errors.phone?.message} {...register('phone')} />
        <p className="text-sm text-ink-muted">
          {t('common.auth.consent')}{' '}
          <Link to="/privacy" className="underline underline-offset-4 hover:text-ink">
            {t('common.auth.consentLink')}
          </Link>
          .
        </p>
        <Button type="submit" variant="primary" size="lg" loading={formState.isSubmitting}>
          {t('common.auth.registerButton')}
        </Button>
      </form>
    </AuthShell>
  )
}

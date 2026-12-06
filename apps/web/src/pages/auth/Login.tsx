import { zodResolver } from '@hookform/resolvers/zod'
import { loginSchema, type CurrentUser, type LoginInput } from '@slotter/shared'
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

export default function Login() {
  const me = useMe()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next')
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, setError, formState } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) })

  if (me.data && !formState.isSubmitSuccessful) return <Navigate to={safeNext(next, homeFor(me.data))} replace />

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      const user = await post<CurrentUser>('/auth/login', values)
      qc.setQueryData(meKey, user)
      navigate(safeNext(next, homeFor(user)), { replace: true })
    } catch (e) {
      setFormError(applyServerErrors(e, setError, ['email', 'password']))
    }
  })

  const withNext = (path: string) => (next ? `${path}?next=${encodeURIComponent(next)}` : path)

  return (
    <AuthShell
      title={t('common.auth.signInTitle')}
      lead={t('common.auth.signInLead')}
      footer={
        <>
          {t('common.auth.noAccount')}{' '}
          <Link to={withNext('/register')} className="font-medium text-ink underline underline-offset-4">
            {t('common.nav.signUp')}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {formError && <Notice tone="error">{formError}</Notice>}
        <TextField label={t('common.auth.email')} type="email" autoComplete="email" autoFocus error={formState.errors.email?.message} {...register('email')} />
        <TextField label={t('common.auth.password')} type="password" autoComplete="current-password" error={formState.errors.password?.message} {...register('password')} />
        <Link to="/forgot-password" className="w-fit rounded text-sm text-ink-soft underline underline-offset-4 hover:text-ink">
          {t('common.auth.forgot')}
        </Link>
        <Button type="submit" variant="primary" size="lg" loading={formState.isSubmitting}>
          {t('common.auth.signInButton')}
        </Button>
      </form>
    </AuthShell>
  )
}

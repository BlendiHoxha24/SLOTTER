import { zodResolver } from '@hookform/resolvers/zod'
import { passwordSchema } from '@slotter/shared'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router'
import { z } from 'zod'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Notice } from '../../components/ui/Feedback'
import { TextField } from '../../components/ui/Field'
import { t } from '../../i18n'
import { post } from '../../lib/api'
import { meKey } from '../../lib/auth'
import { applyServerErrors } from '../../lib/forms'
import { AuthShell } from './AuthShell'

const schema = z.object({ password: passwordSchema, repeat: z.string() }).refine((v) => v.password === v.repeat, { path: ['repeat'], message: t('common.auth.mismatch') })

/**
 * The token arrives in the URL fragment (#token=…) so it never reaches server logs or the
 * Referer header; `?token=` is accepted too. It is removed from the address bar immediately.
 */
function useResetToken() {
  const loc = useLocation()
  const [token] = useState(() => new URLSearchParams(loc.hash.slice(1)).get('token') ?? new URLSearchParams(loc.search).get('token') ?? '')
  useEffect(() => {
    if (token) window.history.replaceState(null, '', '/reset-password')
  }, [token])
  return token
}

export default function ResetPassword() {
  const token = useResetToken()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [done, setDone] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, setError, formState } = useForm<z.input<typeof schema>>({ resolver: zodResolver(schema) })

  const onSubmit = handleSubmit(async ({ password }) => {
    setFormError(null)
    try {
      await post('/auth/reset-password', { token, password })
      // Every session was revoked by the reset.
      qc.setQueryData(meKey, null)
      setDone(true)
    } catch (e) {
      setFormError(applyServerErrors(e, setError, ['password']))
    }
  })

  if (!token)
    return (
      <AuthShell title={t('common.auth.resetTitle')}>
        <Notice tone="error">{t('common.auth.resetIncomplete')}</Notice>
        <ButtonLink to="/forgot-password" variant="primary">
          {t('common.auth.forgotButton')}
        </ButtonLink>
      </AuthShell>
    )

  return (
    <AuthShell title={t('common.auth.resetTitle')} lead={done ? undefined : t('common.auth.passwordHint')}>
      {done ? (
        <>
          <Notice tone="success">{t('common.auth.resetDone')}</Notice>
          <Button variant="primary" size="lg" onClick={() => navigate('/login', { replace: true })}>
            {t('common.nav.signIn')}
          </Button>
        </>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {formError && (
            <Notice tone="error">
              {formError}{' '}
              <Link to="/forgot-password" className="underline underline-offset-4">
                {t('common.auth.forgotButton')}
              </Link>
            </Notice>
          )}
          <TextField label={t('common.auth.newPassword')} type="password" autoComplete="new-password" autoFocus error={formState.errors.password?.message} {...register('password')} />
          <TextField label={t('common.auth.repeatPassword')} type="password" autoComplete="new-password" error={formState.errors.repeat?.message} {...register('repeat')} />
          <Button type="submit" variant="primary" size="lg" loading={formState.isSubmitting}>
            {t('common.auth.resetButton')}
          </Button>
        </form>
      )}
    </AuthShell>
  )
}

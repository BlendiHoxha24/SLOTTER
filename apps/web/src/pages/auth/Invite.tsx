import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, ButtonLink } from '../../components/ui/Button'
import { EmptyState, Notice, Spinner } from '../../components/ui/Feedback'
import { t } from '../../i18n'
import { post } from '../../lib/api'
import { meKey, useMe } from '../../lib/auth'
import { relative } from '../../lib/format'
import { AuthShell } from './AuthShell'

const STORE = 'slotter.invite'

/**
 * The invite token arrives in the URL fragment (never sent to a server). It is moved to
 * sessionStorage and removed from the address bar, so it survives a detour through sign-in
 * without ever appearing in a path or query string.
 */
function takeToken(): string {
  const fromHash = new URLSearchParams(window.location.hash.slice(1)).get('token')
  if (fromHash) {
    sessionStorage.setItem(STORE, fromHash)
    history.replaceState(history.state, '', window.location.pathname)
    return fromHash
  }
  return sessionStorage.getItem(STORE) ?? ''
}

export default function Invite() {
  const [token] = useState(takeToken)
  const me = useMe()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const signedIn = Boolean(me.data)
  const invite = useQuery({
    queryKey: ['invite', token],
    queryFn: () => post<{ businessName: string; staffName: string; expiresAt: string }>('/invites/preview', { token }),
    enabled: signedIn && Boolean(token),
    retry: false,
  })
  const accept = useMutation({
    mutationFn: () => post<{ businessId: string }>('/invites/accept', { token }),
    onSuccess: async ({ businessId }) => {
      sessionStorage.removeItem(STORE)
      await qc.invalidateQueries({ queryKey: meKey })
      navigate(`/biz/${businessId}`, { replace: true })
    },
  })

  if (me.isPending) return <Spinner />
  if (!token)
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <EmptyState title={t('customer.invite.invalid')} body={t('customer.invite.missing')} action={<ButtonLink to="/">{t('site.notFound.home')}</ButtonLink>} />
      </div>
    )
  if (!signedIn)
    return (
      <AuthShell title={t('customer.invite.signInTitle')} lead={t('customer.invite.signInLead')}>
        <div className="flex flex-wrap gap-3">
          <ButtonLink to="/login?next=/invite" variant="primary" size="lg">
            {t('common.auth.signInButton')}
          </ButtonLink>
          <ButtonLink to="/register?next=/invite" size="lg">
            {t('common.auth.registerButton')}
          </ButtonLink>
        </div>
      </AuthShell>
    )
  if (invite.isPending) return <Spinner />
  if (invite.isError)
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <EmptyState title={t('customer.invite.invalid')} body={invite.error.message} action={<ButtonLink to="/">{t('site.notFound.home')}</ButtonLink>} />
      </div>
    )
  const inv = invite.data
  return (
    <AuthShell title={t('customer.invite.title', { business: inv.businessName })} lead={t('customer.invite.lead', { staff: inv.staffName, email: me.data?.email ?? '' })}>
      {accept.isError && <Notice tone="error">{accept.error.message}</Notice>}
      <p className="text-sm text-ink-muted">{t('customer.invite.expires', { when: relative(inv.expiresAt) })}</p>
      <Button variant="primary" size="lg" loading={accept.isPending} onClick={() => accept.mutate()}>
        {t('customer.invite.accept')}
      </Button>
    </AuthShell>
  )
}

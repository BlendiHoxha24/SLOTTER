import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { Button, ButtonLink } from '../../components/ui/Button'
import { EmptyState, Notice, Spinner } from '../../components/ui/Feedback'
import { t } from '../../i18n'
import { get, post } from '../../lib/api'
import { meKey, useMe } from '../../lib/auth'
import { relative } from '../../lib/format'
import { AuthShell } from './AuthShell'

export default function Invite() {
  const { token = '' } = useParams()
  const me = useMe()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const invite = useQuery({ queryKey: ['invite', token], queryFn: ({ signal }) => get<{ businessName: string; staffName: string; expiresAt: string }>(`/invites/${encodeURIComponent(token)}`, signal), retry: false })
  const accept = useMutation({
    mutationFn: () => post<{ businessId: string }>(`/invites/${encodeURIComponent(token)}/accept`),
    onSuccess: async ({ businessId }) => {
      await qc.invalidateQueries({ queryKey: meKey })
      navigate(`/biz/${businessId}`, { replace: true })
    },
  })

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

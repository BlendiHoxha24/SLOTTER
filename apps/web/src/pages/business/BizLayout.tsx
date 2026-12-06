import { Boxes, CalendarDays, Clock, ExternalLink, Home, LayoutDashboard, ListChecks, LogOut, Plug, Scissors, Settings, Users, UsersRound } from 'lucide-react'
import { useId } from 'react'
import { Link, useNavigate } from 'react-router'
import { DashboardLayout, type DashNavItem } from '../../components/layout/DashboardLayout'
import { Logo } from '../../components/brand/Logo'
import { ButtonLink } from '../../components/ui/Button'
import { EmptyState, Notice, Spinner } from '../../components/ui/Feedback'
import { t } from '../../i18n'
import { useMe, useMembership, useSignOut } from '../../lib/auth'
import { useBizId, useBusiness } from './api'
import { Pill } from './ui'

export default function BizLayout() {
  const me = useMe()
  const membership = useMembership()
  const businessId = useBizId()
  const business = useBusiness()
  const navigate = useNavigate()
  const signOut = useSignOut()
  const switchId = useId()

  if (me.isPending) return <Spinner />
  if (!membership) {
    return (
      <main id="main" className="grid min-h-dvh place-items-center px-4">
        <div className="surface w-full max-w-lg">
          <div className="px-6 pt-6">
            <Link to="/" aria-label="SLOTTER home">
              <Logo />
            </Link>
          </div>
          <EmptyState
            title={t('business.layout.notFoundTitle')}
            body={t('business.layout.notFoundBody')}
            action={
              <ButtonLink to={me.data?.memberships[0] ? `/biz/${me.data.memberships[0].businessId}` : '/me'} variant="primary">
                {me.data?.memberships[0] ? t('business.layout.openYourBusiness') : t('business.layout.goToMyAppointments')}
              </ButtonLink>
            }
          />
        </div>
      </main>
    )
  }

  const owner = membership.role === 'OWNER'
  const root = `/biz/${businessId}`
  const nav: DashNavItem[] = [
    { to: root, label: t('business.nav.overview'), icon: LayoutDashboard, end: true },
    { to: `${root}/calendar`, label: t('business.nav.calendar'), icon: CalendarDays },
    { to: `${root}/appointments`, label: t('business.nav.appointments'), icon: ListChecks },
    ...(membership.canViewCustomers ? [{ to: `${root}/customers`, label: t('business.nav.customers'), icon: UsersRound }] : []),
    ...(owner
      ? [
          { to: `${root}/staff`, label: t('business.nav.staff'), icon: Users },
          { to: `${root}/services`, label: t('business.nav.services'), icon: Scissors },
          { to: `${root}/resources`, label: t('business.nav.resources'), icon: Boxes },
        ]
      : []),
    { to: `${root}/schedule`, label: t('business.nav.schedule'), icon: Clock },
    ...(owner
      ? [
          { to: `${root}/settings`, label: t('business.nav.settings'), icon: Settings },
          { to: `${root}/integrations`, label: t('business.nav.integrations'), icon: Plug },
        ]
      : []),
  ]

  const b = business.data
  const heading = (
    <div className="flex flex-col gap-2">
      <p className="font-display text-xl leading-tight text-ink">{b?.name ?? membership.businessName}</p>
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        {b && <Pill>{b.status === 'PUBLISHED' ? t('business.layout.published') : t('business.layout.draft')}</Pill>}
        <span>{owner ? t('business.layout.roleOwner') : t('business.layout.roleStaff')}</span>
      </div>
      {b && !b.isActive && (
        <Notice tone="warning" title={t('business.layout.deactivatedTitle')}>
          {b.deactivatedReason || t('business.layout.deactivatedBody')}
        </Notice>
      )}
    </div>
  )

  const memberships = me.data?.memberships ?? []
  const switcher =
    memberships.length > 1 ? (
      <div className="flex flex-col gap-1.5 px-2">
        <label htmlFor={switchId} className="text-sm font-medium text-ink-soft">
          {t('business.layout.switch')}
        </label>
        <select id={switchId} className="field-input" value={businessId} onChange={(e) => navigate(`/biz/${e.target.value}`)}>
          {memberships.map((m) => (
            <option key={m.businessId} value={m.businessId}>
              {m.businessName}
            </option>
          ))}
        </select>
      </div>
    ) : undefined

  const footer = (
    <div className="flex flex-col gap-1 border-t border-[rgb(70_52_34/0.08)] pt-3">
      {b?.status === 'PUBLISHED' && (
        <a href={`/b/${b.slug}`} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-3 rounded-full px-4 text-sm text-ink-soft hover:bg-clay-200/60 hover:text-ink">
          <ExternalLink className="size-4" aria-hidden />
          {t('business.layout.publicPage')}
        </a>
      )}
      <Link to="/me" className="flex min-h-11 items-center gap-3 rounded-full px-4 text-sm text-ink-soft hover:bg-clay-200/60 hover:text-ink">
        <Home className="size-4" aria-hidden />
        {t('business.layout.myAppointments')}
      </Link>
      <button
        type="button"
        onClick={async () => {
          await signOut()
          navigate('/')
        }}
        className="flex min-h-11 items-center gap-3 rounded-full px-4 text-left text-sm text-ink-soft hover:bg-clay-200/60 hover:text-ink"
      >
        <LogOut className="size-4" aria-hidden />
        {t('common.nav.signOut')}
      </button>
    </div>
  )

  return <DashboardLayout nav={nav} heading={heading} switcher={switcher} footer={footer} />
}

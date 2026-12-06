import { Bell, Briefcase, CalendarDays, LogOut, Menu, Shield, UserRound, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { t } from '../../i18n'
import { useMe, useSignOut } from '../../lib/auth'
import { cn } from '../../lib/cn'
import { Logo } from '../brand/Logo'
import { ButtonLink, IconButton } from '../ui/Button'

const navLink = ({ isActive }: { isActive: boolean }) =>
  cn('rounded-full px-3.5 py-2 text-[0.95rem] text-ink-soft hover:text-ink', isActive && 'bg-clay-50 text-ink shadow-[var(--shadow-inset)]')

export function SkipLink() {
  return (
    <a href="#main" className="sr-only z-50 rounded-full bg-ink px-4 py-2 text-clay-50 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
      {t('common.nav.skip')}
    </a>
  )
}

function AccountLinks({ onNavigate, vertical }: { onNavigate?: () => void; vertical?: boolean }) {
  const me = useMe()
  const signOut = useSignOut()
  const navigate = useNavigate()
  if (!me.data) return null
  const firstBiz = me.data.memberships[0]
  const item = cn('flex items-center gap-3 rounded-full px-3.5 py-2.5 text-ink-soft hover:bg-clay-200/60 hover:text-ink', !vertical && 'py-2')
  return (
    <>
      <Link to="/me" className={item} onClick={onNavigate}>
        <CalendarDays className="size-4.5" aria-hidden />
        <span className={cn(!vertical && 'sr-only xl:not-sr-only')}>{t('common.nav.myAppointments')}</span>
      </Link>
      <Link to="/notifications" className={cn(item, 'relative')} onClick={onNavigate}>
        <Bell className="size-4.5" aria-hidden />
        <span className={cn(!vertical && 'sr-only')}>{t('common.nav.notifications')}</span>
        {me.data.unreadNotifications > 0 && (
          <span className="tabular grid min-w-5 place-items-center rounded-full bg-ember-600 px-1 text-[0.7rem] font-semibold text-white" aria-label={`${me.data.unreadNotifications} unread`}>
            {me.data.unreadNotifications > 99 ? '99+' : me.data.unreadNotifications}
          </span>
        )}
      </Link>
      {firstBiz && (
        <Link to={`/biz/${firstBiz.businessId}`} className={item} onClick={onNavigate}>
          <Briefcase className="size-4.5" aria-hidden />
          <span className={cn(!vertical && 'sr-only xl:not-sr-only')}>{t('common.nav.dashboard')}</span>
        </Link>
      )}
      {me.data.platformRole === 'ADMIN' && (
        <Link to="/admin" className={item} onClick={onNavigate}>
          <Shield className="size-4.5" aria-hidden />
          <span className={cn(!vertical && 'sr-only')}>{t('common.nav.admin')}</span>
        </Link>
      )}
      <Link to="/me/profile" className={item} onClick={onNavigate}>
        <UserRound className="size-4.5" aria-hidden />
        <span className={cn(!vertical && 'sr-only')}>{t('common.nav.account')}</span>
      </Link>
      <button
        type="button"
        className={item}
        onClick={async () => {
          onNavigate?.()
          await signOut()
          navigate('/')
        }}
      >
        <LogOut className="size-4.5" aria-hidden />
        <span className={cn(!vertical && 'sr-only')}>{t('common.nav.signOut')}</span>
      </button>
    </>
  )
}

export function SiteHeader() {
  const me = useMe()
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  useEffect(() => setOpen(false), [loc.pathname])
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [open])

  return (
    <header className="sticky top-0 z-40 border-b border-[rgb(70_52_34/0.07)] bg-clay-100/92 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link to="/" aria-label="SLOTTER home" className="rounded-full">
          <Logo />
        </Link>
        <nav aria-label="Main" className="ml-4 hidden items-center gap-1 md:flex">
          <NavLink to="/discover" className={navLink}>
            {t('common.nav.discover')}
          </NavLink>
          <NavLink to="/for-business" className={navLink}>
            {t('common.nav.forBusiness')}
          </NavLink>
          <NavLink to="/pricing" className={navLink}>
            {t('common.nav.pricing')}
          </NavLink>
        </nav>
        <div className="ml-auto hidden items-center gap-1 md:flex">
          {me.data ? (
            <AccountLinks />
          ) : me.isPending ? null : (
            <>
              <ButtonLink to="/login" variant="ghost" size="sm">
                {t('common.nav.signIn')}
              </ButtonLink>
              <ButtonLink to="/register" variant="primary" size="sm">
                {t('common.nav.signUp')}
              </ButtonLink>
            </>
          )}
        </div>
        <IconButton label={open ? t('common.nav.close') : t('common.nav.menu')} className="ml-auto md:hidden" aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen((o) => !o)}>
          {open ? <X className="size-6" aria-hidden /> : <Menu className="size-6" aria-hidden />}
        </IconButton>
      </div>
      {open && (
        <div id="mobile-menu" className="fixed inset-x-0 bottom-0 top-16 z-40 overflow-y-auto bg-clay-100 px-4 pb-10 pt-4 md:hidden">
          <nav aria-label="Main" className="flex flex-col gap-1 text-lg">
            {[
              ['/discover', t('common.nav.discover')],
              ['/for-business', t('common.nav.forBusiness')],
              ['/pricing', t('common.nav.pricing')],
              ['/faq', t('common.nav.faq')],
            ].map(([to, label]) => (
              <NavLink key={to} to={to} className={({ isActive }) => cn('rounded-[var(--radius-md)] px-4 py-3', isActive ? 'bg-clay-50 text-ink shadow-[var(--shadow-inset)]' : 'text-ink-soft')}>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-6 border-t border-[rgb(70_52_34/0.1)] pt-6">
            {me.data ? (
              <div className="flex flex-col gap-1">
                <p className="px-3.5 pb-2 text-sm text-ink-muted">{me.data.email}</p>
                <AccountLinks vertical onNavigate={() => setOpen(false)} />
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <ButtonLink to="/register" variant="primary" size="lg">
                  {t('common.nav.signUp')}
                </ButtonLink>
                <ButtonLink to="/login" size="lg">
                  {t('common.nav.signIn')}
                </ButtonLink>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-[rgb(70_52_34/0.08)]">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 text-sm text-ink-muted sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="max-w-xs">{t('common.tagline')}</p>
        </div>
        <nav aria-label="Product" className="flex flex-col gap-2">
          <span className="font-medium text-ink">Product</span>
          <Link to="/discover" className="hover:text-ink">Find a business</Link>
          <Link to="/for-business" className="hover:text-ink">For businesses</Link>
          <Link to="/pricing" className="hover:text-ink">Pricing</Link>
        </nav>
        <nav aria-label="Help" className="flex flex-col gap-2">
          <span className="font-medium text-ink">Help</span>
          <Link to="/faq" className="hover:text-ink">FAQ</Link>
          <Link to="/contact" className="hover:text-ink">Contact</Link>
          <Link to="/privacy" className="hover:text-ink">Privacy</Link>
        </nav>
        <p className="lg:text-right">Times are shown in each business’s own timezone.</p>
      </div>
    </footer>
  )
}

export function PublicLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <SiteHeader />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  )
}

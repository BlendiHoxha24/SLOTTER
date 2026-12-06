import { ArrowLeft, Building2, LayoutDashboard, ScrollText, Tags, Users } from 'lucide-react'
import { DashboardLayout, type DashNavItem } from '../../components/layout/DashboardLayout'
import { ButtonLink } from '../../components/ui/Button'
import { t } from '../../i18n'
import { useMe } from '../../lib/auth'

export default function AdminLayout() {
  const me = useMe()
  const nav: DashNavItem[] = [
    { to: '/admin', label: t('admin.nav.overview'), icon: LayoutDashboard, end: true },
    { to: '/admin/users', label: t('admin.nav.users'), icon: Users },
    { to: '/admin/businesses', label: t('admin.nav.businesses'), icon: Building2 },
    { to: '/admin/categories', label: t('admin.nav.categories'), icon: Tags },
    { to: '/admin/audit', label: t('admin.nav.audit'), icon: ScrollText },
  ]
  return (
    <DashboardLayout
      nav={nav}
      heading={
        <div>
          <p className="text-lg leading-snug text-ink font-display">{t('admin.heading')}</p>
          {me.data && <p className="mt-0.5 truncate text-sm text-ink-muted">{me.data.email}</p>}
        </div>
      }
      footer={
        <ButtonLink to="/" variant="ghost" className="justify-start" icon={<ArrowLeft className="size-4" aria-hidden />}>
          {t('admin.backToSite')}
        </ButtonLink>
      }
    />
  )
}

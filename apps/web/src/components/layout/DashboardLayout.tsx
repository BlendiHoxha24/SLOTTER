import { ChevronDown, Menu, X, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { cn } from '../../lib/cn'
import { Logo } from '../brand/Logo'
import { IconButton } from '../ui/Button'
import { SkipLink } from './PublicLayout'

export interface DashNavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

/**
 * Shell for the business dashboard and the admin panel.
 * Desktop: a quiet sidebar. Mobile: a top bar with the current section and a full-height menu.
 */
export function DashboardLayout({ nav, heading, switcher, footer }: { nav: DashNavItem[]; heading: ReactNode; switcher?: ReactNode; footer?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  useEffect(() => setOpen(false), [loc.pathname])
  const current = nav.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to))) ?? nav[0]

  const links = (
    <nav aria-label="Sections" className="flex flex-col gap-1">
      {nav.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          className={({ isActive }) =>
            cn('flex min-h-11 items-center gap-3 rounded-full px-4 text-[0.95rem]', isActive ? 'bg-clay-50 font-medium text-ink shadow-[var(--shadow-inset)]' : 'text-ink-soft hover:bg-clay-200/60 hover:text-ink')
          }
        >
          <n.icon className="size-[1.15rem]" aria-hidden />
          {n.label}
        </NavLink>
      ))}
    </nav>
  )

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr]">
      <SkipLink />
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-[rgb(70_52_34/0.07)] px-4 py-5 lg:flex">
        <Link to="/" className="px-2" aria-label="SLOTTER home">
          <Logo />
        </Link>
        <div className="px-2">{heading}</div>
        {switcher}
        <div className="min-h-0 flex-1 overflow-y-auto">{links}</div>
        {footer}
      </aside>

      <div className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-[rgb(70_52_34/0.07)] bg-clay-100/95 px-3 backdrop-blur-sm lg:hidden">
        <IconButton label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="dash-menu" onClick={() => setOpen((o) => !o)}>
          {open ? <X className="size-6" aria-hidden /> : <Menu className="size-6" aria-hidden />}
        </IconButton>
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex min-w-0 items-center gap-1.5 text-left font-medium text-ink" aria-hidden tabIndex={-1}>
          <current.icon className="size-4 shrink-0 text-ink-muted" aria-hidden />
          <span className="truncate">{current.label}</span>
          <ChevronDown className="size-4 shrink-0 text-ink-muted" aria-hidden />
        </button>
        <Link to="/" className="ml-auto" aria-label="SLOTTER home">
          <Logo className="[&_span]:hidden sm:[&_span]:inline" />
        </Link>
      </div>
      {open && (
        <div id="dash-menu" className="fixed inset-x-0 bottom-0 top-14 z-40 flex flex-col gap-5 overflow-y-auto bg-clay-100 px-4 py-5 lg:hidden">
          <div className="px-2">{heading}</div>
          {switcher}
          {links}
          {footer}
        </div>
      )}

      <main id="main" className="min-w-0 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  )
}

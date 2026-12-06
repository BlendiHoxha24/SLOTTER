import type { CurrentUser } from '@slotter/shared'
import { useEffect, type ReactNode } from 'react'
import { LogoMark } from '../../components/brand/Logo'

/** Narrow centred card used by every sign-in style page. */
export function AuthShell({ title, lead, children, footer }: { title: string; lead?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · SLOTTER`
  }, [title])
  return (
    <div className="mx-auto flex max-w-md flex-col gap-6 px-4 py-10 sm:py-16">
      <section className="surface flex flex-col gap-6 p-6 motion-safe:animate-rise sm:p-8">
        <div className="flex flex-col gap-3">
          <LogoMark className="size-10" />
          <h1 className="text-3xl text-ink sm:text-4xl">{title}</h1>
          {lead && <p className="text-ink-soft">{lead}</p>}
        </div>
        {children}
      </section>
      {footer && <p className="text-center text-sm text-ink-soft">{footer}</p>}
    </div>
  )
}

/** Where to go after signing in when there is no explicit `next`. */
export function homeFor(user: CurrentUser) {
  if (user.platformRole === 'ADMIN') return '/admin'
  if (user.memberships.length) return `/biz/${user.memberships[0].businessId}`
  return '/me'
}

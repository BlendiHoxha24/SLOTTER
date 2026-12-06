import type { ReactNode } from 'react'

/** A titled panel on the account page. The danger tone is reserved for irreversible actions. */
export function Section({ id, title, lead, children, tone }: { id: string; title: string; lead?: ReactNode; children: ReactNode; tone?: 'danger' }) {
  return (
    <section aria-labelledby={id} className={tone === 'danger' ? 'surface-flat p-5 outline-rejected/30 sm:p-7' : 'surface p-5 sm:p-7'}>
      <h2 id={id} className={tone === 'danger' ? 'text-2xl text-rejected' : 'text-2xl text-ink'}>
        {title}
      </h2>
      {lead && <div className="mt-1 max-w-xl text-sm text-ink-muted">{lead}</div>}
      <div className="mt-5">{children}</div>
    </section>
  )
}

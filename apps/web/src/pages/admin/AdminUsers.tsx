import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, KeyRound, Settings2, ShieldCheck, ShieldMinus, ShieldPlus, UserRoundCheck, UserRoundX, Users } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { EmptyState, ErrorState, Notice, PageHeader, Pagination, Skeleton } from '../../components/ui/Feedback'
import { useToast } from '../../components/ui/Toast'
import { t } from '../../i18n'
import { ApiError, errorMessage, get, patch, post, qs } from '../../lib/api'
import { useMe } from '../../lib/auth'
import { adminKeys, useAdminTitle, plural, shortDate, useListParams, type AdminPage, type AdminUser } from './adminApi'
import { ActivePill, Pill, ResultCount, SearchBox } from './adminUi'

type Step = 'menu' | 'active' | 'role' | 'reset'

export default function AdminUsers() {
  useAdminTitle(t('admin.users.title'))
  const { q, page, setQuery, setPage } = useListParams()
  const me = useMe()
  const users = useQuery({
    queryKey: adminKeys.users(q, page),
    queryFn: ({ signal }) => get<AdminPage<AdminUser>>(`/admin/users${qs({ q, page })}`, signal),
    placeholderData: keepPreviousData,
  })
  const [selected, setSelected] = useState<AdminUser | null>(null)
  const meId = me.data?.id

  const data = users.data
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('admin.users.title')} lead={t('admin.users.lead')} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <SearchBox value={q} onChange={setQuery} placeholder={t('admin.users.searchPlaceholder')} />
        <ResultCount total={data?.total} loading={users.isPending} />
      </div>

      {users.isError ? (
        <div className="surface">
          <ErrorState error={users.error} onRetry={() => users.refetch()} />
        </div>
      ) : !data ? (
        <ListSkeleton />
      ) : data.items.length === 0 ? (
        <div className="surface">
          {q ? <EmptyState title={t('admin.common.noMatchTitle', { q })} body={t('admin.common.noMatchBody')} /> : <EmptyState icon={<Users className="size-7" aria-hidden />} title={t('admin.users.emptyTitle')} body={t('admin.users.emptyBody')} />}
        </div>
      ) : (
        <div className={users.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined} aria-busy={users.isFetching || undefined}>
          {/* Desktop and tablet: table */}
          <div className="surface hidden overflow-hidden md:block">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">{t('admin.users.title')}</caption>
              <thead>
                <tr className="border-b border-[rgb(70_52_34/0.1)] text-left text-ink-muted">
                  <th scope="col" className="py-3 pl-5 pr-3 font-medium">{t('admin.users.name')}</th>
                  <th scope="col" className="px-3 py-3 font-medium">{t('admin.users.role')}</th>
                  <th scope="col" className="px-3 py-3 font-medium">{t('admin.users.status')}</th>
                  <th scope="col" className="px-3 py-3 font-medium max-lg:hidden">{t('admin.users.activity')}</th>
                  <th scope="col" className="px-3 py-3 font-medium max-lg:hidden">{t('admin.users.joined')}</th>
                  <th scope="col" className="py-3 pl-3 pr-5 text-right font-medium"><span className="sr-only">{t('admin.common.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((u) => (
                  <tr key={u.id} className="border-b border-[rgb(70_52_34/0.06)] last:border-0">
                    <th scope="row" className="py-3 pl-5 pr-3 text-left font-normal">
                      <span className="flex flex-wrap items-center gap-2 font-medium text-ink">
                        {u.name}
                        {u.id === meId && <span className="rounded-full bg-clay-200 px-2 py-0.5 text-xs font-medium text-ink-soft">{t('admin.users.you')}</span>}
                        {u.isDemo && <span className="rounded-full bg-clay-200 px-2 py-0.5 text-xs font-medium text-ink-soft">{t('admin.demo')}</span>}
                      </span>
                      <span className="block break-all text-ink-muted">{u.email}</span>
                    </th>
                    <td className="px-3 py-3"><RoleLabel role={u.platformRole} /></td>
                    <td className="px-3 py-3"><ActivePill active={u.isActive} /></td>
                    <td className="tabular px-3 py-3 text-ink-soft max-lg:hidden"><Activity u={u} /></td>
                    <td className="tabular px-3 py-3 text-ink-soft max-lg:hidden">{shortDate(u.createdAt)}</td>
                    <td className="py-3 pl-3 pr-5 text-right">
                      <Button onClick={() => setSelected(u)} icon={<Settings2 className="size-4" aria-hidden />} aria-label={t('admin.users.moreFor', { name: u.name })}>
                        {t('admin.users.manage')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile: cards */}
          <ul className="flex flex-col gap-3 md:hidden">
            {data.items.map((u) => (
              <li key={u.id} className="surface-flat flex flex-col gap-3 p-4">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                    {u.name}
                    {u.id === meId && <span className="rounded-full bg-clay-200 px-2 py-0.5 text-xs font-medium text-ink-soft">{t('admin.users.you')}</span>}
                        {u.isDemo && <span className="rounded-full bg-clay-200 px-2 py-0.5 text-xs font-medium text-ink-soft">{t('admin.demo')}</span>}
                  </p>
                  <p className="break-all text-sm text-ink-muted">{u.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <RoleLabel role={u.platformRole} />
                  <ActivePill active={u.isActive} />
                </div>
                <p className="tabular text-sm text-ink-muted">
                  <Activity u={u} /> · {shortDate(u.createdAt)}
                </p>
                <Button onClick={() => setSelected(u)} icon={<Settings2 className="size-4" aria-hidden />} aria-label={t('admin.users.moreFor', { name: u.name })}>
                  {t('admin.users.manage')}
                </Button>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </div>
      )}

      {selected && <ManageUserDialog key={selected.id} user={selected} isSelf={selected.id === meId} onClose={() => setSelected(null)} onChanged={setSelected} />}
    </div>
  )
}

function Activity({ u }: { u: AdminUser }) {
  return (
    <>
      {plural(u.appointments, t('admin.users.bookingsOne'), t('admin.users.bookings', { count: u.appointments }))}
      {u.memberships > 0 && <> · {plural(u.memberships, t('admin.users.membershipsOne'), t('admin.users.memberships', { count: u.memberships }))}</>}
    </>
  )
}

function RoleLabel({ role }: { role: AdminUser['platformRole'] }) {
  return role === 'ADMIN' ? (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-ink">
      <ShieldCheck className="size-4" aria-hidden />
      {t('admin.users.roleAdmin')}
    </span>
  ) : (
    <span className="text-ink-soft">{t('admin.users.roleUser')}</span>
  )
}

function ListSkeleton() {
  return (
    <div className="surface flex flex-col gap-4 p-5" aria-busy="true" aria-label={t('common.states.loading')}>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex items-center gap-4">
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-56" />
          </div>
          <Skeleton className="h-11 w-24 rounded-full" />
        </div>
      ))}
    </div>
  )
}

function ManageUserDialog({ user, isSelf, onClose, onChanged }: { user: AdminUser; isSelf: boolean; onClose: () => void; onChanged: (u: AdminUser) => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [step, setStep] = useState<Step>('menu')
  const [reset, setReset] = useState<{ url: string; expiresInMinutes: number } | null>(null)
  const name = user.name

  const update = useMutation({
    mutationFn: (body: { isActive?: boolean; platformRole?: 'USER' | 'ADMIN' }) => patch<{ ok: true }>(`/admin/users/${user.id}`, body),
    onSuccess: (_r, body) => {
      qc.invalidateQueries({ queryKey: ['admin', 'users'] })
      qc.invalidateQueries({ queryKey: adminKeys.audit })
      qc.invalidateQueries({ queryKey: adminKeys.stats })
      const next = { ...user, ...body }
      onChanged(next)
      if (body.isActive !== undefined) toast.show(body.isActive ? t('admin.users.activated', { name }) : t('admin.users.deactivated', { name }))
      if (body.platformRole) toast.show(body.platformRole === 'ADMIN' ? t('admin.users.promoted', { name }) : t('admin.users.demoted', { name }))
      setStep('menu')
    },
  })

  const issue = useMutation({
    mutationFn: () => post<{ url: string; expiresInMinutes: number }>(`/admin/users/${user.id}/reset-link`),
    onSuccess: (r) => {
      setReset(r)
      qc.invalidateQueries({ queryKey: adminKeys.audit })
    },
  })

  const errorText = (e: unknown) => (e instanceof ApiError && e.code === 'SELF_LOCKOUT' ? t('admin.users.selfLockout') : errorMessage(e))
  const go = (s: Step) => {
    update.reset()
    issue.reset()
    setStep(s)
  }

  let title = name
  let description: string | undefined = user.email
  let body = null
  let footer = null

  if (step === 'menu') {
    body = (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <RoleLabel role={user.platformRole} />
          <ActivePill active={user.isActive} />
          {isSelf && <Pill tone="neutral">{t('admin.users.you')}</Pill>}
        </div>
        <ul className="flex flex-col gap-2">
          <li>
            <ActionRow
              icon={user.isActive ? <UserRoundX className="size-5" aria-hidden /> : <UserRoundCheck className="size-5" aria-hidden />}
              label={user.isActive ? t('admin.users.deactivate') : t('admin.users.activate')}
              onClick={() => go('active')}
            />
          </li>
          <li>
            <ActionRow
              icon={user.platformRole === 'ADMIN' ? <ShieldMinus className="size-5" aria-hidden /> : <ShieldPlus className="size-5" aria-hidden />}
              label={user.platformRole === 'ADMIN' ? t('admin.users.removeAdmin') : t('admin.users.makeAdmin')}
              onClick={() => go('role')}
            />
          </li>
          <li>
            <ActionRow icon={<KeyRound className="size-5" aria-hidden />} label={t('admin.users.resetLink')} onClick={() => go('reset')} />
          </li>
        </ul>
      </div>
    )
    footer = (
      <Button variant="secondary" onClick={onClose}>
        {t('common.actions.close')}
      </Button>
    )
  } else if (step === 'active') {
    const activating = !user.isActive
    title = activating ? t('admin.users.confirmActivateTitle', { name }) : t('admin.users.confirmDeactivateTitle', { name })
    description = undefined
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-ink-soft">{activating ? t('admin.users.confirmActivateBody', { name }) : t('admin.users.confirmDeactivateBody', { name })}</p>
        {update.isError && <Notice tone="error">{errorText(update.error)}</Notice>}
      </div>
    )
    footer = (
      <>
        <Button onClick={() => go('menu')}>{t('common.actions.back')}</Button>
        <Button variant={activating ? 'primary' : 'danger'} loading={update.isPending} onClick={() => update.mutate({ isActive: activating })}>
          {activating ? t('admin.users.activate') : t('admin.users.deactivate')}
        </Button>
      </>
    )
  } else if (step === 'role') {
    const promoting = user.platformRole !== 'ADMIN'
    title = promoting ? t('admin.users.confirmPromoteTitle', { name }) : t('admin.users.confirmDemoteTitle', { name })
    description = undefined
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-ink-soft">{promoting ? t('admin.users.confirmPromoteBody') : t('admin.users.confirmDemoteBody', { name })}</p>
        {update.isError && <Notice tone="error">{errorText(update.error)}</Notice>}
      </div>
    )
    footer = (
      <>
        <Button onClick={() => go('menu')}>{t('common.actions.back')}</Button>
        <Button variant={promoting ? 'primary' : 'danger'} loading={update.isPending} onClick={() => update.mutate({ platformRole: promoting ? 'ADMIN' : 'USER' })}>
          {promoting ? t('admin.users.makeAdmin') : t('admin.users.removeAdmin')}
        </Button>
      </>
    )
  } else if (!reset) {
    title = t('admin.users.resetConfirmTitle', { name })
    description = undefined
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-ink-soft">{t('admin.users.resetConfirmBody', { name })}</p>
        <p className="text-sm text-ink-muted">{t('admin.users.resetIntro', { name })}</p>
        {issue.isError && <Notice tone="error">{errorMessage(issue.error)}</Notice>}
      </div>
    )
    footer = (
      <>
        <Button onClick={() => go('menu')}>{t('common.actions.back')}</Button>
        <Button variant="primary" loading={issue.isPending} onClick={() => issue.mutate()} icon={<KeyRound className="size-4" aria-hidden />}>
          {t('admin.users.resetIssue')}
        </Button>
      </>
    )
  } else {
    title = t('admin.users.resetTitle', { name })
    description = undefined
    body = <ResetLinkResult url={reset.url} minutes={reset.expiresInMinutes} name={name} />
    footer = (
      <Button variant="secondary" onClick={onClose}>
        {t('admin.users.done')}
      </Button>
    )
  }

  return (
    <Dialog open onClose={onClose} title={title} description={description} footer={footer} size="sm">
      {body}
    </Dialog>
  )
}

function ActionRow({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-12 w-full items-center gap-3 rounded-[var(--radius-md)] px-4 text-left text-ink outline outline-[rgb(70_52_34/0.09)] bg-clay-50 hover:bg-clay-200/60">
      <span className="text-ink-soft">{icon}</span>
      <span className="font-medium">{label}</span>
    </button>
  )
}

function ResetLinkResult({ url, minutes, name }: { url: string; minutes: number; name: string }) {
  const [copied, setCopied] = useState<'idle' | 'ok' | 'failed'>('idle')
  const input = useRef<HTMLInputElement>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied('ok')
    } catch {
      input.current?.select()
      setCopied('failed')
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-soft">{t('admin.users.resetIntro', { name })}</p>
      <Notice tone="warning">{t('admin.users.resetWarning', { minutes, name })}</Notice>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="reset-url" className="text-sm font-medium text-ink-soft">
          {t('admin.users.resetUrlLabel')}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input ref={input} id="reset-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="field-input font-mono text-sm" />
          <Button variant="primary" onClick={copy} icon={copied === 'ok' ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}>
            {copied === 'ok' ? t('admin.users.resetCopied') : t('admin.users.resetCopy')}
          </Button>
        </div>
        {/* Announces the result; the button label already shows success visually. */}
        <p role="status" className={copied === 'failed' ? 'text-xs text-rejected' : 'sr-only'}>
          {copied === 'ok' ? t('admin.users.resetCopied') : copied === 'failed' ? t('admin.users.resetCopyFailed') : ''}
        </p>
      </div>
    </div>
  )
}

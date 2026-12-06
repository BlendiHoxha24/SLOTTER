import type { NotificationDto } from '@slotter/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, CheckCheck, ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { Button, ButtonLink } from '../../components/ui/Button'
import { EmptyState, ErrorState, PageHeader, Skeleton } from '../../components/ui/Feedback'
import { useDocumentTitle } from './account/useDocumentTitle'
import { useToast } from '../../components/ui/Toast'
import { t } from '../../i18n'
import { errorMessage, get, post } from '../../lib/api'
import { meKey, useMe } from '../../lib/auth'
import { cn } from '../../lib/cn'
import { notificationTarget } from './account/notificationTarget'
import { absoluteTime, relative } from './account/time'

interface NotificationList {
  items: NotificationDto[]
  unread: number
}

const key = ['notifications'] as const

export default function Notifications() {
  useDocumentTitle(t('account.notifications.title'))
  const qc = useQueryClient()
  const toast = useToast()
  const me = useMe()
  const list = useQuery({ queryKey: key, queryFn: ({ signal }) => get<NotificationList>('/notifications', signal) })

  const refresh = () => {
    qc.invalidateQueries({ queryKey: key })
    qc.invalidateQueries({ queryKey: meKey })
  }

  const markOne = useMutation({
    mutationFn: (id: string) => post(`/notifications/${id}/read`),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: key })
      const now = new Date().toISOString()
      qc.setQueryData<NotificationList>(key, (old) =>
        old ? { unread: Math.max(0, old.unread - (old.items.some((n) => n.id === id && !n.readAt) ? 1 : 0)), items: old.items.map((n) => (n.id === id && !n.readAt ? { ...n, readAt: now } : n)) } : old,
      )
    },
    onError: (e) => toast.show(errorMessage(e), 'error'),
    onSettled: refresh,
  })

  const markAll = useMutation({
    mutationFn: () => post('/notifications/read-all'),
    onSuccess: () => toast.show(t('account.notifications.markedAll')),
    onError: (e) => toast.show(errorMessage(e), 'error'),
    onSettled: refresh,
  })

  const data = list.data
  const unread = data?.unread ?? 0

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <PageHeader
        title={t('account.notifications.title')}
        lead={t('account.notifications.lead')}
        actions={
          data && data.items.length > 0 ? (
            <Button onClick={() => markAll.mutate()} loading={markAll.isPending} disabled={unread === 0} icon={<CheckCheck className="size-4" aria-hidden />}>
              {t('account.notifications.markAll')}
            </Button>
          ) : undefined
        }
      />

      {list.isError ? (
        <div className="surface">
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        </div>
      ) : !data ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label={t('common.states.loading')}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 rounded-[var(--radius-md)]" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <div className="surface">
          <EmptyState
            icon={<Bell className="size-7" aria-hidden />}
            title={t('account.notifications.emptyTitle')}
            body={t('account.notifications.emptyBody')}
            action={
              <ButtonLink to="/discover" variant="primary">
                {t('account.notifications.emptyAction')}
              </ButtonLink>
            }
          />
        </div>
      ) : (
        <>
          <p className="tabular -mt-2 text-sm text-ink-muted" aria-live="polite">
            {unread === 0 ? t('account.notifications.allRead') : unread === 1 ? t('account.notifications.unreadOne') : t('account.notifications.unreadCount', { count: unread })}
          </p>
          <ul className="flex flex-col gap-3">
            {data.items.map((n) => (
              <NotificationItem key={n.id} n={n} target={notificationTarget(n, me.data?.memberships ?? [])} onRead={() => !n.readAt && markOne.mutate(n.id)} />
            ))}
          </ul>
          {data.items.length >= 50 && <p className="text-center text-sm text-ink-muted">{t('account.notifications.showing', { count: data.items.length })}</p>}
        </>
      )}
    </div>
  )
}

function NotificationItem({ n, target, onRead }: { n: NotificationDto; target: ReturnType<typeof notificationTarget>; onRead: () => void }) {
  const isUnread = !n.readAt
  const content = (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {isUnread && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-clay-200 px-2 py-0.5 text-xs font-semibold text-ink outline outline-[rgb(70_52_34/0.15)]">
              <span aria-hidden className="size-1.5 rounded-full bg-current" />
              {t('account.notifications.unread')}
            </span>
          )}
          <h2 className={cn('text-base leading-snug font-sans', isUnread ? 'font-semibold text-ink' : 'font-medium text-ink-soft')}>{n.title}</h2>
        </div>
        <p className={cn('text-sm', isUnread ? 'text-ink-soft' : 'text-ink-muted')}>{n.body}</p>
        <p className="tabular text-xs text-ink-muted">
          <time dateTime={n.createdAt} title={absoluteTime(n.createdAt)}>
            {relative(n.createdAt)} · {absoluteTime(n.createdAt)}
          </time>
        </p>
        {target && <p className="mt-1 text-sm font-medium text-ink-soft">{t(target.label)}</p>}
    </div>
  )
  const shell = cn('flex w-full items-start gap-3 p-4 text-left sm:p-5', isUnread ? 'surface' : 'surface-flat')

  if (target) {
    return (
      <li>
        <Link to={target.to} onClick={onRead} className={cn(shell, 'transition-transform duration-150 hover:-translate-y-px')}>
          {content}
          <ChevronRight className="mt-1 size-5 shrink-0 text-ink-muted" aria-hidden />
        </Link>
      </li>
    )
  }
  return (
    <li className={shell}>
      {content}
      {isUnread && (
        <Button size="md" variant="ghost" onClick={onRead} className="-my-1 shrink-0" aria-label={`${t('account.notifications.markRead')}: ${n.title}`}>
          <CheckCheck className="size-4" aria-hidden />
          <span className="max-sm:sr-only">{t('account.notifications.markRead')}</span>
        </Button>
      )}
    </li>
  )
}

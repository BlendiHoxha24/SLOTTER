import { APPOINTMENT_STATUSES, type AppointmentStatus } from '@slotter/shared'
import { CalendarX2, Search } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Button } from '../../components/ui/Button'
import { EmptyState, ErrorState, PageHeader, Pagination, Spinner, StatusBadge } from '../../components/ui/Feedback'
import { SelectField, TextField } from '../../components/ui/Field'
import { t } from '../../i18n'
import { useMembership } from '../../lib/auth'
import { cn } from '../../lib/cn'
import { dateTime, money } from '../../lib/format'
import { useAppointments, useStaff } from './api'
import { AppointmentDrawer } from './AppointmentDrawer'
import { useApptParam } from './useApptParam'
import { AppointmentItem } from './AppointmentItem'
import { dayStartIso, useBizZone } from './util'

const PAGE_SIZE = 25

export default function Appointments() {
  const { zone, ready } = useBizZone()
  const membership = useMembership()
  const [params, setParams] = useSearchParams()
  const appt = useApptParam()
  const searchId = useId()

  const statusParam = params.get('status')
  const status = APPOINTMENT_STATUSES.includes(statusParam as AppointmentStatus) ? (statusParam as AppointmentStatus) : undefined
  const q = params.get('q') ?? ''
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const staffId = params.get('staff') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const canFilterStaff = Boolean(membership?.canManageAllAppointments)
  const staff = useStaff()

  const [search, setSearch] = useState(q)
  // Follow the URL when it changes from outside (back button, "clear filters").
  const [prevQ, setPrevQ] = useState(q)
  if (q !== prevQ) {
    setPrevQ(q)
    setSearch(q)
  }

  const set = (next: Record<string, string | null>, resetPage = true) =>
    setParams((p) => {
      for (const [k, v] of Object.entries(next)) {
        if (!v) p.delete(k)
        else p.set(k, v)
      }
      if (resetPage) p.delete('page')
      return p
    })

  // Debounced search while typing.
  useEffect(() => {
    if (search.trim() === q) return
    const h = setTimeout(() => set({ q: search.trim() || null }), 350)
    return () => clearTimeout(h)
  }, [search])

  const list = useAppointments(
    {
      status,
      q: q || undefined,
      from: from ? dayStartIso(from, zone) : undefined,
      to: to ? dayStartIso(to, zone, 1) : undefined,
      staffId: canFilterStaff && staffId ? staffId : undefined,
      page,
      pageSize: PAGE_SIZE,
    },
    ready,
  )
  const filtered = Boolean(status || q || from || to || staffId)

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('business.appointments.title')} lead={t('business.appointments.lead')} />

      <form
        role="search"
        className="surface grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,2fr)_repeat(4,minmax(9.5rem,1fr))]"
        onSubmit={(e) => {
          e.preventDefault()
          set({ q: search.trim() || null })
        }}
      >
        <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-1">
          <label htmlFor={searchId} className="text-sm font-medium text-ink-soft">
            {t('business.appointments.search')}
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
            <input id={searchId} type="search" className="field-input pl-9" placeholder={t('business.appointments.searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} maxLength={80} />
          </div>
        </div>
        <SelectField label={t('business.appointments.status')} value={status ?? ''} onChange={(e) => set({ status: e.target.value || null })}>
          <option value="">{t('business.appointments.anyStatus')}</option>
          {APPOINTMENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`common.status.${s}`)}
            </option>
          ))}
        </SelectField>
        <TextField label={t('business.appointments.from')} type="date" value={from} max={to || undefined} onChange={(e) => set({ from: e.target.value || null })} />
        <TextField label={t('business.appointments.to')} type="date" value={to} min={from || undefined} onChange={(e) => set({ to: e.target.value || null })} />
        {canFilterStaff ? (
          <SelectField label={t('business.appointments.staff')} value={staffId} onChange={(e) => set({ staff: e.target.value || null })}>
            <option value="">{t('business.calendar.allStaff')}</option>
            {(staff.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.displayName}
              </option>
            ))}
          </SelectField>
        ) : (
          <div />
        )}
        {filtered && (
          <div className="sm:col-span-2 xl:col-span-5">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSearch('')
                setParams({})
              }}
            >
              {t('business.appointments.clear')}
            </Button>
          </div>
        )}
      </form>

      {!ready || list.isPending ? (
        <Spinner />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.items.length === 0 ? (
        <div className="surface">
          <EmptyState icon={<CalendarX2 className="size-7" aria-hidden />} title={filtered ? t('business.appointments.noMatch') : t('business.appointments.empty')} body={filtered ? t('business.appointments.noMatchBody') : t('business.appointments.emptyBody')} />
        </div>
      ) : (
        <div className={cn('transition-opacity', list.isPlaceholderData && 'opacity-60')}>
          <p className="tabular mb-2 text-sm text-ink-muted" aria-live="polite">
            {t('business.appointments.count', { n: list.data.total })}
          </p>
          {/* Desktop table: from xl up, where the dashboard sidebar still leaves room for six columns */}
          <div className="surface hidden overflow-x-auto p-0 xl:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{t('business.appointments.title')}</caption>
              <thead className="border-b border-[rgb(70_52_34/0.1)] text-ink-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    {t('business.appointments.colWhen')}
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    {t('business.appointments.colCustomer')}
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    {t('business.appointments.colService')}
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    {t('business.appointments.colStaff')}
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    {t('business.appointments.colPrice')}
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    {t('business.appointments.colStatus')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((a) => (
                  <tr key={a.id} className="cursor-pointer border-t border-[rgb(70_52_34/0.06)] hover:bg-clay-50" onClick={() => appt.open(a.id)}>
                    <td className="tabular whitespace-nowrap px-4 py-3 text-ink">{dateTime(a.startsAt, a.businessTimezone)}</td>
                    <td className="px-4 py-3">
                      <button type="button" className="min-h-9 text-left font-medium text-ink underline-offset-4 hover:underline" onClick={(e) => {
                          e.stopPropagation()
                          appt.open(a.id)
                        }}>
                        {a.customerName}
                      </button>
                      {a.customerEmail && <span className="block text-xs text-ink-muted">{a.customerEmail}</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{a.serviceName}</td>
                    <td className="px-4 py-3 text-ink-soft">{a.staffName}</td>
                    <td className="tabular px-4 py-3 text-right text-ink-soft">{money(a.priceCents, a.currency)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={a.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Cards below xl */}
          <div className="flex flex-col gap-2 xl:hidden">
            {list.data.items.map((a) => (
              <AppointmentItem key={a.id} a={a} onOpen={appt.open} />
            ))}
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={(p) => set({ page: String(p) }, false)} />
        </div>
      )}
      <AppointmentDrawer id={appt.id} onClose={appt.close} />
    </div>
  )
}

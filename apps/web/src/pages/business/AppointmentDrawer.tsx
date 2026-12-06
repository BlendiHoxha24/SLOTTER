import { type AppointmentAction, type AppointmentStatus } from '@slotter/shared'
import { CalendarClock, CheckCircle2, CircleSlash, Mail, Phone, XCircle } from 'lucide-react'
import { DateTime } from 'luxon'
import { useId, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { ErrorState, Notice, Spinner, StatusBadge } from '../../components/ui/Feedback'
import { SelectField, TextArea } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { t, type MessageKey } from '../../i18n'
import { ApiError, errorMessage, patch, post } from '../../lib/api'
import { useMembership } from '../../lib/auth'
import { dateTime, duration, longDate, money, relative, time } from '../../lib/format'
import { manageUrl, useAppointment, useBizMutation, useSlots, useStaff, type AppointmentDetail, type Delivery } from './api'
import { DetailRow } from './ui'
import { isNotFound, validActions } from './util'

export function AppointmentDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useAppointment(id)
  return (
    <Dialog open={Boolean(id)} onClose={onClose} title={q.data ? q.data.serviceName : t('business.appt.title')} description={q.data ? q.data.customerName : undefined} size="lg">
      {q.isPending ? (
        <Spinner />
      ) : q.isError ? (
        isNotFound(q.error) ? (
          <Notice tone="warning">{t('business.appt.notFound')}</Notice>
        ) : (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        )
      ) : (
        <DrawerBody a={q.data} onRefetch={() => void q.refetch()} />
      )}
    </Dialog>
  )
}

const ACTION_LABEL: Record<AppointmentAction, MessageKey> = {
  confirm: 'business.appt.actions.confirm',
  reject: 'business.appt.actions.reject',
  cancel: 'business.appt.actions.cancel',
  complete: 'business.appt.actions.complete',
  'no-show': 'business.appt.actions.noShow',
}
const ACTION_DONE: Record<AppointmentAction, MessageKey> = {
  confirm: 'business.appt.done.confirm',
  reject: 'business.appt.done.reject',
  cancel: 'business.appt.done.cancel',
  complete: 'business.appt.done.complete',
  'no-show': 'business.appt.done.noShow',
}
/** Actions that ask for a confirmation step (with an optional reason where it helps). */
const NEEDS_CONFIRM: AppointmentAction[] = ['reject', 'cancel', 'no-show']

function DrawerBody({ a, onRefetch }: { a: AppointmentDetail; onRefetch: () => void }) {
  const zone = a.businessTimezone
  const actions = validActions(a)
  const [pending, setPending] = useState<AppointmentAction | null>(null)
  const [reason, setReason] = useState('')
  const [conflict, setConflict] = useState<string | null>(null)
  const [rescheduling, setRescheduling] = useState(false)

  const act = useBizMutation(
    ({ action, reason }: { action: AppointmentAction; reason: string }, bid) => post(manageUrl(bid, `/appointments/${a.id}/${action}`), { reason, expectedVersion: a.version }),
    { success: (_r, v) => t(ACTION_DONE[v.action]), quiet: true },
  )

  const run = (action: AppointmentAction) => {
    setConflict(null)
    act.mutate(
      { action, reason: NEEDS_CONFIRM.includes(action) ? reason.trim() : '' },
      {
        onSuccess: () => {
          setPending(null)
          setReason('')
        },
        onError: (e) => {
          setConflict(errorMessage(e))
          if (e instanceof ApiError && e.status === 409) onRefetch()
        },
      },
    )
  }

  // One ember action per view: confirm for pending, complete for started confirmed bookings.
  const primary: AppointmentAction | undefined = actions.includes('confirm') ? 'confirm' : actions.includes('complete') ? 'complete' : undefined
  const canReschedule = (a.status === 'PENDING' || a.status === 'CONFIRMED') && Boolean(a.serviceId)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={a.status} />
        {a.status === 'PENDING' && a.expiresAt && <span className="text-sm text-ink-muted">{t('business.appt.expires', { when: dateTime(a.expiresAt, zone) })}</span>}
      </div>

      <dl className="divide-y divide-[rgb(70_52_34/0.07)]">
        <DetailRow label={t('business.appt.when')}>
          <span className="tabular">
            {longDate(a.startsAt, zone)}, {time(a.startsAt, zone)}–{time(a.endsAt, zone)}
          </span>
          <span className="text-ink-muted"> · {duration(a.durationMin)}</span>
        </DetailRow>
        <DetailRow label={t('business.appt.staff')}>{a.staffName}</DetailRow>
        {a.resourceName && <DetailRow label={t('business.appt.resource')}>{a.resourceName}</DetailRow>}
        <DetailRow label={t('business.appt.price')}>
          <span className="tabular">{money(a.priceCents, a.currency)}</span>
        </DetailRow>
        <DetailRow label={t('business.appt.customer')}>
          <div className="flex flex-col gap-1">
            <span className="font-medium">{a.customerName}</span>
            {a.customerEmail && (
              <a href={`mailto:${a.customerEmail}`} className="inline-flex items-center gap-1.5 text-ink-soft underline-offset-2 hover:underline">
                <Mail className="size-3.5" aria-hidden />
                {a.customerEmail}
              </a>
            )}
            {a.customerPhone && (
              <a href={`tel:${a.customerPhone}`} className="inline-flex items-center gap-1.5 text-ink-soft underline-offset-2 hover:underline">
                <Phone className="size-3.5" aria-hidden />
                {a.customerPhone}
              </a>
            )}
          </div>
        </DetailRow>
        {a.customerNote && <DetailRow label={t('business.appt.customerNote')}>{a.customerNote}</DetailRow>}
        {a.cancelReason && <DetailRow label={t('business.appt.reason')}>{a.cancelReason}</DetailRow>}
        <DetailRow label={t('business.appt.booked')}>{dateTime(a.createdAt, zone)}</DetailRow>
      </dl>

      {conflict && (
        <Notice tone="error" title={t('business.appt.actionFailed')}>
          {conflict}
        </Notice>
      )}

      {(actions.length > 0 || canReschedule) && (
        <section aria-labelledby="appt-actions" className="flex flex-col gap-3">
          <h3 id="appt-actions" className="text-lg text-ink">
            {t('business.appt.actionsTitle')}
          </h3>
          <div className="flex flex-wrap gap-2">
            {actions.map((action) => (
              <Button
                key={action}
                variant={action === primary ? 'primary' : action === 'reject' || action === 'cancel' ? 'danger' : 'secondary'}
                loading={act.isPending && act.variables?.action === action}
                disabled={act.isPending}
                aria-pressed={pending === action || undefined}
                onClick={() => (NEEDS_CONFIRM.includes(action) ? setPending(pending === action ? null : action) : run(action))}
              >
                {t(ACTION_LABEL[action])}
              </Button>
            ))}
            {canReschedule && (
              <Button icon={<CalendarClock className="size-4" aria-hidden />} aria-expanded={rescheduling} onClick={() => setRescheduling((r) => !r)}>
                {t('business.appt.actions.reschedule')}
              </Button>
            )}
          </div>
          {a.status === 'CONFIRMED' && !actions.includes('complete') && <p className="text-sm text-ink-muted">{t('business.appt.afterStartHint')}</p>}

          {pending && (
            <div className="surface-flat flex flex-col gap-3 p-4">
              <p className="text-sm text-ink-soft">{t(pending === 'no-show' ? 'business.appt.confirmNoShow' : pending === 'reject' ? 'business.appt.confirmReject' : 'business.appt.confirmCancel')}</p>
              {pending !== 'no-show' && <TextArea label={t('business.appt.reasonLabel')} optional hint={t('business.appt.reasonHint')} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} rows={2} />}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="ghost" onClick={() => setPending(null)}>
                  {t('business.appt.keep')}
                </Button>
                <Button variant="danger" loading={act.isPending} onClick={() => run(pending)}>
                  {t(ACTION_LABEL[pending])}
                </Button>
              </div>
            </div>
          )}

          {rescheduling && canReschedule && <Reschedule a={a} onDone={() => setRescheduling(false)} onRefetch={onRefetch} />}
        </section>
      )}
      {!a.serviceId && (a.status === 'PENDING' || a.status === 'CONFIRMED') && <p className="text-sm text-ink-muted">{t('business.appt.serviceRemoved')}</p>}

      <NoteEditor key={a.internalNote ?? ''} a={a} />

      <section aria-labelledby="appt-history" className="flex flex-col gap-3">
        <h3 id="appt-history" className="text-lg text-ink">
          {t('business.appt.history')}
        </h3>
        {a.events.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('business.appt.noHistory')}</p>
        ) : (
          <ol className="flex flex-col gap-3 border-l border-[rgb(70_52_34/0.15)] pl-4">
            {a.events.map((e) => (
              <li key={e.id} className="text-sm">
                <p className="text-ink">
                  {eventText(e.type, e.fromStatus, e.toStatus)}
                  {e.toStartsAt && e.fromStartsAt && (
                    <span className="tabular text-ink-soft">
                      {' '}
                      {t('business.appt.movedFromTo', { from: dateTime(e.fromStartsAt, zone), to: dateTime(e.toStartsAt, zone) })}
                    </span>
                  )}
                </p>
                {e.note && <p className="text-ink-soft">{e.note}</p>}
                <p className="text-xs text-ink-muted">
                  {dateTime(e.createdAt, zone)}
                  {e.actorName ? ` · ${e.actorName}` : ''}
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="appt-deliveries" className="flex flex-col gap-3">
        <h3 id="appt-deliveries" className="text-lg text-ink">
          {t('business.appt.deliveries')}
        </h3>
        {a.deliveries.length === 0 ? <p className="text-sm text-ink-muted">{t('business.appt.noDeliveries')}</p> : <DeliveryList items={a.deliveries} zone={zone} />}
      </section>
    </div>
  )
}

function eventText(type: string, from: AppointmentStatus | null, to: AppointmentStatus | null): string {
  if (from && to && from !== to) return t('business.appt.eventStatus', { from: t(`common.status.${from}`), to: t(`common.status.${to}`) })
  if (!from && to) return t('business.appt.eventCreated', { status: t(`common.status.${to}`) })
  const known: Record<string, MessageKey> = { created: 'business.appt.eventTypes.created', rescheduled: 'business.appt.eventTypes.rescheduled', note: 'business.appt.eventTypes.note' }
  return known[type] ? t(known[type]) : type.replace(/[_.]/g, ' ')
}

const CHANNEL: Record<string, MessageKey> = { EMAIL: 'business.deliveries.EMAIL', GOOGLE_CALENDAR: 'business.deliveries.GOOGLE_CALENDAR', GMAIL: 'business.deliveries.GMAIL' }
const DSTATUS: Record<string, MessageKey> = { SENT: 'business.deliveries.SENT', FAILED: 'business.deliveries.FAILED', SKIPPED: 'business.deliveries.SKIPPED' }

/** External delivery log with the real recorded status. */
export function DeliveryList({ items, zone }: { items: Delivery[]; zone: string }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((d, i) => (
        <li key={`${d.createdAt}-${i}`} className="surface-flat flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3 text-sm">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            {d.status === 'SENT' ? <CheckCircle2 className="size-4 text-ink-soft" aria-hidden /> : d.status === 'FAILED' ? <XCircle className="size-4 text-rejected" aria-hidden /> : <CircleSlash className="size-4 text-ink-muted" aria-hidden />}
            {t(DSTATUS[d.status] ?? 'business.deliveries.SKIPPED')}
          </span>
          <span className="text-ink-soft">{CHANNEL[d.channel] ? t(CHANNEL[d.channel]) : d.channel}</span>
          <span className="text-ink-muted">· {d.event.replace(/[_.]/g, ' ')}</span>
          <span className="ml-auto text-xs text-ink-muted" title={dateTime(d.createdAt, zone)}>
            {relative(d.createdAt)}
          </span>
          {d.detail && <p className="w-full break-words text-xs text-ink-muted">{d.detail}</p>}
        </li>
      ))}
    </ul>
  )
}

function NoteEditor({ a }: { a: AppointmentDetail }) {
  const [value, setValue] = useState(a.internalNote ?? '')
  const save = useBizMutation((note: string, bid) => patch(manageUrl(bid, `/appointments/${a.id}/note`), { internalNote: note }), { success: t('business.appt.noteSaved') })
  const dirty = value !== (a.internalNote ?? '')
  return (
    <section aria-labelledby="appt-note" className="flex flex-col gap-2">
      <h3 id="appt-note" className="text-lg text-ink">
        {t('business.appt.noteTitle')}
      </h3>
      <TextArea label={t('business.appt.noteLabel')} hint={t('business.appt.noteHint')} value={value} maxLength={2000} onChange={(e) => setValue(e.target.value)} rows={3} />
      <div className="flex justify-end">
        <Button size="sm" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate(value)}>
          {t('business.appt.saveNote')}
        </Button>
      </div>
    </section>
  )
}

function Reschedule({ a, onDone, onRefetch }: { a: AppointmentDetail; onDone: () => void; onRefetch: () => void }) {
  const zone = a.businessTimezone
  const membership = useMembership()
  const staff = useStaff()
  const toast = useToast()
  const dateId = useId()
  const [date, setDate] = useState(DateTime.fromISO(a.startsAt, { zone }).toISODate()!)
  const [staffId, setStaffId] = useState<string>(a.staffId)
  const [chosen, setChosen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ownOnly = !membership?.canManageAllAppointments
  const eligible = (staff.data ?? []).filter((s) => s.isActive && a.serviceId && s.serviceIds.includes(a.serviceId) && (!ownOnly || s.id === membership?.staffId))
  const slots = useSlots({ serviceId: a.serviceId, staffId, date, excludeAppointmentId: a.id }, true)
  const slot = slots.data?.slots.find((s) => s.startsAt === chosen)

  const mut = useBizMutation(
    (vars: { startsAt: string; staffId: string }, bid) => post(manageUrl(bid, `/appointments/${a.id}/reschedule`), { ...vars, expectedVersion: a.version }),
    { success: t('business.appt.rescheduled'), quiet: true },
  )

  const submit = () => {
    if (!slot) return
    setError(null)
    const target = staffId === 'any' ? (slot.staffIds.includes(a.staffId) ? a.staffId : slot.staffIds[0]) : staffId
    mut.mutate(
      { startsAt: slot.startsAt, staffId: target },
      {
        onSuccess: onDone,
        onError: (e) => {
          setError(errorMessage(e))
          if (e instanceof ApiError && e.status === 409) {
            // Slot taken, stale version or status changed: refresh both the times and the booking.
            setChosen(null)
            void slots.refetch()
            onRefetch()
          } else toast.show(errorMessage(e), 'error')
        },
      },
    )
  }

  return (
    <div className="surface-flat flex flex-col gap-4 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={dateId} className="text-sm font-medium text-ink-soft">
            {t('business.appt.newDate')}
          </label>
          <input
            id={dateId}
            type="date"
            className="field-input"
            value={date}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value)
              setChosen(null)
            }}
          />
        </div>
        <SelectField
          label={t('business.appt.newStaff')}
          value={staffId}
          onChange={(e) => {
            setStaffId(e.target.value)
            setChosen(null)
          }}
        >
          {!ownOnly && <option value="any">{t('business.appt.anyStaff')}</option>}
          {eligible.map((s) => (
            <option key={s.id} value={s.id}>
              {s.displayName}
            </option>
          ))}
          {!eligible.some((s) => s.id === a.staffId) && <option value={a.staffId}>{a.staffName}</option>}
        </SelectField>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium text-ink-soft">{t('business.appt.freeTimes', { date: DateTime.fromISO(date).toFormat('ccc d LLL') })}</p>
        {slots.isPending || slots.isFetching ? (
          <Spinner className="py-4" />
        ) : slots.isError ? (
          <ErrorState error={slots.error} onRetry={() => void slots.refetch()} />
        ) : slots.data.slots.length === 0 ? (
          <p className="text-sm text-ink-muted">{t('business.appt.noSlots')}</p>
        ) : (
          <div role="radiogroup" aria-label={t('business.appt.freeTimesLabel')} className="flex flex-wrap gap-2">
            {slots.data.slots.map((s) => (
              <button key={s.startsAt} type="button" role="radio" aria-checked={chosen === s.startsAt} className="pebble tabular text-sm" onClick={() => setChosen(s.startsAt)}>
                {time(s.startsAt, zone)}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          {t('common.actions.cancel')}
        </Button>
        <Button disabled={!slot} loading={mut.isPending} onClick={submit}>
          {slot ? t('business.appt.moveTo', { time: time(slot.startsAt, zone) }) : t('business.appt.pickTime')}
        </Button>
      </div>
      <p className="text-xs text-ink-muted">{t('business.appt.rescheduleNote')}</p>
    </div>
  )
}

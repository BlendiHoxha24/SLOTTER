import { hhmmToMinutes, minutesToHHMM, specialHoursSchema, blockedTimeSchema } from '@slotter/shared'
import { CalendarOff, Trash2 } from 'lucide-react'
import { DateTime } from 'luxon'
import { useId, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { EmptyState, Notice, PageHeader } from '../../components/ui/Feedback'
import { Checkbox, SelectField, TextField } from '../../components/ui/Field'
import { t, type MessageKey } from '../../i18n'
import { del, errorMessage, post, put } from '../../lib/api'
import { useMembership } from '../../lib/auth'
import { cn } from '../../lib/cn'
import { dateTime } from '../../lib/format'
import { manageUrl, useBizMutation, useBlockedTimes, useResources, useSchedule, useSpecialHours, type BlockKind, type ScheduleData } from './api'
import { ConfirmDialog, Panel, Pill, QueryView } from './ui'
import { localToIso, useBizZone } from './util'
import { breaksFromWeek, fromWeek, toWeek, validateWeek, type Week } from './week'
import { WeekEditor } from './WeekEditor'

export default function Schedule() {
  const membership = useMembership()
  const owner = membership?.role === 'OWNER'
  const schedule = useSchedule()
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('business.schedule.title')} lead={owner ? t('business.schedule.lead') : t('business.schedule.leadStaff')} />
      <QueryView query={schedule}>{(data) => <Weekly data={data} owner={owner} ownStaffId={membership?.staffId ?? null} />}</QueryView>
      <SpecialHours owner={owner} staff={schedule.data?.staff ?? []} />
      <BlockedTimes staff={schedule.data?.staff ?? []} />
    </div>
  )
}

function Weekly({ data, owner, ownStaffId }: { data: ScheduleData; owner: boolean; ownStaffId: string | null }) {
  // Tabs: business hours + one per staff member (staff accounts see only their own).
  const visibleStaff = owner ? data.staff : data.staff.filter((s) => s.id === ownStaffId)
  const [tab, setTab] = useState<string>(owner ? 'business' : (visibleStaff[0]?.id ?? 'business'))
  const tabs = [{ id: 'business', label: t('business.schedule.businessTab') }, ...visibleStaff.map((s) => ({ id: s.id, label: s.displayName }))]
  const current = tab === 'business' ? null : data.staff.find((s) => s.id === tab)

  return (
    <Panel id="weekly" title={t('business.schedule.weeklyTitle')} description={t('business.schedule.weeklyLead')}>
      <div role="tablist" aria-label={t('business.schedule.whose')} className="mb-5 flex flex-wrap gap-2">
        {tabs.map((x) => (
          <button key={x.id} id={`tab-${x.id}`} role="tab" type="button" aria-selected={tab === x.id} aria-controls="week-panel" data-selected={tab === x.id} className="pebble text-sm" onClick={() => setTab(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
      <div id="week-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {current ? (
          <StaffWeek key={current.id} staff={current} businessHours={data.business.hours.length > 0} readOnly={!owner} />
        ) : (
          <BusinessWeek key="business" data={data} readOnly={!owner} />
        )}
      </div>
    </Panel>
  )
}

function useSaveSchedule() {
  return useBizMutation((body: { staffId: string | null; customHours: boolean; hours: unknown[]; breaks: unknown[] }, bid) => put(manageUrl(bid, '/schedule'), body), { success: t('business.schedule.saved') })
}

function BusinessWeek({ data, readOnly }: { data: ScheduleData; readOnly: boolean }) {
  const [hours, setHours] = useState<Week>(() => toWeek(data.business.hours))
  const [breaks, setBreaks] = useState<Week>(() => toWeek(data.business.breaks))
  const [showErrors, setShowErrors] = useState(false)
  const save = useSaveSchedule()
  const hErr = validateWeek(hours, 'hours')
  const bErr = validateWeek(breaks, 'breaks')
  const invalid = Object.keys(hErr).length + Object.keys(bErr).length > 0
  const submit = () => {
    setShowErrors(true)
    if (invalid) return
    save.mutate({ staffId: null, customHours: true, hours: fromWeek(hours), breaks: breaksFromWeek(breaks) })
  }
  return (
    <div className="flex flex-col gap-6">
      {readOnly && <Notice>{t('business.schedule.readOnly')}</Notice>}
      <div>
        <h3 className="text-lg text-ink">{t('business.schedule.openingHours')}</h3>
        <p className="text-sm text-ink-muted">{t('business.schedule.openingHoursLead')}</p>
        <WeekEditor idPrefix="bh" kind="hours" value={hours} onChange={setHours} errors={showErrors ? hErr : {}} disabled={readOnly} />
      </div>
      <div>
        <h3 className="text-lg text-ink">{t('business.schedule.breaks')}</h3>
        <p className="text-sm text-ink-muted">{t('business.schedule.breaksLead')}</p>
        <WeekEditor idPrefix="bb" kind="breaks" value={breaks} onChange={setBreaks} errors={showErrors ? bErr : {}} disabled={readOnly} />
      </div>
      {!readOnly && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {showErrors && invalid && <p className="text-sm font-medium text-rejected">{t('business.schedule.fixErrors')}</p>}
          <Button variant="primary" loading={save.isPending} onClick={submit}>
            {t('business.schedule.saveBusiness')}
          </Button>
        </div>
      )}
    </div>
  )
}

function StaffWeek({ staff, businessHours, readOnly }: { staff: ScheduleData['staff'][number]; businessHours: boolean; readOnly: boolean }) {
  const [custom, setCustom] = useState(staff.customHours)
  const [hours, setHours] = useState<Week>(() => toWeek(staff.hours))
  const [breaks, setBreaks] = useState<Week>(() => toWeek(staff.breaks))
  const [showErrors, setShowErrors] = useState(false)
  const save = useSaveSchedule()
  const name = useId()
  const hErr = custom ? validateWeek(hours, 'hours') : {}
  const bErr = validateWeek(breaks, 'breaks')
  const invalid = Object.keys(hErr).length + Object.keys(bErr).length > 0
  const submit = () => {
    setShowErrors(true)
    if (invalid) return
    save.mutate({ staffId: staff.id, customHours: custom, hours: custom ? fromWeek(hours) : [], breaks: breaksFromWeek(breaks) })
  }
  return (
    <div className="flex flex-col gap-6">
      {readOnly && <Notice>{t('business.schedule.readOnlyStaff')}</Notice>}
      {!staff.isActive && <Notice tone="warning">{t('business.schedule.staffInactive')}</Notice>}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-lg text-ink">{t('business.schedule.staffHoursTitle', { name: staff.displayName })}</legend>
        {[
          { v: false, label: 'business.schedule.followsBusiness', hint: 'business.schedule.followsBusinessHint' },
          { v: true, label: 'business.schedule.customHours', hint: 'business.schedule.customHoursHint' },
        ].map((o) => (
          <label key={String(o.v)} className={cn('surface-flat flex min-h-11 cursor-pointer items-start gap-3 px-4 py-3', readOnly && 'cursor-default')}>
            <input type="radio" name={name} className="mt-1 size-4 accent-ember-600" checked={custom === o.v} disabled={readOnly} onChange={() => setCustom(o.v)} />
            <span>
              <span className="block text-sm font-medium text-ink">{t(o.label as MessageKey)}</span>
              <span className="block text-xs text-ink-muted">{t(o.hint as MessageKey)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {!businessHours && <Notice tone="warning">{t('business.schedule.noBusinessHours')}</Notice>}
      {custom && (
        <div>
          <h3 className="text-lg text-ink">{t('business.schedule.workingHours')}</h3>
          <p className="text-sm text-ink-muted">{t('business.schedule.workingHoursLead')}</p>
          <WeekEditor idPrefix={`sh-${staff.id}`} kind="hours" value={hours} onChange={setHours} errors={showErrors ? hErr : {}} disabled={readOnly} />
        </div>
      )}
      <div>
        <h3 className="text-lg text-ink">{t('business.schedule.staffBreaks')}</h3>
        <p className="text-sm text-ink-muted">{t('business.schedule.staffBreaksLead')}</p>
        <WeekEditor idPrefix={`sb-${staff.id}`} kind="breaks" value={breaks} onChange={setBreaks} errors={showErrors ? bErr : {}} disabled={readOnly} />
      </div>
      {!readOnly && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {showErrors && invalid && <p className="text-sm font-medium text-rejected">{t('business.schedule.fixErrors')}</p>}
          <Button variant="primary" loading={save.isPending} onClick={submit}>
            {t('business.schedule.saveStaff', { name: staff.displayName })}
          </Button>
        </div>
      )}
    </div>
  )
}

type StaffLite = { id: string; displayName: string }

function SpecialHours({ owner, staff }: { owner: boolean; staff: StaffLite[] }) {
  const q = useSpecialHours()
  const { zone } = useBizZone()
  const [date, setDate] = useState('')
  const [staffId, setStaffId] = useState('')
  const [closed, setClosed] = useState(true)
  const [start, setStart] = useState('10:00')
  const [end, setEnd] = useState('14:00')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const add = useBizMutation((body: unknown, bid) => post(manageUrl(bid, '/special-hours'), body as Record<string, unknown>), { success: t('business.schedule.specialAdded'), quiet: true })
  const remove = useBizMutation((id: string, bid) => del(manageUrl(bid, `/special-hours/${id}`)), { success: t('business.schedule.specialRemoved') })
  const staffName = new Map(staff.map((s) => [s.id, s.displayName]))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const parsed = specialHoursSchema.safeParse({ staffId: staffId || null, date, isClosed: closed, startMin: closed ? null : hhmmToMinutes(start), endMin: closed ? null : hhmmToMinutes(end), note })
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? t('business.schedule.errTime'))
    add.mutate(parsed.data, {
      onSuccess: () => {
        setDate('')
        setNote('')
      },
      onError: (err) => setError(errorMessage(err)),
    })
  }

  return (
    <Panel id="special" title={t('business.schedule.specialTitle')} description={t('business.schedule.specialLead')}>
      <QueryView query={q}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="mb-4 text-sm text-ink-muted">{t('business.schedule.specialEmpty')}</p>
          ) : (
            <ul className="mb-5 flex flex-col gap-2">
              {rows.map((r) => (
                <li key={r.id} className="surface-flat flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
                  <span className="tabular font-medium text-ink">{DateTime.fromISO(r.date, { zone }).toFormat('ccc d LLL yyyy')}</span>
                  <span className="tabular text-sm text-ink-soft">{r.isClosed ? t('business.schedule.closed') : `${minutesToHHMM(r.startMin ?? 0)}–${minutesToHHMM(r.endMin ?? 0)}${(r.endMin ?? 0) <= (r.startMin ?? 0) ? ` (${t('business.schedule.nextDay')})` : ''}`}</span>
                  <Pill>{r.staffId ? (staffName.get(r.staffId) ?? t('business.schedule.staffMember')) : t('business.schedule.wholeBusiness')}</Pill>
                  {r.note && <span className="text-sm text-ink-muted">{r.note}</span>}
                  {owner && (
                    <Button size="sm" variant="ghost" className="ml-auto" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setDeleting(r.id)} aria-label={t('business.schedule.deleteSpecial', { date: r.date })}>
                      {t('common.actions.delete')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
      {owner && (
        <form onSubmit={submit} className="surface-flat flex flex-col gap-4 p-4" noValidate>
          <h3 className="text-lg text-ink">{t('business.schedule.addSpecial')}</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField label={t('business.schedule.date')} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
            <SelectField label={t('business.schedule.appliesTo')} value={staffId} onChange={(e) => setStaffId(e.target.value)}>
              <option value="">{t('business.schedule.wholeBusiness')}</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName}
                </option>
              ))}
            </SelectField>
            <TextField label={t('business.schedule.note')} optional maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('business.schedule.notePlaceholder')} />
          </div>
          <Checkbox label={t('business.schedule.closedAllDay')} checked={closed} onChange={(e) => setClosed(e.target.checked)} className="min-h-11" />
          {!closed && (
            <div className="flex flex-wrap items-end gap-3">
              <TextField label={t('business.schedule.opens')} type="time" value={start} onChange={(e) => setStart(e.target.value)} className="tabular w-[8.75rem]" />
              <TextField label={t('business.schedule.closes')} type="time" value={end} onChange={(e) => setEnd(e.target.value)} className="tabular w-[8.75rem]" />
              {hhmmToMinutes(end) <= hhmmToMinutes(start) && <p className="pb-3 text-xs text-ink-muted">{t('business.schedule.overnight')}</p>}
            </div>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex justify-end">
            <Button type="submit" loading={add.isPending} disabled={!date}>
              {t('business.schedule.addSpecialButton')}
            </Button>
          </div>
        </form>
      )}
      <ConfirmDialog open={Boolean(deleting)} onClose={() => setDeleting(null)} title={t('business.schedule.deleteSpecialTitle')} confirmLabel={t('common.actions.delete')} danger loading={remove.isPending} onConfirm={() => deleting && remove.mutate(deleting, { onSuccess: () => setDeleting(null) })} />
    </Panel>
  )
}

const KIND_LABEL: Record<BlockKind, MessageKey> = { BLOCK: 'business.schedule.kinds.BLOCK', TIME_OFF: 'business.schedule.kinds.TIME_OFF', HOLIDAY: 'business.schedule.kinds.HOLIDAY' }

function BlockedTimes({ staff }: { staff: StaffLite[] }) {
  const membership = useMembership()
  const full = Boolean(membership?.canManageAllAppointments)
  const ownStaffId = membership?.staffId ?? null
  const q = useBlockedTimes()
  const resources = useResources()
  // Until the business has loaded, `zone` is only a fallback: never convert times with it.
  const { zone, ready } = useBizZone()
  const today = DateTime.now().setZone(zone)
  const [startsAt, setStartsAt] = useState(today.plus({ days: 1 }).set({ hour: 9, minute: 0 }).toFormat("yyyy-MM-dd'T'HH:mm"))
  const [endsAt, setEndsAt] = useState(today.plus({ days: 1 }).set({ hour: 17, minute: 0 }).toFormat("yyyy-MM-dd'T'HH:mm"))
  const [chosenTarget, setTarget] = useState<string>('')
  // Staff without full access can only block their own time.
  const target = full ? chosenTarget : `staff:${ownStaffId ?? ''}`
  const [kind, setKind] = useState<BlockKind>('TIME_OFF')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const add = useBizMutation((body: unknown, bid) => post(manageUrl(bid, '/blocked-times'), body as Record<string, unknown>), { success: t('business.schedule.blockAdded'), quiet: true })
  const remove = useBizMutation((id: string, bid) => del(manageUrl(bid, `/blocked-times/${id}`)), { success: t('business.schedule.blockRemoved') })
  const staffName = new Map(staff.map((s) => [s.id, s.displayName]))
  const resName = new Map((resources.data ?? []).map((r) => [r.id, r.name]))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!ready) return
    const s = localToIso(startsAt, zone)
    const en = localToIso(endsAt, zone)
    if (!s || !en) return setError(t('business.schedule.errDateTime'))
    const [type, id] = target.split(':')
    const parsed = blockedTimeSchema.safeParse({ staffId: type === 'staff' ? id : null, resourceId: type === 'res' ? id : null, startsAt: s, endsAt: en, kind, reason })
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? t('business.schedule.errDateTime'))
    add.mutate(parsed.data, { onSuccess: () => setReason(''), onError: (err) => setError(errorMessage(err)) })
  }

  const canDelete = (staffId: string | null) => full || (staffId !== null && staffId === ownStaffId)

  return (
    <Panel id="blocked" title={t('business.schedule.blockedTitle')} description={full ? t('business.schedule.blockedLead') : t('business.schedule.blockedLeadStaff')}>
      <QueryView query={q}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState icon={<CalendarOff className="size-7" aria-hidden />} title={t('business.schedule.blockedEmpty')} body={t('business.schedule.blockedEmptyBody')} />
          ) : (
            <ul className="mb-5 flex flex-col gap-2">
              {rows.map((r) => (
                <li key={r.id} className="surface-flat flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
                  <span className="tabular font-medium text-ink">
                    {dateTime(r.startsAt, zone)} – {dateTime(r.endsAt, zone)}
                  </span>
                  <Pill>{t(KIND_LABEL[r.kind])}</Pill>
                  <span className="text-sm text-ink-soft">{r.staffId ? (staffName.get(r.staffId) ?? t('business.schedule.staffMember')) : r.resourceId ? (resName.get(r.resourceId) ?? t('business.schedule.resource')) : t('business.schedule.wholeBusiness')}</span>
                  {r.reason && <span className="text-sm text-ink-muted">{r.reason}</span>}
                  {canDelete(r.staffId) && (
                    <Button size="sm" variant="ghost" className="ml-auto" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setDeleting(r.id)} aria-label={t('business.schedule.deleteBlock')}>
                      {t('common.actions.delete')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
      {(full || ownStaffId) && (
        <form onSubmit={submit} className="surface-flat mt-2 flex flex-col gap-4 p-4" noValidate>
          <h3 className="text-lg text-ink">{t('business.schedule.addBlock')}</h3>
          <p className="text-xs text-ink-muted">{t('business.schedule.blockTz', { zone })}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label={t('business.schedule.from')} type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            <TextField label={t('business.schedule.until')} type="datetime-local" value={endsAt} min={startsAt} onChange={(e) => setEndsAt(e.target.value)} />
            <SelectField label={t('business.schedule.appliesTo')} value={target} onChange={(e) => setTarget(e.target.value)} disabled={!full}>
              {full && <option value="">{t('business.schedule.wholeBusiness')}</option>}
              {staff
                .filter((s) => full || s.id === ownStaffId)
                .map((s) => (
                  <option key={s.id} value={`staff:${s.id}`}>
                    {s.displayName}
                  </option>
                ))}
              {full &&
                (resources.data ?? []).map((r) => (
                  <option key={r.id} value={`res:${r.id}`}>
                    {t('business.schedule.resourceOption', { name: r.name })}
                  </option>
                ))}
            </SelectField>
            <SelectField label={t('business.schedule.kind')} value={kind} onChange={(e) => setKind(e.target.value as BlockKind)}>
              {(Object.keys(KIND_LABEL) as BlockKind[]).map((k) => (
                <option key={k} value={k}>
                  {t(KIND_LABEL[k])}
                </option>
              ))}
            </SelectField>
            <TextField label={t('business.schedule.reason')} optional maxLength={160} value={reason} onChange={(e) => setReason(e.target.value)} wrapperClassName="sm:col-span-2" />
          </div>
          <Notice>{t('business.schedule.blockExisting')}</Notice>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex justify-end">
            <Button type="submit" loading={add.isPending} disabled={!ready}>
              {t('business.schedule.addBlockButton')}
            </Button>
          </div>
        </form>
      )}
      <ConfirmDialog open={Boolean(deleting)} onClose={() => setDeleting(null)} title={t('business.schedule.deleteBlockTitle')} confirmLabel={t('common.actions.delete')} danger loading={remove.isPending} onConfirm={() => deleting && remove.mutate(deleting, { onSuccess: () => setDeleting(null) })} />
    </Panel>
  )
}

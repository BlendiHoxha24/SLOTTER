import type { AppointmentDto } from '@slotter/shared'
import { StatusBadge } from '../../components/ui/Feedback'
import { cn } from '../../lib/cn'
import { dateTime, money, time } from '../../lib/format'

/** Compact pressable row for an appointment (lists, agenda, customer history). */
export function AppointmentItem({ a, onOpen, showDate = true, showStaff = true, className }: { a: AppointmentDto; onOpen: (id: string) => void; showDate?: boolean; showStaff?: boolean; className?: string }) {
  const zone = a.businessTimezone
  return (
    <button
      type="button"
      onClick={() => onOpen(a.id)}
      className={cn('surface-flat flex min-h-11 w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left transition-transform duration-150 hover:-translate-y-px', className)}
    >
      <span className="tabular w-full text-sm font-medium text-ink sm:w-auto sm:min-w-28">{showDate ? dateTime(a.startsAt, zone) : `${time(a.startsAt, zone)}–${time(a.endsAt, zone)}`}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-ink">{a.customerName}</span>
        <span className="block truncate text-sm text-ink-muted">
          {a.serviceName}
          {showStaff ? ` · ${a.staffName}` : ''}
        </span>
      </span>
      <span className="tabular hidden text-sm text-ink-soft sm:inline">{money(a.priceCents, a.currency)}</span>
      <StatusBadge status={a.status} />
    </button>
  )
}

import type { AppointmentDto } from '@slotter/shared';
import type { Appointment } from '../generated/prisma/client.js';

export type AppointmentWithRefs = Appointment & {
  business: { name: string; slug: string; timezone: string; cancellationNoticeMinutes: number };
  resource?: { name: string } | null;
};

export const appointmentInclude = {
  business: { select: { name: true, slug: true, timezone: true, cancellationNoticeMinutes: true } },
  resource: { select: { name: true } },
} as const;

/** Customer may change a booking while it is active and the notice period has not started. */
export function customerMayChange(a: AppointmentWithRefs, now = new Date()): boolean {
  if (a.status !== 'PENDING' && a.status !== 'CONFIRMED') return false;
  return a.startsAt.getTime() - now.getTime() >= a.business.cancellationNoticeMinutes * 60_000;
}

export function toAppointmentDto(a: AppointmentWithRefs, view: 'customer' | 'business'): AppointmentDto {
  const may = customerMayChange(a);
  return {
    id: a.id,
    businessId: a.businessId,
    businessName: a.business.name,
    businessSlug: a.business.slug,
    businessTimezone: a.business.timezone,
    serviceId: a.serviceId,
    serviceName: a.serviceName,
    durationMin: a.durationMin,
    priceCents: a.priceCents,
    currency: a.currency,
    staffId: a.staffId,
    staffName: a.staffName,
    resourceId: a.resourceId,
    resourceName: a.resource?.name ?? null,
    customerId: a.customerId,
    customerName: a.customerName,
    customerEmail: a.customerEmail,
    customerPhone: a.customerPhone,
    startsAt: a.startsAt.toISOString(),
    endsAt: a.endsAt.toISOString(),
    occupiedStart: a.occupiedStart.toISOString(),
    occupiedEnd: a.occupiedEnd.toISOString(),
    status: a.status,
    expiresAt: a.expiresAt?.toISOString() ?? null,
    customerNote: a.customerNote,
    ...(view === 'business' ? { internalNote: a.internalNote } : {}),
    cancelReason: a.cancelReason,
    version: a.version,
    createdAt: a.createdAt.toISOString(),
    ...(view === 'customer' ? { canCancel: may, canReschedule: may } : {}),
  };
}

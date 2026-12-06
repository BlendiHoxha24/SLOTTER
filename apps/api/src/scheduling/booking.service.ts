import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { STATUS_TRANSITIONS, formatMoney, type AppointmentAction } from '@slotter/shared';
import { DateTime } from 'luxon';
import { AppError, conflict, isExclusionViolation, notFound, unprocessable } from '../common/errors.js';
import type { AppointmentStatus } from '../generated/prisma/client.js';
import { ExternalSyncService, type SyncEvent } from '../integrations/external-sync.service.js';
import { NotificationsService, type NewNotification, type NotificationType } from '../notifications/notifications.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { appointmentInclude, customerMayChange, type AppointmentWithRefs } from './appointment.mapper.js';
import { AvailabilityService } from './availability.service.js';
import { checkSlot, localDateOf } from './engine.js';

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };
const slotTaken = () => conflict('SLOT_UNAVAILABLE', 'That time is no longer available. Please pick another time.');

export interface Actor {
  userId: string;
  /** 'customer' acts on own bookings; 'business' acts through a membership. */
  kind: 'customer' | 'business';
}

@Injectable()
export class BookingService {
  private readonly logger = new Logger('Booking');

  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly notifications: NotificationsService,
    private readonly sync: ExternalSyncService,
  ) {}

  /** Serialises schedule checks per staff member / resource. Keys are sorted to avoid deadlocks. */
  private async lock(tx: Tx, keys: string[]) {
    for (const key of [...new Set(keys)].sort()) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    }
  }

  /** Cancels pending bookings whose confirmation window passed, so they stop holding time. */
  async expirePending(tx: Tx, scope: { staffIds?: string[]; resourceIds?: string[] } | null, now = new Date()) {
    const where = {
      status: 'PENDING' as const,
      expiresAt: { lte: now },
      ...(scope
        ? { OR: [{ staffId: { in: scope.staffIds ?? [] } }, ...(scope.resourceIds?.length ? [{ resourceId: { in: scope.resourceIds } }] : [])] }
        : {}),
    };
    const expired = await tx.appointment.findMany({ where, include: appointmentInclude, take: 200 });
    if (expired.length === 0) return 0;
    await tx.appointment.updateMany({
      where: { id: { in: expired.map((a) => a.id) }, status: 'PENDING' },
      data: { status: 'CANCELLED', cancelReason: 'Expired: the business did not confirm in time', version: { increment: 1 } },
    });
    await tx.appointmentEvent.createMany({
      data: expired.map((a) => ({ appointmentId: a.id, type: 'expired', fromStatus: 'PENDING' as const, toStatus: 'CANCELLED' as const, note: 'Pending booking expired' })),
    });
    const notes: NewNotification[] = [];
    for (const a of expired) {
      if (a.customerId) notes.push({ userId: a.customerId, type: 'BOOKING_EXPIRED', title: 'Booking request expired', body: `${a.business.name} did not confirm ${a.serviceName} on ${this.when(a)} in time. The time has been released.`, businessId: a.businessId, appointmentId: a.id });
      for (const uid of await this.notifications.businessRecipients(a.businessId, a.staffId, tx)) {
        notes.push({ userId: uid, type: 'BOOKING_EXPIRED', title: 'Pending booking expired', body: `${a.customerName}'s request for ${a.serviceName} on ${this.when(a)} expired unconfirmed.`, businessId: a.businessId, appointmentId: a.id });
      }
    }
    await this.notifications.createMany(notes, tx);
    return expired.length;
  }

  private when(a: { startsAt: Date; business: { timezone: string } }) {
    return DateTime.fromJSDate(a.startsAt, { zone: a.business.timezone }).toFormat("ccc d LLL yyyy 'at' HH:mm");
  }

  async create(customer: { id: string; name: string; email: string; phone: string | null }, input: { businessSlug: string; serviceId: string; staffId: string; startsAt: string; customerNote: string; phone?: string }) {
    const business = await this.prisma.business.findFirst({ where: { slug: input.businessSlug, status: 'PUBLISHED', isActive: true } });
    if (!business) throw notFound('Business');
    const service = await this.prisma.service.findFirst({ where: { id: input.serviceId, businessId: business.id, isActive: true, deletedAt: null } });
    if (!service) throw notFound('Service');
    if (input.staffId === 'any' && !business.allowAnyStaff) throw unprocessable('STAFF_REQUIRED', 'Please choose a staff member');

    const startsAt = new Date(input.startsAt);
    if (Number.isNaN(startsAt.getTime())) throw unprocessable('INVALID_TIME', 'Invalid start time');

    const activeCount = await this.prisma.appointment.count({ where: { customerId: customer.id, businessId: business.id, status: { in: ['PENDING', 'CONFIRMED'] }, startsAt: { gt: new Date() } } });
    if (activeCount >= 10) throw new AppError('TOO_MANY_BOOKINGS', 'You already have 10 upcoming bookings with this business.', HttpStatus.TOO_MANY_REQUESTS);

    const created = await this.prisma
      .$transaction(async (tx) => {
        const eligible = await this.availability.eligibleStaff(business.id, service.id, tx);
        const candidates = input.staffId === 'any' ? eligible : eligible.filter((s) => s.id === input.staffId);
        if (candidates.length === 0) throw input.staffId === 'any' ? slotTaken() : notFound('Staff member');
        const resourceIds = (await tx.serviceResource.findMany({ where: { serviceId: service.id }, select: { resourceId: true } })).map((r) => r.resourceId);

        await this.lock(tx, [...candidates.map((s) => `staff:${s.id}`), ...resourceIds.map((r) => `resource:${r}`)]);
        const now = new Date();
        await this.expirePending(tx, { staffIds: candidates.map((s) => s.id), resourceIds }, now);

        const date = localDateOf(startsAt, business.timezone);
        const engineInput = await this.availability.buildInput(tx, business, service, candidates, date, date, { now });
        const slot = checkSlot(engineInput, startsAt);
        if (!slot) throw slotTaken();
        const staffId = slot.staffIds[0];
        const staff = candidates.find((s) => s.id === staffId)!;

        const manual = business.confirmationMode === 'MANUAL';
        const expiresAt = manual ? new Date(Math.min(now.getTime() + business.pendingExpiryMinutes * 60_000, startsAt.getTime())) : null;
        const phone = input.phone ?? customer.phone ?? '';
        const appt = await tx.appointment.create({
          data: {
            businessId: business.id,
            customerId: customer.id,
            staffId,
            resourceId: slot.resourceId,
            serviceId: service.id,
            serviceName: service.name,
            durationMin: service.durationMin,
            prepMin: service.prepMin,
            bufferMin: service.bufferMin,
            priceCents: service.priceCents,
            currency: business.currency,
            staffName: staff.displayName,
            customerName: customer.name,
            customerEmail: customer.email,
            customerPhone: phone,
            startsAt: slot.start,
            endsAt: slot.end,
            occupiedStart: slot.occupiedStart,
            occupiedEnd: slot.occupiedEnd,
            status: manual ? 'PENDING' : 'CONFIRMED',
            expiresAt,
            customerNote: input.customerNote,
          },
          include: appointmentInclude,
        });
        await tx.appointmentEvent.create({ data: { appointmentId: appt.id, actorId: customer.id, type: 'created', toStatus: appt.status, toStartsAt: appt.startsAt } });
        await tx.businessCustomer.upsert({
          where: { businessId_userId: { businessId: business.id, userId: customer.id } },
          create: { businessId: business.id, userId: customer.id, bookingsCount: 1 },
          update: { lastBookedAt: now, bookingsCount: { increment: 1 } },
        });

        const when = this.when(appt);
        const price = formatMoney(appt.priceCents, appt.currency);
        const notes: NewNotification[] = [
          manual
            ? { userId: customer.id, type: 'BOOKING_PENDING', title: 'Booking request sent', body: `${business.name} will confirm ${service.name} with ${staff.displayName} on ${when}.`, businessId: business.id, appointmentId: appt.id }
            : { userId: customer.id, type: 'BOOKING_CREATED', title: 'Booking confirmed', body: `${service.name} with ${staff.displayName} at ${business.name} on ${when} (${price}).`, businessId: business.id, appointmentId: appt.id },
        ];
        if (business.notifyOwnerOnBooking) {
          for (const uid of await this.notifications.businessRecipients(business.id, staffId, tx)) {
            notes.push({ userId: uid, type: 'NEW_BOOKING', title: manual ? 'New booking request' : 'New booking', body: `${customer.name} booked ${service.name} with ${staff.displayName} on ${when}.`, businessId: business.id, appointmentId: appt.id });
          }
        }
        await this.notifications.createMany(notes, tx);
        return appt;
      }, TX_OPTIONS)
      .catch((e: unknown) => {
        if (isExclusionViolation(e)) throw slotTaken();
        throw e;
      });

    this.sync.dispatch(created.id, 'created');
    return created;
  }

  /** Row lock + reload, so concurrent cancel/reschedule/status changes on one booking run one at a time. */
  private async lockAppointment(tx: Tx, id: string, businessId?: string) {
    await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${id}::uuid FOR UPDATE`;
    const appt = await tx.appointment.findFirst({ where: { id, ...(businessId ? { businessId } : {}) }, include: appointmentInclude });
    if (!appt) throw notFound('Appointment');
    return appt;
  }

  private checkVersion(appt: { version: number }, expected?: number) {
    if (expected !== undefined && appt.version !== expected) {
      throw conflict('VERSION_CONFLICT', 'This booking was changed by someone else. Reload to see the latest version.');
    }
  }

  async reschedule(
    actor: Actor,
    appointmentId: string,
    input: { startsAt: string; staffId?: string; expectedVersion?: number },
    scope: { businessId?: string; customerId?: string; ownStaffId?: string | null },
  ) {
    const startsAt = new Date(input.startsAt);
    if (Number.isNaN(startsAt.getTime())) throw unprocessable('INVALID_TIME', 'Invalid start time');

    const updated = await this.prisma
      .$transaction(async (tx) => {
        const appt = await this.lockAppointment(tx, appointmentId, scope.businessId);
        if (scope.customerId && appt.customerId !== scope.customerId) throw notFound('Appointment');
        if (scope.ownStaffId !== undefined && appt.staffId !== scope.ownStaffId) throw notFound('Appointment');
        this.checkVersion(appt, input.expectedVersion);
        if (appt.status !== 'PENDING' && appt.status !== 'CONFIRMED') throw conflict('NOT_ACTIVE', 'Only pending or confirmed bookings can be rescheduled.');
        if (actor.kind === 'customer' && !customerMayChange(appt)) throw conflict('TOO_LATE', 'This booking can no longer be changed online. Please contact the business.');

        const business = await tx.business.findUniqueOrThrow({ where: { id: appt.businessId } });
        if (actor.kind === 'customer' && (business.status !== 'PUBLISHED' || !business.isActive)) throw conflict('BUSINESS_UNAVAILABLE', 'This business is not taking bookings right now.');
        const service = appt.serviceId ? await tx.service.findFirst({ where: { id: appt.serviceId, businessId: appt.businessId, deletedAt: null } }) : null;
        if (!service) throw conflict('SERVICE_UNAVAILABLE', 'This service is no longer offered, so the booking cannot be moved.');
        // The original duration/prep/buffer stay (they were part of the booking).
        const shape = { id: service.id, durationMin: appt.durationMin, prepMin: appt.prepMin, bufferMin: appt.bufferMin };

        const wanted = input.staffId ?? appt.staffId;
        if (wanted === 'any' && !business.allowAnyStaff && actor.kind === 'customer') throw unprocessable('STAFF_REQUIRED', 'Please choose a staff member');
        if (scope.ownStaffId && wanted !== appt.staffId) throw conflict('FORBIDDEN', 'You can only move your own appointments within your own calendar.');
        const eligible = await this.availability.eligibleStaff(appt.businessId, service.id, tx);
        const candidates = wanted === 'any' ? eligible : eligible.filter((s) => s.id === wanted);
        if (candidates.length === 0) throw slotTaken();
        const resourceIds = (await tx.serviceResource.findMany({ where: { serviceId: service.id }, select: { resourceId: true } })).map((r) => r.resourceId);

        await this.lock(tx, [...candidates.map((s) => `staff:${s.id}`), ...resourceIds.map((r) => `resource:${r}`)]);
        const now = new Date();
        await this.expirePending(tx, { staffIds: candidates.map((s) => s.id), resourceIds }, now);

        const date = localDateOf(startsAt, business.timezone);
        const engineInput = await this.availability.buildInput(tx, business, shape, candidates, date, date, {
          now,
          excludeAppointmentId: appt.id,
          ignoreAdvanceRules: actor.kind === 'business',
        });
        const slot = checkSlot(engineInput, startsAt);
        if (!slot) throw slotTaken();
        const staffId = slot.staffIds.includes(appt.staffId) && wanted === 'any' ? appt.staffId : slot.staffIds[0];
        const staff = candidates.find((s) => s.id === staffId)!;

        const result = await tx.appointment.update({
          where: { id: appt.id },
          data: {
            staffId,
            staffName: staff.displayName,
            resourceId: slot.resourceId,
            startsAt: slot.start,
            endsAt: slot.end,
            occupiedStart: slot.occupiedStart,
            occupiedEnd: slot.occupiedEnd,
            version: { increment: 1 },
            reminderSentAt: null,
          },
          include: appointmentInclude,
        });
        await tx.appointmentEvent.create({ data: { appointmentId: appt.id, actorId: actor.userId, type: 'rescheduled', fromStartsAt: appt.startsAt, toStartsAt: result.startsAt, note: staffId !== appt.staffId ? `Staff changed from ${appt.staffName} to ${staff.displayName}` : '' } });

        const body = `${result.serviceName} moved from ${this.when(appt)} to ${this.when(result)} with ${result.staffName}.`;
        const notes: NewNotification[] = [];
        if (result.customerId && result.customerId !== actor.userId) notes.push({ userId: result.customerId, type: 'BOOKING_RESCHEDULED', title: 'Booking rescheduled', body, businessId: result.businessId, appointmentId: result.id });
        for (const uid of await this.notifications.businessRecipients(result.businessId, staffId, tx)) {
          if (uid !== actor.userId) notes.push({ userId: uid, type: 'BOOKING_RESCHEDULED', title: 'Booking rescheduled', body: `${result.customerName}: ${body}`, businessId: result.businessId, appointmentId: result.id });
        }
        if (appt.staffId !== staffId) {
          for (const uid of await this.notifications.businessRecipients(result.businessId, appt.staffId, tx)) {
            if (uid !== actor.userId) notes.push({ userId: uid, type: 'BOOKING_RESCHEDULED', title: 'Booking moved to a colleague', body: `${result.customerName}: ${body}`, businessId: result.businessId, appointmentId: result.id });
          }
        }
        await this.notifications.createMany(notes, tx);
        return result;
      }, TX_OPTIONS)
      .catch((e: unknown) => {
        if (isExclusionViolation(e)) throw slotTaken();
        throw e;
      });

    this.sync.dispatch(updated.id, 'rescheduled');
    return updated;
  }

  /** Customer cancellation of their own booking. */
  async cancelByCustomer(customerId: string, appointmentId: string, reason: string, expectedVersion?: number) {
    return this.changeStatus({ userId: customerId, kind: 'customer' }, appointmentId, 'cancel', reason, expectedVersion, { customerId });
  }

  async changeStatus(
    actor: Actor,
    appointmentId: string,
    action: AppointmentAction,
    reason: string,
    expectedVersion: number | undefined,
    scope: { businessId?: string; customerId?: string; ownStaffId?: string | null },
  ): Promise<AppointmentWithRefs> {
    const rule = STATUS_TRANSITIONS[action];
    const updated = await this.prisma.$transaction(async (tx) => {
      const appt = await this.lockAppointment(tx, appointmentId, scope.businessId);
      if (scope.customerId && appt.customerId !== scope.customerId) throw notFound('Appointment');
      if (scope.ownStaffId !== undefined && appt.staffId !== scope.ownStaffId) throw notFound('Appointment');
      this.checkVersion(appt, expectedVersion);
      const now = new Date();
      if (appt.status === 'PENDING' && appt.expiresAt && appt.expiresAt <= now) {
        await this.expirePending(tx, { staffIds: [appt.staffId] }, now);
        throw conflict('EXPIRED', 'This booking request expired before it was confirmed.');
      }
      if (!rule.from.includes(appt.status)) {
        throw conflict('INVALID_TRANSITION', `This booking is ${appt.status.toLowerCase().replace('_', '-')}, so it cannot be changed that way.`);
      }
      if (rule.requiresStarted && appt.startsAt > now) throw conflict('NOT_STARTED', 'You can only do this once the appointment has started.');
      if (actor.kind === 'customer' && action === 'cancel' && !customerMayChange(appt, now)) {
        throw conflict('TOO_LATE', `Online cancellation closes ${Math.round(appt.business.cancellationNoticeMinutes / 60)} hours before the appointment. Please contact the business.`);
      }

      const result = await tx.appointment.update({
        where: { id: appt.id },
        data: {
          status: rule.to as AppointmentStatus,
          expiresAt: rule.to === 'PENDING' ? appt.expiresAt : null,
          ...(rule.to === 'CANCELLED' || rule.to === 'REJECTED' ? { cancelReason: reason || (actor.kind === 'customer' ? 'Cancelled by customer' : 'Cancelled by business') } : {}),
          version: { increment: 1 },
        },
        include: appointmentInclude,
      });
      await tx.appointmentEvent.create({ data: { appointmentId: appt.id, actorId: actor.userId, type: action, fromStatus: appt.status, toStatus: result.status, note: reason } });

      const types: Record<AppointmentAction, NotificationType> = { confirm: 'BOOKING_CONFIRMED', reject: 'BOOKING_REJECTED', cancel: 'BOOKING_CANCELLED', complete: 'BOOKING_COMPLETED', 'no-show': 'BOOKING_NO_SHOW' };
      const titles: Record<AppointmentAction, string> = { confirm: 'Booking confirmed', reject: 'Booking declined', cancel: 'Booking cancelled', complete: 'Appointment completed', 'no-show': 'Marked as no-show' };
      const when = this.when(result);
      const notes: NewNotification[] = [];
      const reasonText = reason ? ` Reason: ${reason}` : '';
      if (result.customerId && result.customerId !== actor.userId && action !== 'complete') {
        notes.push({ userId: result.customerId, type: types[action], title: titles[action], body: `${result.business.name}: ${result.serviceName} on ${when}.${reasonText}`, businessId: result.businessId, appointmentId: result.id });
      }
      if (actor.kind === 'customer' || action === 'cancel') {
        for (const uid of await this.notifications.businessRecipients(result.businessId, result.staffId, tx)) {
          if (uid !== actor.userId) notes.push({ userId: uid, type: types[action], title: titles[action], body: `${result.customerName}: ${result.serviceName} on ${when}.${reasonText}`, businessId: result.businessId, appointmentId: result.id });
        }
      }
      await this.notifications.createMany(notes, tx);
      return result;
    }, TX_OPTIONS);

    const syncEvents: Partial<Record<AppointmentAction, SyncEvent>> = { confirm: 'confirmed', reject: 'rejected', cancel: 'cancelled' };
    const ev = syncEvents[action];
    if (ev) this.sync.dispatch(updated.id, ev);
    return updated;
  }

  /** Sweeper entry point: expire all stale pendings platform-wide. */
  async expireAll() {
    const n = await this.prisma.$transaction((tx) => this.expirePending(tx, null), TX_OPTIONS);
    if (n) this.logger.log(`Expired ${n} pending booking(s)`);
    return n;
  }
}

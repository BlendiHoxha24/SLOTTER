import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import { notFound, unprocessable } from '../common/errors.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { addDays, computeSlots, localDateOf, staffFreeTime, type EngineInput, type EngineStaff } from './engine.js';

export interface BusinessPolicy {
  id: string;
  timezone: string;
  slotIntervalMinutes: number;
  minAdvanceMinutes: number;
  maxAdvanceDays: number;
}

export interface ServiceShape {
  id: string;
  durationMin: number;
  prepMin: number;
  bufferMin: number;
}

/** Loads everything the pure engine needs for a window of local dates, from one transaction/connection. */
@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  /** Eligible active staff for a service, in display order. */
  async eligibleStaff(businessId: string, serviceId: string, db: Tx = this.prisma) {
    return db.staffProfile.findMany({
      where: { businessId, isActive: true, services: { some: { serviceId } } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, displayName: true, customHours: true },
    });
  }

  async buildInput(
    db: Tx,
    business: BusinessPolicy,
    service: ServiceShape,
    staff: { id: string; customHours: boolean }[],
    fromDate: string,
    toDate: string,
    opts: { now?: Date; excludeAppointmentId?: string; ignoreAdvanceRules?: boolean } = {},
  ): Promise<Omit<EngineInput, 'date'>> {
    const staffIds = staff.map((s) => s.id);
    const [links, linkCount] = await Promise.all([
      db.serviceResource.findMany({ where: { serviceId: service.id, resource: { isActive: true, businessId: business.id } }, select: { resourceId: true } }),
      db.serviceResource.count({ where: { serviceId: service.id } }),
    ]);
    const resourceIds = links.map((l) => l.resourceId);
    const needsResources = linkCount > 0;

    const windowStart = DateTime.fromISO(addDays(fromDate, -2), { zone: business.timezone }).toJSDate();
    const windowEnd = DateTime.fromISO(addDays(toDate, 3), { zone: business.timezone }).toJSDate();
    const dates: string[] = [];
    for (let d = addDays(fromDate, -1); d <= addDays(toDate, 1); d = addDays(d, 1)) dates.push(d);

    const [hours, breaks, special, blocks, appointments] = await Promise.all([
      db.workingHours.findMany({ where: { businessId: business.id, OR: [{ staffId: null }, { staffId: { in: staffIds } }] } }),
      db.breakTime.findMany({ where: { businessId: business.id, OR: [{ staffId: null }, { staffId: { in: staffIds } }] } }),
      db.specialHours.findMany({ where: { businessId: business.id, date: { in: dates }, OR: [{ staffId: null }, { staffId: { in: staffIds } }] } }),
      db.blockedTime.findMany({
        where: {
          businessId: business.id,
          startsAt: { lt: windowEnd },
          endsAt: { gt: windowStart },
          OR: [{ staffId: null, resourceId: null }, { staffId: { in: staffIds } }, { resourceId: { in: resourceIds } }],
        },
      }),
      db.appointment.findMany({
        where: {
          businessId: business.id,
          status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED'] },
          occupiedStart: { lt: windowEnd },
          occupiedEnd: { gt: windowStart },
          OR: [{ staffId: { in: staffIds } }, ...(resourceIds.length ? [{ resourceId: { in: resourceIds } }] : [])],
        },
        select: { id: true, staffId: true, resourceId: true, status: true, expiresAt: true, occupiedStart: true, occupiedEnd: true },
      }),
    ]);

    const engineStaff: EngineStaff[] = staff.map((s) => ({
      id: s.id,
      hours: s.customHours ? hours.filter((h) => h.staffId === s.id) : null,
      breaks: breaks.filter((b) => b.staffId === s.id),
    }));

    return {
      timezone: business.timezone,
      now: opts.now ?? new Date(),
      slotIntervalMinutes: business.slotIntervalMinutes,
      minAdvanceMinutes: opts.ignoreAdvanceRules ? 0 : business.minAdvanceMinutes,
      maxAdvanceDays: opts.ignoreAdvanceRules ? 3650 : business.maxAdvanceDays,
      service: { durationMin: service.durationMin, prepMin: service.prepMin, bufferMin: service.bufferMin },
      businessHours: hours.filter((h) => h.staffId === null),
      businessBreaks: breaks.filter((b) => b.staffId === null),
      specialHours: special,
      staff: engineStaff,
      resources: needsResources ? resourceIds.map((id) => ({ id })) : null,
      blocks: blocks.map((b) => ({ staffId: b.staffId, resourceId: b.resourceId, start: b.startsAt, end: b.endsAt })),
      appointments,
      excludeAppointmentId: opts.excludeAppointmentId,
    };
  }

  /** Public availability for one local date. */
  async slotsForDate(business: BusinessPolicy & { allowAnyStaff: boolean }, service: ServiceShape, staffChoice: string, date: string) {
    const eligible = await this.eligibleStaff(business.id, service.id);
    let staff = eligible;
    if (staffChoice === 'any') {
      if (!business.allowAnyStaff) throw unprocessable('STAFF_REQUIRED', 'Please choose a staff member');
    } else {
      staff = eligible.filter((s) => s.id === staffChoice);
      if (staff.length === 0) throw notFound('Staff member');
    }
    const today = localDateOf(new Date(), business.timezone);
    if (date < addDays(today, -1) || date > addDays(today, business.maxAdvanceDays + 1)) return [];
    const input = await this.buildInput(this.prisma, business, service, staff, date, date);
    return computeSlots({ ...input, date });
  }

  /** Working windows (minus breaks and blocks, ignoring bookings) per staff member and day, for the calendar. */
  async workingWindows(business: BusinessPolicy, staff: { id: string; customHours: boolean }[], fromDate: string, toDate: string) {
    const input = await this.buildInput(this.prisma, business, { id: '00000000-0000-0000-0000-000000000000', durationMin: 5, prepMin: 0, bufferMin: 0 }, staff, fromDate, toDate);
    const out: { staffId: string; start: string; end: string }[] = [];
    for (const s of input.staff) {
      const seen = new Set<string>();
      for (let d = fromDate; d <= toDate; d = addDays(d, 1)) {
        for (const [a, b] of staffFreeTime({ ...input, appointments: [], date: d }, s)) {
          const key = `${a}-${b}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ staffId: s.id, start: new Date(a).toISOString(), end: new Date(b).toISOString() });
        }
      }
    }
    return out;
  }
}

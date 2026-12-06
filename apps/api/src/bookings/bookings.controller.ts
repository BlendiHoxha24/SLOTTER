import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { cancelSchema, createBookingSchema, rescheduleSchema, type AppointmentDto, type AppointmentEventDto, type AvailabilityDto } from '@slotter/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { AuthGuard, CurrentUser } from '../auth/guards.js';
import type { AuthUser } from '../auth/session.js';
import { conflict, notFound } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { appointmentInclude, customerMayChange, toAppointmentDto } from '../scheduling/appointment.mapper.js';
import { AvailabilityService } from '../scheduling/availability.service.js';
import { BookingService } from '../scheduling/booking.service.js';
import { computeSlots } from '../scheduling/engine.js';
import { buildIcs } from '../scheduling/ics.js';

const slotsQuery = z.object({ date: z.iso.date() });
const scopeSchema = z.object({ scope: z.enum(['upcoming', 'past']).default('upcoming') });

@Controller()
@UseGuards(AuthGuard)
export class BookingsController {
  constructor(private readonly prisma: PrismaService, private readonly booking: BookingService, private readonly availability: AvailabilityService) {}

  @Post('bookings')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async create(@CurrentUser() user: AuthUser, @Body({ schema: createBookingSchema }) body: z.output<typeof createBookingSchema>): Promise<AppointmentDto> {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, name: true, email: true, phone: true } });
    const appt = await this.booking.create(me, body);
    return toAppointmentDto(appt, 'customer');
  }

  @Get('me/appointments')
  async list(@CurrentUser() user: AuthUser, @Query({ schema: scopeSchema }) q: z.output<typeof scopeSchema>): Promise<AppointmentDto[]> {
    const now = new Date();
    const upcoming = q.scope === 'upcoming';
    const rows = await this.prisma.appointment.findMany({
      where: upcoming
        ? { customerId: user.id, endsAt: { gte: now }, status: { in: ['PENDING', 'CONFIRMED'] } }
        : { customerId: user.id, OR: [{ endsAt: { lt: now } }, { status: { notIn: ['PENDING', 'CONFIRMED'] } }] },
      include: appointmentInclude,
      orderBy: { startsAt: upcoming ? 'asc' : 'desc' },
      take: 100,
    });
    return rows.map((a) => toAppointmentDto(a, 'customer'));
  }

  @Get('me/appointments/:id')
  async detail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<AppointmentDto & { events: AppointmentEventDto[] }> {
    const a = await this.prisma.appointment.findFirst({
      where: { id, customerId: user.id },
      include: { ...appointmentInclude, events: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { name: true } } } } },
    });
    if (!a) throw notFound('Appointment');
    return {
      ...toAppointmentDto(a, 'customer'),
      events: a.events.map((e) => ({
        id: e.id, type: e.type, fromStatus: e.fromStatus, toStatus: e.toStatus, note: e.type === 'note' ? '' : e.note,
        fromStartsAt: e.fromStartsAt?.toISOString() ?? null, toStartsAt: e.toStartsAt?.toISOString() ?? null,
        actorName: e.actorId === user.id ? 'You' : e.actor ? a.business.name : null, createdAt: e.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Free start times for moving one of the caller's own bookings: same staff member, the booking's
   * own duration, prep and buffer, and its current slot not counted as busy. Mirrors the checks
   * the reschedule transaction applies.
   */
  @Get('me/appointments/:id/slots')
  async rescheduleSlots(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query({ schema: slotsQuery }) q: z.output<typeof slotsQuery>): Promise<AvailabilityDto> {
    const appt = await this.prisma.appointment.findFirst({ where: { id, customerId: user.id }, include: appointmentInclude });
    if (!appt) throw notFound('Appointment');
    if (appt.status !== 'PENDING' && appt.status !== 'CONFIRMED') throw conflict('NOT_ACTIVE', 'Only pending or confirmed bookings can be rescheduled.');
    if (!customerMayChange(appt)) throw conflict('TOO_LATE', 'This booking can no longer be changed online. Please contact the business.');
    const business = await this.prisma.business.findUniqueOrThrow({ where: { id: appt.businessId } });
    if (business.status !== 'PUBLISHED' || !business.isActive) throw conflict('BUSINESS_UNAVAILABLE', 'This business is not taking bookings right now.');
    const service = appt.serviceId ? await this.prisma.service.findFirst({ where: { id: appt.serviceId, businessId: appt.businessId, deletedAt: null } }) : null;
    if (!service) throw conflict('SERVICE_UNAVAILABLE', 'This service is no longer offered, so the booking cannot be moved.');
    const shape = { id: service.id, durationMin: appt.durationMin, prepMin: appt.prepMin, bufferMin: appt.bufferMin };
    const staff = (await this.availability.eligibleStaff(appt.businessId, service.id)).filter((s) => s.id === appt.staffId);
    if (staff.length === 0) return { date: q.date, timezone: business.timezone, slots: [] };
    const input = await this.availability.buildInput(this.prisma, business, shape, staff, q.date, q.date, { excludeAppointmentId: appt.id });
    return { date: q.date, timezone: business.timezone, slots: computeSlots({ ...input, date: q.date }).map((s) => ({ startsAt: s.start.toISOString(), endsAt: s.end.toISOString(), staffIds: s.staffIds })) };
  }

  @Post('me/appointments/:id/cancel')
  async cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body({ schema: cancelSchema }) body: z.output<typeof cancelSchema>) {
    const a = await this.booking.cancelByCustomer(user.id, id, body.reason, body.expectedVersion);
    return toAppointmentDto(a, 'customer');
  }

  @Post('me/appointments/:id/reschedule')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async reschedule(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body({ schema: rescheduleSchema }) body: z.output<typeof rescheduleSchema>) {
    const a = await this.booking.reschedule({ userId: user.id, kind: 'customer' }, id, body, { customerId: user.id });
    return toAppointmentDto(a, 'customer');
  }

  @Get('me/appointments/:id/ics')
  async ics(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const a = await this.prisma.appointment.findFirst({ where: { id, customerId: user.id }, include: { business: true } });
    if (!a) throw notFound('Appointment');
    const cancelled = !['PENDING', 'CONFIRMED', 'COMPLETED'].includes(a.status);
    const body = buildIcs({
      uid: a.id, start: a.startsAt, end: a.endsAt, sequence: a.version, cancelled,
      summary: `${a.serviceName} — ${a.business.name}`,
      description: `With ${a.staffName}. Status: ${a.status.toLowerCase()}.`,
      location: [a.business.addressLine, a.business.city].filter(Boolean).join(', '),
    });
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="slotter-${a.id.slice(0, 8)}.ics"`);
    res.send(body);
  }
}

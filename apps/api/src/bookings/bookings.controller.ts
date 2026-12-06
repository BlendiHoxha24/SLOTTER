import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { cancelSchema, createBookingSchema, rescheduleSchema, type AppointmentDto, type AppointmentEventDto } from '@slotter/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { AuthGuard, CurrentUser } from '../auth/guards.js';
import type { AuthUser } from '../auth/session.js';
import { notFound } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { appointmentInclude, toAppointmentDto } from '../scheduling/appointment.mapper.js';
import { BookingService } from '../scheduling/booking.service.js';
import { buildIcs } from '../scheduling/ics.js';

const scopeSchema = z.object({ scope: z.enum(['upcoming', 'past']).default('upcoming') });

@Controller()
@UseGuards(AuthGuard)
export class BookingsController {
  constructor(private readonly prisma: PrismaService, private readonly booking: BookingService) {}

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

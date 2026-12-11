import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { actionSchema, appointmentListQuerySchema, customerNoteSchema, noteSchema, rescheduleSchema, statsQuerySchema, type AppointmentAction, type AppointmentDto, type Paged } from '@slotter/shared';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { AuthGuard, BusinessScoped, CurrentMembership, CurrentUser, Permission, type ResolvedMembership } from '../auth/guards.js';
import type { AuthUser } from '../auth/session.js';
import { notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { appointmentInclude, toAppointmentDto } from '../scheduling/appointment.mapper.js';
import { AvailabilityService } from '../scheduling/availability.service.js';
import { BookingService } from '../scheduling/booking.service.js';
import { computeSlots } from '../scheduling/engine.js';

const NONE = '00000000-0000-0000-0000-000000000000';
const ACTIONS: AppointmentAction[] = ['confirm', 'reject', 'cancel', 'complete', 'no-show'];
const calendarSchema = z.object({ from: z.iso.date(), to: z.iso.date(), staffId: z.uuid().optional() });
const slotsSchema = z.object({ serviceId: z.uuid(), staffId: z.union([z.uuid(), z.literal('any')]).default('any'), date: z.iso.date(), excludeAppointmentId: z.uuid().optional() });
const customersQuery = z.object({ q: z.string().trim().max(80).optional(), page: z.coerce.number().int().min(1).max(1000).default(1) });

/** Staff without "manage all appointments" only see and act on their own appointments. */
function staffScope(m: ResolvedMembership): Prisma.AppointmentWhereInput {
  return m.canManageAllAppointments ? {} : { staffId: m.staffId ?? NONE };
}

@Controller('manage/:businessId')
@UseGuards(AuthGuard)
@BusinessScoped('member')
export class AppointmentsController {
  constructor(private readonly prisma: PrismaService, private readonly booking: BookingService, private readonly availability: AvailabilityService) {}

  @Get('appointments')
  async list(@Param('businessId') businessId: string, @CurrentMembership() m: ResolvedMembership, @Query({ schema: appointmentListQuerySchema }) q: z.output<typeof appointmentListQuerySchema>): Promise<Paged<AppointmentDto>> {
    const where: Prisma.AppointmentWhereInput = {
      businessId,
      ...staffScope(m),
      ...(q.staffId && m.canManageAllAppointments ? { staffId: q.staffId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.from || q.to ? { startsAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lt: new Date(q.to) } : {}) } } : {}),
      ...(q.q ? { OR: [{ customerName: { contains: q.q, mode: 'insensitive' } }, { customerEmail: { contains: q.q, mode: 'insensitive' } }, { serviceName: { contains: q.q, mode: 'insensitive' } }, { customerPhone: { contains: q.q } }] } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.appointment.count({ where }),
      this.prisma.appointment.findMany({ where, include: appointmentInclude, orderBy: { startsAt: q.from ? 'asc' : 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    ]);
    return { items: rows.map((a) => this.view(a, m)), total, page: q.page, pageSize: q.pageSize };
  }

  private view(a: Parameters<typeof toAppointmentDto>[0], m: ResolvedMembership): AppointmentDto {
    const dto = toAppointmentDto(a, 'business');
    if (!m.canViewCustomers) return { ...dto, customerEmail: '', customerPhone: '' };
    return dto;
  }

  @Get('appointments/:id')
  async detail(@Param('businessId') businessId: string, @Param('id', ParseUUIDPipe) id: string, @CurrentMembership() m: ResolvedMembership) {
    const a = await this.prisma.appointment.findFirst({
      where: { id, businessId, ...staffScope(m) },
      include: { ...appointmentInclude, events: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { name: true } } } }, deliveries: { orderBy: { createdAt: 'desc' }, take: 20 } },
    });
    if (!a) throw notFound('Appointment');
    return {
      ...this.view(a, m),
      events: a.events.map((e) => ({ id: e.id, type: e.type, fromStatus: e.fromStatus, toStatus: e.toStatus, fromStartsAt: e.fromStartsAt?.toISOString() ?? null, toStartsAt: e.toStartsAt?.toISOString() ?? null, note: e.note, actorName: e.actor?.name ?? null, createdAt: e.createdAt.toISOString() })),
      // Delivery errors can quote the customer's address, so only people allowed to see customers get the text.
      deliveries: a.deliveries.map((d) => ({ channel: d.channel, status: d.status, event: d.event, detail: m.canViewCustomers ? d.detail : null, createdAt: d.createdAt.toISOString() })),
    };
  }

  @Post('appointments/:id/reschedule')
  async reschedule(@Param('businessId') businessId: string, @Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser, @CurrentMembership() m: ResolvedMembership, @Body({ schema: rescheduleSchema }) body: z.output<typeof rescheduleSchema>) {
    const a = await this.booking.reschedule({ userId: user.id, kind: 'business' }, id, body, { businessId, ...(m.canManageAllAppointments ? {} : { ownStaffId: m.staffId ?? NONE }) });
    return this.view(a, m);
  }

  @Post('appointments/:id/:action')
  async act(@Param('businessId') businessId: string, @Param('id', ParseUUIDPipe) id: string, @Param('action') action: string, @CurrentUser() user: AuthUser, @CurrentMembership() m: ResolvedMembership, @Body({ schema: actionSchema }) body: z.output<typeof actionSchema>) {
    if (!ACTIONS.includes(action as AppointmentAction)) throw notFound('Action');
    const a = await this.booking.changeStatus({ userId: user.id, kind: 'business' }, id, action as AppointmentAction, body.reason, body.expectedVersion, { businessId, ...(m.canManageAllAppointments ? {} : { ownStaffId: m.staffId ?? NONE }) });
    return this.view(a, m);
  }

  @Patch('appointments/:id/note')
  async note(@Param('businessId') businessId: string, @Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser, @CurrentMembership() m: ResolvedMembership, @Body({ schema: noteSchema }) body: z.output<typeof noteSchema>) {
    const r = await this.prisma.appointment.updateMany({ where: { id, businessId, ...staffScope(m) }, data: { internalNote: body.internalNote } });
    if (!r.count) throw notFound('Appointment');
    await this.prisma.appointmentEvent.create({ data: { appointmentId: id, actorId: user.id, type: 'note', note: 'Internal note updated' } });
    return { ok: true };
  }

  /** Calendar data: appointments plus working windows (to shade unavailable time). */
  @Get('calendar')
  async calendar(@Param('businessId') businessId: string, @CurrentMembership() m: ResolvedMembership, @Query({ schema: calendarSchema }) q: z.output<typeof calendarSchema>) {
    const days = DateTime.fromISO(q.to).diff(DateTime.fromISO(q.from), 'days').days;
    const to = days > 42 ? DateTime.fromISO(q.from).plus({ days: 42 }).toISODate()! : q.to;
    const staffFilter = !m.canManageAllAppointments ? (m.staffId ?? NONE) : q.staffId;
    const [business, staff] = await Promise.all([this.prisma.business.findUniqueOrThrow({ where: { id: businessId } }), this.prisma.staffProfile.findMany({ where: { businessId, ...(staffFilter ? { id: staffFilter } : {}) }, select: { id: true, displayName: true, customHours: true, isActive: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] })]);
    const fromInstant = DateTime.fromISO(q.from, { zone: business.timezone }).toJSDate();
    const toInstant = DateTime.fromISO(to, { zone: business.timezone }).plus({ days: 1 }).toJSDate();
    const [appointments, windows] = await Promise.all([
      this.prisma.appointment.findMany({ where: { businessId, ...staffScope(m), ...(staffFilter ? { staffId: staffFilter } : {}), startsAt: { lt: toInstant }, endsAt: { gt: fromInstant } }, include: appointmentInclude, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: 2000 }),
      this.availability.workingWindows(business, staff.filter((s) => s.isActive), q.from, to),
    ]);
    return { timezone: business.timezone, from: q.from, to, staff: staff.map(({ id, displayName, isActive }) => ({ id, displayName, isActive })), appointments: appointments.map((a) => this.view(a, m)), windows };
  }

  /** Free slots for rescheduling from the dashboard (advance-notice rules do not apply to the business). */
  @Get('slots')
  async slots(@Param('businessId') businessId: string, @Query({ schema: slotsSchema }) q: z.output<typeof slotsSchema>) {
    const business = await this.prisma.business.findUniqueOrThrow({ where: { id: businessId } });
    const service = await this.prisma.service.findFirst({ where: { id: q.serviceId, businessId, deletedAt: null } });
    if (!service) throw notFound('Service');
    const original = q.excludeAppointmentId ? await this.prisma.appointment.findFirst({ where: { id: q.excludeAppointmentId, businessId } }) : null;
    const shape = original ? { id: service.id, durationMin: original.durationMin, prepMin: original.prepMin, bufferMin: original.bufferMin } : service;
    const eligible = await this.availability.eligibleStaff(businessId, service.id);
    const staff = q.staffId === 'any' ? eligible : eligible.filter((s) => s.id === q.staffId);
    const input = await this.availability.buildInput(this.prisma, business, shape, staff, q.date, q.date, { excludeAppointmentId: original?.id, ignoreAdvanceRules: true });
    return { timezone: business.timezone, slots: computeSlots({ ...input, date: q.date }).map((s) => ({ startsAt: s.start.toISOString(), endsAt: s.end.toISOString(), staffIds: s.staffIds })) };
  }

  // ---------- Customers ----------
  @Get('customers')
  @Permission('customers')
  async customers(@Param('businessId') businessId: string, @Query({ schema: customersQuery }) q: z.output<typeof customersQuery>) {
    const where: Prisma.BusinessCustomerWhereInput = {
      businessId,
      ...(q.q ? { user: { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q } }] } } : {}),
    };
    const pageSize = 25;
    const [total, rows] = await Promise.all([
      this.prisma.businessCustomer.count({ where }),
      this.prisma.businessCustomer.findMany({ where, include: { user: { select: { id: true, name: true, email: true, phone: true } } }, orderBy: { lastBookedAt: 'desc' }, skip: (q.page - 1) * pageSize, take: pageSize }),
    ]);
    return { total, page: q.page, pageSize, items: rows.map((c) => ({ userId: c.user.id, name: c.user.name, email: c.user.email, phone: c.user.phone ?? '', bookingsCount: c.bookingsCount, firstBookedAt: c.firstBookedAt.toISOString(), lastBookedAt: c.lastBookedAt.toISOString() })) };
  }

  @Get('customers/:userId')
  @Permission('customers')
  async customer(@Param('businessId') businessId: string, @Param('userId', ParseUUIDPipe) userId: string, @CurrentMembership() m: ResolvedMembership) {
    const c = await this.prisma.businessCustomer.findUnique({ where: { businessId_userId: { businessId, userId } }, include: { user: { select: { id: true, name: true, email: true, phone: true } } } });
    if (!c) throw notFound('Customer');
    const history = await this.prisma.appointment.findMany({ where: { businessId, customerId: userId, ...staffScope(m) }, include: appointmentInclude, orderBy: { startsAt: 'desc' }, take: 100 });
    return { userId: c.user.id, name: c.user.name, email: c.user.email, phone: c.user.phone ?? '', privateNote: c.privateNote, bookingsCount: c.bookingsCount, firstBookedAt: c.firstBookedAt.toISOString(), lastBookedAt: c.lastBookedAt.toISOString(), history: history.map((a) => this.view(a, m)) };
  }

  @Patch('customers/:userId')
  @Permission('customers')
  async customerNote(@Param('businessId') businessId: string, @Param('userId', ParseUUIDPipe) userId: string, @Body({ schema: customerNoteSchema }) body: z.output<typeof customerNoteSchema>) {
    const r = await this.prisma.businessCustomer.updateMany({ where: { businessId, userId }, data: { privateNote: body.privateNote } });
    if (!r.count) throw notFound('Customer');
    return { ok: true };
  }

  // ---------- Stats ----------
  /** Figures computed only from stored appointments. Revenue = completed appointments at their booked price. */
  @Get('stats')
  @Permission('owner')
  async stats(@Param('businessId') businessId: string, @Query({ schema: statsQuerySchema }) q: z.output<typeof statsQuerySchema>) {
    const business = await this.prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { timezone: true, currency: true } });
    const tz = business.timezone;
    const now = DateTime.now().setZone(tz);
    const todayStart = now.startOf('day').toJSDate();
    const todayEnd = now.endOf('day').toJSDate();
    const since = now.minus({ days: q.days }).startOf('day').toJSDate();
    const ts = new Date();

    // One pass for the headline figures and one parallel batch for everything: the pool is small (5),
    // so ten separate queries in two sequential waves queued behind each other.
    const [[summary], trend, services, staff, customers] = await Promise.all([
      this.prisma.$queryRaw<{ today: bigint; upcoming: bigint; pending: bigint; completed: bigint; cancelled: bigint; rejected: bigint; noShow: bigint; confirmedPast: bigint; revenue: bigint; booked: bigint }[]>`
        SELECT
          count(*) FILTER (WHERE "startsAt" >= ${todayStart} AND "startsAt" <= ${todayEnd} AND status IN ('PENDING','CONFIRMED','COMPLETED'))::bigint AS today,
          count(*) FILTER (WHERE "startsAt" > ${ts} AND status IN ('PENDING','CONFIRMED'))::bigint AS upcoming,
          count(*) FILTER (WHERE status = 'PENDING' AND ("expiresAt" IS NULL OR "expiresAt" > ${ts}))::bigint AS pending,
          count(*) FILTER (WHERE "startsAt" >= ${since} AND "startsAt" <= ${ts} AND status = 'COMPLETED')::bigint AS completed,
          count(*) FILTER (WHERE "startsAt" >= ${since} AND "startsAt" <= ${ts} AND status = 'CANCELLED')::bigint AS cancelled,
          count(*) FILTER (WHERE "startsAt" >= ${since} AND "startsAt" <= ${ts} AND status = 'REJECTED')::bigint AS rejected,
          count(*) FILTER (WHERE "startsAt" >= ${since} AND "startsAt" <= ${ts} AND status = 'NO_SHOW')::bigint AS "noShow",
          count(*) FILTER (WHERE "startsAt" >= ${since} AND "startsAt" <= ${ts} AND status = 'CONFIRMED')::bigint AS "confirmedPast",
          coalesce(sum("priceCents") FILTER (WHERE status = 'COMPLETED' AND "startsAt" >= ${since}), 0)::bigint AS revenue,
          coalesce(sum("priceCents") FILTER (WHERE status = 'CONFIRMED' AND "startsAt" > ${ts}), 0)::bigint AS booked
        FROM "Appointment"
        WHERE "businessId" = ${businessId}::uuid`,
      this.prisma.$queryRaw<{ day: string; count: bigint; revenue: bigint }[]>`
        SELECT to_char(("startsAt" AT TIME ZONE ${tz})::date, 'YYYY-MM-DD') AS day, count(*)::bigint AS count,
               coalesce(sum("priceCents") FILTER (WHERE status = 'COMPLETED'), 0)::bigint AS revenue
        FROM "Appointment"
        WHERE "businessId" = ${businessId}::uuid AND status IN ('PENDING','CONFIRMED','COMPLETED','NO_SHOW')
          AND "startsAt" >= ${since} AND "startsAt" <= ${todayEnd}
        GROUP BY 1 ORDER BY 1`,
      // Breakdowns over the same window as the trend: booked = pending, confirmed, completed or no-show.
      this.prisma.$queryRaw<{ name: string; count: bigint; revenue: bigint }[]>`
        SELECT "serviceName" AS name, count(*)::bigint AS count,
               coalesce(sum("priceCents") FILTER (WHERE status = 'COMPLETED'), 0)::bigint AS revenue
        FROM "Appointment"
        WHERE "businessId" = ${businessId}::uuid AND status IN ('PENDING','CONFIRMED','COMPLETED','NO_SHOW')
          AND "startsAt" >= ${since} AND "startsAt" <= ${todayEnd}
        GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 5`,
      this.prisma.$queryRaw<{ id: string; name: string; booked: bigint; completed: bigint; noShow: bigint; revenue: bigint }[]>`
        SELECT "staffId"::text AS id, max("staffName") AS name,
               count(*) FILTER (WHERE status IN ('PENDING','CONFIRMED','COMPLETED','NO_SHOW'))::bigint AS booked,
               count(*) FILTER (WHERE status = 'COMPLETED')::bigint AS completed,
               count(*) FILTER (WHERE status = 'NO_SHOW')::bigint AS "noShow",
               coalesce(sum("priceCents") FILTER (WHERE status = 'COMPLETED'), 0)::bigint AS revenue
        FROM "Appointment"
        WHERE "businessId" = ${businessId}::uuid AND "startsAt" >= ${since} AND "startsAt" <= ${todayEnd}
        GROUP BY 1 ORDER BY revenue DESC, booked DESC`,
      this.prisma.$queryRaw<{ total: bigint; new: bigint }[]>`
        SELECT count(DISTINCT a."customerId")::bigint AS total,
               count(DISTINCT a."customerId") FILTER (WHERE bc."firstBookedAt" >= ${since})::bigint AS new
        FROM "Appointment" a
        LEFT JOIN "BusinessCustomer" bc ON bc."businessId" = a."businessId" AND bc."userId" = a."customerId"
        WHERE a."businessId" = ${businessId}::uuid AND a."customerId" IS NOT NULL
          AND a.status IN ('PENDING','CONFIRMED','COMPLETED','NO_SHOW')
          AND a."startsAt" >= ${since} AND a."startsAt" <= ${todayEnd}`,
    ]);
    return {
      currency: business.currency,
      days: q.days,
      today: Number(summary.today),
      upcoming: Number(summary.upcoming),
      pending: Number(summary.pending),
      period: {
        completed: Number(summary.completed),
        cancelled: Number(summary.cancelled),
        rejected: Number(summary.rejected),
        noShow: Number(summary.noShow),
        confirmedPast: Number(summary.confirmedPast),
      },
      revenueCents: Number(summary.revenue),
      upcomingBookedCents: Number(summary.booked),
      trend: trend.map((t) => ({ day: t.day, count: Number(t.count), revenueCents: Number(t.revenue) })),
      topServices: services.map((x) => ({ name: x.name, count: Number(x.count), revenueCents: Number(x.revenue) })),
      staff: staff.map((x) => ({ id: x.id, name: x.name, booked: Number(x.booked), completed: Number(x.completed), noShow: Number(x.noShow), revenueCents: Number(x.revenue) })),
      customers: { total: Number(customers[0]?.total ?? 0), new: Number(customers[0]?.new ?? 0) },
    };
  }
}

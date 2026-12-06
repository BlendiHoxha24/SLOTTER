import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { blockedTimeSchema, scheduleSchema, specialHoursSchema } from '@slotter/shared';
import { z } from 'zod';
import { AuthGuard, BusinessScoped, CurrentMembership, Permission, type ResolvedMembership } from '../auth/guards.js';
import { forbidden, notFound } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

const rangeSchema = z.object({ from: z.iso.datetime({ offset: true }).optional(), to: z.iso.datetime({ offset: true }).optional() });

@Controller('manage/:businessId')
@UseGuards(AuthGuard)
@BusinessScoped('owner')
export class ScheduleController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('schedule')
  @Permission('member')
  async get(@Param('businessId') businessId: string) {
    const [hours, breaks, staff] = await Promise.all([
      this.prisma.workingHours.findMany({ where: { businessId }, orderBy: [{ weekday: 'asc' }, { startMin: 'asc' }] }),
      this.prisma.breakTime.findMany({ where: { businessId }, orderBy: [{ weekday: 'asc' }, { startMin: 'asc' }] }),
      this.prisma.staffProfile.findMany({ where: { businessId }, select: { id: true, displayName: true, customHours: true, isActive: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
    ]);
    const pick = (staffId: string | null) => ({
      hours: hours.filter((h) => h.staffId === staffId).map(({ weekday, startMin, endMin }) => ({ weekday, startMin, endMin })),
      breaks: breaks.filter((b) => b.staffId === staffId).map(({ weekday, startMin, endMin, label }) => ({ weekday, startMin, endMin, label })),
    });
    return { business: pick(null), staff: staff.map((s) => ({ ...s, ...pick(s.id) })) };
  }

  /** Replaces the weekly hours and breaks of the business (staffId null) or one staff member. */
  @Put('schedule')
  async put(@Param('businessId') businessId: string, @Body({ schema: scheduleSchema }) body: z.output<typeof scheduleSchema>) {
    await this.prisma.$transaction(async (tx) => {
      if (body.staffId) {
        const s = await tx.staffProfile.findFirst({ where: { id: body.staffId, businessId } });
        if (!s) throw notFound('Staff member');
        await tx.staffProfile.update({ where: { id: s.id }, data: { customHours: body.customHours } });
      }
      const staffId = body.staffId;
      await tx.workingHours.deleteMany({ where: { businessId, staffId } });
      await tx.breakTime.deleteMany({ where: { businessId, staffId } });
      const useHours = !staffId || body.customHours;
      if (useHours && body.hours.length) await tx.workingHours.createMany({ data: body.hours.map((h) => ({ ...h, businessId, staffId })) });
      if (body.breaks.length) await tx.breakTime.createMany({ data: body.breaks.map((b) => ({ ...b, businessId, staffId })) });
    });
    return { ok: true };
  }

  @Get('special-hours')
  @Permission('member')
  special(@Param('businessId') businessId: string) {
    const today = new Date().toISOString().slice(0, 10);
    return this.prisma.specialHours.findMany({ where: { businessId, date: { gte: today } }, orderBy: [{ date: 'asc' }, { startMin: 'asc' }], take: 200 });
  }

  @Post('special-hours')
  async addSpecial(@Param('businessId') businessId: string, @Body({ schema: specialHoursSchema }) body: z.output<typeof specialHoursSchema>) {
    if (body.staffId && !(await this.prisma.staffProfile.findFirst({ where: { id: body.staffId, businessId } }))) throw notFound('Staff member');
    return this.prisma.specialHours.create({ data: { ...body, businessId, startMin: body.isClosed ? null : body.startMin, endMin: body.isClosed ? null : body.endMin } });
  }

  @Delete('special-hours/:id')
  @HttpCode(204)
  async deleteSpecial(@Param('businessId') businessId: string, @Param('id', ParseUUIDPipe) id: string) {
    const r = await this.prisma.specialHours.deleteMany({ where: { id, businessId } });
    if (!r.count) throw notFound('Special hours');
  }

  /** Staff without full access see business-wide blocks and their own. */
  @Get('blocked-times')
  @Permission('member')
  blocked(@Param('businessId') businessId: string, @CurrentMembership() m: ResolvedMembership, @Query({ schema: rangeSchema }) q: z.output<typeof rangeSchema>) {
    const from = q.from ? new Date(q.from) : new Date(Date.now() - 86_400_000);
    const to = q.to ? new Date(q.to) : new Date(Date.now() + 400 * 86_400_000);
    return this.prisma.blockedTime.findMany({
      where: { businessId, endsAt: { gt: from }, startsAt: { lt: to }, ...(m.canManageAllAppointments ? {} : { OR: [{ staffId: null }, { staffId: m.staffId ?? '00000000-0000-0000-0000-000000000000' }] }) },
      orderBy: { startsAt: 'asc' },
      take: 500,
    });
  }

  /** Owners block anything; staff may block their own time (e.g. a day off). */
  @Post('blocked-times')
  @Permission('member')
  async addBlocked(@Param('businessId') businessId: string, @CurrentMembership() m: ResolvedMembership, @Body({ schema: blockedTimeSchema }) body: z.output<typeof blockedTimeSchema>) {
    if (!m.canManageAllAppointments && (body.staffId !== m.staffId || body.staffId === null || body.resourceId)) throw forbidden('You can only block your own time');
    if (body.staffId && !(await this.prisma.staffProfile.findFirst({ where: { id: body.staffId, businessId } }))) throw notFound('Staff member');
    if (body.resourceId && !(await this.prisma.resource.findFirst({ where: { id: body.resourceId, businessId } }))) throw notFound('Resource');
    return this.prisma.blockedTime.create({ data: { ...body, businessId, startsAt: new Date(body.startsAt), endsAt: new Date(body.endsAt) } });
  }

  @Delete('blocked-times/:id')
  @Permission('member')
  @HttpCode(204)
  async deleteBlocked(@Param('businessId') businessId: string, @CurrentMembership() m: ResolvedMembership, @Param('id', ParseUUIDPipe) id: string) {
    const where = { id, businessId, ...(m.canManageAllAppointments ? {} : { staffId: m.staffId ?? '00000000-0000-0000-0000-000000000000' }) };
    const r = await this.prisma.blockedTime.deleteMany({ where });
    if (!r.count) throw notFound('Blocked time');
  }
}

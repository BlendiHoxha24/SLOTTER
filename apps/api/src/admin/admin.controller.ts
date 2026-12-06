import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { adminBusinessUpdateSchema, adminListQuerySchema, adminUserUpdateSchema, categorySchema } from '@slotter/shared';
import { z } from 'zod';
import { AdminGuard, CurrentUser } from '../auth/guards.js';
import { AuthService } from '../auth/auth.service.js';
import type { AuthUser } from '../auth/session.js';
import { AuditService } from '../common/audit.service.js';
import { conflict, isUniqueViolation, notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const PAGE = 25;

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly auth: AuthService, private readonly notifications: NotificationsService) {}

  @Get('stats')
  async stats() {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [users, businesses, published, deactivated, appointments30, upcoming, byCategory] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null } }),
      this.prisma.business.count(),
      this.prisma.business.count({ where: { status: 'PUBLISHED', isActive: true } }),
      this.prisma.business.count({ where: { isActive: false } }),
      this.prisma.appointment.count({ where: { createdAt: { gte: since } } }),
      this.prisma.appointment.count({ where: { startsAt: { gt: new Date() }, status: { in: ['PENDING', 'CONFIRMED'] } } }),
      this.prisma.category.findMany({ select: { name: true, _count: { select: { businesses: true } } }, orderBy: { sortOrder: 'asc' } }),
    ]);
    return { users, businesses, published, deactivated, appointmentsLast30Days: appointments30, upcomingAppointments: upcoming, businessesByCategory: byCategory.map((c) => ({ name: c.name, count: c._count.businesses })) };
  }

  @Get('users')
  async users(@Query({ schema: adminListQuerySchema }) q: z.output<typeof adminListQuerySchema>) {
    const where: Prisma.UserWhereInput = { deletedAt: null, ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }] } : {}) };
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * PAGE, take: PAGE, select: { id: true, name: true, email: true, platformRole: true, isActive: true, isDemo: true, createdAt: true, _count: { select: { memberships: true, appointments: true } } } }),
    ]);
    return { total, page: q.page, pageSize: PAGE, items: rows.map(({ _count, ...u }) => ({ ...u, createdAt: u.createdAt.toISOString(), memberships: _count.memberships, appointments: _count.appointments })) };
  }

  @Patch('users/:id')
  async updateUser(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthUser, @Body({ schema: adminUserUpdateSchema }) body: z.output<typeof adminUserUpdateSchema>) {
    if (id === admin.id && (body.isActive === false || body.platformRole === 'USER')) throw conflict('SELF_LOCKOUT', 'You cannot disable or demote your own account.');
    const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null } });
    if (!user) throw notFound('User');
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: body });
      if (body.isActive === false) await tx.session.deleteMany({ where: { userId: id } });
      await this.audit.log({ actorId: admin.id, action: 'admin.user_updated', entityType: 'User', entityId: id, metadata: body }, tx);
    });
    return { ok: true };
  }

  /** Issues a one-time password reset link the admin can pass on (fallback when e-mail is not configured). */
  @Post('users/:id/reset-link')
  @HttpCode(200)
  async resetLink(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthUser) {
    const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null } });
    if (!user) throw notFound('User');
    const url = await this.auth.createResetLink(id);
    await this.audit.log({ actorId: admin.id, action: 'admin.reset_link_issued', entityType: 'User', entityId: id });
    return { url, expiresInMinutes: 30 };
  }

  @Get('businesses')
  async businesses(@Query({ schema: adminListQuerySchema }) q: z.output<typeof adminListQuerySchema>) {
    const where: Prisma.BusinessWhereInput = q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { slug: { contains: q.q, mode: 'insensitive' } }, { city: { contains: q.q, mode: 'insensitive' } }] } : {};
    const [total, rows] = await Promise.all([
      this.prisma.business.count({ where }),
      this.prisma.business.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * PAGE, take: PAGE,
        select: {
          id: true, name: true, slug: true, city: true, status: true, isActive: true, isDemo: true, deactivatedReason: true, createdAt: true, description: true,
          category: { select: { name: true } },
          members: { where: { role: 'OWNER' }, select: { user: { select: { name: true, email: true } } } },
          _count: { select: { appointments: true, services: true, staff: true } },
        },
      }),
    ]);
    return {
      total, page: q.page, pageSize: PAGE,
      items: rows.map(({ _count, members, ...b }) => ({ ...b, description: b.description.slice(0, 200), createdAt: b.createdAt.toISOString(), owners: members.map((m) => m.user), counts: _count })),
    };
  }

  /** Activate/deactivate (moderation). Deactivated businesses disappear from discovery and cannot take bookings. */
  @Patch('businesses/:id')
  async updateBusiness(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthUser, @Body({ schema: adminBusinessUpdateSchema }) body: z.output<typeof adminBusinessUpdateSchema>) {
    const b = await this.prisma.business.findUnique({ where: { id }, include: { members: { where: { role: 'OWNER' }, select: { userId: true } } } });
    if (!b) throw notFound('Business');
    await this.prisma.$transaction(async (tx) => {
      await tx.business.update({ where: { id }, data: { isActive: body.isActive, deactivatedReason: body.isActive ? null : body.reason || 'Deactivated by platform administrators' } });
      await this.audit.log({ actorId: admin.id, businessId: id, action: body.isActive ? 'admin.business_activated' : 'admin.business_deactivated', entityType: 'Business', entityId: id, metadata: { reason: body.reason } }, tx);
      await this.notifications.createMany(
        b.members.map((m) => ({ userId: m.userId, type: 'BUSINESS_STATUS' as const, businessId: id, title: body.isActive ? 'Business reactivated' : 'Business deactivated', body: body.isActive ? `${b.name} is active again.` : `${b.name} was deactivated by SLOTTER administrators.${body.reason ? ` Reason: ${body.reason}` : ''}` })),
        tx,
      );
    });
    return { ok: true };
  }

  @Get('categories')
  async categories() {
    const rows = await this.prisma.category.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include: { _count: { select: { businesses: true } } } });
    return rows.map(({ _count, ...c }) => ({ ...c, businessCount: _count.businesses }));
  }

  @Post('categories')
  async createCategory(@CurrentUser() admin: AuthUser, @Body({ schema: categorySchema }) body: z.output<typeof categorySchema>) {
    try {
      const c = await this.prisma.category.create({ data: body });
      await this.audit.log({ actorId: admin.id, action: 'admin.category_created', entityType: 'Category', entityId: c.id });
      return c;
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict('SLUG_TAKEN', 'A category with this slug already exists');
      throw e;
    }
  }

  @Patch('categories/:id')
  async updateCategory(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: AuthUser, @Body({ schema: categorySchema.partial() }) body: Partial<z.output<typeof categorySchema>>) {
    try {
      const r = await this.prisma.category.updateMany({ where: { id }, data: body });
      if (!r.count) throw notFound('Category');
      await this.audit.log({ actorId: admin.id, action: 'admin.category_updated', entityType: 'Category', entityId: id, metadata: body });
      return { ok: true };
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict('SLUG_TAKEN', 'A category with this slug already exists');
      throw e;
    }
  }

  @Get('audit')
  async auditLog(@Query({ schema: adminListQuerySchema }) q: z.output<typeof adminListQuerySchema>) {
    const rows = await this.prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * 50, take: 50, include: { actor: { select: { name: true, email: true } }, business: { select: { name: true } } } });
    return rows.map((r) => ({ id: r.id, action: r.action, entityType: r.entityType, entityId: r.entityId, actor: r.actor, business: r.business?.name ?? null, metadata: r.metadata, createdAt: r.createdAt.toISOString() }));
  }
}

import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { resourceSchema, serviceSchema, staffSchema, staffServicesSchema, updateResourceSchema, updateServiceSchema, updateStaffSchema } from '@slotter/shared';
import { z } from 'zod';
import { config } from '../config.js';
import { AuthGuard, BusinessScoped, CurrentMembership, CurrentUser, Permission, type ResolvedMembership } from '../auth/guards.js';
import type { AuthUser } from '../auth/session.js';
import { AuditService } from '../common/audit.service.js';
import { randomToken, sha256 } from '../common/crypto.js';
import { AppError, conflict, notFound, unprocessable } from '../common/errors.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';

const INVITE_TTL_MS = 7 * 86_400_000;
const inviteTokenSchema = z.object({ token: z.string().min(16).max(128) });

/** Ensures every ID belongs to this business (prevents cross-tenant linking). */
async function assertOwned(tx: Tx, model: 'staffProfile' | 'service' | 'resource', businessId: string, ids: string[]) {
  if (ids.length === 0) return;
  const unique = [...new Set(ids)];
  const count =
    model === 'staffProfile'
      ? await tx.staffProfile.count({ where: { businessId, id: { in: unique } } })
      : model === 'service'
        ? await tx.service.count({ where: { businessId, id: { in: unique }, deletedAt: null } })
        : await tx.resource.count({ where: { businessId, id: { in: unique } } });
  if (count !== unique.length) throw notFound(model === 'staffProfile' ? 'Staff member' : model === 'service' ? 'Service' : 'Resource');
}

@Controller('manage/:businessId')
@UseGuards(AuthGuard)
@BusinessScoped('owner')
export class TeamController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  // ---------- Staff ----------
  @Get('staff')
  @Permission('member')
  async staff(@Param('businessId') businessId: string, @CurrentMembership() m: ResolvedMembership) {
    const rows = await this.prisma.staffProfile.findMany({
      where: { businessId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: {
        services: { select: { serviceId: true } },
        member: { select: { role: true, canManageAllAppointments: true, canViewCustomers: true, user: { select: { email: true, name: true } } } },
        invites: { where: { acceptedAt: null, expiresAt: { gt: new Date() } }, select: { expiresAt: true }, take: 1, orderBy: { createdAt: 'desc' } },
      },
    });
    return rows.map((s) => ({
      id: s.id, displayName: s.displayName, title: s.title, bio: s.bio, isActive: s.isActive, sortOrder: s.sortOrder, customHours: s.customHours,
      serviceIds: s.services.map((x) => x.serviceId),
      // Login e-mails and permission flags are for the owner; colleagues see names only.
      account: s.member && m.role === 'OWNER' ? { email: s.member.user.email, name: s.member.user.name, role: s.member.role, canManageAllAppointments: s.member.canManageAllAppointments, canViewCustomers: s.member.canViewCustomers } : null,
      pendingInviteExpiresAt: s.invites[0]?.expiresAt.toISOString() ?? null,
    }));
  }

  @Post('staff')
  async createStaff(@Param('businessId') businessId: string, @Body({ schema: staffSchema }) body: z.output<typeof staffSchema>) {
    const count = await this.prisma.staffProfile.count({ where: { businessId } });
    if (count >= 100) throw unprocessable('STAFF_LIMIT', 'A business can have up to 100 staff profiles.');
    return this.prisma.staffProfile.create({ data: { ...body, businessId } });
  }

  @Patch('staff/:staffId')
  async updateStaff(@Param('businessId') businessId: string, @Param('staffId', ParseUUIDPipe) staffId: string, @Body({ schema: updateStaffSchema }) body: z.output<typeof updateStaffSchema>, @CurrentUser() user: AuthUser) {
    const staff = await this.prisma.staffProfile.findFirst({ where: { id: staffId, businessId }, include: { member: true } });
    if (!staff) throw notFound('Staff member');
    const { canManageAllAppointments, canViewCustomers, ...profile } = body;
    await this.prisma.$transaction(async (tx) => {
      await tx.staffProfile.update({ where: { id: staffId }, data: profile });
      if (staff.member && staff.member.role === 'STAFF' && (canManageAllAppointments !== undefined || canViewCustomers !== undefined)) {
        await tx.businessMember.update({ where: { id: staff.member.id }, data: { canManageAllAppointments, canViewCustomers } });
        await this.audit.log({ actorId: user.id, businessId, action: 'staff.permissions_changed', entityType: 'BusinessMember', entityId: staff.member.id, metadata: { canManageAllAppointments, canViewCustomers } }, tx);
      }
    });
    return { ok: true };
  }

  /** Removes the staff member's login access (the profile and its history stay). */
  @Delete('staff/:staffId/access')
  @HttpCode(204)
  async revokeAccess(@Param('businessId') businessId: string, @Param('staffId', ParseUUIDPipe) staffId: string, @CurrentUser() user: AuthUser) {
    const staff = await this.prisma.staffProfile.findFirst({ where: { id: staffId, businessId }, include: { member: true } });
    if (!staff) throw notFound('Staff member');
    if (staff.member?.role === 'OWNER') throw conflict('OWNER_ACCESS', 'The owner’s access cannot be removed.');
    if (staff.member) {
      await this.prisma.businessMember.delete({ where: { id: staff.member.id } });
      await this.audit.log({ actorId: user.id, businessId, action: 'staff.access_removed', entityType: 'StaffProfile', entityId: staffId });
    }
    await this.prisma.staffInvite.deleteMany({ where: { staffId } });
  }

  @Put('staff/:staffId/services')
  async staffServices(@Param('businessId') businessId: string, @Param('staffId', ParseUUIDPipe) staffId: string, @Body({ schema: staffServicesSchema }) body: z.output<typeof staffServicesSchema>) {
    await this.prisma.$transaction(async (tx) => {
      await assertOwned(tx, 'staffProfile', businessId, [staffId]);
      await assertOwned(tx, 'service', businessId, body.serviceIds);
      await tx.staffService.deleteMany({ where: { staffId } });
      await tx.staffService.createMany({ data: [...new Set(body.serviceIds)].map((serviceId) => ({ staffId, serviceId })) });
    });
    return { ok: true };
  }

  /** One-time invite link. The owner shares it; whoever opens it while signed in becomes this staff member. */
  @Post('staff/:staffId/invite')
  async invite(@Param('businessId') businessId: string, @Param('staffId', ParseUUIDPipe) staffId: string, @CurrentUser() user: AuthUser) {
    const staff = await this.prisma.staffProfile.findFirst({ where: { id: staffId, businessId } });
    if (!staff) throw notFound('Staff member');
    if (staff.memberId) throw conflict('ALREADY_LINKED', 'This staff profile is already linked to an account.');
    const token = randomToken(24);
    await this.prisma.$transaction([
      this.prisma.staffInvite.deleteMany({ where: { staffId, acceptedAt: null } }),
      this.prisma.staffInvite.create({ data: { businessId, staffId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + INVITE_TTL_MS) } }),
    ]);
    await this.audit.log({ actorId: user.id, businessId, action: 'staff.invited', entityType: 'StaffProfile', entityId: staffId });
    // The token travels in the fragment and request bodies, never in a path or query that gets logged.
    return { url: `${config().APP_URL}/invite#token=${token}`, expiresAt: new Date(Date.now() + INVITE_TTL_MS).toISOString() };
  }

  // ---------- Services ----------
  @Get('services')
  @Permission('member')
  async services(@Param('businessId') businessId: string) {
    const rows = await this.prisma.service.findMany({
      where: { businessId, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { staff: { select: { staffId: true } }, resources: { select: { resourceId: true } }, _count: { select: { appointments: true } } },
    });
    return rows.map(({ staff, resources, _count, ...s }) => ({ ...s, staffIds: staff.map((x) => x.staffId), resourceIds: resources.map((x) => x.resourceId), appointmentCount: _count.appointments }));
  }

  @Post('services')
  async createService(@Param('businessId') businessId: string, @Body({ schema: serviceSchema }) body: z.output<typeof serviceSchema>) {
    const { staffIds = [], resourceIds = [], ...data } = body;
    return this.prisma.$transaction(async (tx) => {
      if ((await tx.service.count({ where: { businessId, deletedAt: null } })) >= 300) throw unprocessable('SERVICE_LIMIT', 'A business can have up to 300 services.');
      await assertOwned(tx, 'staffProfile', businessId, staffIds);
      await assertOwned(tx, 'resource', businessId, resourceIds);
      const s = await tx.service.create({ data: { ...data, businessId } });
      if (staffIds.length) await tx.staffService.createMany({ data: [...new Set(staffIds)].map((staffId) => ({ staffId, serviceId: s.id })) });
      if (resourceIds.length) await tx.serviceResource.createMany({ data: [...new Set(resourceIds)].map((resourceId) => ({ resourceId, serviceId: s.id })) });
      return s;
    });
  }

  @Patch('services/:serviceId')
  async updateService(@Param('businessId') businessId: string, @Param('serviceId', ParseUUIDPipe) serviceId: string, @Body({ schema: updateServiceSchema }) body: z.output<typeof updateServiceSchema>) {
    const { staffIds, resourceIds, ...data } = body;
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.service.findFirst({ where: { id: serviceId, businessId, deletedAt: null } });
      if (!existing) throw notFound('Service');
      // Existing appointments keep their own snapshot of name/duration/price.
      const s = await tx.service.update({ where: { id: serviceId }, data });
      if (staffIds) {
        await assertOwned(tx, 'staffProfile', businessId, staffIds);
        await tx.staffService.deleteMany({ where: { serviceId } });
        await tx.staffService.createMany({ data: [...new Set(staffIds)].map((staffId) => ({ staffId, serviceId })) });
      }
      if (resourceIds) {
        await assertOwned(tx, 'resource', businessId, resourceIds);
        await tx.serviceResource.deleteMany({ where: { serviceId } });
        await tx.serviceResource.createMany({ data: [...new Set(resourceIds)].map((resourceId) => ({ resourceId, serviceId })) });
      }
      return s;
    });
  }

  /** Hard delete only when no appointment refers to the service; otherwise it is retired (soft delete). */
  @Delete('services/:serviceId')
  async deleteService(@Param('businessId') businessId: string, @Param('serviceId', ParseUUIDPipe) serviceId: string) {
    const s = await this.prisma.service.findFirst({ where: { id: serviceId, businessId, deletedAt: null }, include: { _count: { select: { appointments: true } } } });
    if (!s) throw notFound('Service');
    if (s._count.appointments > 0) {
      await this.prisma.service.update({ where: { id: serviceId }, data: { deletedAt: new Date(), isActive: false } });
      return { result: 'retired', message: 'The service has bookings, so it was retired: hidden from booking, kept in history.' };
    }
    await this.prisma.service.delete({ where: { id: serviceId } });
    return { result: 'deleted' };
  }

  // ---------- Resources ----------
  @Get('resources')
  @Permission('member')
  async resources(@Param('businessId') businessId: string) {
    const rows = await this.prisma.resource.findMany({ where: { businessId }, orderBy: { name: 'asc' }, include: { services: { select: { serviceId: true } } } });
    return rows.map(({ services, ...r }) => ({ ...r, serviceIds: services.map((s) => s.serviceId) }));
  }

  @Post('resources')
  async createResource(@Param('businessId') businessId: string, @Body({ schema: resourceSchema }) body: z.output<typeof resourceSchema>) {
    if ((await this.prisma.resource.count({ where: { businessId } })) >= 50) throw unprocessable('RESOURCE_LIMIT', 'A business can have up to 50 resources.');
    return this.prisma.resource.create({ data: { ...body, businessId } });
  }

  @Patch('resources/:resourceId')
  async updateResource(@Param('businessId') businessId: string, @Param('resourceId', ParseUUIDPipe) resourceId: string, @Body({ schema: updateResourceSchema }) body: z.output<typeof updateResourceSchema>) {
    const r = await this.prisma.resource.updateMany({ where: { id: resourceId, businessId }, data: body });
    if (r.count === 0) throw notFound('Resource');
    return { ok: true };
  }

  @Delete('resources/:resourceId')
  async deleteResource(@Param('businessId') businessId: string, @Param('resourceId', ParseUUIDPipe) resourceId: string) {
    const r = await this.prisma.resource.findFirst({ where: { id: resourceId, businessId }, include: { _count: { select: { appointments: true } } } });
    if (!r) throw notFound('Resource');
    if (r._count.appointments > 0) {
      await this.prisma.$transaction([
        this.prisma.resource.update({ where: { id: resourceId }, data: { isActive: false } }),
        this.prisma.serviceResource.deleteMany({ where: { resourceId } }),
      ]);
      return { result: 'deactivated', message: 'The resource is used by bookings, so it was deactivated instead of deleted.' };
    }
    await this.prisma.resource.delete({ where: { id: resourceId } });
    return { result: 'deleted' };
  }
}

@Controller('invites')
@UseGuards(AuthGuard)
export class InviteController {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService, private readonly audit: AuditService) {}

  @Post('preview')
  @HttpCode(200)
  async preview(@Body({ schema: inviteTokenSchema }) { token }: z.output<typeof inviteTokenSchema>) {
    const inv = await this.prisma.staffInvite.findUnique({ where: { tokenHash: sha256(token) }, include: { business: { select: { name: true } }, staff: { select: { displayName: true } } } });
    if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw new AppError('INVITE_INVALID', 'This invite link is invalid or has expired. Ask the owner for a new one.', 404);
    return { businessName: inv.business.name, staffName: inv.staff.displayName, expiresAt: inv.expiresAt.toISOString() };
  }

  @Post('accept')
  @HttpCode(200)
  async accept(@Body({ schema: inviteTokenSchema }) { token }: z.output<typeof inviteTokenSchema>, @CurrentUser() user: AuthUser) {
    return this.prisma.$transaction(async (tx) => {
      const inv = await tx.staffInvite.findUnique({ where: { tokenHash: sha256(token) }, include: { staff: true } });
      if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw new AppError('INVITE_INVALID', 'This invite link is invalid or has expired. Ask the owner for a new one.', 404);
      if (inv.staff.memberId) throw conflict('ALREADY_LINKED', 'This staff profile is already linked to an account.');
      const existing = await tx.businessMember.findUnique({ where: { businessId_userId: { businessId: inv.businessId, userId: user.id } }, include: { staffProfile: true } });
      if (existing?.staffProfile) throw conflict('ALREADY_MEMBER', 'Your account already has a staff profile in this business.');
      const member = existing ?? (await tx.businessMember.create({ data: { businessId: inv.businessId, userId: user.id, role: 'STAFF' } }));
      await tx.staffProfile.update({ where: { id: inv.staffId }, data: { memberId: member.id } });
      await tx.staffInvite.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
      const owners = await tx.businessMember.findMany({ where: { businessId: inv.businessId, role: 'OWNER' }, select: { userId: true } });
      await this.notifications.createMany(owners.map((o) => ({ userId: o.userId, type: 'STAFF_JOINED' as const, title: 'Staff member joined', body: `${user.name} accepted the invite for ${inv.staff.displayName}.`, businessId: inv.businessId })), tx);
      await this.audit.log({ actorId: user.id, businessId: inv.businessId, action: 'staff.invite_accepted', entityType: 'StaffProfile', entityId: inv.staffId }, tx);
      return { businessId: inv.businessId };
    });
  }
}

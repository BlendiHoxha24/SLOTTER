import { type CanActivate, createParamDecorator, type ExecutionContext, Injectable, SetMetadata, UseGuards, applyDecorators } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AppError, forbidden, notFound } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './session.js';

export interface ResolvedMembership {
  businessId: string;
  memberId: string;
  role: 'OWNER' | 'STAFF';
  staffId: string | null;
  canManageAllAppointments: boolean;
  canViewCustomers: boolean;
  timezone: string;
  currency: string;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const user = ctx.switchToHttp().getRequest<Request>().user;
  if (!user) throw new AppError('UNAUTHENTICATED', 'Please sign in', 401);
  return user;
});

export const CurrentMembership = createParamDecorator((_: unknown, ctx: ExecutionContext): ResolvedMembership => {
  const m = ctx.switchToHttp().getRequest<Request>().membership;
  if (!m) throw forbidden();
  return m;
});

@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    if (!ctx.switchToHttp().getRequest<Request>().user) throw new AppError('UNAUTHENTICATED', 'Please sign in', 401);
    return true;
  }
}

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const user = ctx.switchToHttp().getRequest<Request>().user;
    if (!user) throw new AppError('UNAUTHENTICATED', 'Please sign in', 401);
    if (user.platformRole !== 'ADMIN') throw forbidden('Administrator access required');
    return true;
  }
}

export type BusinessPermission = 'owner' | 'member' | 'customers' | 'allAppointments';
const PERMISSION_KEY = 'slotter:businessPermission';

/**
 * Loads the caller's membership of the `:businessId` route parameter from the database.
 * The business ID from the URL is never trusted on its own.
 */
@Injectable()
export class BusinessAccessGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService, private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (!req.user) throw new AppError('UNAUTHENTICATED', 'Please sign in', 401);
    const businessId = req.params.businessId;
    if (typeof businessId !== 'string' || !/^[0-9a-f-]{36}$/i.test(businessId)) throw notFound('Business');

    const member = await this.prisma.businessMember.findUnique({
      where: { businessId_userId: { businessId, userId: req.user.id } },
      include: { staffProfile: { select: { id: true } }, business: { select: { timezone: true, currency: true } } },
    });
    // Same answer for "does not exist" and "not yours" so IDs cannot be probed.
    if (!member) throw notFound('Business');

    const membership: ResolvedMembership = {
      businessId,
      memberId: member.id,
      role: member.role,
      staffId: member.staffProfile?.id ?? null,
      canManageAllAppointments: member.role === 'OWNER' || member.canManageAllAppointments,
      canViewCustomers: member.role === 'OWNER' || member.canViewCustomers,
      timezone: member.business.timezone,
      currency: member.business.currency,
    };
    const needed = this.reflector.getAllAndOverride<BusinessPermission>(PERMISSION_KEY, [ctx.getHandler(), ctx.getClass()]) ?? 'owner';
    if (needed === 'owner' && membership.role !== 'OWNER') throw forbidden('Only the business owner can do this');
    if (needed === 'customers' && !membership.canViewCustomers) throw forbidden('You do not have access to customer records');
    if (needed === 'allAppointments' && !membership.canManageAllAppointments) throw forbidden('You can only manage your own appointments');
    req.membership = membership;
    return true;
  }
}

/** Controller-level: every route needs membership of `:businessId`; default permission is `owner`. */
export const BusinessScoped = (defaultPermission: BusinessPermission = 'owner') =>
  applyDecorators(SetMetadata(PERMISSION_KEY, defaultPermission), UseGuards(BusinessAccessGuard));

/** Route-level override of the permission required. */
export const Permission = (permission: BusinessPermission) => SetMetadata(PERMISSION_KEY, permission);

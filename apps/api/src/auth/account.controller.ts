import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { changePasswordSchema, deleteAccountSchema, updateProfileSchema } from '@slotter/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { randomToken } from '../common/crypto.js';
import { AppError } from '../common/errors.js';
import { AuditService } from '../common/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import { AuthGuard, CurrentUser } from './guards.js';
import { clearSessionCookie, type AuthUser } from './session.js';

@Controller('account')
@UseGuards(AuthGuard)
export class AccountController {
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService, private readonly audit: AuditService) {}

  @Patch()
  async update(@CurrentUser() user: AuthUser, @Body({ schema: updateProfileSchema }) body: z.output<typeof updateProfileSchema>) {
    await this.prisma.user.update({ where: { id: user.id }, data: body });
    return this.auth.me(user.id);
  }

  @Post('password')
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async password(@CurrentUser() user: AuthUser, @Body({ schema: changePasswordSchema }) body: z.output<typeof changePasswordSchema>) {
    await this.auth.changePassword(user.id, user.sessionId, body.currentPassword, body.newPassword);
  }

  /** Data portability: everything SLOTTER stores about the signed-in person, as JSON. */
  @Get('export')
  async export(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    const data = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        id: true, email: true, name: true, phone: true, locale: true, createdAt: true,
        memberships: { select: { role: true, createdAt: true, business: { select: { name: true, slug: true } } } },
        appointments: {
          select: { id: true, serviceName: true, staffName: true, startsAt: true, endsAt: true, status: true, priceCents: true, currency: true, customerNote: true, createdAt: true, business: { select: { name: true } } },
          orderBy: { startsAt: 'desc' },
        },
        notifications: { select: { type: true, title: true, body: true, createdAt: true, readAt: true }, orderBy: { createdAt: 'desc' } },
      },
    });
    res.setHeader('Content-Disposition', 'attachment; filename="slotter-account-export.json"');
    return { exportedAt: new Date().toISOString(), account: data };
  }

  /**
   * Deletes the account: personal data is anonymised, sessions removed, future bookings cancelled.
   * Appointment records stay for the businesses (their own records) but lose the person's details.
   */
  @Delete()
  @HttpCode(204)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async remove(@CurrentUser() user: AuthUser, @Body({ schema: deleteAccountSchema }) body: z.output<typeof deleteAccountSchema>, @Req() _req: Request, @Res({ passthrough: true }) res: Response) {
    if (!(await this.auth.verifyPassword(user.id, body.password))) {
      throw new AppError('INVALID_CREDENTIALS', 'Password is incorrect', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const published = await this.prisma.businessMember.count({ where: { userId: user.id, role: 'OWNER', business: { status: 'PUBLISHED' } } });
    if (published > 0) {
      throw new AppError('OWNS_PUBLISHED_BUSINESS', 'Unpublish the businesses you own before deleting your account.', HttpStatus.CONFLICT);
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.appointment.updateMany({
        where: { customerId: user.id, status: { in: ['PENDING', 'CONFIRMED'] }, startsAt: { gt: now } },
        data: { status: 'CANCELLED', cancelReason: 'Customer account deleted', version: { increment: 1 } },
      });
      await tx.appointment.updateMany({
        where: { customerId: user.id },
        data: { customerName: 'Deleted customer', customerEmail: '', customerPhone: '', customerNote: '' },
      });
      await tx.businessMember.deleteMany({ where: { userId: user.id } });
      await tx.notification.deleteMany({ where: { userId: user.id } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.businessCustomer.deleteMany({ where: { userId: user.id } });
      await tx.user.update({
        where: { id: user.id },
        data: { email: `deleted-${user.id}@deleted.invalid`, name: 'Deleted user', phone: null, passwordHash: randomToken(32), isActive: false, deletedAt: now },
      });
      await this.audit.log({ actorId: user.id, action: 'user.deleted', entityType: 'User', entityId: user.id }, tx);
    });
    clearSessionCookie(res);
  }
}

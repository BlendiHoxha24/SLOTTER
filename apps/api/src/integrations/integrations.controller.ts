import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Query, Res, UseGuards } from '@nestjs/common';
import { googleSettingsSchema } from '@slotter/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { AuthGuard, BusinessScoped, CurrentUser } from '../auth/guards.js';
import type { AuthUser } from '../auth/session.js';
import { AuditService } from '../common/audit.service.js';
import { notFound } from '../common/errors.js';
import { MailService } from '../notifications/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GoogleService } from './google.service.js';

const connectQuery = z.object({ gmail: z.enum(['0', '1']).default('0') });

@Controller('manage/:businessId/integrations')
@UseGuards(AuthGuard)
@BusinessScoped('owner')
export class IntegrationsController {
  constructor(private readonly prisma: PrismaService, private readonly google: GoogleService, private readonly mail: MailService, private readonly audit: AuditService) {}

  @Get()
  async status(@Param('businessId') businessId: string) {
    const [row, recent] = await Promise.all([
      this.prisma.googleIntegration.findUnique({ where: { businessId } }),
      this.prisma.notificationDelivery.findMany({ where: { appointment: { businessId } }, orderBy: { createdAt: 'desc' }, take: 15, select: { channel: true, status: true, event: true, detail: true, createdAt: true, appointmentId: true } }),
    ]);
    return {
      googleAvailable: this.google.configured,
      smtpAvailable: this.mail.enabled,
      google: row
        ? { googleEmail: row.googleEmail, status: row.status, calendarSyncEnabled: row.calendarSyncEnabled, gmailEnabled: row.gmailEnabled, gmailGranted: row.scopes.includes('gmail.send'), lastError: row.lastError, connectedAt: row.createdAt.toISOString() }
        : null,
      recentDeliveries: recent.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })),
    };
  }

  /** Returns the Google consent URL; the browser navigates there. */
  @Get('google/connect')
  connect(@Param('businessId') businessId: string, @CurrentUser() user: AuthUser, @Query({ schema: connectQuery }) q: z.output<typeof connectQuery>) {
    return { url: this.google.authUrl(businessId, user.id, q.gmail === '1') };
  }

  @Patch('google')
  async settings(@Param('businessId') businessId: string, @Body({ schema: googleSettingsSchema }) body: z.output<typeof googleSettingsSchema>) {
    const r = await this.prisma.googleIntegration.updateMany({ where: { businessId }, data: body });
    if (!r.count) throw notFound('Google connection');
    return { ok: true };
  }

  @Delete('google')
  @HttpCode(204)
  async disconnect(@Param('businessId') businessId: string, @CurrentUser() user: AuthUser) {
    await this.google.revoke(businessId);
    await this.audit.log({ actorId: user.id, businessId, action: 'integration.google_disconnected', entityType: 'GoogleIntegration', entityId: businessId });
  }
}

@Controller('integrations/google')
export class GoogleCallbackController {
  constructor(private readonly prisma: PrismaService, private readonly google: GoogleService, private readonly audit: AuditService) {}

  /** OAuth redirect target. Verifies the signed state and that the same signed-in owner started the flow. */
  @Get('callback')
  async callback(@Query('code') code: string | undefined, @Query('state') state: string | undefined, @Query('error') error: string | undefined, @CurrentUser() user: AuthUser, @Res() res: Response) {
    const back = (businessId: string | null, result: string) =>
      res.redirect(302, `${config().APP_URL}${businessId ? `/biz/${businessId}/integrations` : '/'}?google=${encodeURIComponent(result)}`);
    if (!this.google.configured || !state) return back(null, 'error');
    const data = this.google.parseState(state);
    if (!data) return back(null, 'expired');
    if (data.u !== user.id) return back(null, 'error');
    const member = await this.prisma.businessMember.findUnique({ where: { businessId_userId: { businessId: data.b, userId: user.id } } });
    if (!member || member.role !== 'OWNER') return back(null, 'error');
    if (error || !code) return back(data.b, 'denied');
    try {
      const tokens = await this.google.exchangeCode(code);
      if (!tokens.scopes.includes('calendar.events')) return back(data.b, 'missing_scope');
      await this.prisma.googleIntegration.upsert({
        where: { businessId: data.b },
        create: { businessId: data.b, connectedById: user.id, ...tokens, refreshTokenEnc: tokens.refreshTokenEnc, gmailEnabled: data.g === 1 && tokens.scopes.includes('gmail.send'), status: 'ACTIVE' },
        update: { connectedById: user.id, ...tokens, ...(tokens.refreshTokenEnc ? {} : { refreshTokenEnc: undefined }), gmailEnabled: data.g === 1 && tokens.scopes.includes('gmail.send'), status: 'ACTIVE', lastError: '' },
      });
      await this.audit.log({ actorId: user.id, businessId: data.b, action: 'integration.google_connected', entityType: 'GoogleIntegration', entityId: data.b, metadata: { scopes: tokens.scopes } });
      return back(data.b, 'connected');
    } catch {
      return back(data.b, 'error');
    }
  }
}

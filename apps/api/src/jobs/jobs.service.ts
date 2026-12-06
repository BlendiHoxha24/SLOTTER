import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DateTime } from 'luxon';
import { config } from '../config.js';
import { ExternalSyncService } from '../integrations/external-sync.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BookingService } from '../scheduling/booking.service.js';

/**
 * In-process periodic jobs. On Render Free the service sleeps when idle, so these run late after a
 * cold start; booking correctness does not depend on them (pending expiry is also enforced inside
 * every booking transaction and by the availability engine).
 */
@Injectable()
export class JobsService {
  private readonly logger = new Logger('Jobs');
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly booking: BookingService,
    private readonly notifications: NotificationsService,
    private readonly sync: ExternalSyncService,
  ) {}

  @Interval('slotter-sweep', 60_000)
  async tick() {
    if (!config().JOBS_ENABLED || this.running) return;
    this.running = true;
    try {
      await this.booking.expireAll();
      await this.sendReminders();
      await this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    } catch (e) {
      this.logger.warn(`Job tick failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.running = false;
    }
  }

  /** One reminder per booking, about 24 hours before (or as soon as possible when booked later). */
  async sendReminders(now = new Date()) {
    const due = await this.prisma.appointment.findMany({
      where: {
        status: 'CONFIRMED',
        reminderSentAt: null,
        startsAt: { gt: now, lte: new Date(now.getTime() + 24 * 3_600_000) },
        createdAt: { lt: new Date(now.getTime() - 30 * 60_000) },
        customerId: { not: null },
      },
      include: { business: { select: { name: true, timezone: true } } },
      take: 100,
    });
    for (const a of due) {
      const claimed = await this.prisma.appointment.updateMany({ where: { id: a.id, reminderSentAt: null }, data: { reminderSentAt: now } });
      if (!claimed.count) continue;
      const when = DateTime.fromJSDate(a.startsAt, { zone: a.business.timezone }).toFormat("ccc d LLL 'at' HH:mm");
      await this.notifications.createMany([{ userId: a.customerId!, type: 'REMINDER', title: 'Upcoming appointment', body: `${a.serviceName} with ${a.staffName} at ${a.business.name}, ${when}.`, businessId: a.businessId, appointmentId: a.id }]);
      this.sync.dispatch(a.id, 'reminder');
    }
    return due.length;
  }
}

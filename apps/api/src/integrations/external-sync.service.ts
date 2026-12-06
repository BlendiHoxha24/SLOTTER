import { Injectable, Logger } from '@nestjs/common';
import { formatMoney } from '@slotter/shared';
import { DateTime } from 'luxon';
import { config } from '../config.js';
import type { DeliveryChannel, DeliveryStatus } from '../generated/prisma/client.js';
import { MailService } from '../notifications/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { buildIcs } from '../scheduling/ics.js';
import { GoogleAuthRevoked, GoogleService } from './google.service.js';

export type SyncEvent = 'created' | 'confirmed' | 'rescheduled' | 'cancelled' | 'rejected' | 'reminder';

/**
 * Optional external side effects after a booking change commits: Google Calendar event sync and
 * customer e-mail (via the business's Gmail, else SMTP). Every attempt is recorded in
 * NotificationDelivery with its real outcome. Failures never affect the booking itself.
 */
@Injectable()
export class ExternalSyncService {
  private readonly logger = new Logger('ExternalSync');
  private readonly pending = new Set<Promise<void>>();

  constructor(private readonly prisma: PrismaService, private readonly google: GoogleService, private readonly mail: MailService) {}

  dispatch(appointmentId: string, event: SyncEvent) {
    const p = this.run(appointmentId, event)
      .catch((e: unknown) => this.logger.warn(`Sync failed for ${appointmentId}: ${e instanceof Error ? e.message : String(e)}`))
      .finally(() => this.pending.delete(p));
    this.pending.add(p);
  }

  /** Test/shutdown helper: wait for in-flight deliveries. */
  async drain() {
    await Promise.all(this.pending);
  }

  private async record(appointmentId: string, channel: DeliveryChannel, status: DeliveryStatus, event: string, detail = '') {
    await this.prisma.notificationDelivery.create({ data: { appointmentId, channel, status, event, detail: detail.slice(0, 500) } });
  }

  async run(appointmentId: string, event: SyncEvent) {
    const appt = await this.prisma.appointment.findUnique({ where: { id: appointmentId }, include: { business: { include: { google: true } } } });
    if (!appt) return;
    const b = appt.business;
    const integration = b.google && b.google.status !== 'REVOKED' && this.google.configured ? b.google : null;
    const location = [b.addressLine, b.city].filter(Boolean).join(', ');
    const local = DateTime.fromJSDate(appt.startsAt, { zone: b.timezone });

    // Google Calendar (business calendar)
    if (integration?.calendarSyncEnabled && event !== 'reminder') {
      try {
        const removed = event === 'cancelled' || event === 'rejected';
        if (removed) {
          if (appt.googleEventId) {
            await this.google.deleteEvent(b.id, appt.googleEventId);
            await this.prisma.appointment.update({ where: { id: appt.id }, data: { googleEventId: null } });
          }
        } else if (appt.status === 'CONFIRMED' || appt.status === 'PENDING') {
          const id = await this.google.upsertEvent(b.id, appt.id, {
            summary: `${appt.status === 'PENDING' ? '[Pending] ' : ''}${appt.serviceName} — ${appt.customerName}`,
            description: `Staff: ${appt.staffName}\nCustomer: ${appt.customerName} ${appt.customerPhone}\nBooked via SLOTTER`,
            location,
            start: appt.startsAt,
            end: appt.endsAt,
            timezone: b.timezone,
          });
          if (id !== appt.googleEventId) await this.prisma.appointment.update({ where: { id: appt.id }, data: { googleEventId: id } });
        }
        await this.record(appt.id, 'GOOGLE_CALENDAR', 'SENT', event);
      } catch (e) {
        const msg = e instanceof GoogleAuthRevoked ? 'Google access was revoked; reconnect in Integrations' : e instanceof Error ? e.message : String(e);
        await this.record(appt.id, 'GOOGLE_CALENDAR', 'FAILED', event, msg);
        await this.prisma.googleIntegration.updateMany({ where: { businessId: b.id, status: 'ACTIVE' }, data: { lastError: msg.slice(0, 300) } });
      }
    }

    // Customer e-mail
    if (!b.emailCustomers || !appt.customerEmail) return;
    const subjects: Record<SyncEvent, string> = {
      created: appt.status === 'PENDING' ? `Booking request received — ${b.name}` : `Booking confirmed — ${b.name}`,
      confirmed: `Booking confirmed — ${b.name}`,
      rescheduled: `Booking moved — ${b.name}`,
      cancelled: `Booking cancelled — ${b.name}`,
      rejected: `Booking declined — ${b.name}`,
      reminder: `Reminder: ${appt.serviceName} tomorrow — ${b.name}`,
    };
    const text = [
      `Hello ${appt.customerName},`,
      '',
      `${appt.serviceName} with ${appt.staffName}`,
      `${local.toFormat("cccc d LLLL yyyy 'at' HH:mm")} (${b.timezone})`,
      `${formatMoney(appt.priceCents, appt.currency)}${location ? ` · ${location}` : ''}`,
      `Status: ${appt.status.toLowerCase()}${appt.cancelReason && (event === 'cancelled' || event === 'rejected') ? ` — ${appt.cancelReason}` : ''}`,
      '',
      `Manage your booking: ${config().APP_URL}/me/appointments/${appt.id}`,
    ].join('\n');
    const cancelled = event === 'cancelled' || event === 'rejected';
    const ics = buildIcs({ uid: appt.id, start: appt.startsAt, end: appt.endsAt, summary: `${appt.serviceName} — ${b.name}`, description: `With ${appt.staffName}`, location, cancelled, sequence: appt.version });

    if (integration?.gmailEnabled && integration.scopes.includes('gmail.send')) {
      try {
        await this.google.sendGmail(b.id, appt.customerEmail, subjects[event], text);
        await this.record(appt.id, 'GMAIL', 'SENT', event);
        return;
      } catch (e) {
        await this.record(appt.id, 'GMAIL', 'FAILED', event, e instanceof Error ? e.message : String(e));
      }
    }
    const result = await this.mail.send({ to: appt.customerEmail, subject: subjects[event], text, ics: { filename: 'appointment.ics', content: ics } });
    await this.record(appt.id, 'EMAIL', result.status, event, 'detail' in result ? result.detail : '');
  }
}

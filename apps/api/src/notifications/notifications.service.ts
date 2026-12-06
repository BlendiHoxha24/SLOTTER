import { Injectable } from '@nestjs/common';
import type { NotificationDto } from '@slotter/shared';
import { notFound } from '../common/errors.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';

export type NotificationType =
  | 'BOOKING_CREATED'
  | 'BOOKING_PENDING'
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_REJECTED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_RESCHEDULED'
  | 'BOOKING_COMPLETED'
  | 'BOOKING_NO_SHOW'
  | 'BOOKING_EXPIRED'
  | 'REMINDER'
  | 'NEW_BOOKING'
  | 'STAFF_JOINED'
  | 'BUSINESS_STATUS';

export interface NewNotification {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  businessId?: string | null;
  appointmentId?: string | null;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async createMany(items: NewNotification[], tx: Tx = this.prisma) {
    const unique = new Map<string, NewNotification>();
    for (const n of items) unique.set(`${n.userId}:${n.type}:${n.appointmentId ?? ''}`, n);
    if (unique.size === 0) return;
    await tx.notification.createMany({
      data: [...unique.values()].map((n) => ({
        userId: n.userId,
        type: n.type,
        title: n.title.slice(0, 200),
        body: n.body.slice(0, 1000),
        businessId: n.businessId ?? null,
        appointmentId: n.appointmentId ?? null,
      })),
    });
  }

  async list(userId: string, limit = 50): Promise<{ items: NotificationDto[]; unread: number }> {
    const [rows, unread] = await Promise.all([
      this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: limit }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return {
      unread,
      items: rows.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        appointmentId: n.appointmentId,
        businessId: n.businessId,
        readAt: n.readAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  async markRead(userId: string, id: string) {
    const r = await this.prisma.notification.updateMany({ where: { id, userId }, data: { readAt: new Date() } });
    if (r.count === 0) throw notFound('Notification');
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  }

  /** Users who should hear about activity in a business: owners, plus the staff member concerned. */
  async businessRecipients(businessId: string, staffId: string | null, tx: Tx = this.prisma): Promise<string[]> {
    const members = await tx.businessMember.findMany({
      where: { businessId, OR: [{ role: 'OWNER' }, ...(staffId ? [{ staffProfile: { id: staffId } }] : [])] },
      select: { userId: true },
    });
    return [...new Set(members.map((m) => m.userId))];
  }
}

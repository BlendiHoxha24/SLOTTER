import { HttpStatus, Injectable } from '@nestjs/common';
import type { CurrentUser, RegisterInput } from '@slotter/shared';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { randomToken, sha256 } from '../common/crypto.js';
import { AppError, isUniqueViolation } from '../common/errors.js';
import { AuditService } from '../common/audit.service.js';
import { MailService } from '../notifications/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SessionService } from './session.js';

const BCRYPT_ROUNDS = 12;
// Constant hash used to keep login timing similar when the e-mail does not exist.
const DUMMY_HASH = bcrypt.hashSync('slotter-timing-equaliser', 10);
const RESET_TTL_MS = 30 * 60_000;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
  ) {}

  hash(password: string) {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  async register(input: Required<RegisterInput>, userAgent?: string) {
    const email = input.email.toLowerCase();
    try {
      const user = await this.prisma.user.create({
        data: { email, name: input.name, phone: input.phone || null, passwordHash: await this.hash(input.password) },
      });
      return { user, session: await this.sessions.create(user.id, userAgent) };
    } catch (e) {
      if (isUniqueViolation(e)) throw new AppError('EMAIL_TAKEN', 'An account with this e-mail already exists. Try signing in.', HttpStatus.CONFLICT);
      throw e;
    }
  }

  async login(email: string, password: string, userAgent?: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok || user.deletedAt) throw new AppError('INVALID_CREDENTIALS', 'E-mail or password is incorrect', HttpStatus.UNAUTHORIZED);
    if (!user.isActive) throw new AppError('ACCOUNT_DISABLED', 'This account has been disabled. Contact support.', HttpStatus.FORBIDDEN);
    return { user, session: await this.sessions.create(user.id, userAgent) };
  }

  /** Creates a reset token. Returns the link (for admin-issued links); e-mails it when SMTP is configured. */
  async createResetLink(userId: string): Promise<string> {
    const token = randomToken(32);
    await this.prisma.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
    await this.prisma.passwordResetToken.create({ data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) } });
    return `${config().APP_URL}/reset-password?token=${token}`;
  }

  /** Always resolves the same way whether or not the e-mail exists. */
  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user || !user.isActive || user.deletedAt) return;
    const link = await this.createResetLink(user.id);
    // Not awaited, so response time does not reveal whether the account exists.
    void this.mail.send({
      to: user.email,
      subject: 'Reset your SLOTTER password',
      text: `Hello ${user.name},\n\nUse this link within 30 minutes to choose a new password:\n${link}\n\nIf you did not ask for this, ignore this e-mail; your password stays the same.`,
    });
  }

  async resetPassword(token: string, password: string) {
    const row = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!row || row.usedAt || row.expiresAt < new Date()) {
      throw new AppError('RESET_TOKEN_INVALID', 'This reset link is invalid or has expired. Ask for a new one.', HttpStatus.BAD_REQUEST);
    }
    const passwordHash = await this.hash(password);
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
      this.prisma.user.update({ where: { id: row.userId }, data: { passwordHash } }),
      this.prisma.session.deleteMany({ where: { userId: row.userId } }),
    ]);
    await this.audit.log({ actorId: row.userId, action: 'user.password_reset', entityType: 'User', entityId: row.userId });
  }

  async changePassword(userId: string, sessionId: string, current: string, next: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await bcrypt.compare(current, user.passwordHash))) {
      throw new AppError('INVALID_CREDENTIALS', 'Current password is incorrect', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await this.hash(next) } });
    await this.sessions.revokeAllForUser(userId, sessionId);
  }

  async verifyPassword(userId: string, password: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return bcrypt.compare(password, user.passwordHash);
  }

  async me(userId: string): Promise<CurrentUser> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        memberships: { include: { business: { select: { name: true, slug: true } }, staffProfile: { select: { id: true } } }, orderBy: { createdAt: 'asc' } },
      },
    });
    const unreadNotifications = await this.prisma.notification.count({ where: { userId, readAt: null } });
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      platformRole: user.platformRole,
      locale: user.locale,
      unreadNotifications,
      memberships: user.memberships.map((m) => ({
        businessId: m.businessId,
        businessName: m.business.name,
        businessSlug: m.business.slug,
        role: m.role,
        staffId: m.staffProfile?.id ?? null,
        canManageAllAppointments: m.role === 'OWNER' || m.canManageAllAppointments,
        canViewCustomers: m.role === 'OWNER' || m.canViewCustomers,
      })),
    };
  }
}

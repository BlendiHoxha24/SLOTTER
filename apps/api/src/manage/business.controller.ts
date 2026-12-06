import { Body, Controller, Get, HttpCode, Param, Patch, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, bookingPolicySchema, createBusinessSchema, slugify, updateBusinessSchema } from '@slotter/shared';
import { createHash, randomBytes } from 'node:crypto';
import type { z } from 'zod';
import { AuthGuard, BusinessScoped, CurrentMembership, CurrentUser, Permission, type ResolvedMembership } from '../auth/guards.js';
import type { AuthUser } from '../auth/session.js';
import { AuditService } from '../common/audit.service.js';
import { AppError, isUniqueViolation, notFound, unprocessable } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DEFAULT_HOURS = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startMin: 9 * 60, endMin: 17 * 60 }));

/** Detects the real image type from the first bytes; the declared MIME type is not trusted. */
export function sniffImage(buf: Buffer): (typeof ALLOWED_IMAGE_TYPES)[number] | null {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

@Controller()
@UseGuards(AuthGuard)
export class BusinessCreateController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @Post('businesses')
  async create(@CurrentUser() user: AuthUser, @Body({ schema: createBusinessSchema }) body: z.output<typeof createBusinessSchema>) {
    const owned = await this.prisma.businessMember.count({ where: { userId: user.id, role: 'OWNER' } });
    if (owned >= 5) throw unprocessable('BUSINESS_LIMIT', 'An account can own up to 5 businesses.');
    if (body.categoryId && !(await this.prisma.category.findFirst({ where: { id: body.categoryId, isActive: true } }))) throw notFound('Category');

    const base = slugify(body.name) || 'business';
    for (let attempt = 0; attempt < 5; attempt++) {
      const slug = attempt === 0 ? base : `${base}-${randomBytes(2).toString('hex')}`;
      try {
        const business = await this.prisma.$transaction(async (tx) => {
          const { ownerIsStaff, ownerStaffName, ...profile } = body;
          const b = await tx.business.create({ data: { ...profile, slug, workingHours: { create: DEFAULT_HOURS } } });
          const member = await tx.businessMember.create({ data: { businessId: b.id, userId: user.id, role: 'OWNER', canManageAllAppointments: true, canViewCustomers: true } });
          if (ownerIsStaff) {
            await tx.staffProfile.create({ data: { businessId: b.id, memberId: member.id, displayName: ownerStaffName || user.name } });
          }
          await this.audit.log({ actorId: user.id, businessId: b.id, action: 'business.created', entityType: 'Business', entityId: b.id }, tx);
          return b;
        });
        return { id: business.id, slug: business.slug };
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
      }
    }
    throw new AppError('SLUG_TAKEN', 'Could not create a unique address for this business. Try a different name.', 409);
  }

  @Get('me/businesses')
  async mine(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.businessMember.findMany({
      where: { userId: user.id },
      include: { business: { select: { id: true, name: true, slug: true, status: true, isActive: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((m) => ({ ...m.business, role: m.role }));
  }
}

@Controller('manage/:businessId')
@UseGuards(AuthGuard)
@BusinessScoped('owner')
export class BusinessManageController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @Get()
  @Permission('member')
  async get(@Param('businessId') businessId: string, @CurrentMembership() m: ResolvedMembership) {
    const b = await this.prisma.business.findUniqueOrThrow({ where: { id: businessId }, include: { category: { select: { id: true, name: true, slug: true } } } });
    const [services, staff, staffWithServices, hours] = await Promise.all([
      this.prisma.service.count({ where: { businessId, deletedAt: null, isActive: true } }),
      this.prisma.staffProfile.count({ where: { businessId, isActive: true } }),
      this.prisma.staffProfile.count({ where: { businessId, isActive: true, services: { some: { service: { isActive: true, deletedAt: null } } } } }),
      this.prisma.workingHours.count({ where: { businessId, staffId: null } }),
    ]);
    const checklist = {
      profile: b.name.length > 1 && Boolean(b.categoryId),
      staff: staff > 0,
      services: services > 0,
      assignments: staffWithServices > 0,
      hours: hours > 0,
      published: b.status === 'PUBLISHED',
    };
    const { logoId, coverId, ...rest } = b;
    return {
      ...rest,
      logoUrl: logoId ? `/api/v1/media/${logoId}` : null,
      coverUrl: coverId ? `/api/v1/media/${coverId}` : null,
      checklist,
      membership: m,
    };
  }

  @Patch()
  async update(@Param('businessId') businessId: string, @Body({ schema: updateBusinessSchema }) body: z.output<typeof updateBusinessSchema>) {
    if (body.categoryId && !(await this.prisma.category.findFirst({ where: { id: body.categoryId, isActive: true } }))) throw notFound('Category');
    await this.prisma.business.update({ where: { id: businessId }, data: body });
    return { ok: true };
  }

  @Patch('policy')
  async policy(@Param('businessId') businessId: string, @Body({ schema: bookingPolicySchema }) body: z.output<typeof bookingPolicySchema>) {
    await this.prisma.business.update({ where: { id: businessId }, data: body });
    return { ok: true };
  }

  @Post('publish')
  @HttpCode(200)
  async publish(@Param('businessId') businessId: string, @CurrentUser() user: AuthUser) {
    const b = await this.prisma.business.findUniqueOrThrow({ where: { id: businessId } });
    if (!b.isActive) throw new AppError('BUSINESS_DEACTIVATED', 'This business was deactivated by the platform administrators.', 403);
    const missing: { path: string; message: string }[] = [];
    if (!b.categoryId) missing.push({ path: 'category', message: 'Choose a category' });
    const bookable = await this.prisma.service.count({ where: { businessId, isActive: true, deletedAt: null, staff: { some: { staff: { isActive: true } } } } });
    if (!bookable) missing.push({ path: 'services', message: 'Add a service and assign it to at least one active staff member' });
    if (!(await this.prisma.workingHours.count({ where: { businessId, staffId: null } }))) missing.push({ path: 'hours', message: 'Set opening hours' });
    if (missing.length) throw new AppError('NOT_READY', 'Finish these steps before publishing', 422, missing);
    await this.prisma.business.update({ where: { id: businessId }, data: { status: 'PUBLISHED', publishedAt: b.publishedAt ?? new Date() } });
    await this.audit.log({ actorId: user.id, businessId, action: 'business.published', entityType: 'Business', entityId: businessId });
    return { status: 'PUBLISHED' };
  }

  @Post('unpublish')
  @HttpCode(200)
  async unpublish(@Param('businessId') businessId: string, @CurrentUser() user: AuthUser) {
    await this.prisma.business.update({ where: { id: businessId }, data: { status: 'DRAFT' } });
    await this.audit.log({ actorId: user.id, businessId, action: 'business.unpublished', entityType: 'Business', entityId: businessId });
    return { status: 'DRAFT' };
  }

  @Post('media/:kind')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }))
  async upload(@Param('businessId') businessId: string, @Param('kind') kindParam: string, @UploadedFile() file: { buffer: Buffer; size: number } | undefined) {
    const kind = kindParam === 'logo' ? 'LOGO' : kindParam === 'cover' ? 'COVER' : null;
    if (!kind) throw notFound('Upload type');
    if (!file) throw unprocessable('FILE_REQUIRED', 'Choose an image to upload');
    const mime = sniffImage(file.buffer);
    if (!mime) throw unprocessable('UNSUPPORTED_IMAGE', 'Use a PNG, JPEG or WebP image');
    const id = await this.prisma.$transaction(async (tx) => {
      const asset = await tx.mediaAsset.create({
        data: { businessId, kind, mime, bytes: new Uint8Array(file.buffer), size: file.size, sha256: createHash('sha256').update(file.buffer).digest('hex') },
      });
      const current = await tx.business.findUniqueOrThrow({ where: { id: businessId }, select: { logoId: true, coverId: true } });
      const old = kind === 'LOGO' ? current.logoId : current.coverId;
      await tx.business.update({ where: { id: businessId }, data: kind === 'LOGO' ? { logoId: asset.id } : { coverId: asset.id } });
      if (old) await tx.mediaAsset.delete({ where: { id: old } });
      return asset.id;
    });
    return { url: `/api/v1/media/${id}` };
  }
}

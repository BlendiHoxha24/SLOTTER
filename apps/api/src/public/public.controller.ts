import { Controller, Get, Param, ParseUUIDPipe, Query, Req, Res } from '@nestjs/common';
import { availabilityQuerySchema, discoverQuerySchema, type AvailabilityDto, type BusinessCardDto, type Paged, type PublicBusinessDto } from '@slotter/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { notFound } from '../common/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AvailabilityService } from '../scheduling/availability.service.js';

const PAGE_SIZE = 12;
const mediaUrl = (id: string | null) => (id ? `/api/v1/media/${id}` : null);

const cardSelect = {
  id: true, slug: true, name: true, description: true, city: true, currency: true, logoId: true, coverId: true,
  category: { select: { id: true, slug: true, name: true } },
  services: { where: { isActive: true, deletedAt: null, staff: { some: { staff: { isActive: true } } } }, select: { priceCents: true } },
} satisfies Prisma.BusinessSelect;

type CardRow = Prisma.BusinessGetPayload<{ select: typeof cardSelect }>;

function toCard(b: CardRow): BusinessCardDto {
  const prices = b.services.map((s) => s.priceCents);
  return {
    id: b.id, slug: b.slug, name: b.name, description: b.description.slice(0, 240), city: b.city,
    category: b.category, logoUrl: mediaUrl(b.logoId), coverUrl: mediaUrl(b.coverId),
    serviceCount: prices.length, priceFromCents: prices.length ? Math.min(...prices) : null, currency: b.currency,
  };
}

const PUBLIC: Prisma.BusinessWhereInput = { status: 'PUBLISHED', isActive: true };

@Controller()
export class PublicController {
  constructor(private readonly prisma: PrismaService, private readonly availability: AvailabilityService) {}

  @Get('categories')
  categories() {
    return this.prisma.category.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, slug: true, name: true } });
  }

  @Get('businesses')
  async discover(@Query({ schema: discoverQuerySchema }) q: z.output<typeof discoverQuerySchema>): Promise<Paged<BusinessCardDto>> {
    const where: Prisma.BusinessWhereInput = {
      ...PUBLIC,
      ...(q.category ? { category: { slug: q.category } } : {}),
      ...(q.city ? { city: { contains: q.city, mode: 'insensitive' } } : {}),
      ...(q.q
        ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { description: { contains: q.q, mode: 'insensitive' } }, { services: { some: { name: { contains: q.q, mode: 'insensitive' }, isActive: true, deletedAt: null } } }] }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.business.count({ where }),
      this.prisma.business.findMany({ where, select: cardSelect, orderBy: [{ publishedAt: 'desc' }, { name: 'asc' }], skip: (q.page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    ]);
    return { items: rows.map(toCard), total, page: q.page, pageSize: PAGE_SIZE };
  }

  /** Recently published businesses — real data only, no ranking claims. */
  @Get('businesses/featured')
  async featured(): Promise<BusinessCardDto[]> {
    const rows = await this.prisma.business.findMany({ where: { ...PUBLIC, services: { some: { isActive: true, deletedAt: null } } }, select: cardSelect, orderBy: { publishedAt: 'desc' }, take: 6 });
    return rows.map(toCard);
  }

  @Get('businesses/:slug')
  async business(@Param('slug') slug: string): Promise<PublicBusinessDto> {
    const b = await this.prisma.business.findFirst({
      where: { ...PUBLIC, slug },
      select: {
        ...cardSelect,
        addressLine: true, country: true, phone: true, email: true, website: true, timezone: true, allowAnyStaff: true,
        confirmationMode: true, cancellationNoticeMinutes: true, cancellationPolicyText: true, minAdvanceMinutes: true, maxAdvanceDays: true,
        workingHours: { where: { staffId: null }, select: { weekday: true, startMin: true, endMin: true }, orderBy: [{ weekday: 'asc' }, { startMin: 'asc' }] },
      },
    });
    if (!b) throw notFound('Business');
    const [services, staff] = await Promise.all([
      this.prisma.service.findMany({
        where: { businessId: b.id, isActive: true, deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, description: true, durationMin: true, priceCents: true, staff: { where: { staff: { isActive: true } }, select: { staffId: true } } },
      }),
      this.prisma.staffProfile.findMany({ where: { businessId: b.id, isActive: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, displayName: true, title: true, bio: true } }),
    ]);
    return {
      ...toCard(b),
      description: b.description,
      addressLine: b.addressLine, country: b.country, phone: b.phone, email: b.email, website: b.website, timezone: b.timezone,
      allowAnyStaff: b.allowAnyStaff, confirmationMode: b.confirmationMode, cancellationNoticeMinutes: b.cancellationNoticeMinutes,
      cancellationPolicyText: b.cancellationPolicyText, minAdvanceMinutes: b.minAdvanceMinutes, maxAdvanceDays: b.maxAdvanceDays,
      openingHours: b.workingHours,
      services: services.filter((s) => s.staff.length > 0).map((s) => ({ id: s.id, name: s.name, description: s.description, durationMin: s.durationMin, priceCents: s.priceCents, staffIds: s.staff.map((x) => x.staffId) })),
      staff,
    };
  }

  @Get('businesses/:slug/availability')
  async slots(@Param('slug') slug: string, @Query({ schema: availabilityQuerySchema }) q: z.output<typeof availabilityQuerySchema>): Promise<AvailabilityDto> {
    const business = await this.prisma.business.findFirst({ where: { ...PUBLIC, slug } });
    if (!business) throw notFound('Business');
    const service = await this.prisma.service.findFirst({ where: { id: q.serviceId, businessId: business.id, isActive: true, deletedAt: null } });
    if (!service) throw notFound('Service');
    const slots = await this.availability.slotsForDate(business, service, q.staffId, q.date);
    return {
      date: q.date,
      timezone: business.timezone,
      slots: slots.map((s) => ({ startsAt: s.start.toISOString(), endsAt: s.end.toISOString(), staffIds: s.staffIds })),
    };
  }

  /** Logo/cover images. Only images of published, active businesses are public. */
  @Get('media/:id')
  async media(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request, @Res() res: Response) {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id }, include: { business: { select: { id: true, status: true, isActive: true } } } });
    if (!asset) throw notFound('Image');
    const isPublic = asset.business.status === 'PUBLISHED' && asset.business.isActive;
    if (!isPublic) {
      // Drafts and deactivated businesses: only their own members (dashboard preview) and admins.
      const user = req.user;
      const allowed = user && (user.platformRole === 'ADMIN' || (await this.prisma.businessMember.findUnique({ where: { businessId_userId: { businessId: asset.business.id, userId: user.id } } })));
      if (!allowed) throw notFound('Image');
    }
    res.setHeader('Content-Type', asset.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', isPublic ? 'public, max-age=86400, immutable' : 'private, no-store');
    res.setHeader('ETag', `"${asset.sha256}"`);
    res.end(Buffer.from(asset.bytes));
  }
}

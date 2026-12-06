// Response shapes returned by the API (dates are ISO strings in JSON).
import type { AppointmentStatus, MemberRole, PlatformRole } from './domain.js';

export interface ApiErrorBody {
  error: { code: string; message: string; details?: { path: string; message: string }[] };
}

export interface Membership {
  businessId: string;
  businessName: string;
  businessSlug: string;
  role: MemberRole;
  staffId: string | null;
  canManageAllAppointments: boolean;
  canViewCustomers: boolean;
}

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  platformRole: PlatformRole;
  locale: string;
  memberships: Membership[];
  unreadNotifications: number;
}

export interface CategoryDto {
  id: string;
  slug: string;
  name: string;
}

export interface BusinessCardDto {
  id: string;
  slug: string;
  name: string;
  description: string;
  city: string;
  category: CategoryDto | null;
  logoUrl: string | null;
  coverUrl: string | null;
  serviceCount: number;
  priceFromCents: number | null;
  currency: string;
}

export interface PublicServiceDto {
  id: string;
  name: string;
  description: string;
  durationMin: number;
  priceCents: number;
  staffIds: string[];
}

export interface PublicStaffDto {
  id: string;
  displayName: string;
  title: string;
  bio: string;
}

export interface PublicBusinessDto extends BusinessCardDto {
  addressLine: string;
  country: string;
  phone: string;
  email: string;
  website: string;
  timezone: string;
  allowAnyStaff: boolean;
  confirmationMode: 'AUTO' | 'MANUAL';
  cancellationNoticeMinutes: number;
  cancellationPolicyText: string;
  minAdvanceMinutes: number;
  maxAdvanceDays: number;
  services: PublicServiceDto[];
  staff: PublicStaffDto[];
  openingHours: { weekday: number; startMin: number; endMin: number }[];
}

export interface SlotDto {
  startsAt: string;
  endsAt: string;
  /** Staff members free at this time (only those the customer may choose). */
  staffIds: string[];
}

export interface AvailabilityDto {
  date: string;
  timezone: string;
  slots: SlotDto[];
}

export interface AppointmentDto {
  id: string;
  businessId: string;
  businessName: string;
  businessSlug: string;
  businessTimezone: string;
  serviceId: string | null;
  serviceName: string;
  durationMin: number;
  priceCents: number;
  currency: string;
  staffId: string;
  staffName: string;
  resourceId: string | null;
  resourceName: string | null;
  customerId: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  startsAt: string;
  endsAt: string;
  occupiedStart: string;
  occupiedEnd: string;
  status: AppointmentStatus;
  expiresAt: string | null;
  customerNote: string;
  internalNote?: string;
  cancelReason: string;
  version: number;
  createdAt: string;
  canCancel?: boolean;
  canReschedule?: boolean;
}

export interface AppointmentEventDto {
  id: string;
  type: string;
  fromStatus: AppointmentStatus | null;
  toStatus: AppointmentStatus | null;
  fromStartsAt: string | null;
  toStartsAt: string | null;
  note: string;
  actorName: string | null;
  createdAt: string;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  appointmentId: string | null;
  businessId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

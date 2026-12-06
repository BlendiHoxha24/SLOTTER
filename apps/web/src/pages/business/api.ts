import type { AppointmentDto, AppointmentEventDto, AppointmentStatus, CategoryDto, Paged } from '@slotter/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { useToast } from '../../components/ui/Toast'
import { errorMessage, get, qs } from '../../lib/api'
import { meKey } from '../../lib/auth'

// ---------- Response shapes of the /manage/:businessId endpoints ----------

export interface BusinessChecklist {
  profile: boolean
  staff: boolean
  services: boolean
  assignments: boolean
  hours: boolean
  published: boolean
}

export interface BusinessDetail {
  id: string
  slug: string
  name: string
  description: string
  categoryId: string | null
  category: CategoryDto | null
  addressLine: string
  city: string
  country: string
  phone: string
  email: string
  website: string
  timezone: string
  currency: string
  status: 'DRAFT' | 'PUBLISHED'
  isActive: boolean
  deactivatedReason: string | null
  publishedAt: string | null
  confirmationMode: 'AUTO' | 'MANUAL'
  pendingExpiryMinutes: number
  minAdvanceMinutes: number
  maxAdvanceDays: number
  cancellationNoticeMinutes: number
  slotIntervalMinutes: number
  allowAnyStaff: boolean
  cancellationPolicyText: string
  notifyOwnerOnBooking: boolean
  emailCustomers: boolean
  logoUrl: string | null
  coverUrl: string | null
  checklist: BusinessChecklist
}

export interface Stats {
  currency: string
  days: number
  today: number
  upcoming: number
  pending: number
  period: { completed: number; cancelled: number; rejected: number; noShow: number; confirmedPast: number }
  revenueCents: number
  upcomingBookedCents: number
  trend: { day: string; count: number; revenueCents: number }[]
  topServices: { name: string; count: number; revenueCents: number }[]
  staff: { id: string; name: string; booked: number; completed: number; noShow: number; revenueCents: number }[]
  customers: { total: number; new: number }
}

type StatsResponse = Omit<Stats, 'topServices' | 'staff' | 'customers' | 'trend'> &
  Partial<Pick<Stats, 'topServices' | 'staff' | 'customers'>> & { trend: { day: string; count: number; revenueCents?: number }[] }

export interface StaffAccount {
  email: string
  name: string
  role: 'OWNER' | 'STAFF'
  canManageAllAppointments: boolean
  canViewCustomers: boolean
}

export interface StaffRow {
  id: string
  displayName: string
  title: string
  bio: string
  isActive: boolean
  sortOrder: number
  customHours: boolean
  serviceIds: string[]
  account: StaffAccount | null
  pendingInviteExpiresAt: string | null
}

export interface ServiceRow {
  id: string
  name: string
  description: string
  durationMin: number
  priceCents: number
  prepMin: number
  bufferMin: number
  isActive: boolean
  sortOrder: number
  staffIds: string[]
  resourceIds: string[]
  appointmentCount: number
}

export interface ResourceRow {
  id: string
  name: string
  kind: string
  isActive: boolean
  serviceIds: string[]
}

export interface WeeklyInterval {
  weekday: number
  startMin: number
  endMin: number
}
export interface WeeklyBreak extends WeeklyInterval {
  label: string
}
export interface ScheduleBlock {
  hours: WeeklyInterval[]
  breaks: WeeklyBreak[]
}
export interface ScheduleData {
  business: ScheduleBlock
  staff: (ScheduleBlock & { id: string; displayName: string; customHours: boolean; isActive: boolean })[]
}

export interface SpecialHoursRow {
  id: string
  staffId: string | null
  date: string
  isClosed: boolean
  startMin: number | null
  endMin: number | null
  note: string
}

export type BlockKind = 'BLOCK' | 'TIME_OFF' | 'HOLIDAY'
export interface BlockedTimeRow {
  id: string
  staffId: string | null
  resourceId: string | null
  startsAt: string
  endsAt: string
  kind: BlockKind
  reason: string
}

export interface CalendarData {
  timezone: string
  from: string
  to: string
  staff: { id: string; displayName: string; isActive: boolean }[]
  appointments: AppointmentDto[]
  windows: { staffId: string; start: string; end: string }[]
}

export type DeliveryStatus = 'SENT' | 'FAILED' | 'SKIPPED'
export type DeliveryChannel = 'EMAIL' | 'GOOGLE_CALENDAR' | 'GMAIL'
export interface Delivery {
  channel: DeliveryChannel
  status: DeliveryStatus
  event: string
  detail: string
  createdAt: string
  appointmentId?: string | null
}

export interface AppointmentDetail extends AppointmentDto {
  events: AppointmentEventDto[]
  deliveries: Delivery[]
}

export interface SlotsData {
  timezone: string
  slots: { startsAt: string; endsAt: string; staffIds: string[] }[]
}

export interface CustomerRow {
  userId: string
  name: string
  email: string
  phone: string
  bookingsCount: number
  firstBookedAt: string
  lastBookedAt: string
}
export interface CustomerDetailData extends CustomerRow {
  privateNote: string
  history: AppointmentDto[]
}

export interface IntegrationsData {
  googleAvailable: boolean
  smtpAvailable: boolean
  google: {
    googleEmail: string
    status: 'ACTIVE' | 'REVOKED' | 'ERROR'
    calendarSyncEnabled: boolean
    gmailEnabled: boolean
    gmailGranted: boolean
    lastError: string
    connectedAt: string
  } | null
  recentDeliveries: Delivery[]
}

// ---------- Query keys and hooks ----------

/** Every business query key starts with ['biz', businessId], so a mutation can refresh them all. */
export const bizKey = (id: string, ...rest: unknown[]): QueryKey => ['biz', id, ...rest]

export function useBizId(): string {
  const { businessId } = useParams()
  return businessId ?? ''
}

const base = (id: string) => `/manage/${id}`

export function useBusiness() {
  const id = useBizId()
  return useQuery({ queryKey: bizKey(id, 'detail'), queryFn: ({ signal }) => get<BusinessDetail>(base(id), signal), enabled: Boolean(id) })
}

export function useStats(days: number, enabled = true) {
  const id = useBizId()
  return useQuery({
    queryKey: bizKey(id, 'stats', days),
    queryFn: ({ signal }) => get<StatsResponse>(`${base(id)}/stats?days=${days}`, signal),
    // Fills the breakdowns an older API does not send yet (the web can deploy before the API).
    select: (s): Stats => ({ ...s, topServices: s.topServices ?? [], staff: s.staff ?? [], customers: s.customers ?? { total: 0, new: 0 }, trend: s.trend.map((p) => ({ ...p, revenueCents: p.revenueCents ?? 0 })) }),
    enabled,
    placeholderData: keepPreviousData,
  })
}

export function useStaff() {
  const id = useBizId()
  return useQuery({ queryKey: bizKey(id, 'staff'), queryFn: ({ signal }) => get<StaffRow[]>(`${base(id)}/staff`, signal) })
}

export function useServices() {
  const id = useBizId()
  return useQuery({ queryKey: bizKey(id, 'services'), queryFn: ({ signal }) => get<ServiceRow[]>(`${base(id)}/services`, signal) })
}

export function useResources() {
  const id = useBizId()
  return useQuery({ queryKey: bizKey(id, 'resources'), queryFn: ({ signal }) => get<ResourceRow[]>(`${base(id)}/resources`, signal) })
}

export function useSchedule() {
  const id = useBizId()
  return useQuery({ queryKey: bizKey(id, 'schedule'), queryFn: ({ signal }) => get<ScheduleData>(`${base(id)}/schedule`, signal) })
}

export function useSpecialHours() {
  const id = useBizId()
  return useQuery({ queryKey: bizKey(id, 'special-hours'), queryFn: ({ signal }) => get<SpecialHoursRow[]>(`${base(id)}/special-hours`, signal) })
}

export function useBlockedTimes() {
  const id = useBizId()
  return useQuery({ queryKey: bizKey(id, 'blocked-times'), queryFn: ({ signal }) => get<BlockedTimeRow[]>(`${base(id)}/blocked-times`, signal) })
}

export function useCalendar(from: string, to: string, staffId?: string) {
  const id = useBizId()
  return useQuery({
    queryKey: bizKey(id, 'calendar', from, to, staffId ?? null),
    queryFn: ({ signal }) => get<CalendarData>(`${base(id)}/calendar${qs({ from, to, staffId })}`, signal),
    placeholderData: keepPreviousData,
  })
}

export interface AppointmentFilters {
  status?: AppointmentStatus
  q?: string
  from?: string
  to?: string
  staffId?: string
  page?: number
  pageSize?: number
}

export function useAppointments(f: AppointmentFilters, enabled = true) {
  const id = useBizId()
  return useQuery({
    queryKey: bizKey(id, 'appointments', f),
    queryFn: ({ signal }) => get<Paged<AppointmentDto>>(`${base(id)}/appointments${qs({ ...f })}`, signal),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useAppointment(aid: string | null) {
  const id = useBizId()
  return useQuery({ queryKey: bizKey(id, 'appointment', aid), queryFn: ({ signal }) => get<AppointmentDetail>(`${base(id)}/appointments/${aid}`, signal), enabled: Boolean(aid) })
}

export function useSlots(params: { serviceId: string | null; staffId: string; date: string; excludeAppointmentId: string }, enabled: boolean) {
  const id = useBizId()
  return useQuery({
    queryKey: bizKey(id, 'slots', params),
    queryFn: ({ signal }) => get<SlotsData>(`${base(id)}/slots${qs({ ...params })}`, signal),
    enabled: enabled && Boolean(params.serviceId && params.date),
    staleTime: 0,
  })
}

export function useCustomers(q: string, page: number) {
  const id = useBizId()
  return useQuery({ queryKey: bizKey(id, 'customers', q, page), queryFn: ({ signal }) => get<Paged<CustomerRow>>(`${base(id)}/customers${qs({ q, page })}`, signal), placeholderData: keepPreviousData })
}

export function useCustomer(userId: string) {
  const id = useBizId()
  return useQuery({ queryKey: bizKey(id, 'customer', userId), queryFn: ({ signal }) => get<CustomerDetailData>(`${base(id)}/customers/${userId}`, signal) })
}

export function useIntegrations() {
  const id = useBizId()
  return useQuery({ queryKey: bizKey(id, 'integrations'), queryFn: ({ signal }) => get<IntegrationsData>(`${base(id)}/integrations`, signal) })
}

/** Shared with the public pages (same ['categories'] cache). */
export { useCategories } from '../public/queries'

/**
 * Mutation that refreshes every query of this business (and the signed-in user, whose memberships
 * carry the business name) and confirms with a toast. Errors are toasted unless `quiet` is set,
 * for forms that show them inline.
 */
export function useBizMutation<TVars, TResult = unknown>(
  fn: (vars: TVars, businessId: string) => Promise<TResult>,
  opts: { success?: string | ((r: TResult, vars: TVars) => string | null); quiet?: boolean; refreshMe?: boolean } = {},
) {
  const id = useBizId()
  const qc = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: (vars: TVars) => fn(vars, id),
    onSuccess: async (r, vars) => {
      const msg = typeof opts.success === 'function' ? opts.success(r, vars) : opts.success
      if (msg) toast.show(msg)
      await qc.invalidateQueries({ queryKey: ['biz', id] })
      if (opts.refreshMe) await qc.invalidateQueries({ queryKey: meKey })
    },
    onError: (e) => {
      if (!opts.quiet) toast.show(errorMessage(e), 'error')
    },
  })
}

export const manageUrl = (businessId: string, path = '') => `${base(businessId)}${path}`

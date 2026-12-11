# SLOTTER — Architecture

Status: living document. Owner: CTO / principal architect. Last reviewed 2026-12-06.

## 1. Summary

SLOTTER is a **modular monolith**: one NestJS REST API, one React single-page app, one PostgreSQL
database. A microservice split adds operational cost and failure modes that a booking product of
this size does not need, and the free hosting tiers favour one small service.

```
Browser ──► Netlify (static SPA, CDN)
              │  /api/*  (Netlify rewrite, same origin → first-party cookies)
              ▼
            Render free web service: NestJS 12 API (/api/v1)
              │  Prisma 7 + node-postgres driver adapter
              ▼
            Neon free PostgreSQL 17 (btree_gist exclusion constraints)

Optional, per business, only when configured on the server:
  API ──► Google OAuth 2.0 / Calendar API / Gmail API (gmail.send)
  API ──► any SMTP server (password recovery + notification e-mail)
```

### Repository layout (npm workspaces)

| Path | Contents |
| --- | --- |
| `packages/shared` | Zod schemas, enums, API types and pure helpers used by both apps (single source of validation rules) |
| `apps/api` | NestJS 12 (ESM) API, Prisma schema and SQL migrations, scheduling engine, seed |
| `apps/web` | React 19 + Vite 8 + Tailwind 4 SPA |
| `e2e` | Playwright end-to-end tests (desktop and mobile projects) |

## 2. The 10-role engineering review

Each decision below was reviewed from the angle of the role named. Disagreements and how the CTO
resolved them are recorded.

| Role | Key decisions / concerns | Outcome |
| --- | --- | --- |
| CTO | Monolith vs services; one auth system; one component source | Modular monolith; own auth in the API; Tailwind design system without a third-party component kit |
| Product manager | Journeys: discover → book → manage; owner onboarding in under 10 minutes; single-person business | Guided 4-step onboarding; owner can be their own staff member; acceptance criteria in `SPEC.md` |
| UI/UX designer | Surrealism + neumorphism without losing contrast | Tokenised design system; neumorphic depth only on surfaces, never as the sole affordance; visible focus rings; 4.5:1 text contrast |
| Frontend engineer | Routing, server state, forms | React Router (data-less SPA mode), TanStack Query for all server state, React Hook Form + shared Zod schemas |
| Backend engineer | Validation, errors, versioning | `/api/v1` prefix; Zod via Nest `StandardSchemaValidationPipe`; one exception filter with a stable error shape `{ error: { code, message, details? } }` |
| Database engineer | Integrity under concurrency, history | PostgreSQL exclusion constraints (`btree_gist`) on staff and resource time ranges; price/duration snapshots on appointments; soft-delete for services |
| Security engineer | Cross-tenant access, sessions, tokens | Every tenant route passes `BusinessAccessGuard`; every query filters by `businessId`; opaque DB sessions in httpOnly cookies; CSRF double-submit; AES-256-GCM for OAuth tokens |
| QA engineer | The 20 critical scheduling cases, concurrency | Pure scheduling engine unit-tested; DB-level integration tests against real PostgreSQL 17 (embedded) including parallel bookings |
| DevOps engineer | Free hosting, migrations, health | Render free + Neon free + Netlify free; `dist/database/release.js` on start (runs `prisma migrate deploy` only when a migration is pending); `/api/v1/health` checks the DB |
| Integration engineer | Gmail/Calendar must stay optional | Integrations are off unless `GOOGLE_CLIENT_ID/SECRET` are set; failures recorded per delivery, never shown as success; `.ics` download always available |

Resolved disagreements:

- **Supabase Auth vs own auth** (security + DevOps vs backend). Supabase Auth would add a second
  platform whose free projects pause after one week without activity, and the API would still need
  its own membership/permission model. Decision: own auth in the API (bcrypt, DB-backed sessions,
  hashed reset tokens). One system, no extra quota.
- **Cross-site cookies vs bearer tokens** (frontend vs security). Netlify and Render live on
  different domains; third-party cookies are blocked by Safari and increasingly by Chrome, and tokens
  in `localStorage` are exposed to XSS. Decision: Netlify rewrites `/api/*` to the API so the browser
  sees one origin and the session cookie is first-party, `SameSite=Lax`, `HttpOnly`, `Secure`.
- **Advisory locks vs exclusion constraints** (backend vs database). Decision: both. The exclusion
  constraint is the guarantee; the per-staff advisory lock serialises the schedule check and insert
  so that checks Postgres cannot express (breaks, blocked time, working hours) are not raced either.
- **Image storage** (DevOps). Render's disk is ephemeral and no free object storage without a card
  was selected. Decision: logo and cover images are stored in PostgreSQL (`MediaAsset`, `bytea`),
  limited to 400 KB each, PNG/JPEG/WebP only, verified by magic bytes. Documented as a free-tier
  trade-off.

## 3. Zero-budget infrastructure assessment

Verified 2026-12-06 against official pages where possible. Free-tier terms change; none of this is
promised to stay free. "Unverified" means no official source confirmed the point.

| Service | Use | Free-tier limits | Card required | Sleep / inactivity | When exceeded | Free alternative |
| --- | --- | --- | --- | --- | --- | --- |
| GitHub Free | Source, CI | Public repos unlimited; Actions free for public repos | No | — | — | GitLab Free |
| Netlify Free | SPA hosting + `/api` rewrite | Credit-based plan: 300 credits/month; production deploy ≈15 credits; bandwidth billed in credits (10–20 credits/GB, sources disagree). Accounts created before 2025-09-04 may be on the legacy 100 GB / 300 build-minute plan | No (official) | Static, no sleep | Production deploys and/or site blocked until next month (forum reports; official free-plan overage behaviour unverified) | Cloudflare Pages, GitHub Pages (no rewrites to an API) |
| Render Free web service | NestJS API | 750 instance-hours/workspace/month; ephemeral filesystem; may restart anytime | Render's own article says no; one third-party page says yes → **partially verified** | Spins down after 15 min without traffic; ~1 min cold start | Free services suspended (no billing without a card) | Koyeb/Fly/Railway all need a card or trial credit (unverified) |
| Render Free Postgres | **Not used** | Expires 30 days after creation | — | — | — | Neon |
| Neon Free | PostgreSQL 17 | Per project: 100 CU-hours/month; storage 0.5 GB (older docs) or 1 GB (newer FAQ) — **treat 0.5 GB as the safe limit**; scale-to-zero after 5 min | No (official) | Compute suspends after 5 min idle; resumes on connect (sub-second to a few seconds) | Compute suspended until next month (older official page) | Supabase Free (500 MB, pauses after 1 week idle) |
| Supabase Auth | **Not used** | 50k MAU, project pauses after 1 week inactivity | No | Pauses | — | Own auth (chosen) |
| Google OAuth + Calendar API | Optional calendar sync | Base tier at no cost: 10,000 req/min/project, 600 req/min/user. Google states Calendar charges may apply beyond a daily no-charge allowance **only for projects linked to a billing account** | No for a project without billing | — | Requests throttled (429) | `.ics` files (built in) |
| Gmail API `gmail.send` | Optional e-mail from the business's own Gmail | Sensitive scope (not restricted): needs Google OAuth app verification for public use; no CASA security assessment for `gmail.send` alone. Unverified apps are limited to test users | No | — | 429 / quota errors | In-app notifications (built in); any SMTP the operator already has |
| SMTP (operator's own) | Password recovery e-mail | Depends on provider — **unverified**, none selected | — | — | — | Admin-generated reset link (built in) |

Consequences designed into the product:

- The app is fully usable with **only** Netlify + Render + Neon. E-mail and Google are optional.
- The first request after 15 idle minutes waits for Render's cold start. The SPA shows a
  "waking the server" state instead of failing.
- Reminders run as an in-process scheduled job; while Render sleeps, reminders are delayed until the
  next request wakes the service. Documented as a known limitation.

## 4. Roles and permissions

The spec's four roles map onto two layers:

| Spec role | Implementation |
| --- | --- |
| ADMIN | `User.platformRole = ADMIN`. Only via the bootstrap CLI or an existing admin. |
| BUSINESS_OWNER | `BusinessMember.role = OWNER` for a business |
| STAFF | `BusinessMember.role = STAFF` + linked `StaffProfile`, with permission flags `canManageAllAppointments`, `canViewCustomers` |
| CUSTOMER | Any signed-in, active user (every user can book) |

A person can hold several roles (an owner can also book elsewhere). Authorisation is enforced only in
the API: `AuthGuard` (session) → `RolesGuard` (platform role) → `BusinessAccessGuard` (membership of
the `:businessId` in the URL, loaded from the DB, never from the client) → service methods that
filter every query by `businessId`.

Staff join through **one-time invite links** created by the owner (token hashed in the DB, 7-day
expiry). Membership is never granted because an e-mail address matches, since e-mail ownership is
not verified without an e-mail provider.

## 5. Data model

PostgreSQL, UTC `timestamptz` everywhere, local times stored as minutes from midnight plus a business
IANA timezone. All IDs are UUIDs.

| Entity | Purpose / notable constraints |
| --- | --- |
| `User` | e-mail unique (lower-cased), bcrypt hash, `platformRole`, `isActive`, `deletedAt` (anonymised on deletion) |
| `Session` | sha256 of an opaque token, expiry, user agent; revocable |
| `PasswordResetToken` | sha256 token, 30 min expiry, single use |
| `Category` | slug unique; admin-managed |
| `Business` | slug unique, profile, timezone, currency, `status` DRAFT/PUBLISHED, `isActive` (admin switch), booking policy columns |
| `BusinessMember` | (businessId, userId) unique; role OWNER/STAFF; permission flags |
| `StaffProfile` | per business; optional unique link to a `BusinessMember`; active flag |
| `StaffInvite` | hashed token, expiry, accepted timestamp |
| `Service` | duration > 0, price ≥ 0 (cents), prep, buffer, `isActive`, `deletedAt` (soft delete keeps history) |
| `StaffService` | PK (staffId, serviceId) |
| `Resource`, `ServiceResource` | optional rooms/equipment; a service linked to resources needs one free resource |
| `WorkingHours` | weekday 1–7, start/end minutes; `staffId NULL` = business hours. End ≤ start means the shift crosses midnight |
| `BreakTime` | weekly recurring breaks, business-wide or per staff |
| `SpecialHours` | date-specific override (closed, or replacement intervals), business-wide or per staff |
| `BlockedTime` | absolute UTC interval, business/staff/resource scoped (days off, holidays, ad-hoc blocks) |
| `Appointment` | one service per appointment (justified: no multi-service requirement in the journeys); snapshots of service name, duration, price, currency, prep, buffer; `startsAt/endsAt` (customer-facing) and `occupiedStart/occupiedEnd` (including prep and buffer); status; pending `expiresAt`; `version` for optimistic concurrency |
| `AppointmentEvent` | immutable history: created, status changes, reschedules, notes |
| `BusinessCustomer` | tenant-scoped customer record (first/last visit, private notes), upserted on booking |
| `Notification` | in-app notifications per user |
| `NotificationDelivery` | outcome of each external delivery attempt (email/calendar), with error text |
| `GoogleIntegration` | one per business; tokens AES-256-GCM encrypted; status |
| `MediaAsset` | logo/cover bytes (≤ 400 KB) |
| `AuditLog` | security-relevant actions (admin actions, role changes, deletions) |

`AppointmentServices` from the brief is folded into `Appointment` (single service per booking);
business and staff working hours share one table with a nullable `staffId`.

### Database-level double-booking guard

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Appointment" ADD CONSTRAINT appointment_staff_no_overlap
  EXCLUDE USING gist ("staffId" WITH =, tstzrange("occupiedStart","occupiedEnd",'[)') WITH &&)
  WHERE (status IN ('PENDING','CONFIRMED','COMPLETED'));
ALTER TABLE "Appointment" ADD CONSTRAINT appointment_resource_no_overlap
  EXCLUDE USING gist ("resourceId" WITH =, tstzrange("occupiedStart","occupiedEnd",'[)') WITH &&)
  WHERE ("resourceId" IS NOT NULL AND status IN ('PENDING','CONFIRMED','COMPLETED'));
```

Plus `CHECK` constraints (`endsAt > startsAt`, `durationMin > 0`, `priceCents >= 0`, minutes in
range) and indexes for discovery (`status, isActive, categoryId`), calendars
(`businessId, staffId, startsAt`), customer history (`customerId, startsAt`).

## 6. Scheduling engine

### Statuses

| Status | Blocks time | Reached from |
| --- | --- | --- |
| PENDING | yes, until `expiresAt` | booking when the business uses manual confirmation |
| CONFIRMED | yes | booking (auto-confirm) or owner confirms PENDING |
| REJECTED | no | owner rejects PENDING |
| CANCELLED | no | customer/business cancels PENDING or CONFIRMED; expiry of PENDING (reason `EXPIRED`) |
| COMPLETED | yes (keeps the historical calendar truthful) | CONFIRMED after start |
| NO_SHOW | no (frees the rest of the slot) | CONFIRMED after start |

Pending policy: `expiresAt = min(now + pendingExpiryMinutes, startsAt)`. Expired pendings are set to
CANCELLED by a one-minute sweeper **and** inside every booking transaction for the affected staff and
resource before the conflict check, so an abandoned pending never blocks a slot after it expires,
even when the sweeper has not run (e.g. Render asleep).

### Availability algorithm (pure function, `apps/api/src/scheduling/engine.ts`)

For a business-local date `D`, a service and each eligible active staff member:

1. Working intervals for `D` and `D−1` (to catch overnight shifts): staff special hours → business
   special hours (closed wins) → staff weekly hours (or business hours if the staff member has none),
   intersected with business weekly hours.
2. Local wall times → UTC with Luxon in the business timezone. Times inside a DST gap move forward;
   ambiguous times take the earlier offset. Interval lengths are real elapsed time.
3. Subtract weekly breaks (business + staff) and `BlockedTime` (business, staff).
4. Candidate starts every `slotIntervalMinutes` aligned to local wall-clock, keeping starts on local
   date `D`.
5. A candidate occupies `[start − prep, start + duration + buffer)`; the whole occupied range must
   lie inside free working time and must not overlap a blocking appointment of that staff member.
6. If the service has linked resources, at least one of them must be active, not blocked and free.
7. Apply `minAdvanceMinutes` and `maxAdvanceDays` against "now".

"Any available staff" returns the union; booking then picks the first eligible staff member (by
sort order) free at that time.

### Booking transaction

`READ COMMITTED` interactive transaction:

1. `pg_advisory_xact_lock` on `staff:<id>` (and `resource:<id>`, ordered to avoid deadlocks).
2. Expire stale pendings for that staff/resource.
3. Recompute availability for the exact slot from fresh DB state (same pure engine).
4. Insert with snapshots. The exclusion constraint is the final guard; a `23P01` violation
   (or a failed check) becomes HTTP 409 `SLOT_UNAVAILABLE` and the client refetches availability.
5. Write `AppointmentEvent`, upsert `BusinessCustomer`, create in-app notifications.
6. After commit: optional external deliveries (calendar/e-mail), each recorded truthfully.

Rescheduling updates the **same row** inside the same kind of transaction, so the old slot stays
held until the new one is committed and there is never a moment with two allocations or none. An
`expectedVersion` check gives a 409 when a cancel and a reschedule race.

## 7. API contract (`/api/v1`)

Errors: `{ "error": { "code": "SLOT_UNAVAILABLE", "message": "...", "details"?: [...] } }` with
400/401/403/404/409/422/429 as appropriate. Mutating requests require the `x-csrf-token` header to
match the `slotter_csrf` cookie.

| Area | Endpoints |
| --- | --- |
| Health | `GET /health` (checks the database) |
| Auth | `POST /auth/register`, `/auth/login`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`; `GET /auth/me` |
| Account | `PATCH /account`, `POST /account/password`, `GET /account/export`, `DELETE /account` |
| Discovery | `GET /categories`, `GET /businesses?q&category&page`, `GET /businesses/featured`, `GET /businesses/:slug` (with services, staff, hours) |
| Availability | `GET /businesses/:slug/availability?serviceId&staffId&date` |
| Customer bookings | `POST /bookings`, `GET /me/appointments?scope`, `GET /me/appointments/:id`, `GET /me/appointments/:id/slots?date` (times this booking can move to), `POST /me/appointments/:id/cancel`, `POST /me/appointments/:id/reschedule`, `GET /me/appointments/:id/ics` |
| Notifications | `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all` |
| Business | `POST /businesses` (create, caller becomes owner), `GET /me/businesses`, `GET/PATCH /manage/:businessId`, `PATCH /manage/:businessId/policy`, `POST …/publish`, `POST …/unpublish`, `POST …/media/:kind` |
| Staff and invites | `GET/POST /manage/:businessId/staff`, `PATCH …/staff/:staffId`, `DELETE …/staff/:staffId/access`, `PUT …/staff/:staffId/services`, `POST …/staff/:staffId/invite`; `POST /invites/preview`, `POST /invites/accept` (token in the body) |
| Services | `GET/POST /manage/:businessId/services`, `PATCH/DELETE …/services/:serviceId` (delete is a soft delete) |
| Resources | `GET/POST /manage/:businessId/resources`, `PATCH/DELETE …/resources/:resourceId` |
| Schedules | `GET/PUT /manage/:businessId/schedule` (business and staff weekly hours and breaks), `GET/POST …/special-hours`, `DELETE …/special-hours/:id`, `GET/POST …/blocked-times`, `DELETE …/blocked-times/:id` |
| Appointments | `GET /manage/:businessId/appointments?from&to&staffId&status&q&page`, `GET …/appointments/:id`, `POST …/appointments/:id/reschedule`, `POST …/appointments/:id/{confirm,reject,cancel,complete,no-show}`, `PATCH …/appointments/:id/note`, `GET …/calendar?from&to`, `GET …/slots` (staff-side availability) |
| Customers | `GET /manage/:businessId/customers?q`, `GET …/customers/:userId`, `PATCH …/customers/:userId` (private note) |
| Stats | `GET /manage/:businessId/stats?from&to` (owner only) |
| Integrations | `GET /manage/:businessId/integrations`, `GET …/integrations/google/connect`, `PATCH …/integrations/google`, `DELETE …/integrations/google`; `GET /integrations/google/callback` |
| Admin | `GET /admin/stats`, `GET /admin/users`, `PATCH /admin/users/:id`, `POST /admin/users/:id/reset-link`, `GET /admin/businesses`, `PATCH /admin/businesses/:id`, `GET/POST /admin/categories`, `PATCH /admin/categories/:id`, `GET /admin/audit` |
| Media | `GET /media/:id` |

Password-reset and staff-invite links put the token in the URL fragment
(`/reset-password#token=…`, `/invite#token=…`), so it never reaches server logs, the Netlify proxy
or a `Referer` header. The page reads it and removes it from the address bar; the API receives
invite tokens only in request bodies.

## 8. Frontend routes

| Route | Screen | Access |
| --- | --- | --- |
| `/` | Home: what SLOTTER does, how it works, categories, featured businesses (real data) | public |
| `/discover` | Search, category filter, pagination (state in the URL) | public |
| `/b/:slug` | Business profile: services, team, hours, booking rules, contact | public |
| `/b/:slug/book` | Booking: service → staff → day and time → confirm; choices kept in the URL | sign-in at confirm |
| `/for-business`, `/pricing`, `/faq`, `/contact`, `/privacy` | Information pages | public |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Auth | public |
| `/invite` | Preview and accept a staff invite (token in the fragment; sign-in or sign-up first) | public, accept signed in |
| `/me`, `/me/appointments/:id`, `/me/profile`, `/notifications` | Customer area: appointments, cancel/reschedule, profile, password, data export, account deletion | signed in |
| `/onboarding` | Create a business: profile → services → hours → publish | signed in |
| `/biz/:businessId/{overview,calendar,appointments,staff,services,resources,schedule,customers,customers/:userId,settings,integrations}` | Business dashboard | member; staff see a restricted set |
| `/admin/{,users,businesses,categories,audit}` | Admin panel | ADMIN |

Route guards in the SPA are convenience only; the API enforces every rule.

## 9. Localisation

All UI strings live in `apps/web/src/i18n/en/*.ts` (one file per area) and are read through `t()`. Adding Albanian means
adding `sq/*.ts` with the same keys (the key type makes a missing key a type error); formatting of money and dates goes through `Intl` with the
business currency and timezone (defaults EUR and `Europe/Belgrade`, the IANA zone for Kosovo — `Europe/Pristina` is not a valid IANA name).

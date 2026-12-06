# SLOTTER — Product specification

Condensed from the owner's master specification (2026-12-06). Where this file and the master brief
differ, the master brief wins; this file adds acceptance criteria.

## Product

SLOTTER is a multi-tenant appointment booking platform for barbershops, salons, dental and medical
clinics, fitness and massage studios, consultants and other appointment-based businesses. One
platform hosts many independent businesses; each controls its own profile, staff, services, prices,
schedules, customers, reservations, policies and notifications, and never sees another's private
data.

Defaults: English UI (structured for Albanian), EUR, `Europe/Belgrade` (the IANA zone covering Kosovo; the brief named `Europe/Pristina`, which does not exist in the tz database); each business can set its
own timezone and currency.

Budget: €0. No paid services, trials or credit cards.

## Personas and journeys

1. **Customer**: discover → open a business → pick a service → pick a staff member or "any" → pick a
   date → see only truly free times → confirm → see the booking in "My appointments" → cancel or
   reschedule while the policy allows → download an `.ics` file.
2. **Business owner**: register → create a business (profile, category, staff or "just me",
   services, staff–service links, hours, policies) → publish → manage appointments in a calendar
   (day/week/month, per staff) → confirm/reject/complete/no-show/cancel/reschedule → see customers
   and recorded revenue.
3. **Staff member**: accept an invite link → see own schedule → manage appointments as permitted.
4. **Admin**: bootstrap via CLI → see platform statistics → manage users, businesses
   (activate/deactivate), categories → moderate.

## Acceptance criteria

### Accounts and security
- Registration needs name, e-mail, password (≥ 10 chars, not all one class); e-mail unique
  case-insensitively.
- Sessions are httpOnly cookies; logout revokes the session server-side.
- Password reset tokens are single-use, hashed, valid 30 minutes; the response never reveals
  whether an e-mail exists.
- Every business endpoint returns 403/404 to non-members, including for guessed IDs of another
  tenant's staff, services, appointments and customers.
- The first admin is created by `npm run admin:create -w @slotter/api` with a password typed or
  passed through an environment variable; no default admin exists.
- Users can export their data (JSON) and delete their account; appointments are kept for the
  business with the customer's personal data anonymised.

### Businesses, staff, services
- A business has name, slug, description, category, address, contact, timezone, currency, logo,
  cover, status (draft/published) and booking policy.
- Only published **and** active businesses appear publicly.
- A single-person business can publish with one staff profile linked to the owner.
- Services require duration 5–720 minutes and price ≥ 0; deleting a service with appointments only
  hides it (soft delete); history keeps name, duration and price as booked.
- A staff member only receives bookings for services assigned to them.
- Resources are optional; when a service is linked to resources, bookings need one free resource.

### Scheduling
- Availability honours business hours, staff hours, breaks, days off, special hours, blocked
  intervals, duration, preparation, buffer, eligibility, resources, existing appointments, minimum
  advance and maximum advance, timezone and DST.
- Two concurrent bookings for overlapping time on the same staff member or resource: exactly one
  succeeds; the other gets HTTP 409 and refreshed availability.
- A pending booking blocks its slot only until it expires.
- Cancelling reopens the slot immediately.
- A reschedule into an unavailable slot leaves the original booking unchanged.

### Dashboard
- Overview counts and revenue come only from stored appointments (revenue = completed
  appointments' snapshot prices, plus confirmed upcoming shown separately as "booked").
- Calendar day/week/month, filter by staff, status colours, unavailable time shaded.
- Appointment actions: confirm, reject, cancel, reschedule, complete, no-show, internal note,
  search, filter.
- Customers: list, search, detail with history, private note.
- Settings: profile, policies, timezone, currency, notification preferences.

### Notifications and integrations
- In-app notifications for created, confirmed, rejected, cancelled, rescheduled, reminder (24 h
  before) and new-booking (to the business).
- Google Calendar and Gmail work only when the server has Google OAuth credentials and the business
  connects its own account; the UI shows the real result of each external operation.
- `.ics` download is always available for a booking.

### Public website
- Home with product explanation, how it works, categories, featured businesses from real data,
  pricing (free during early access; no payments implemented), FAQ, contact.
- No invented testimonials, counts or ratings.

### Quality
- Type checks, lint, unit, integration and e2e tests pass; builds pass; `npm audit` reviewed.
- Layout works at 375, 768 and 1440 px; keyboard reachable; visible focus; WCAG AA contrast for text.

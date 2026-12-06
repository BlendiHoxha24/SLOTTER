# SLOTTER

Appointment booking for small service businesses: barbershops, salons, clinics, studios and
consultants. Customers find a business, see its real free times and book. Owners manage staff,
services, opening hours, breaks, days off and every appointment from one dashboard.

- **Customers**: discover and search businesses, book a service with a chosen or any available
  staff member, cancel or reschedule, add the appointment to a calendar (`.ics`), export or delete
  their data.
- **Business owners**: four-step onboarding, calendar (day, week, month), appointment handling
  (confirm, reject, cancel, complete, no-show, reschedule, notes), staff with invites and
  permissions, services, rooms and equipment, weekly hours, breaks, special hours, blocked time,
  customers with private notes, booking rules, optional Google Calendar and Gmail.
- **Staff**: their own calendar and appointments; more only when the owner grants it.
- **Administrators**: users, businesses, categories and an audit log.

No double booking: PostgreSQL exclusion constraints plus per-staff advisory locks, with DST-aware
scheduling in each business's timezone. Details in [ARCHITECTURE.md](ARCHITECTURE.md).

**Live:** https://slotter-281.netlify.app · API behind it on Render · database on Neon (all free
plans; see [DEPLOYMENT.md](DEPLOYMENT.md)).

## Stack

npm workspaces: `packages/shared` (Zod schemas and domain rules shared by both apps), `apps/api`
(NestJS 12, Prisma 7, PostgreSQL 17), `apps/web` (React 19, Vite 8, Tailwind 4, React Router,
TanStack Query, React Hook Form). Node 24.9 or newer.

## Run it locally

No Docker needed: the dev database is a real PostgreSQL 17 started from npm.

```sh
npm install
cp apps/api/.env.example apps/api/.env      # local defaults work as they are
npm run build:shared

npm run dev:db                               # terminal 1: PostgreSQL on port 54329, keep it running
npm run db:migrate -w @slotter/api           # terminal 2: create the tables
npm run build -w @slotter/api
npm run demo:seed -w @slotter/api            # optional demo environment; passwords go to DEMO_CREDENTIALS.local.md

npm run dev:api                              # terminal 2: API on http://localhost:3000
npm run dev:web                              # terminal 3: app on http://localhost:5173
```

The demo environment adds 15 fictional businesses, about 320 customers and 90 days of bookings.
[DEMO_ACCOUNTS.md](DEMO_ACCOUNTS.md) lists the accounts for every role and explains passwords, refresh
and reset. Set `SEED_DEMO_PASSWORD` before seeding to choose the password instead of a random one.

Create an administrator (there is no default admin account):

```sh
ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" npm run admin:create -w @slotter/api
```

The script asks for the password with hidden input.

## Checks

| Command | What it runs |
| --- | --- |
| `npm run typecheck` | TypeScript in all three workspaces |
| `npm run lint` | oxlint (API) and ESLint (web) |
| `npm test` | Unit tests: shared rules, scheduling engine, web components and helpers |
| `npm run test:integration -w @slotter/api` | API against a throwaway PostgreSQL 17: booking races, tenant isolation, auth, CSRF |
| `npm run test:e2e` | Playwright on desktop and mobile with accessibility checks; needs the dev servers and demo data |
| `npm run build` | Production build of all workspaces |

End-to-end tests use the installed Google Chrome (`E2E_CHANNEL=chrome`) and the demo accounts
(`E2E_DEMO_PASSWORD`, the same value as `SEED_DEMO_PASSWORD` when the demo was seeded; the demo
includes the admin `admin@demo.slotter.test`).
Set `E2E_BASE_URL` to test another address.

## Deployment

Free tiers only: Netlify (web), Render (API) and Neon (PostgreSQL). See
[DEPLOYMENT.md](DEPLOYMENT.md). Security model: [SECURITY.md](SECURITY.md).

## Documents

[SPEC.md](SPEC.md) product scope · [ARCHITECTURE.md](ARCHITECTURE.md) design and decisions ·
[DESIGN.md](DESIGN.md) visual rules · [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) progress ·
[SECURITY.md](SECURITY.md) · [DEPLOYMENT.md](DEPLOYMENT.md)

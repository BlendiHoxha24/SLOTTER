# SLOTTER — working notes

Multi-tenant appointment booking SaaS. npm workspaces: `packages/shared` (Zod schemas, types,
domain rules), `apps/api` (NestJS 12 ESM + Prisma 7 + PostgreSQL), `apps/web` (React 19, Vite 8,
Tailwind 4, React Router 8, TanStack Query). Read `ARCHITECTURE.md` first; design rules in
`DESIGN.md`; progress in `IMPLEMENTATION_PLAN.md`.

## Commands (from the repo root unless noted)

- `npm run dev:db` — local PostgreSQL 17 (embedded, port 54329, db `slotter_dev`). Keep running.
- `npm run db:migrate -w @slotter/api` · `npm run build -w @slotter/api && npm run db:seed:demo -w @slotter/api`
- `npm run dev:api` (port 3000) · `npm run dev:web` (port 5173, proxies `/api` → 3000)
- `npm run typecheck` · `npm run lint` · `npm test`
- `npm run test:integration -w @slotter/api` — starts its own throwaway PostgreSQL; slow-ish
- `npm run test:e2e` — Playwright against running dev servers (see README)
- Build `packages/shared` (`npm run build:shared`) before typechecking or running the API.

## Conventions and traps

- API is ESM: relative imports end in `.js`. Tests are Vitest (`vi.fn()`).
- Validation: `@Body({ schema })` / `@Query({ schema })` with schemas from `@slotter/shared`.
- Every `/manage/:businessId/*` controller uses `@BusinessScoped()`; every query must also filter
  by `businessId`. Never trust IDs from the client without an ownership check (`assertOwned`).
- Constraints Prisma cannot express live in SQL migrations (`prisma/migrations/*_integrity`):
  exclusion constraints against double booking, composite tenant FKs, CHECKs. New migrations:
  `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`
  into a new folder; never `migrate dev`/`reset` against shared databases.
- `Europe/Pristina` is not an IANA zone; Kosovo uses `Europe/Belgrade` (the default).
- Booking statuses that hold time: PENDING (until `expiresAt`), CONFIRMED, COMPLETED. Keep
  `BLOCKING_STATUSES`, the engine and the SQL constraint in sync.
- The web never decides availability; it only displays what `/availability` returns.
- Generated Prisma client is in `apps/api/src/generated` (git-ignored; `prisma generate`).
- Windows dev machine: no Docker; use the embedded PostgreSQL scripts.
- E2E: Playwright uses the installed Chrome (`E2E_CHANNEL`, default `chrome`); `signIn` caches
  sessions in `test-results/.auth/` because sign-in is rate limited (10/min/IP). Do not raise the
  limit to make tests pass. Demo data: `db:seed:demo` with `SEED_DEMO_PASSWORD` = `E2E_DEMO_PASSWORD`.
- Demo environment (`src/database/demo/`, `demo-cli.ts`, DEMO_ACCOUNTS.md): rows marked `isDemo`;
  reset deletes only those. Keep the e2e entities (atelier-fade, dental-studio-gashi, owner@/barber@/
  clinic@/customer@) compatible. Bookings are placed with the real engine; never print passwords.
- Dev origins other than 5173 (5174, 4173 preview) must be in `CORS_ORIGINS` or mutations get
  `CSRF_REJECTED`.
- Deploy config: `render.yaml` (API), `netlify.toml` (web, `/api` proxy, CSP), `.github/workflows/ci.yml`.

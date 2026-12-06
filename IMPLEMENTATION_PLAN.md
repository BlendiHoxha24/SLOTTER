# SLOTTER — Implementation plan and progress

Legend: [x] done and checked · [~] partial · [ ] not started. Updated as work lands.

## Phase checklist

- [x] 1. Architecture and free-tier verification (`ARCHITECTURE.md` §3)
- [x] 2. Project foundation: npm workspaces, NestJS 12 API, Vite 8 web, shared package
- [x] 3. Design system (tokens, components)
- [x] 4. Database schema, SQL migration with exclusion constraints, seed, local embedded PostgreSQL
- [x] 5. Authentication (register, login, sessions, CSRF, reset, admin bootstrap)
- [x] 6. Business onboarding
- [x] 7. Staff, invites, resources
- [x] 8. Services
- [x] 9. Working schedules, breaks, special hours, blocked time
- [x] 10. Scheduling engine + booking transactions
- [x] 11. Customer booking flow
- [x] 12. Business dashboard (overview, calendar, appointments, staff, services, customers, settings)
- [x] 13. Customer dashboard
- [x] 14. Notifications (in-app, reminders, SMTP)
- [~] 15. Google Calendar + Gmail (optional), `.ics`: implemented; the .ics builder, token encryption and signed OAuth state are unit-tested; not exercised against Google (needs an OAuth client the owner creates)
- [x] 16. Admin panel
- [x] 17. Security review (independent audit + code review; 8 security and 16 web findings fixed, see SECURITY.md)
- [x] 18. Automated tests (unit, integration, e2e desktop + mobile, a11y): shared 13, API unit 41, web 20, integration 34, e2e 74
- [x] 19. Responsive and visual refinement, Unslop audit (polish mode: calendar legend, overview chart empty state, completed checklist, arrow placement)
- [x] 20. Production configuration (Render blueprint, Netlify config, CI, env docs); production build passes the desktop e2e suite behind the Netlify CSP
- [x] 21. GitHub publication: https://github.com/BlendiHoxha24/SLOTTER (public, CI green, private vulnerability reporting on)
- [x] 22. Free deployment: https://slotter-281.netlify.app → Render `slotter-api` (signed proxy) → Neon `slotter`; auto-deploy from `main` on both
- [x] 23. Final verification: production journey test 3/3 twice (second run on the Git-built deploy), headers, CSRF/CORS, proxy refusal, rate limit
- [x] 24. Demo environment (DEMO_ACCOUNTS.md): 15 fictional businesses in 7 categories, ~320 customers, 90 days of history plus 3 weeks ahead, placed with the scheduling engine; `isDemo` flag, safe reset, demo domain reserved at registration; owner overview gained revenue per day, popular services, staff performance and customer counts. Tests: API unit +7, integration +5

## Decisions log

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-06 | Own auth instead of Supabase Auth | One system; Supabase free pauses after 7 idle days |
| 2026-12-06 | Netlify `/api/*` rewrite to Render | First-party cookies, no third-party cookie problems |
| 2026-12-06 | Exclusion constraints + advisory locks | DB-level guarantee plus serialised schedule checks |
| 2026-12-06 | Embedded PostgreSQL 17 for dev/tests | No Docker or local Postgres on the dev machine; real PG semantics |
| 2026-12-06 | Images in PostgreSQL (≤ 400 KB) | Render disk is ephemeral; no card-free object storage chosen |
| 2026-12-06 | Demo rows marked `isDemo`, created by a CLI, passwords in a git-ignored local file | Resettable without touching real data; no credentials in code, commits or chat |
| 2026-12-06 | Plan Mode not used | Owner asked for uninterrupted autonomous execution; planning is recorded in these files instead |
| 2026-12-06 | Reset token in the URL fragment | Keeps it out of server logs, the Netlify proxy and `Referer` |
| 2026-12-06 | E2E sessions cached per account | Sign-in is rate limited (10/min/IP) on purpose; tests reuse a session instead of weakening the limit |
| 2026-12-06 | Empty env values count as unset | Hosting dashboards store unset optional values as empty strings |
| 2026-12-06 | Netlify signed proxy + per-account login limit | Stops direct calls to the Render origin with forged `X-Forwarded-For` from bypassing rate limits |
| 2026-12-06 | Invite tokens in the fragment and request bodies | Same reasoning as reset tokens: never in logged paths |

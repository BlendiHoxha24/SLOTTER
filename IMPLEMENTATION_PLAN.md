# SLOTTER — Implementation plan and progress

Legend: [x] done and checked · [~] partial · [ ] not started. Updated as work lands.

## Phase checklist

- [x] 1. Architecture and free-tier verification (`ARCHITECTURE.md` §3)
- [x] 2. Project foundation: npm workspaces, NestJS 12 API, Vite 8 web, shared package
- [ ] 3. Design system (tokens, components)
- [ ] 4. Database schema, SQL migration with exclusion constraints, seed, local embedded PostgreSQL
- [ ] 5. Authentication (register, login, sessions, CSRF, reset, admin bootstrap)
- [ ] 6. Business onboarding
- [ ] 7. Staff, invites, resources
- [ ] 8. Services
- [ ] 9. Working schedules, breaks, special hours, blocked time
- [ ] 10. Scheduling engine + booking transactions
- [ ] 11. Customer booking flow
- [ ] 12. Business dashboard (overview, calendar, appointments, staff, services, customers, settings)
- [ ] 13. Customer dashboard
- [ ] 14. Notifications (in-app, reminders, SMTP)
- [ ] 15. Google Calendar + Gmail (optional), `.ics`
- [ ] 16. Admin panel
- [ ] 17. Security review
- [ ] 18. Automated tests (unit, integration, e2e desktop + mobile, a11y)
- [ ] 19. Responsive and visual refinement, Unslop audit
- [ ] 20. Production configuration (Render blueprint, Netlify config, env docs)
- [ ] 21. GitHub publication
- [ ] 22. Free deployment (needs owner's Neon/Render/Netlify sign-in)
- [ ] 23. Final verification

## Decisions log

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-06 | Own auth instead of Supabase Auth | One system; Supabase free pauses after 7 idle days |
| 2026-12-06 | Netlify `/api/*` rewrite to Render | First-party cookies, no third-party cookie problems |
| 2026-12-06 | Exclusion constraints + advisory locks | DB-level guarantee plus serialised schedule checks |
| 2026-12-06 | Embedded PostgreSQL 17 for dev/tests | No Docker or local Postgres on the dev machine; real PG semantics |
| 2026-12-06 | Images in PostgreSQL (≤ 400 KB) | Render disk is ephemeral; no card-free object storage chosen |
| 2026-12-06 | Plan Mode not used | Owner asked for uninterrupted autonomous execution; planning is recorded in these files instead |

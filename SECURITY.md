# SLOTTER — Security

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting on this repository (Security → Report a
vulnerability). Do not open a public issue for security problems.

## Model

Authorisation lives only in the API. The web app hides what a user cannot do, but every rule is
enforced again on the server.

| Layer | What it checks |
| --- | --- |
| `AuthGuard` | A valid, unexpired session from the `slotter_sid` cookie, for an active, undeleted user |
| `RolesGuard` | Platform role (`ADMIN`) for `/admin/*`, read from the database |
| `@BusinessScoped()` / `BusinessAccessGuard` | Membership of the `:businessId` in the URL, loaded from the database; owner-only and staff-permission checks (`canManageAllAppointments`, `canViewCustomers`) |
| Services | Every query filters by `businessId`; every ID sent by the client (staff, service, resource, appointment, customer) is checked to belong to that business before use |

Tenant isolation, role checks and cross-tenant ID reuse are covered by the integration tests in
`apps/api/test/security.e2e-spec.ts`.

## Sessions and CSRF

- Sessions are random 32-byte tokens; only their SHA-256 hash is stored. The cookie is `HttpOnly`,
  `SameSite=Lax`, `Secure` in production, and first-party (Netlify proxies `/api` to the API, so
  the browser sees one origin). No token is ever readable by JavaScript or stored in `localStorage`.
- Changing a password ends every other session; resetting it ends all of them.
- Every state-changing request needs the `x-csrf-token` header to match the `slotter_csrf` cookie
  (double submit), and its `Origin` must be in `CORS_ORIGINS`.

## Passwords and recovery

- bcrypt with cost 12. Login does the same work for unknown e-mails so timing does not reveal
  which accounts exist. Forgot-password answers the same way whether or not the account exists.
- Reset tokens are single use (claimed atomically, so two simultaneous requests cannot both use one), expire after 30 minutes and are stored hashed. The link carries the
  token in the URL fragment (`#token=`), so it never reaches server logs, proxies or `Referer`.
- Without an SMTP server, an administrator can create a reset link for a user from the admin panel.
- Staff invites are one-time links, stored hashed, valid for 7 days. Like reset links, the token
  sits in the URL fragment (`/invite#token=…`) and is sent only in request bodies; the page keeps
  it in `sessionStorage` while the person signs in and removes it from the address bar.
  Membership is never granted because an e-mail address matches.

## Rate limits and the proxy

120 requests per minute per IP overall; sign-in, sign-up and reset 10 per minute; forgot-password
5 per 15 minutes; bookings 20 per minute; password change and account deletion lower still. On top
of the per-IP limits, an account is locked for 15 minutes after 10 failed sign-ins, whatever IP
they come from (in memory, per API instance).

In production Netlify signs every proxied request (`x-nf-sign`, HMAC SHA-256 with
`PROXY_SIGNING_SECRET`). The API refuses unsigned requests with 403, except its health check, so
nobody can call the Render address directly with a forged `X-Forwarded-For`. The client IP used for
rate limits is the one Netlify reports (`x-nf-client-connection-ip`) on signed requests.

## Data

- Public endpoints return only published, active businesses and their active services and staff
  names. Images of draft or deactivated businesses are served only to that business's members and
  to administrators. Customer contact details are visible only to the business they booked with,
  and only to owners or staff allowed to view customers; delivery error texts (which can quote an
  address) follow the same rule. Staff see their colleagues' names, never their login e-mails, and
  a staff member's view of a customer's history is limited to their own appointments unless they
  may manage all appointments.
- Calendar files escape every line break and drop control characters, so business-supplied text
  cannot add properties to a customer's calendar.
- Account export (`GET /account/export`) returns the user's own data as JSON. Account deletion
  anonymises personal data, removes sessions and cancels future bookings; appointment history is
  kept for the businesses without the person's identity.
- Google OAuth tokens are encrypted at rest with AES-256-GCM (`TOKEN_ENCRYPTION_KEY`). Google is
  off unless the operator configures it.
- Uploaded images are limited to 400 KB, PNG, JPEG or WebP, checked by their magic bytes.
- Logs never contain passwords, tokens, cookies or request bodies. Security-relevant actions
  (admin changes, role changes, resets, deletions) go to the audit log.

## Headers

API: Helmet with `default-src 'none'`, `frame-ancestors 'none'`. Web (Netlify): a strict
Content-Security-Policy (`script-src 'self'`, no third-party origins), `X-Frame-Options: DENY`,
`nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, HSTS and a restrictive
`Permissions-Policy`. Fonts are self-hosted; the app loads nothing from other origins.

## Secrets

`.env` files are git-ignored; `apps/api/.env.example` documents every variable with no real
values. Production secrets live only in the Render and Netlify dashboards. The repository history
is scanned with `gitleaks` before publishing. There is no default administrator: the first admin
is created with `npm run admin:create -w @slotter/api`, which asks for the password. Because
e-mail ownership is not verified, the script promotes an existing account only when given that
account's password, and ends its sessions.

## Known limitations

- E-mail ownership is not verified (no e-mail provider is required to run SLOTTER).
- Render's free tier sleeps after 15 minutes; reminders and the pending-booking sweeper run when
  the service is awake. Expired pending bookings are also released inside every booking
  transaction, so they never block a slot.
- `npm audit` (2026-12-06): the production dependency tree reports one advisory (a ReDoS in
  `effect`, pulled in by the Prisma CLI's config loader). It is reached only when the Prisma CLI
  parses its own configuration, never with request data. The rest are in development-only tools.
- The failed-sign-in lock lives in memory, so it resets when the API restarts and is per instance.

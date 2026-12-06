# Demo environment

SLOTTER ships with a fictional demo environment, so you can explore every role on a platform that
looks in use. It has 15 businesses in 7 Kosovo cities, about 320 customers, and around ten thousand
bookings: 90 days of history and the next three weeks.

Live site: https://slotter-281.netlify.app

Everything in it is invented: businesses, people, street numbers, phone numbers (`+383 4x 000 xxx`)
and e-mail addresses (`@demo.slotter.test`). The `.test` domain is reserved and cannot receive
mail, so nothing in the demo can reach a real person. No payments exist in SLOTTER, so no money
moves either.

## Passwords

Passwords are not in this repository, in the site's code or in any commit.

- `npm run demo:refresh:prod -w @slotter/api` generates random passwords the first time it runs. It
  saves them in `DEMO_CREDENTIALS.local.md` at the repository root, on the computer that ran it.
  Later runs reuse them.
- That file is git-ignored (`*.local.md`). Do not commit, paste or share it.
- There are two passwords: one for the administrator, and one shared by all other demo accounts.
- For local development and the end-to-end tests, set `SEED_DEMO_PASSWORD` (and optionally
  `SEED_DEMO_ADMIN_PASSWORD`) before seeding. No file is written then.

## Accounts

Sign in at `/login` with the e-mail below and the matching password from `DEMO_CREDENTIALS.local.md`.

| Role | E-mail | What to look at |
| --- | --- | --- |
| Platform administrator | `admin@demo.slotter.test` | `/admin`: platform figures, users, businesses (demo rows are labelled "Demo"), categories, audit log |
| Business owner | `owner@demo.slotter.test` | Atelier Fade, a barbershop in Pristina: overview figures, revenue and booking charts, popular services, staff performance, calendar, customers, settings |
| Business owner, manual confirmation | `clinic@demo.slotter.test` | Dental Studio Gashi: requests waiting for confirmation, treatment rooms |
| Staff member | `barber@demo.slotter.test` | Dren at Atelier Fade: only his own day and calendar, no settings, no owner figures |
| Customer | `customer@demo.slotter.test` | Blerta Hoti: past visits at five businesses, a no-show, a cancellation, upcoming bookings to cancel or move |

### Other staff accounts

These accounts show different staff permissions.

| E-mail | Business | Permissions |
| --- | --- | --- |
| `stylist@demo.slotter.test` | Salon Lumi | Own appointments; customer contact details hidden |
| `trainer@demo.slotter.test` | Pulse Training Studio | Can manage every appointment of the studio |
| `mechanic@demo.slotter.test` | AutoPro Service | Own appointments, customer details visible |

### Owners of the other businesses

All use the shared demo password.

| Business | Category | City | Owner e-mail |
| --- | --- | --- | --- |
| Shadervan Barbers | Barbershop | Prizren | `owner.shadervan@demo.slotter.test` |
| Salon Lumi | Beauty salon | Pristina | `owner.lumi@demo.slotter.test` |
| Rugova Beauty Studio | Beauty salon | Peja | `owner.rugova@demo.slotter.test` |
| Lumbardhi Dental Care | Dental clinic | Prizren | `owner.lumbardhi@demo.slotter.test` |
| Arbëria Family Clinic | Medical clinic (manual confirmation) | Pristina | `owner.arberia@demo.slotter.test` |
| Nova Physio | Medical clinic (physiotherapy) | Ferizaj | `owner.nova@demo.slotter.test` |
| Pulse Training Studio | Fitness studio | Pristina | `owner.pulse@demo.slotter.test` |
| Core Pilates Gjakova | Fitness studio | Gjakova | `owner.core@demo.slotter.test` |
| AutoPro Service | Car service | Ferizaj | `owner.autopro@demo.slotter.test` |
| Shkëlqim Car Care | Car service | Mitrovica | `owner.shkelqim@demo.slotter.test` |
| Studio Drita | Photography studio | Pristina | `owner.drita@demo.slotter.test` |
| Lens & Light | Photography studio | Gjilan | `owner.lens@demo.slotter.test` |
| Rugova Spa & Massage | Massage studio | Peja | `owner.spa@demo.slotter.test` |

The roughly 320 demo customers (for example `alma.salihu@demo.slotter.test`) can sign in with the
shared password too. Their names appear in the business dashboards.

## What the data shows

- **Businesses:** each has a description, address, phone number, opening hours and lunch breaks,
  a generated cover image, staff with their own schedules, and services with EUR prices and
  durations.
- **Closures:** public holidays are closed or short days, and some staff have time off in the past
  or the coming weeks.
- **Rooms and equipment:** clinics, car services, the photo studio, the Pilates studio and the spa
  book rooms, bays, chairs or reformers, so two bookings never share one.
- **Booking history:** completed visits, no-shows, cancellations by customers and by businesses, and
  declined and expired requests. Some recent appointments are not yet marked complete, as happens
  in a real shop.
- **Coming weeks:** confirmed bookings and, at the two manual-confirmation clinics, pending requests.
- **Dashboard figures** are counted from these bookings: revenue, completed, cancelled, no-shows,
  bookings and revenue per day, popular services, staff performance, new and returning customers.
- **Notifications:** the main accounts have in-app notifications, some unread.
- **Real scheduling rules:** bookings were placed with SLOTTER's own scheduling engine, so they
  follow opening hours, breaks, staff hours, time off, rooms and the double-booking rules.

## Things to try

1. **Customer:** sign in as `customer@`, then open *My appointments*: cancel or move an upcoming
   booking. Book a new time at any business from *Find a business*.
2. **Owner:** sign in as `owner@`, then switch the overview between 7, 30 and 90 days and between
   appointments and revenue. Open the calendar for this week. Mark a past booking as completed or
   no-show.
3. **Clinic owner:** sign in as `clinic@`, open *Appointments* filtered to *Pending*, and confirm or
   decline a request.
4. **Staff member:** sign in as `barber@` and compare what he sees with what the owner sees.
5. **Administrator:** sign in as `admin@`, find a demo business, and look at the audit log.

## Keeping it fresh, and removing it

Bookings are generated around the day you seed. As days pass, upcoming bookings become history and
pending requests expire, as they would in a real business. To move everything back to today:

```sh
npm run build -w @slotter/api
npm run demo:refresh:prod -w @slotter/api   # production (uses apps/api/.env.production)
npm run demo:status:prod -w @slotter/api    # counts only
```

Locally, use `demo:seed`, `demo:reset`, `demo:refresh` and `demo:status` (they read `apps/api/.env`).

### What a reset deletes

- It removes only rows marked as demo: users and businesses with `isDemo = true`, and everything
  that belongs to those businesses.
- It never changes other accounts or businesses.
- If a real visitor has booked at a demo business, or a demo account is a member of a real
  business, the reset stops and lists the counts. `--force` then deletes those demo-business
  bookings. The real accounts themselves are kept.
- The seeder refuses to run if a non-demo account already uses one of the demo e-mail addresses.
- Public registration rejects `@demo.slotter.test` addresses, so nobody can create or take over a
  demo account.

### The administrator account

`admin@demo.slotter.test` is a real administrator on the platform it is seeded into, protected by
its own long random password. To change that password:

1. Delete the database's section from `DEMO_CREDENTIALS.local.md`.
2. Run `demo:refresh:prod` again.

`demo:reset` removes the account completely.

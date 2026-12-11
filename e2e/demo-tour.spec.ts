import { expect, test, type Page } from '@playwright/test'
import { isMobile, signIn } from './helpers'

/**
 * Walks through the demo environment with every demo role (see DEMO_ACCOUNTS.md). Opt-in, because it
 * expects the full demo seed and changes a little demo data (books, cancels, confirms one request).
 * Passwords come from the environment only:
 *
 *   E2E_DEMO_TOUR=1 E2E_DEMO_PASSWORD=… E2E_DEMO_ADMIN_PASSWORD=… [E2E_BASE_URL=https://<site>] \
 *     npx playwright test e2e/demo-tour.spec.ts --project=desktop
 */
test.skip(!process.env.E2E_DEMO_TOUR, 'Demo tour runs only with E2E_DEMO_TOUR=1')
test.describe.configure({ mode: 'serial' })

const ADMIN_PASSWORD = process.env.E2E_DEMO_ADMIN_PASSWORD ?? process.env.E2E_DEMO_PASSWORD
const SHOTS = process.env.E2E_SHOTS_DIR

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))))
  await page.screenshot({ path: `${SHOTS}/${name}${isMobile(page) ? '-mobile' : ''}.png`, fullPage: true })
}

async function businessId(page: Page, slug: string) {
  return ((await (await page.request.get(`/api/v1/businesses/${slug}`)).json()) as { id: string }).id
}

test('the public site lists demo businesses across categories', async ({ page }) => {
  await page.goto('/discover')
  await expect(page.getByText(/^\d+ businesses$/)).toBeVisible()
  await page.getByLabel('Category').selectOption({ label: 'Car services' })
  await page.getByRole('button', { name: 'Search' }).click()
  await expect(page.getByRole('link', { name: 'AutoPro Service' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Shkëlqim Car Care' })).toBeVisible()
  await shot(page, 'discover-car-services')

  await page.goto('/b/studio-drita')
  await expect(page.getByRole('heading', { name: 'Studio Drita', level: 1 })).toBeVisible()
  await expect(page.getByText('Portrait session').first()).toBeVisible()
  await expect(page.getByText('€60.00').first()).toBeVisible()
  const cover = page.locator('main img').first()
  await expect(cover).toBeVisible()
  await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 20_000 }).toBeGreaterThan(0)
  await shot(page, 'business-studio-drita')
})

test('administrator sees the demo businesses and accounts, labelled', async ({ page }) => {
  await signIn(page, 'admin@demo.slotter.test', ADMIN_PASSWORD)
  await page.goto('/admin')
  await expect(page.locator('main h1').first()).toBeVisible()
  await shot(page, 'admin-overview')
  await page.goto('/admin/businesses')
  await expect(page.getByRole('heading', { name: 'Salon Lumi' })).toBeVisible()
  await expect(page.getByText('Demo', { exact: true }).filter({ visible: true }).first()).toBeVisible()
  await page.goto('/admin/users')
  await page.getByPlaceholder('Name or e-mail').fill('customer@demo')
  await page.getByPlaceholder('Name or e-mail').press('Enter')
  await expect(page.getByText('customer@demo.slotter.test').filter({ visible: true }).first()).toBeVisible()
})

test('owner dashboard shows figures, charts, staff and customers', async ({ page }) => {
  await signIn(page, 'owner@demo.slotter.test')
  const id = await businessId(page, 'atelier-fade')
  await page.goto(`/biz/${id}`)
  await expect(page.getByRole('heading', { name: 'Popular services' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Staff performance' })).toBeVisible()
  await expect(page.getByRole('rowheader', { name: 'Dren' })).toBeVisible()
  await expect(page.getByText(/^\d+ in total/)).toBeVisible()
  await page.getByRole('button', { name: '90 days' }).click()
  await page.getByRole('button', { name: 'Revenue', exact: true }).click()
  await expect(page.getByText('Recorded revenue per day, last 90 days')).toBeVisible()
  await shot(page, 'owner-overview')

  await page.goto(`/biz/${id}/calendar`)
  await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible()
  await shot(page, 'owner-calendar')
  await page.goto(`/biz/${id}/customers`)
  await expect(page.locator('main').getByText(/@demo\.slotter\.test/).first()).toBeVisible()
  await shot(page, 'owner-customers')
  await page.goto(`/biz/${id}/appointments`)
  await expect(page.locator('main').getByText(/^(Completed|Confirmed)$/).filter({ visible: true }).first()).toBeVisible()
})

test('clinic owner confirms a pending request', async ({ page }) => {
  await signIn(page, 'clinic@demo.slotter.test')
  const id = await businessId(page, 'dental-studio-gashi')
  await page.goto(`/biz/${id}/appointments?status=PENDING`)
  // Any pending request except the demo customer's own, which the customer tour uses.
  // Table rows on desktop, buttons on mobile.
  const request = page.locator('main tr, main button').filter({ hasText: 'Pending' }).filter({ hasNotText: 'Blerta Hoti' }).filter({ visible: true }).first()
  await expect(request).toBeVisible()
  if ((await request.evaluate((e) => e.tagName)) === 'TR') await request.getByRole('button').first().click()
  else await request.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByText('Appointment confirmed').first()).toBeVisible()
})

test('staff member sees only their own part', async ({ page }) => {
  await signIn(page, 'barber@demo.slotter.test')
  const id = await businessId(page, 'atelier-fade')
  await page.goto(`/biz/${id}`)
  if (isMobile(page)) await page.getByRole('button', { name: 'Open menu' }).click()
  const nav = page.getByRole('navigation', { name: 'Sections' })
  await expect(nav.getByRole('link', { name: 'Calendar' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Settings' })).toHaveCount(0)
  expect((await page.request.get(`/api/v1/manage/${id}/stats`)).status()).toBe(403)
  await shot(page, 'staff-your-day')
})

test('customer sees their history, books and cancels', async ({ page }) => {
  await signIn(page, 'customer@demo.slotter.test')
  await page.goto('/me')
  await expect(page.locator('main').getByRole('link').filter({ hasText: /training|photos|manicure|filling/i }).first()).toBeVisible()
  await shot(page, 'customer-upcoming')
  await page.goto('/me?scope=past')
  await expect(page.getByText('No-show').first()).toBeVisible()

  await page.goto('/b/rugova-spa-massage')
  await page.getByRole('link', { name: 'Book: Back & neck', exact: true }).click()
  await page.getByRole('button', { name: /Anyone available/ }).click()
  // Start from the day after the first one shown (normally today): a booking inside the business's
  // change window could not be cancelled online, so the test would depend on the time of day.
  const strip = page.getByRole('radiogroup', { name: 'Choose a day' }).getByRole('radio')
  await expect(strip.first()).toBeVisible({ timeout: 60_000 })
  await strip.nth((await strip.evaluateAll((els) => els.findIndex((e) => e.getAttribute('aria-checked') === 'true'))) + 1).click()
  let slot = null
  for (let i = 0; i < 14 && !slot; i++) {
    const slots = page.getByRole('radiogroup', { name: 'Time' }).getByRole('radio')
    await expect(slots.first().or(page.getByText('No free times on this day.'))).toBeVisible({ timeout: 60_000 })
    if (await slots.count()) slot = slots.first()
    else {
      const days = page.getByRole('radiogroup', { name: 'Choose a day' }).getByRole('radio')
      const checked = await days.evaluateAll((els) => els.findIndex((e) => e.getAttribute('aria-checked') === 'true'))
      if (checked < (await days.count()) - 1) await days.nth(checked + 1).click()
      else await page.getByRole('button', { name: 'Later days' }).click()
    }
  }
  expect(slot).not.toBeNull()
  await slot!.click()
  await page.getByRole('button', { name: 'Book this time' }).click()
  await expect(page.getByRole('heading', { name: 'You’re booked' })).toBeVisible()

  await page.getByRole('link', { name: 'View appointment' }).click()
  await page.getByRole('button', { name: 'Cancel appointment' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/Reason/).fill('Demo tour check')
  await dialog.getByRole('button', { name: 'Cancel appointment' }).click()
  await expect(page.getByText('Cancelled').first()).toBeVisible()
})

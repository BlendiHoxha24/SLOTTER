import { expect, request, test, type APIRequestContext, type Page } from '@playwright/test'
import { expectAccessible } from './helpers'

/**
 * Smoke test of a live deployment. Creates its own accounts and business (no demo data exists in
 * production), checks the full journey and double-booking protection, then removes everything it
 * created: bookings cancelled, business unpublished, accounts deleted (anonymised).
 *
 *   E2E_PRODUCTION=1 E2E_BASE_URL=https://<site> npx playwright test e2e/production.spec.ts --project=desktop
 */
test.skip(!process.env.E2E_PRODUCTION, 'Runs only against a deployment (E2E_PRODUCTION=1)')
test.describe.configure({ mode: 'serial' })

const PASSWORD = `prod-check-${Date.now()}-x9`
const stamp = Date.now()

type Api = { ctx: APIRequestContext; csrf: string }

async function api(baseURL: string): Promise<Api> {
  const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL } })
  await ctx.get('/api/v1/categories')
  const csrf = (await ctx.storageState()).cookies.find((c) => c.name === 'slotter_csrf')?.value ?? ''
  return { ctx, csrf }
}
const send = (a: Api, method: 'post' | 'patch' | 'delete', path: string, data?: unknown) => a.ctx[method](`/api/v1${path}`, { data, headers: { 'x-csrf-token': a.csrf } })

async function registerApi(baseURL: string, name: string): Promise<Api> {
  const a = await api(baseURL)
  const res = await send(a, 'post', '/auth/register', { name, email: `prod-check-${name.toLowerCase().replace(/\W+/g, '-')}-${stamp}@example.com`, password: PASSWORD })
  expect(res.status(), await res.text()).toBe(201)
  return a
}

async function pickFirstFreeSlot(page: Page) {
  for (let i = 0; i < 14; i++) {
    const slots = page.getByRole('radiogroup', { name: 'Time' }).getByRole('radio')
    const empty = page.getByText('No free times on this day.')
    await expect(slots.first().or(empty)).toBeVisible({ timeout: 60_000 })
    if (await slots.count()) return slots.first()
    const days = page.getByRole('radiogroup', { name: 'Choose a day' }).getByRole('radio')
    const checked = await days.evaluateAll((els) => els.findIndex((e) => e.getAttribute('aria-checked') === 'true'))
    if (checked < (await days.count()) - 1) await days.nth(checked + 1).click()
    else await page.getByRole('button', { name: 'Later days' }).click()
  }
  throw new Error('No free slot within two weeks')
}

const state: { owner?: Page; slug?: string; businessId?: string; serviceId?: string; customers: Api[]; ownerApi?: Api } = { customers: [] }
const businessName = `Prod Check Studio ${stamp}`

test('owner registers, sets up and publishes a business', async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  const ctx = await browser.newContext({ baseURL })
  const page = await ctx.newPage()
  state.owner = page
  await page.goto('/register?next=%2Fonboarding')
  await page.getByLabel('Full name').fill('Prod Check Owner')
  await page.getByLabel('E-mail').fill(`prod-check-owner-${stamp}@example.com`)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 60_000 })
  await expectAccessible(page)

  await page.getByLabel('Business name').fill(businessName)
  await page.getByLabel('Category').selectOption({ label: 'Consulting' })
  await page.getByLabel('City').fill('Pristina')
  await page.getByRole('button', { name: 'Create business' }).click()
  await expect(page.getByRole('heading', { name: 'What can people book?' })).toBeVisible({ timeout: 60_000 })
  await page.getByLabel('Service', { exact: true }).fill('Check-up call')
  await page.getByLabel('Minutes').fill('30')
  await page.getByLabel(/^Price/).fill('20')
  await page.getByRole('button', { name: 'Save services' }).click()
  await expect(page.getByRole('heading', { name: 'When are you open?' })).toBeVisible({ timeout: 60_000 })
  await page.getByRole('checkbox', { name: 'Saturday' }).check()
  await page.getByRole('button', { name: 'Save hours' }).click()
  await expect(page.getByRole('heading', { name: 'Ready to publish' })).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Publish page' }).click()
  await expect(page.getByRole('heading', { name: 'Your page is live' })).toBeVisible({ timeout: 60_000 })
  await expectAccessible(page)

  const mine = (await (await page.request.get('/api/v1/me/businesses')).json()) as { id: string; slug: string }[]
  state.businessId = mine[0].id
  state.slug = mine[0].slug
  const pub = (await (await page.request.get(`/api/v1/businesses/${state.slug}`)).json()) as { services: { id: string }[] }
  state.serviceId = pub.services[0].id
  const csrf = (await ctx.cookies()).find((c) => c.name === 'slotter_csrf')?.value ?? ''
  state.ownerApi = { ctx: page.request, csrf }
})

test('a customer books through the site; the same time cannot be booked twice', async ({ browser, baseURL }) => {
  test.setTimeout(180_000)
  const ctx = await browser.newContext({ baseURL })
  const page = await ctx.newPage()
  await page.goto(`/register?next=${encodeURIComponent(`/b/${state.slug}`)}`)
  await page.getByLabel('Full name').fill('Prod Check Customer')
  await page.getByLabel('E-mail').fill(`prod-check-customer-${stamp}@example.com`)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('heading', { name: businessName, level: 1 })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('€20.00')).toBeVisible()
  await page.getByRole('link', { name: 'Book: Check-up call', exact: true }).click()
  const anyone = page.getByRole('button', { name: /Anyone available/ })
  if (await anyone.isVisible().catch(() => false)) await anyone.click()
  const slot = await pickFirstFreeSlot(page)
  await slot.click()
  await expectAccessible(page)
  await page.getByRole('button', { name: 'Book this time' }).click()
  await expect(page.getByRole('heading', { name: 'You’re booked' })).toBeVisible({ timeout: 60_000 })

  const mine = (await (await page.request.get('/api/v1/me/appointments')).json()) as { id: string; startsAt: string; staffId: string; version: number }[]
  expect(mine).toHaveLength(1)
  const booked = mine[0]

  // Another customer tries the same time with the same staff member: refused.
  const other = await registerApi(baseURL!, 'Second')
  state.customers.push(other)
  const dup = await send(other, 'post', '/bookings', { businessSlug: state.slug, serviceId: state.serviceId, staffId: booked.staffId, startsAt: booked.startsAt })
  expect(dup.status()).toBe(409)
  expect(((await dup.json()) as { error: { code: string } }).error.code).toBe('SLOT_UNAVAILABLE')

  // Two customers race for one free time: exactly one wins.
  const third = await registerApi(baseURL!, 'Third')
  state.customers.push(third)
  const day = booked.startsAt.slice(0, 10)
  const avail = (await (await other.ctx.get(`/api/v1/businesses/${state.slug}/availability?serviceId=${state.serviceId}&staffId=${booked.staffId}&date=${day}`)).json()) as { slots: { startsAt: string }[] }
  const target = avail.slots.find((s) => s.startsAt !== booked.startsAt)!.startsAt
  const race = await Promise.all([other, third].map((c) => send(c, 'post', '/bookings', { businessSlug: state.slug, serviceId: state.serviceId, staffId: booked.staffId, startsAt: target })))
  expect(race.map((r) => r.status()).sort()).toEqual([201, 409])

  // The customer cancels in the site; the time becomes bookable again.
  await page.goto('/me')
  await page.getByRole('link', { name: 'Check-up call' }).first().click()
  await page.getByRole('button', { name: 'Cancel appointment' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Cancel appointment' }).click()
  await expect(page.getByText('Cancelled').first()).toBeVisible({ timeout: 60_000 })
  const again = await send(other, 'post', '/bookings', { businessSlug: state.slug, serviceId: state.serviceId, staffId: booked.staffId, startsAt: booked.startsAt })
  expect(again.status()).toBe(201)

  // The owner sees the bookings in the dashboard.
  const owner = state.owner!
  await owner.goto(`/biz/${state.businessId}/appointments`)
  await expect(owner.getByText('Second').filter({ visible: true }).first()).toBeVisible({ timeout: 60_000 })

  // Clean up this customer: delete the account.
  const csrf = (await ctx.cookies()).find((c) => c.name === 'slotter_csrf')?.value ?? ''
  const del = await page.request.delete('/api/v1/account', { data: { password: PASSWORD, confirm: 'DELETE' }, headers: { 'x-csrf-token': csrf } })
  expect(del.ok()).toBe(true)
  await ctx.close()
})

test('mobile layout: navigation, business page and booking page', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  await page.goto('/')
  await page.getByRole('button', { name: /menu/i }).first().click()
  await expect(page.getByRole('link', { name: 'Find a business' }).filter({ visible: true }).first()).toBeVisible()
  await expectAccessible(page)
  for (const path of [`/b/${state.slug}`, `/b/${state.slug}/book`, '/discover', '/login']) {
    await page.goto(path)
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 60_000 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(1)
    await expectAccessible(page)
  }
  await ctx.close()
})

test.afterAll(async () => {
  // Cancel the remaining test bookings, take the business offline, delete the test accounts.
  for (const c of state.customers) {
    const list = (await (await c.ctx.get('/api/v1/me/appointments')).json()) as { id: string }[]
    for (const a of list) await send(c, 'post', `/me/appointments/${a.id}/cancel`, { reason: 'Production check clean-up' })
    await send(c, 'delete', '/account', { password: PASSWORD, confirm: 'DELETE' })
  }
  if (state.ownerApi && state.businessId) {
    await state.ownerApi.ctx.post(`/api/v1/manage/${state.businessId}/unpublish`, { headers: { 'x-csrf-token': state.ownerApi.csrf } })
    await state.ownerApi.ctx.delete('/api/v1/account', { data: { password: PASSWORD, confirm: 'DELETE' }, headers: { 'x-csrf-token': state.ownerApi.csrf } })
  }
})

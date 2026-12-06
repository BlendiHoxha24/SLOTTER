import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { expectAccessible, isMobile, signIn } from './helpers'

async function csrf(request: APIRequestContext) {
  await request.get('/api/v1/categories')
  const state = await request.storageState()
  return state.cookies.find((c) => c.name === 'slotter_csrf')?.value ?? ''
}

async function businessId(page: Page, slug: string) {
  const res = await page.request.get(`/api/v1/businesses/${slug}`)
  return ((await res.json()) as { id: string }).id
}

/** Opens a dashboard section through the navigation, as a user would on this screen size. */
async function openSection(page: Page, name: string) {
  if (isMobile(page)) await page.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name }).click()
}

test.describe('business dashboard (owner)', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'owner@demo.slotter.test')
  })

  test('every section renders without serious accessibility violations', async ({ page }) => {
    const id = await businessId(page, 'atelier-fade')
    for (const section of ['', '/calendar', '/appointments', '/customers', '/staff', '/services', '/resources', '/schedule', '/settings', '/integrations']) {
      await page.goto(`/biz/${id}${section}`)
      await expect(page.locator('main h1').first()).toBeVisible()
      await page.waitForLoadState('networkidle')
      await expectAccessible(page)
    }
  })

  test('navigation between sections works', async ({ page }) => {
    const id = await businessId(page, 'atelier-fade')
    await page.goto(`/biz/${id}`)
    await openSection(page, 'Services')
    await expect(page).toHaveURL(new RegExp(`/biz/${id}/services$`))
    await openSection(page, 'Calendar')
    await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible()
  })

  test('settings show the saved category', async ({ page }) => {
    const id = await businessId(page, 'atelier-fade')
    await page.goto(`/biz/${id}/settings`)
    await expect(page.getByLabel('Category')).toHaveValue(/[0-9a-f-]{36}/)
    await expect(page.getByLabel('Category').locator('option:checked')).toHaveText('Barbershops')
  })

  test('a new service appears on the public page and can be deleted', async ({ page }) => {
    const id = await businessId(page, 'atelier-fade')
    const name = `E2E service ${Date.now()}`
    await page.goto(`/biz/${id}/services`)
    await page.getByRole('button', { name: 'Add service' }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Name', { exact: true }).fill(name)
    await dialog.getByLabel('Duration (minutes)').fill('25')
    await dialog.getByLabel(/^Price/).fill('9.50')
    await dialog.getByRole('checkbox', { name: 'Dren' }).check()
    await dialog.getByRole('button', { name: /Save|Add service/ }).last().click()
    await expect(page.getByText(name)).toBeVisible()

    await page.goto('/b/atelier-fade')
    await expect(page.getByText(name)).toBeVisible()
    await expect(page.getByText('€9.50')).toBeVisible()

    await page.goto(`/biz/${id}/services`)
    await page.getByRole('button', { name: `Delete ${name}` }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Delete/ }).click()
    await expect(page.getByText(name)).toHaveCount(0)
  })
})

test('manual-confirmation business: owner confirms a pending request', async ({ page, playwright, baseURL }) => {
  // A customer requests a time through the API.
  const customer = await playwright.request.newContext({ baseURL })
  const token = await csrf(customer)
  const stamp = Date.now()
  const email = `e2e-pending-${stamp}@example.test`
  const patient = `Pending Patient ${stamp}`
  const reg = await customer.post('/api/v1/auth/register', { headers: { 'x-csrf-token': token }, data: { name: patient, email, password: 'e2e-password-42' } })
  expect(reg.ok()).toBeTruthy()
  const biz = await (await customer.get('/api/v1/businesses/dental-studio-gashi')).json()
  const serviceId = biz.services[0].id as string
  let booked = false
  for (let d = 1; d <= 21 && !booked; d++) {
    const date = new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10)
    const av = await (await customer.get(`/api/v1/businesses/dental-studio-gashi/availability?serviceId=${serviceId}&staffId=any&date=${date}`)).json()
    if (!av.slots.length) continue
    const res = await customer.post('/api/v1/bookings', { headers: { 'x-csrf-token': await csrf(customer) }, data: { businessSlug: 'dental-studio-gashi', serviceId, staffId: 'any', startsAt: av.slots[av.slots.length - 1].startsAt } })
    expect(res.status()).toBe(201)
    expect((await res.json()).status).toBe('PENDING')
    booked = true
  }
  expect(booked).toBeTruthy()

  await signIn(page, 'clinic@demo.slotter.test')
  // Searched by name: a busy clinic has more pending requests than fit on one page.
  await page.goto(`/biz/${biz.id}/appointments?status=PENDING&q=${encodeURIComponent(patient)}`)
  await page.getByText(patient).filter({ visible: true }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByText('Appointment confirmed').first()).toBeVisible()

  // The customer sees the confirmation.
  await expect.poll(async () => (await (await customer.get('/api/v1/me/appointments?scope=upcoming')).json())[0]?.status).toBe('CONFIRMED')
  const mine = await (await customer.get('/api/v1/me/appointments?scope=upcoming')).json()
  // Clean up: the customer cancels so the slot is free for later runs.
  await customer.post(`/api/v1/me/appointments/${mine[0].id}/cancel`, { headers: { 'x-csrf-token': await csrf(customer) }, data: {} })
  await customer.dispose()
})

test('staff member only sees their part of the dashboard', async ({ page }) => {
  await signIn(page, 'barber@demo.slotter.test')
  const id = await businessId(page, 'atelier-fade')
  await page.goto(`/biz/${id}`)
  if (isMobile(page)) await page.getByRole('button', { name: 'Open menu' }).click()
  const nav = page.getByRole('navigation', { name: 'Sections' })
  await expect(nav.getByRole('link', { name: 'Calendar' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Settings' })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'Staff' })).toHaveCount(0)
  // The API refuses owner-only data even when the URL is typed in.
  const res = await page.request.get(`/api/v1/manage/${id}/stats`)
  expect(res.status()).toBe(403)
})

test('a customer cannot open another business dashboard', async ({ page }) => {
  await signIn(page, 'customer@demo.slotter.test')
  const id = await businessId(page, 'atelier-fade')
  await page.goto(`/biz/${id}`)
  await expect(page.getByText(/not found|no access|cannot/i).first()).toBeVisible()
  expect((await page.request.get(`/api/v1/manage/${id}`)).status()).toBe(404)
})

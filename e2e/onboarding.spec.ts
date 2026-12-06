import { expect, test } from '@playwright/test'
import { expectAccessible, registerNew } from './helpers'

test('a new owner sets up, publishes and receives a booking page', async ({ page }) => {
  await registerNew(page, '/onboarding')
  await expect(page).toHaveURL(/\/onboarding$/)
  await expectAccessible(page)

  const name = `E2E Studio ${Date.now()}`
  await page.getByLabel('Business name').fill(name)
  await page.getByLabel('Category').selectOption({ label: 'Massage studios' })
  await page.getByLabel('City').fill('Prizren')
  await page.getByRole('button', { name: 'Create business' }).click()

  await expect(page.getByRole('heading', { name: 'What can people book?' })).toBeVisible()
  await page.getByLabel('Service', { exact: true }).fill('Back massage')
  await page.getByLabel('Minutes').fill('45')
  await page.getByLabel(/^Price/).fill('25')
  await page.getByRole('button', { name: 'Save services' }).click()

  await expect(page.getByRole('heading', { name: 'When are you open?' })).toBeVisible()
  await page.getByRole('checkbox', { name: 'Saturday' }).check()
  await page.getByRole('button', { name: 'Save hours' }).click()

  await expect(page.getByRole('heading', { name: 'Ready to publish' })).toBeVisible()
  await page.getByRole('button', { name: 'Publish page' }).click()
  await expect(page.getByRole('heading', { name: 'Your page is live' })).toBeVisible()

  await page.getByRole('link', { name: 'View public page' }).click()
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
  await expect(page.getByText('Back massage')).toBeVisible()
  await expect(page.getByText('€25.00')).toBeVisible()

  // The new owner lands in their own dashboard.
  await page.goto('/me')
  await page.goto(page.url().replace('/me', '/onboarding'))
  await expect(page.getByText('You already have a business')).toBeVisible()

  // Clean up: take the test business off the public listings again.
  const csrf = (await page.context().cookies()).find((c) => c.name === 'slotter_csrf')?.value ?? ''
  const mine = (await (await page.request.get('/api/v1/me/businesses')).json()) as { id: string }[]
  for (const b of mine) {
    const res = await page.request.post(`/api/v1/manage/${b.id}/unpublish`, { headers: { 'x-csrf-token': csrf } })
    expect(res.ok()).toBe(true)
  }
})

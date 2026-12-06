import { expect, test } from '@playwright/test'
import { expectAccessible, registerNew, signIn } from './helpers'

test('admin pages render and are accessible', async ({ page }) => {
  await signIn(page, 'admin@demo.slotter.test')
  for (const path of ['/admin', '/admin/users', '/admin/businesses', '/admin/categories', '/admin/audit']) {
    await page.goto(path)
    await expect(page.locator('main h1').first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expectAccessible(page)
  }
  await page.goto('/admin/users')
  await page.getByPlaceholder('Name or e-mail').fill('owner@demo')
  await page.getByPlaceholder('Name or e-mail').press('Enter')
  await expect(page.getByText('owner@demo.slotter.test').filter({ visible: true }).first()).toBeVisible()
  await expect(page.getByText('customer@demo.slotter.test').filter({ visible: true })).toHaveCount(0)
})

test('non-admins cannot use the admin panel', async ({ page }) => {
  await signIn(page, 'customer@demo.slotter.test')
  await page.goto('/admin')
  await expect(page).not.toHaveURL(/\/admin/)
  expect((await page.request.get('/api/v1/admin/stats')).status()).toBe(403)
})

test('account: edit profile, change password, export data and delete the account', async ({ page }) => {
  const email = await registerNew(page)
  await page.goto('/me/profile')
  await expectAccessible(page)

  await page.getByLabel('Full name').fill('Renamed Person')
  await page.getByRole('button', { name: 'Save details' }).click()
  await expect(page.getByLabel('Full name')).toHaveValue('Renamed Person')

  await page.getByLabel('Current password').fill('e2e-password-42')
  await page.getByLabel('New password').fill('new-e2e-password-7')
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText(/password (was )?changed|signed out/i).first()).toBeVisible()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download my data' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/\.json$/)

  await page.getByRole('button', { name: 'Delete my account' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/password/i).fill('new-e2e-password-7')
  await dialog.getByLabel(/DELETE/).fill('DELETE')
  await dialog.getByRole('button', { name: /Delete/ }).last().click()
  await expect(page).toHaveURL(/\/$/)

  // The old credentials no longer work.
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Password', { exact: true }).fill('new-e2e-password-7')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/login/)
})

test('notifications page lists notifications and marks them read', async ({ page }) => {
  await signIn(page, 'owner@demo.slotter.test')
  await page.goto('/notifications')
  await expect(page.locator('main h1').first()).toBeVisible()
  await expectAccessible(page)
  const markAll = page.getByRole('button', { name: /Mark all (as )?read/ })
  if (await markAll.isEnabled().catch(() => false)) {
    await markAll.click()
    await expect(markAll).toBeDisabled()
  }
})

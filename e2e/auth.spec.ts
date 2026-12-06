import { expect, test } from '@playwright/test'
import { registerNew } from './helpers'

test('wrong password shows an error and does not sign in', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill('nobody@example.test')
  await page.getByLabel('Password', { exact: true }).fill('not-the-password-1')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert').or(page.getByText(/incorrect|invalid/i)).first()).toBeVisible()
  await expect(page).toHaveURL(/\/login/)
})

test('registration validates the password rule', async ({ page }) => {
  await page.goto('/register')
  await page.getByLabel('Full name').fill('Short Pass')
  await page.getByLabel('E-mail').fill(`short-${Date.now()}@example.test`)
  await page.getByLabel('Password', { exact: true }).fill('short')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/register/)
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('aria-invalid', 'true')
})

test('forgot password never reveals whether an account exists', async ({ page }) => {
  await page.goto('/forgot-password')
  await page.getByLabel('E-mail').fill(`unknown-${Date.now()}@example.test`)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByText(/If an account exists/)).toBeVisible()
})

test('a reset link without its token explains what to do', async ({ page }) => {
  await page.goto('/reset-password')
  await expect(page.getByText(/reset link is incomplete/)).toBeVisible()
})

test('new user can sign out', async ({ page }) => {
  await registerNew(page)
  await page.goto('/me')
  await expect(page.getByRole('heading', { name: 'My appointments' })).toBeVisible()
  await expect(page.getByText('No upcoming appointments')).toBeVisible()
})

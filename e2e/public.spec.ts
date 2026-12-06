import { expect, test } from '@playwright/test'
import { expectAccessible, isMobile } from './helpers'

test.describe('public site', () => {
  for (const path of ['/', '/discover', '/b/atelier-fade', '/for-business', '/pricing', '/faq', '/contact', '/privacy', '/login', '/register', '/forgot-password']) {
    test(`${path} renders and has no serious accessibility violations`, async ({ page }) => {
      await page.goto(path)
      await expect(page.locator('h1').first()).toBeVisible()
      await page.waitForLoadState('networkidle')
      await expectAccessible(page)
    })
  }

  test('search from the home page filters businesses', async ({ page }) => {
    await page.goto('/')
    await page.getByPlaceholder('Haircut, dentist, massage…').fill('dental')
    await page.getByRole('button', { name: 'Find a time' }).click()
    await expect(page).toHaveURL(/\/discover\?q=dental/)
    await expect(page.getByRole('link', { name: 'Dental Studio Gashi' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Atelier Fade' })).toHaveCount(0)
  })

  test('category filter and empty state', async ({ page }) => {
    await page.goto('/discover?q=zzzz-no-such-business')
    await expect(page.getByText('No business matches these filters.')).toBeVisible()
    await page.getByRole('button', { name: 'Clear filters' }).first().click()
    await expect(page.getByRole('link', { name: 'Atelier Fade' })).toBeVisible()
  })

  test('unknown pages show a not-found page', async ({ page }) => {
    await page.goto('/this/does/not/exist')
    await expect(page.getByRole('heading', { name: 'There is no page here' })).toBeVisible()
  })

  test('unknown business shows a friendly message', async ({ page }) => {
    await page.goto('/b/no-such-business-xyz')
    await expect(page.getByText('This business is not available')).toBeVisible()
  })

  test('main navigation works on every screen size', async ({ page }) => {
    await page.goto('/')
    if (isMobile(page)) {
      await page.getByRole('button', { name: 'Menu' }).click()
      await page.locator('#mobile-menu').getByRole('link', { name: 'Pricing' }).click()
    } else {
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Pricing' }).click()
    }
    await expect(page).toHaveURL(/\/pricing$/)
    await expect(page.getByRole('heading', { name: 'Pricing', level: 1 })).toBeVisible()
    await expect(page.getByText(/no payment step/i)).toBeVisible()
  })

  test('protected pages send signed-out visitors to sign in', async ({ page }) => {
    await page.goto('/me')
    await expect(page).toHaveURL(/\/login\?next=%2Fme/)
  })
})

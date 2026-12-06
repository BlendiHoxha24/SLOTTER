import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

export const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? 'demo-pass-2026'

/**
 * Signs in through the UI once per account and reuses that session afterwards: the API allows
 * only 10 sign-ins per minute per address, and a full run would otherwise hit that limit.
 */
export async function signIn(page: Page, email: string, password = DEMO_PASSWORD) {
  const file = `test-results/.auth/${email.replace(/[^a-z0-9]+/gi, '_')}.json`
  if (existsSync(file)) {
    await page.context().addCookies(JSON.parse(readFileSync(file, 'utf8')))
    const me = await page.request.get('/api/v1/auth/me')
    if (me.ok() && ((await me.json()) as { email: string }).email === email) return
    await page.context().clearCookies()
  }
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).not.toHaveURL(/\/login/)
  mkdirSync('test-results/.auth', { recursive: true })
  writeFileSync(file, JSON.stringify(await page.context().cookies()))
}

export async function registerNew(page: Page, next?: string) {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.test`
  await page.goto(next ? `/register?next=${encodeURIComponent(next)}` : '/register')
  await page.getByLabel('Full name').fill('E2E Customer')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Password', { exact: true }).fill('e2e-password-42')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).not.toHaveURL(/\/register/)
  return email
}

/** Fails on serious or critical WCAG A/AA violations. */
export async function expectAccessible(page: Page) {
  // Let entrance fades finish: mid-fade text has lower contrast than the finished screen.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))))
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`)).toEqual([])
}

export const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1440) < 768

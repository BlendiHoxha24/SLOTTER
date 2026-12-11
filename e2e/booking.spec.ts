import { expect, test, type Page } from '@playwright/test'
import { expectAccessible, registerNew } from './helpers'

/**
 * Moves through the day strip until a day with free times shows up; returns the first slot.
 * `skipFirstDay` starts from the day after the one shown first (normally today), so the booking is
 * outside the business's change window and can still be cancelled online, whatever the time of day.
 */
async function pickFirstFreeSlot(page: Page, { skipFirstDay = false } = {}) {
  if (skipFirstDay) {
    const days = page.getByRole('radiogroup', { name: 'Choose a day' }).getByRole('radio')
    await expect(days.first()).toBeVisible()
    const checked = await days.evaluateAll((els) => els.findIndex((e) => e.getAttribute('aria-checked') === 'true'))
    await days.nth(checked + 1).click()
  }
  for (let i = 0; i < 14; i++) {
    const slots = page.getByRole('radiogroup', { name: 'Time' }).getByRole('radio')
    const empty = page.getByText('No free times on this day.')
    await expect(slots.first().or(empty)).toBeVisible()
    if (await slots.count()) return slots.first()
    const days = page.getByRole('radiogroup', { name: 'Choose a day' }).getByRole('radio')
    const checked = await days.evaluateAll((els) => els.findIndex((e) => e.getAttribute('aria-checked') === 'true'))
    if (checked < (await days.count()) - 1) await days.nth(checked + 1).click()
    else await page.getByRole('button', { name: 'Later days' }).click()
  }
  throw new Error('No free slot within two weeks')
}

test('a new customer books, sees, and cancels an appointment', async ({ page }) => {
  await registerNew(page, '/b/atelier-fade')
  await expect(page).toHaveURL(/\/b\/atelier-fade$/)
  await page.getByRole('link', { name: 'Book: Haircut', exact: true }).click()

  await page.getByRole('button', { name: /Anyone available/ }).click()
  const slot = await pickFirstFreeSlot(page, { skipFirstDay: true })
  const slotLabel = (await slot.textContent())!.trim()
  await slot.click()
  await expect(slot).toHaveAttribute('aria-checked', 'true')
  await expectAccessible(page)

  await page.getByLabel('Note for the business').fill('E2E test booking')
  await page.getByRole('button', { name: 'Book this time' }).click()
  await expect(page.getByRole('heading', { name: 'You’re booked' })).toBeVisible()
  await expect(page.getByText(slotLabel, { exact: false })).toBeVisible()

  await page.getByRole('link', { name: 'View appointment' }).click()
  await expect(page.getByRole('heading', { name: 'Haircut', level: 1 })).toBeVisible()
  await expect(page.getByText('Confirmed').first()).toBeVisible()
  await expectAccessible(page)

  await page.getByRole('button', { name: 'Cancel appointment' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/Reason/).fill('Plans changed')
  await dialog.getByRole('button', { name: 'Cancel appointment' }).click()
  await expect(page.getByText('Cancelled').first()).toBeVisible()

  await page.goto('/me?scope=past')
  await expect(page.getByRole('link', { name: 'Haircut' }).first()).toBeVisible()
})

test('choosing a time while signed out keeps the choice through sign-up', async ({ page }) => {
  await page.goto('/b/atelier-fade/book')
  await page.getByRole('button', { name: /^Haircut\b/ }).first().click()
  await page.getByRole('button', { name: /Anyone available/ }).click()
  const slot = await pickFirstFreeSlot(page)
  await slot.click()
  await page.getByRole('link', { name: 'Create account' }).last().click()
  await expect(page).toHaveURL(/\/register\?next=/)
  await page.getByLabel('Full name').fill('E2E Later')
  await page.getByLabel('E-mail').fill(`e2e-later-${Date.now()}@example.test`)
  await page.getByLabel('Password', { exact: true }).fill('e2e-password-42')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/b\/atelier-fade\/book\?.*time=/)
  await expect(page.getByRole('button', { name: 'Book this time' })).toBeVisible()
})

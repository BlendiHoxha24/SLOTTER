import { expect, test } from '@playwright/test'
import { expectAccessible, signIn } from './helpers'

test('a signed-out person opens a staff invite, creates an account and joins the team', async ({ page, browser, baseURL }) => {
  await signIn(page, 'owner@demo.slotter.test')
  const csrf = (await page.context().cookies()).find((c) => c.name === 'slotter_csrf')?.value ?? ''
  const headers = { 'x-csrf-token': csrf }
  const id = ((await (await page.request.get('/api/v1/businesses/atelier-fade')).json()) as { id: string }).id
  const staffName = `Invitee ${Date.now()}`
  const staff = await page.request.post(`/api/v1/manage/${id}/staff`, { headers, data: { displayName: staffName } })
  expect(staff.ok()).toBe(true)
  const staffId = ((await staff.json()) as { id: string }).id
  // Keep the demo business's public team unchanged.
  await page.request.patch(`/api/v1/manage/${id}/staff/${staffId}`, { headers, data: { isActive: false } })
  const invite = (await (await page.request.post(`/api/v1/manage/${id}/staff/${staffId}/invite`, { headers })).json()) as { url: string }
  const link = new URL(invite.url)
  expect(link.pathname).toBe('/invite')
  expect(link.search).toBe('')

  const ctx = await browser.newContext({ baseURL })
  const guest = await ctx.newPage()
  await guest.goto(`/invite${link.hash}`)
  await expect(guest.getByRole('heading', { name: 'You were invited to join a team' })).toBeVisible()
  // The token leaves the address bar immediately.
  await expect(guest).toHaveURL(/\/invite$/)
  await expectAccessible(guest)

  await guest.getByRole('main').getByRole('link', { name: 'Create account' }).click()
  await guest.getByLabel('Full name').fill('E2E Invitee')
  await guest.getByLabel('E-mail').fill(`e2e-invitee-${Date.now()}@example.test`)
  await guest.getByLabel('Password', { exact: true }).fill('e2e-password-42')
  await guest.getByRole('button', { name: 'Create account' }).click()

  await expect(guest.getByRole('heading', { name: 'Join Atelier Fade' })).toBeVisible()
  await guest.getByRole('button', { name: 'Accept and open the dashboard' }).click()
  await expect(guest).toHaveURL(new RegExp(`/biz/${id}`))
  await ctx.close()

  // The link works once only.
  expect((await page.request.post('/api/v1/invites/preview', { headers, data: { token: new URLSearchParams(link.hash.slice(1)).get('token') } })).status()).toBe(404)
})

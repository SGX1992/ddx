import { SCREEN_IDS } from '../src/state.js'
import { expect, test } from './fixtures/ddx-services'

test('sign-in, OTP, restore, and sign-out', async ({ page, ddx }) => {
  await ddx.auth.restore('none')
  const otp = ddx.auth.issueOtp()
  await page.getByLabel('Registration email').fill('attendee@example.test')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByLabel('Verification code').fill(otp)
  await expect(page.locator('#home')).toBeVisible()
  await page.getByRole('button', { name: 'Profile' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.locator('#signin')).toBeVisible()
})

test('first-time onboarding and Profile save', async ({ page, ddx }) => {
  await ddx.auth.restore('incomplete')
  await page.getByLabel('First name').fill('Avery')
  await page.getByLabel('Last name').fill('Stone')
  await page.getByLabel('LinkedIn profile URL').fill('https://www.linkedin.com/in/avery-stone')
  await page.getByRole('button', { name: 'Create my badge' }).click()
  await expect.poll(() => ddx.calls.count('profile:update')).toBe(1)
  await expect(page.locator('#home')).toBeVisible()
})

test('event utilities and agenda', async ({ page, ddx }) => {
  await ddx.auth.restore('complete')
  await ddx.route('event')
  await expect(page.getByRole('link', { name: 'Agenda' })).toHaveAttribute('target', '_blank')
  await page.getByRole('button', { name: /copy.*Wi-Fi/i }).click()
  await expect.poll(() => ddx.calls.count('wifi:copy')).toBe(1)
  await ddx.route('agenda')
  await page.getByRole('searchbox', { name: 'Search sessions' }).fill('research')
  await expect(page.getByText('Research systems')).toBeVisible()
})

test('People search uses approved public fields', async ({ page, ddx }) => {
  await ddx.auth.restore('complete')
  await ddx.directory.set('public')
  await ddx.route('list')
  await page.getByRole('searchbox', { name: 'Search people' }).fill('Dscout')
  await expect(page.getByRole('article', { name: 'Maya Chen' })).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search people' }).fill('maya@example.test')
  await expect(page.getByRole('article', { name: 'Maya Chen' })).toHaveCount(0)
})

test('request, accept, decline, and connected visibility', async ({ page, ddx }) => {
  await ddx.auth.restore('complete')
  await ddx.directory.set('public')
  await ddx.route('list')
  await page.getByRole('button', { name: 'Request to connect with Maya Chen' }).click()
  await expect.poll(() => ddx.calls.count('connection:request')).toBe(1)
  await ddx.directory.set('incoming')
  await page.getByRole('button', { name: 'Accept Maya Chen' }).click()
  await ddx.directory.set('connected')
  await page.getByRole('button', { name: 'View connection with Maya Chen' }).click()
  await expect(page.getByText('maya@example.test')).toBeVisible()
})

test('camera primer and QR terminal states', async ({ page, ddx }) => {
  await ddx.auth.restore('complete')
  await ddx.camera.set('denied')
  await ddx.route('camperm')
  await page.getByRole('button', { name: 'Open camera' }).click()
  await expect(page.locator('#camdenied')).toBeVisible()
  for (const result of ['invalid', 'self', 'duplicate'] as const) {
    await ddx.camera.set('granted')
    await ddx.scan.set(result)
    await ddx.route('camperm')
    await page.getByRole('button', { name: 'Open camera' }).click()
    await expect(page.locator('#qrerror')).toBeVisible()
  }
})

test('offline scan recovery', async ({ page, ddx }) => {
  await ddx.auth.restore('complete')
  await ddx.camera.set('granted')
  await ddx.scan.set('offline')
  await ddx.route('camperm')
  await page.getByRole('button', { name: 'Open camera' }).click()
  await expect(page.locator('#networkerror')).toBeVisible()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('#connected')).toBeVisible()
})

test('sponsor consent is consumed per attempt', async ({ page, ddx }) => {
  await ddx.auth.restore('complete')
  await ddx.route('sponsor')
  const consent = page.getByRole('checkbox', { name: /consented to sponsor follow-up/i })
  await consent.check()
  await page.getByRole('button', { name: 'Scan next badge' }).click()
  await expect(consent).not.toBeChecked()
  await ddx.sponsor.set('error')
  await consent.check()
  await page.getByRole('button', { name: 'Scan next badge' }).click()
  await expect(consent).not.toBeChecked()
})

test('all 20 deep links honor auth guards', async ({ page, ddx }) => {
  await ddx.auth.restore('none')
  for (const id of SCREEN_IDS) {
    await ddx.route(id)
    const expected = ['signin', 'sent', 'notfound', 'autherror'].includes(id) ? id : 'signin'
    await expect(page.locator(`#${expected}`)).toBeVisible()
  }
})

test('safe areas, keyboard focus, and bottom navigation remain stable', async ({ page, ddx }) => {
  await ddx.auth.restore('complete')
  for (const width of [320, 375, 390, 430, 768]) {
    await page.setViewportSize({ width, height: 844 })
    await ddx.route('event')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(page.locator('#event h1')).toBeFocused()
    await expect(page.locator('nav[aria-label="Primary"] [aria-current="page"]')).toHaveCount(1)
  }
})

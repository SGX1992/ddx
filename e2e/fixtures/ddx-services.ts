import { test as base, expect } from '@playwright/test'
import { randomInt } from 'node:crypto'

export type DdxE2eControls = {
  auth: { restore(user: 'none' | 'incomplete' | 'complete'): Promise<void>; issueOtp(): string }
  directory: { set(state: 'empty' | 'public' | 'incoming' | 'connected'): Promise<void> }
  scan: { set(result: 'valid' | 'invalid' | 'self' | 'duplicate' | 'offline'): Promise<void> }
  camera: { set(result: 'granted' | 'denied'): Promise<void> }
  sponsor: { set(result: 'success' | 'error'): Promise<void> }
  route(screen: string): Promise<void>
  calls: { count(name: string): Promise<number>; last(name: string): Promise<unknown> }
}

export const test = base.extend<{ ddx: DdxE2eControls }>({
  ddx: async ({ page }, use) => {
    await page.route('**/auth/v1/**', (route) => route.abort())
    await page.route('**/rest/v1/**', (route) => route.abort())
    await page.route('**/functions/v1/connect-qr', (route) => route.abort())
    await page.goto('/e2e/harness.html')
    await page.waitForFunction(() => Boolean(window.__DDX_HARNESS__))
    let otp = ''
    const call = (method: string, value?: unknown) => page.evaluate(({ method, value }) => {
      const harness = window.__DDX_HARNESS__ as unknown as Record<string, (...args: unknown[]) => unknown>
      return harness[method](...(value === undefined ? [] : [value]))
    }, { method, value })
    await use({
      auth: { restore: (value) => call('authRestore', value).then(() => undefined), issueOtp: () => (otp = String(randomInt(100000, 1000000))) },
      directory: { set: (value) => call('directorySet', value).then(() => undefined) },
      scan: { set: (value) => call('scanSet', value).then(() => undefined) }, camera: { set: (value) => call('cameraSet', value).then(() => undefined) }, sponsor: { set: (value) => call('sponsorSet', value).then(() => undefined) },
      route: (value) => call('route', value).then(() => undefined),
      calls: { count: (name) => call('count', name) as Promise<number>, last: (name) => call('last', name) },
    })
    otp = ''
  },
})

export { expect }

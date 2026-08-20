export const SCREEN_IDS: readonly [
  'signin', 'sent', 'notfound', 'qrteaser', 'connecting',
  'autherror', 'networkerror', 'qrerror', 'camdenied', 'onboard',
  'camperm', 'home', 'agenda', 'event', 'scan',
  'connected', 'sponsor', 'list', 'detail', 'settings',
]
export type ScreenId = (typeof SCREEN_IDS)[number]
export function resolveInitialScreen(input: {
  hash: string; session: unknown; profileComplete: boolean; pendingScan: unknown
}): ScreenId

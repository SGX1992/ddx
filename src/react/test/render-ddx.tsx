import { render } from '@testing-library/react'
import { vi } from 'vitest'

import type { ScreenId } from '../../state.js'
import { App } from '../app'
import type { DdxActions, ReviewScenario } from '../actions'
import type { ControllerBridge } from '../controller-bridge'
import type { SafeUiError } from '../model'
import { createReactViewStore } from '../view-store'

type RenderDdxOptions = {
  error?: SafeUiError | null
  reviewMenuOpen?: boolean
  reviewMode?: boolean
  screen?: ScreenId
}

const REVIEW_ROUTES: Readonly<Record<ReviewScenario, ScreenId>> = {
  'camera-denied': 'camdenied',
  'cold-scan': 'qrteaser',
  'duplicate-scan': 'qrerror',
  'expired-code': 'autherror',
  'guest-not-found': 'notfound',
  'invalid-qr': 'qrerror',
  'offline-save': 'networkerror',
  'people-empty': 'list',
  'self-scan': 'qrerror',
  sponsor: 'sponsor',
}

export function renderDdx({
  error = null,
  reviewMenuOpen = false,
  reviewMode = false,
  screen = 'signin',
}: RenderDdxOptions = {}) {
  const store = createReactViewStore()

  const actions = {
    route: vi.fn((nextScreen: ScreenId) => store.views.showScreen(nextScreen)),
    requestOtp: vi.fn(() => null),
    verifyOtp: vi.fn(() => null),
    saveProfile: vi.fn(async () => {}),
    finishOnboarding: vi.fn(async () => {}),
    openProfile: vi.fn(),
    closeProfile: vi.fn(),
    signOut: vi.fn(async () => {}),
    setAgendaQuery: vi.fn(),
    setAgendaFilter: vi.fn(),
    toggleAgenda: vi.fn(),
    setPeopleQuery: vi.fn(),
    openPerson: vi.fn(),
    togglePersonTag: vi.fn(),
    updateNote: vi.fn(),
    copyContact: vi.fn(),
    emailPerson: vi.fn(),
    requestConnection: vi.fn(async () => {}),
    respondToConnection: vi.fn(async () => {}),
    copyWifi: vi.fn(async () => {}),
    startCamera: vi.fn(async () => {}),
    leaveScanner: vi.fn(),
    retryPendingScan: vi.fn(async () => {}),
    setSponsorConsent: vi.fn(),
    startSponsorScan: vi.fn(async () => {}),
    exitSponsor: vi.fn(),
    setSponsorNotesVisible: vi.fn(),
    openReviewMenu: vi.fn(() => store.views.openDialog()),
    closeReviewMenu: vi.fn(() => store.views.closeDialog()),
    setReviewScenario: vi.fn((scenario: ReviewScenario) => {
      store.views.closeDialog()
      store.views.showScreen(REVIEW_ROUTES[scenario])
    }),
  } satisfies DdxActions

  const bridge: ControllerBridge = {
    store,
    actions,
    start: vi.fn(async () => {}),
    destroy: vi.fn(),
    bindCameraVideo: vi.fn(),
    renderMyQr: vi.fn(async () => {}),
  }

  store.views.showScreen(screen)
  store.views.showError(error)
  store.views.setReviewMode(reviewMode)
  if (reviewMenuOpen) store.views.openDialog()

  return {
    actions,
    bridge,
    store,
    ...render(<App bridge={bridge} />),
  }
}

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ScreenId } from '../../src/state.js'
import { App } from '../../src/react/app'
import type { DdxActions, ProfileInput } from '../../src/react/actions'
import type { ControllerBridge } from '../../src/react/controller-bridge'
import type { ProfileView } from '../../src/react/model'
import { createReactViewStore } from '../../src/react/view-store'

type Deferred<T> = {
  promise: Promise<T>
  reject(reason?: unknown): void
  resolve(value: T): void
}

type IdentityOptions = {
  actions?: Partial<DdxActions>
  email?: string
  profile?: Partial<ProfileView> | null
  screen?: ScreenId
}

type ReactFiber = {
  alternate?: ReactFiber | null
  elementType?: { name?: string } | null
  memoizedState?: ReactHook | null
  return?: ReactFiber | null
}

type ReactHook = {
  memoizedState?: unknown
  next?: ReactHook | null
}

const PROFILE: ProfileView = {
  id: 'attendee-1',
  displayName: 'Gauravi Linjara',
  firstName: 'Gauravi',
  lastName: 'Linjara',
  jobTitle: 'Product designer',
  company: null,
  location: null,
  avatarUrl: null,
  conversationPrompt: null,
  linkedinUrl: 'https://www.linkedin.com/in/gauravi',
  profileTags: ['product design', 'UI strategist'],
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve
    reject = nextReject
  })
  return { promise, reject, resolve }
}

function componentFiber(element: Element, componentName: string): ReactFiber {
  const fiberKey = Object.getOwnPropertyNames(element)
    .find((property) => property.startsWith('__reactFiber$'))
  let fiber = fiberKey
    ? (element as unknown as Record<string, ReactFiber>)[fiberKey]
    : null
  while (fiber && fiber.elementType?.name !== componentName) fiber = fiber.return ?? null
  if (!fiber) throw new Error(`${componentName} fiber is unavailable`)
  return fiber
}

function countHookSecretCopies(fiber: ReactFiber, secret: string): number {
  const visited = new Set<unknown>()
  let copies = 0
  const inspect = (value: unknown) => {
    if (typeof value === 'string') {
      if (value.includes(secret)) copies += 1
      return
    }
    if (!value || typeof value !== 'object' || visited.has(value)) return
    visited.add(value)
    for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value))) {
      if ('value' in descriptor) inspect(descriptor.value)
    }
  }
  for (const candidate of [fiber, fiber.alternate]) {
    let hook = candidate?.memoizedState
    while (hook) {
      inspect(hook.memoizedState)
      hook = hook.next
    }
  }
  return copies
}

function contrastRatio(foreground: string, background: string): number {
  const luminance = (hex: string) => {
    const channels = hex.match(/[\da-f]{2}/gi)?.map((channel) => Number.parseInt(channel, 16) / 255)
    if (!channels || channels.length !== 3) throw new Error(`Invalid color: ${hex}`)
    const [red, green, blue] = channels.map((channel) => (
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    ))
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  }
  const lighter = Math.max(luminance(foreground), luminance(background))
  const darker = Math.min(luminance(foreground), luminance(background))
  return (lighter + 0.05) / (darker + 0.05)
}

function renderIdentity({
  actions: actionOverrides = {},
  email = '',
  profile = null,
  screen: screenId = 'signin',
}: IdentityOptions = {}) {
  const store = createReactViewStore()
  const actions = {
    route: vi.fn((nextScreen: ScreenId) => store.views.showScreen(nextScreen)),
    requestOtp: vi.fn(() => null),
    verifyOtp: vi.fn(() => null),
    saveProfile: vi.fn(async (_input: ProfileInput) => null),
    finishOnboarding: vi.fn(async (_input: ProfileInput) => null),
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
    openReviewMenu: vi.fn(),
    closeReviewMenu: vi.fn(),
    setReviewScenario: vi.fn(),
    ...actionOverrides,
  } satisfies DdxActions
  const bridge: ControllerBridge = {
    actions,
    store,
    start: vi.fn(async () => {}),
    destroy: vi.fn(),
    bindCameraVideo: vi.fn(),
    renderMyQr: vi.fn(async () => {}),
  }

  store.views.renderAuth({ email, profile })
  store.views.showScreen(screenId)

  return { actions, bridge, store, ...render(<App bridge={bridge} />) }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('DDX identity flows', () => {
  it('uses the supplied DDX logo in the sign-in header', () => {
    renderIdentity()

    const logo = screen.getByRole('img', { name: 'DDX' })

    expect(logo.tagName).toBe('IMG')
    expect(logo).toHaveAttribute('src', '/assets/ddx-logo.webp')
    expect(logo).toHaveClass('h-[30px]', 'w-[92px]', 'invert')
  })

  it('preserves the original black sign-in composition and clear button states', async () => {
    const user = userEvent.setup()
    renderIdentity()

    const heading = screen.getByRole('heading', { name: 'Collect the room. San Diego ’26' })
    const form = screen.getByRole('form', { name: 'DDX registration sign in' })
    const email = screen.getByLabelText('Registration email')
    const continueButton = screen.getByRole('button', { name: 'Continue' })
    const alternateButton = screen.getByRole('button', { name: 'Ticket booked under someone else’s name?' })
    const css = readFileSync(resolve('src/react/styles/globals.css'), 'utf8')

    expect(heading).toHaveClass('text-[42px]', 'font-bold')
    expect(heading).not.toHaveClass('font-extrabold')
    expect(form).toHaveClass('ddx-entry-form')
    expect(form).not.toHaveClass('bg-background')
    expect(email).toHaveClass('ddx-entry-input')
    expect(continueButton).toHaveClass('ddx-entry-primary')
    expect(continueButton).toBeDisabled()
    expect(alternateButton).toHaveAttribute('data-ddx-variant', 'ghost')
    expect(css).toMatch(/\.ddx-entry-primary:not\(:disabled\)::before\s*{[^}]*background:\s*var\(--ddx-yellow\) !important;/s)
    expect(css).toMatch(/\.ddx-entry-primary:disabled\s*{[^}]*opacity:\s*\.52;/s)

    await user.type(email, 'person@example.test')
    expect(continueButton).toBeEnabled()
  })

  it('preserves the original compact DDX profile field focus treatment', () => {
    renderIdentity({ profile: PROFILE, screen: 'settings' })
    const firstName = screen.getByLabelText('First name')
    const fieldRow = firstName.parentElement?.parentElement
    const css = readFileSync(resolve('src/react/styles/globals.css'), 'utf8')
    const focusRule = css.match(/\.ddx-profile-control:focus-visible\s*{([^}]*)}/s)?.[1] ?? ''
    const rowRule = css.match(/\.ddx-profile-field:focus-within\s*{([^}]*)}/s)?.[1] ?? ''
    const iconRule = css.match(/\.ddx-profile-field:focus-within \.ddx-profile-icon\s*{([^}]*)}/s)?.[1] ?? ''

    expect(firstName).toHaveClass('ddx-profile-control')
    expect(firstName.parentElement).toHaveClass('grid', 'gap-2')
    expect(fieldRow).toHaveClass('ddx-profile-field')
    expect(fieldRow?.firstElementChild).toHaveClass('ddx-profile-icon')
    expect(rowRule).toMatch(/background:\s*#f7f6f1;/)
    expect(rowRule).toMatch(/box-shadow:\s*inset 3px 0 0 var\(--ddx-yellow\);/)
    expect(iconRule).toMatch(/background:\s*var\(--ddx-ink\);/)
    expect(iconRule).toMatch(/color:\s*var\(--ddx-yellow\);/)
    expect(focusRule).toMatch(/outline:\s*0 !important;/)
    expect(focusRule).toMatch(/border-radius:\s*0;/)
    expect(focusRule).toMatch(/box-shadow:\s*inset 0 -2px 0 var\(--ddx-ink\) !important;/)
    expect(focusRule).not.toContain('0 0 0 6px')
  })

  it('submits the current registration email and disables only its active request', async () => {
    const user = userEvent.setup()
    const request = deferred<unknown>()
    const requestOtp = vi.fn(() => request.promise)
    const { actions, store } = renderIdentity({ actions: { requestOtp } })
    const email = screen.getByLabelText('Registration email')
    const continueButton = screen.getByRole('button', { name: 'Continue' })

    await user.type(email, 'person@example.test')
    await user.click(continueButton)

    expect(actions.requestOtp).toHaveBeenCalledWith('person@example.test')
    expect(continueButton).toBeDisabled()

    act(() => store.views.setLoading(true))
    expect(continueButton).toBeDisabled()
    act(() => store.views.setLoading(false))

    request.resolve(null)
    await waitFor(() => expect(continueButton).toBeEnabled())
  })

  it('clears a pending email identity so the same address can retry after clearVersion', async () => {
    const user = userEvent.setup()
    const requests = [deferred<unknown>(), deferred<unknown>()]
    const requestOtp = vi.fn(() => requests[requestOtp.mock.calls.length - 1].promise)
    const { actions, store } = renderIdentity({ actions: { requestOtp } })
    const email = screen.getByLabelText('Registration email')

    await user.type(email, 'same@example.test')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(actions.requestOtp).toHaveBeenCalledTimes(1)

    act(() => {
      store.views.renderAuth({ email: '', profile: null, clearSensitive: true })
    })
    expect(email).toHaveValue('')

    await user.type(email, 'same@example.test')
    const retry = screen.getByRole('button', { name: 'Continue' })
    expect(retry).toBeEnabled()
    await user.click(retry)
    expect(actions.requestOtp).toHaveBeenCalledTimes(2)
    expect(retry).toBeDisabled()

    requests[0].resolve(null)
    await act(async () => requests[0].promise)
    expect(retry).toBeDisabled()

    requests[1].resolve(null)
    await waitFor(() => expect(retry).toBeEnabled())
  })

  it('removes the pending email identity copy when SignIn unmounts', async () => {
    const user = userEvent.setup()
    const request = deferred<unknown>()
    const rendered = renderIdentity({ actions: { requestOtp: vi.fn(() => request.promise) } })
    const email = screen.getByLabelText('Registration email')
    const address = 'pending-unmount@example.test'

    await user.type(email, address)
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    const signInFiber = componentFiber(email, 'SignInScreen')
    expect(countHookSecretCopies(signInFiber, address)).toBe(2)

    rendered.unmount()
    expect(countHookSecretCopies(signInFiber, address)).toBe(0)
    request.resolve(null)
  })

  it('lets a newer email attempt supersede stale success and failure without exposing raw errors', async () => {
    const user = userEvent.setup()
    const attempts = [deferred<unknown>(), deferred<unknown>(), deferred<unknown>()]
    const requestOtp = vi.fn(() => attempts[requestOtp.mock.calls.length - 1].promise)
    const { actions, container } = renderIdentity({ actions: { requestOtp } })
    const email = screen.getByLabelText('Registration email')

    for (const value of ['a@example.test', 'b@example.test', 'c@example.test']) {
      await user.clear(email)
      await user.type(email, value)
      await user.click(screen.getByRole('button', { name: 'Continue' }))
    }

    expect(actions.requestOtp).toHaveBeenNthCalledWith(1, 'a@example.test')
    expect(actions.requestOtp).toHaveBeenNthCalledWith(2, 'b@example.test')
    expect(actions.requestOtp).toHaveBeenNthCalledWith(3, 'c@example.test')

    attempts[1].resolve({})
    attempts[0].reject(new Error('raw supabase request failure'))
    await waitFor(() => expect(email).toHaveValue('c@example.test'))
    expect(screen.getByTestId('screen-signin')).toBeInTheDocument()
    expect(container).not.toHaveTextContent('raw supabase request failure')

    attempts[2].resolve(null)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled())
  })

  it('clears the local email draft immediately when the private clear version advances', async () => {
    const user = userEvent.setup()
    const request = deferred<unknown>()
    const { container, store } = renderIdentity({
      actions: { requestOtp: vi.fn(() => request.promise) },
    })
    const email = screen.getByLabelText('Registration email')

    await user.type(email, 'old-principal@example.test')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    const signInFiber = componentFiber(email, 'SignInScreen')
    act(() => {
      store.views.renderAuth({ email: '', profile: null, clearSensitive: true })
    })

    expect(email).toHaveValue('')
    expect(container.innerHTML).not.toContain('old-principal@example.test')
    expect(countHookSecretCopies(signInFiber, 'old-principal@example.test')).toBe(0)
    request.resolve({})
    await waitFor(() => expect(email).toHaveValue(''))
  })

  it('removes authenticated sign-in controls and offers only a safe Profile action', async () => {
    const user = userEvent.setup()
    const { actions } = renderIdentity({
      email: 'private@example.test',
      profile: PROFILE,
      screen: 'signin',
    })

    expect(screen.queryByLabelText('Registration email')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
    expect(screen.queryByText('private@example.test')).toBeNull()
    expect(screen.getByText('You’re already signed in')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Open profile' }))
    expect(actions.openProfile).toHaveBeenCalledOnce()
    expect(actions.requestOtp).not.toHaveBeenCalled()
  })

  it('uses one numeric OTP control for paste, autofill, and backspace and clears on clearVersion', async () => {
    const user = userEvent.setup()
    const { actions, container, store } = renderIdentity({
      email: 'person@example.test',
      screen: 'sent',
    })
    const code = screen.getByLabelText('Verification code')

    await user.click(code)
    await user.paste('1a2b345678')
    expect(code).toHaveValue('123456')
    expect(actions.verifyOtp).toHaveBeenCalledWith('person@example.test', '123456')
    expect(screen.getAllByTestId('otp-cell')).toHaveLength(6)

    await user.keyboard('{Backspace}')
    expect(code).toHaveValue('12345')

    fireEvent.change(code, { target: { value: '98 76-54' } })
    expect(code).toHaveValue('987654')
    expect(actions.verifyOtp).toHaveBeenLastCalledWith('person@example.test', '987654')

    act(() => {
      store.views.renderAuth({
        email: 'person@example.test',
        profile: null,
        clearSensitive: true,
      })
    })
    expect(code).toHaveValue('')
    expect(container.innerHTML).not.toContain('987654')
  })

  it('keeps one active OTP copy and removes all hook residue on clear and unmount', async () => {
    const user = userEvent.setup()
    const verification = deferred<unknown>()
    const verifyOtp = vi.fn(() => verification.promise)
    const rendered = renderIdentity({
      actions: { verifyOtp },
      email: 'person@example.test',
      screen: 'sent',
    })
    const code = screen.getByLabelText('Verification code')

    await user.type(code, '123456')
    const activeFiber = componentFiber(code, 'OtpInput')
    expect(countHookSecretCopies(activeFiber, '123456')).toBe(1)
    expect(code).toBeDisabled()
    fireEvent.change(code, { target: { value: '123456' } })
    expect(verifyOtp).toHaveBeenCalledTimes(1)

    act(() => rendered.store.clearPrivate())
    expect(code).toHaveValue('')
    expect(countHookSecretCopies(componentFiber(code, 'OtpInput'), '123456')).toBe(0)

    act(() => {
      rendered.store.views.renderAuth({
        email: 'next@example.test',
        profile: null,
        clearSensitive: true,
      })
    })
    const nextCode = screen.getByLabelText('Verification code')
    await user.type(nextCode, '654321')
    const unmountedFiber = componentFiber(nextCode, 'OtpInput')
    rendered.unmount()
    expect(countHookSecretCopies(unmountedFiber, '654321')).toBe(0)

    verification.resolve(null)
  })

  it('uses accessible Ink for essential normal-size copy on Warm Paper', () => {
    expect(contrastRatio('#72726D', '#F3F2ED')).toBeLessThan(4.5)
    expect(contrastRatio('#11110F', '#F3F2ED')).toBeGreaterThanOrEqual(4.5)

    const sent = renderIdentity({ email: 'person@example.test', screen: 'sent' })
    for (const copy of [
      screen.getByText('Check your email'),
      screen.getByText('Enter the newest six-digit code from your email.'),
      screen.getByText('We sent a six-digit code to'),
      screen.getByText('Didn’t get it?'),
    ]) expect(copy).toHaveClass('text-foreground')
    sent.unmount()

    const onboard = renderIdentity({ profile: PROFILE, screen: 'onboard' })
    expect(screen.getByText('Found on the guest list')).toHaveClass('text-foreground')
    expect(screen.getByText(/Tell people who you are/)).toHaveClass('text-foreground')
    expect(screen.getByText('You can change these details later.')).toHaveClass('text-foreground')
    onboard.unmount()

    const settings = renderIdentity({ profile: PROFILE, screen: 'settings' })
    for (const copy of [
      screen.getByText('Your DDX badge'),
      screen.getByText('What others receive'),
      screen.getByText('What people see when you connect'),
      screen.getByText('Comma-separated and searchable'),
      screen.getByText(/Attendees see your photo/),
      screen.getByText('Updates your badge for new connections'),
    ]) expect(copy).toHaveClass('text-foreground')
    expect(screen.getByText('First name', { selector: 'label' })).toHaveClass('text-foreground')
    settings.unmount()

    const notFound = renderIdentity({ screen: 'notfound' })
    for (const copy of [
      screen.getByText('Registration check'),
      screen.getByText(/Try the email used for your DDX ticket/),
      screen.getByText(/Your pending connection will still be here/),
      screen.getByText(/The welcome desk can add you/),
    ]) expect(copy).toHaveClass('text-foreground')
    notFound.unmount()

    const teaser = renderIdentity({ screen: 'qrteaser' })
    expect(screen.getByText('Badge recognized')).toHaveClass('text-foreground')
    expect(screen.getByText(/finish saving this person after verification/))
      .toHaveClass('text-foreground')
    teaser.unmount()

    const signedOut = renderIdentity({ screen: 'signin' })
    expect(screen.getByText(/We’ll email a six-digit code/)).toHaveClass('text-white/55')
    expect(screen.getByText('DDX Connect')).toHaveClass('text-white/70')
    expect(contrastRatio('#8F8F8F', '#060606')).toBeGreaterThanOrEqual(4.5)
    signedOut.unmount()

    renderIdentity({ profile: PROFILE, screen: 'signin' })
    expect(screen.getByText(/Open your Profile to manage/)).toHaveClass('text-foreground')
  })

  it('clears OTP only after the active resend succeeds and keeps rejected attempts private', async () => {
    const user = userEvent.setup()
    const rejected = deferred<unknown>()
    const succeeded = deferred<unknown>()
    const requestOtp = vi.fn()
      .mockImplementationOnce(() => rejected.promise)
      .mockImplementationOnce(() => succeeded.promise)
    const { actions, container } = renderIdentity({
      actions: { requestOtp },
      email: 'person@example.test',
      screen: 'sent',
    })
    const code = screen.getByLabelText('Verification code')

    await user.type(code, '123456')
    await user.click(screen.getByRole('button', { name: 'Resend code' }))
    expect(actions.requestOtp).toHaveBeenCalledWith('person@example.test')
    expect(screen.getByRole('button', { name: 'Resend code' })).toBeDisabled()

    rejected.reject(new Error('raw resend error'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Resend code' })).toBeEnabled())
    expect(code).toHaveValue('123456')
    expect(container).not.toHaveTextContent('raw resend error')

    await user.click(screen.getByRole('button', { name: 'Resend code' }))
    expect(code).toHaveValue('123456')
    succeeded.resolve({ messageId: 'safe-result' })
    await waitFor(() => expect(code).toHaveValue(''))
    expect(container.innerHTML).not.toContain('123456')
  })

  it('isolates stale resend and verify completions after a principal-sensitive clear', async () => {
    const user = userEvent.setup()
    const resend = deferred<unknown>()
    const verifyOld = deferred<unknown>()
    const verifyNew = deferred<unknown>()
    const requestOtp = vi.fn(() => resend.promise)
    const verifyOtp = vi.fn()
      .mockImplementationOnce(() => verifyOld.promise)
      .mockImplementationOnce(() => verifyNew.promise)
    const { container, store } = renderIdentity({
      actions: { requestOtp, verifyOtp },
      email: 'old@example.test',
      screen: 'sent',
    })

    await user.type(screen.getByLabelText('Verification code'), '123456')
    await user.click(screen.getByRole('button', { name: 'Resend code' }))

    act(() => {
      store.views.renderAuth({
        email: 'new@example.test',
        profile: null,
        clearSensitive: true,
      })
    })
    const currentCode = screen.getByLabelText('Verification code')
    await user.type(currentCode, '654321')

    resend.resolve({})
    verifyOld.reject(new Error('raw old verification failure'))
    await waitFor(() => expect(currentCode).toHaveValue('654321'))
    expect(screen.getByText('new@example.test')).toBeInTheDocument()
    expect(container).not.toHaveTextContent('raw old verification failure')

    verifyNew.resolve({})
    await waitFor(() => expect(currentCode).toHaveValue(''))
    expect(container.innerHTML).not.toContain('654321')
  })

  it('submits the exact trimmed profile payload with separate first and last name fields', async () => {
    const user = userEvent.setup()
    const { actions } = renderIdentity({
      email: 'private@example.test',
      profile: PROFILE,
      screen: 'settings',
    })

    for (const label of [
      'First name',
      'Last name',
      'Role',
      'Company',
      'Location',
      'LinkedIn profile URL',
      'Interests',
      'Conversation prompt',
    ]) {
      expect(screen.getByLabelText(label)).toBeVisible()
    }
    expect(screen.queryByText('private@example.test')).toBeNull()

    await user.clear(screen.getByLabelText('First name'))
    await user.type(screen.getByLabelText('First name'), '  Gauravi  ')
    await user.clear(screen.getByLabelText('Last name'))
    await user.type(screen.getByLabelText('Last name'), '  Linjara  ')
    await user.clear(screen.getByLabelText('Role'))
    await user.type(screen.getByLabelText('Role'), '  Product designer  ')
    await user.clear(screen.getByLabelText('Interests'))
    await user.type(screen.getByLabelText('Interests'), ' product design, , UI strategist ')
    await user.clear(screen.getByLabelText('LinkedIn profile URL'))
    await user.type(
      screen.getByLabelText('LinkedIn profile URL'),
      '  https://www.linkedin.com/in/gauravi  ',
    )
    await user.click(screen.getByRole('button', { name: 'Save profile' }))

    expect(actions.saveProfile).toHaveBeenCalledWith({
      firstName: 'Gauravi',
      lastName: 'Linjara',
      jobTitle: 'Product designer',
      company: '',
      location: '',
      linkedinUrl: 'https://www.linkedin.com/in/gauravi',
      phone: '',
      profileTags: ['product design', 'UI strategist'],
      conversationPrompt: '',
    })
  })

  it('accepts and normalizes a LinkedIn profile address without a scheme', async () => {
    const user = userEvent.setup()
    const { actions } = renderIdentity({ profile: PROFILE, screen: 'settings' })
    const linkedin = screen.getByLabelText('LinkedIn profile URL')

    await user.clear(linkedin)
    await user.type(linkedin, 'linkedin.com/in/Sebastiangier')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))

    expect(actions.saveProfile).toHaveBeenCalledWith(expect.objectContaining({
      linkedinUrl: 'https://linkedin.com/in/Sebastiangier',
    }))
    expect(linkedin).toHaveValue('https://linkedin.com/in/Sebastiangier')
  })

  it('repairs the common mobile LinkedIn address without dot-com', async () => {
    const user = userEvent.setup()
    const { actions } = renderIdentity({ profile: PROFILE, screen: 'settings' })
    const linkedin = screen.getByLabelText('LinkedIn profile URL')

    await user.clear(linkedin)
    await user.type(linkedin, 'https://Linkedin/in/gauravi-linjara')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))

    expect(actions.saveProfile).toHaveBeenCalledWith(expect.objectContaining({
      linkedinUrl: 'https://www.linkedin.com/in/gauravi-linjara',
    }))
    expect(linkedin).toHaveValue('https://www.linkedin.com/in/gauravi-linjara')
  })

  it('rejects a non-LinkedIn profile address before saving', async () => {
    const user = userEvent.setup()
    const { actions } = renderIdentity({ profile: PROFILE, screen: 'settings' })
    const linkedin = screen.getByLabelText('LinkedIn profile URL')

    await user.clear(linkedin)
    await user.type(linkedin, 'https://example.com/profile')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))

    expect(linkedin).toBeInvalid()
    expect(actions.saveProfile).not.toHaveBeenCalled()
  })

  it('uses the reviewed LinkedIn mark and explains each profile privacy boundary', () => {
    renderIdentity({ profile: PROFILE, screen: 'settings' })

    const linkedinIcon = screen.getByTitle('LinkedIn').closest('svg')
    expect(linkedinIcon).toHaveAttribute('viewBox', '0 0 24 24')
    expect(linkedinIcon?.closest('[data-profile-icon="linkedin"]')).toHaveClass('size-8', 'text-linkedin')
    expect(screen.getByText('Before you connect')).toBeVisible()
    expect(screen.getByText(/photo, name, role, company, location, interests, LinkedIn, and attendee type/i)).toBeVisible()
    expect(screen.getByText('After you connect')).toBeVisible()
    expect(screen.getByText(/email, phone when provided, and conversation prompt/i)).toBeVisible()
    expect(screen.getByText('Your notes stay private')).toBeVisible()
  })

  it('shows the sign-in email as read-only and saves an optional phone number', async () => {
    const user = userEvent.setup()
    const { actions } = renderIdentity({
      email: 'gauravi@example.test',
      profile: PROFILE,
      screen: 'settings',
    })

    expect(screen.getByLabelText('Email')).toHaveValue('gauravi@example.test')
    expect(screen.getByLabelText('Email')).toHaveAttribute('readonly')
    const phone = screen.getByLabelText('Phone number')
    await user.type(phone, '+1 619 555 0188')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))

    expect(actions.saveProfile).toHaveBeenCalledWith(expect.objectContaining({
      phone: '+1 619 555 0188',
    }))
  })

  it('uses the supplied black DDX logo and offers an accessible profile photo editor', () => {
    renderIdentity({
      profile: { ...PROFILE, avatarUrl: 'https://images.example/gauravi.webp' },
      screen: 'settings',
    })

    expect(screen.getByRole('img', { name: 'DDX' })).toHaveAttribute(
      'src',
      '/assets/ddx-logo-black.png',
    )
    expect(screen.getByRole('img', { name: 'Gauravi Linjara' })).toHaveAttribute(
      'src',
      'https://images.example/gauravi.webp',
    )
    expect(screen.queryByRole('button', { name: 'Edit photo' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Change profile photo' })).toBeVisible()
    expect(screen.getByLabelText('Profile photo')).toHaveAttribute(
      'accept',
      'image/jpeg,image/png,image/webp',
    )
    expect(screen.queryByText('Identity')).toBeNull()
  })

  it('shows the branded loading state while a profile save is pending', async () => {
    const user = userEvent.setup()
    const save = deferred<unknown>()
    renderIdentity({ actions: { saveProfile: vi.fn(() => save.promise) }, profile: PROFILE, screen: 'settings' })

    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(screen.getByRole('status', { name: 'Saving your profile' })).toBeVisible()

    save.resolve(null)
    await act(async () => save.promise)
    expect(screen.queryByRole('status', { name: 'Saving your profile' })).toBeNull()
  })

  it('includes a prepared profile photo only after the attendee selects one', async () => {
    const user = userEvent.setup()
    const { actions } = renderIdentity({ profile: PROFILE, screen: 'settings' })
    const photo = new File(['photo'], 'gauravi.png', { type: 'image/png' })

    fireEvent.change(screen.getByLabelText('Profile photo'), { target: { files: [photo] } })
    await screen.findByRole('img', { name: 'New profile photo preview' })
    await user.click(screen.getByRole('button', { name: 'Save profile' }))

    expect(actions.saveProfile).toHaveBeenCalledWith(expect.objectContaining({ avatarFile: photo }))
  })

  it('keeps the existing photo when a selected file is unsupported', async () => {
    renderIdentity({
      profile: { ...PROFILE, avatarUrl: 'https://images.example/current.webp' },
      screen: 'settings',
    })
    const invalid = new File(['photo'], 'gauravi.gif', { type: 'image/gif' })

    fireEvent.change(screen.getByLabelText('Profile photo'), { target: { files: [invalid] } })

    expect(await screen.findByText('Choose a JPG, PNG, or WebP image.')).toBeVisible()
    expect(screen.getByRole('img', { name: 'Gauravi Linjara' })).toHaveAttribute(
      'src',
      'https://images.example/current.webp',
    )
  })

  it('limits comma-separated profile interests to ten nonempty trimmed tags', async () => {
    const user = userEvent.setup()
    const { actions } = renderIdentity({ profile: PROFILE, screen: 'settings' })
    const interests = screen.getByLabelText('Interests')

    await user.clear(interests)
    await user.type(interests, ' one, two, , three, four, five, six, seven, eight, nine, ten, eleven ')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))

    expect(actions.saveProfile).toHaveBeenCalledWith(expect.objectContaining({
      profileTags: ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
    }))
  })

  it('closes Profile through the controller and clears visible drafts before sign-out settles', async () => {
    const user = userEvent.setup()
    const signOut = deferred<void>()
    const { actions, container } = renderIdentity({
      actions: { signOut: vi.fn(() => signOut.promise) },
      email: 'private@example.test',
      profile: PROFILE,
      screen: 'settings',
    })

    await user.type(screen.getByLabelText('Conversation prompt'), ' six-digit-like 246810')
    await user.click(screen.getByRole('button', { name: 'Close profile' }))
    expect(actions.closeProfile).toHaveBeenCalledOnce()

    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(actions.signOut).toHaveBeenCalledOnce()
    expect(screen.queryByRole('form', { name: 'Profile details' })).toBeNull()
    expect(container).not.toHaveTextContent('Gauravi')
    expect(container).not.toHaveTextContent('246810')
    expect(screen.getByText('Signing out…')).toBeVisible()

    signOut.resolve()
  })

  it('synchronously discards profile drafts on clearVersion and principal replacement', async () => {
    const user = userEvent.setup()
    const { container, store } = renderIdentity({ profile: PROFILE, screen: 'settings' })

    await user.clear(screen.getByLabelText('Conversation prompt'))
    await user.type(screen.getByLabelText('Conversation prompt'), 'old principal secret')
    act(() => store.clearPrivate())

    expect(screen.getByLabelText('Conversation prompt')).toHaveValue('')
    expect(container).not.toHaveTextContent('old principal secret')
    expect(container.innerHTML).not.toContain('old principal secret')

    act(() => {
      store.views.renderAuth({
        email: 'new@example.test',
        profile: {
          ...PROFILE,
          id: 'attendee-2',
          displayName: 'New Principal',
          firstName: 'New',
          lastName: 'Principal',
          conversationPrompt: 'new prompt',
        },
        clearSensitive: true,
      })
    })
    expect(screen.getByLabelText('First name')).toHaveValue('New')
    expect(screen.getByLabelText('Conversation prompt')).toHaveValue('new prompt')
    expect(container).not.toHaveTextContent('old principal secret')
  })

  it('finishes onboarding with the profile contract and keeps every label persistent', async () => {
    const user = userEvent.setup()
    const { actions } = renderIdentity({ profile: PROFILE, screen: 'onboard' })

    expect(screen.getByLabelText('First name')).toBeVisible()
    expect(screen.getByLabelText('Last name')).toBeVisible()
    expect(screen.getByLabelText('LinkedIn profile URL')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Create my badge' }))

    expect(actions.finishOnboarding).toHaveBeenCalledWith({
      firstName: 'Gauravi',
      lastName: 'Linjara',
      jobTitle: 'Product designer',
      company: '',
      location: '',
      linkedinUrl: 'https://www.linkedin.com/in/gauravi',
      phone: '',
      profileTags: ['product design', 'UI strategist'],
      conversationPrompt: '',
    })
  })

  it('wires every identity recovery screen to its approved controller action', async () => {
    const user = userEvent.setup()
    const notFound = renderIdentity({ screen: 'notfound' })
    await user.click(screen.getByRole('button', { name: 'Try another email' }))
    expect(notFound.actions.route).toHaveBeenCalledWith('signin')
    notFound.unmount()

    const teaser = renderIdentity({ screen: 'qrteaser' })
    await user.click(screen.getByRole('button', { name: 'Continue to save' }))
    expect(teaser.actions.route).toHaveBeenCalledWith('signin')
    teaser.unmount()

    const expired = renderIdentity({ email: 'person@example.test', screen: 'autherror' })
    await user.click(screen.getByRole('button', { name: 'Send a new code' }))
    expect(expired.actions.requestOtp).toHaveBeenCalledWith('person@example.test')
    expired.unmount()

    const connecting = renderIdentity({ screen: 'connecting' })
    await user.click(screen.getByRole('button', { name: 'Finish connection now' }))
    expect(connecting.actions.retryPendingScan).toHaveBeenCalledOnce()
    connecting.unmount()

    const network = renderIdentity({ screen: 'networkerror' })
    const networkScreen = screen.getByTestId('screen-networkerror')
    await user.click(within(networkScreen).getByRole('button', { name: 'Try again' }))
    expect(network.actions.retryPendingScan).toHaveBeenCalledOnce()
    expect(networkScreen).not.toHaveTextContent(/localStorage|offline queue/i)
  })
})

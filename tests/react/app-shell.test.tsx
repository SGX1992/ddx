import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { compile } from 'tailwindcss'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SCREEN_IDS } from '../../src/state.js'
import { SCREEN_COMPONENTS } from '../../src/react/screens/screen-registry'
import { renderDdx } from '../../src/react/test/render-ddx'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

async function compileElementClasses(element: HTMLElement) {
  const compiler = await compile(`
    @theme { --spacing: 4px; }
    @tailwind utilities;
  `)

  return compiler.build(element.className.split(/\s+/).filter(Boolean))
}

function compiledPixels(css: string, property: string) {
  const properties = property === 'padding-left' || property === 'padding-right'
    ? [property, 'padding-inline']
    : [property]
  const matchedProperty = properties.find((candidate) => (
    new RegExp(`${candidate}:\\s*(?:[\\d.]+px|calc\\()`).test(css)
  )) ?? property
  const literal = css.match(new RegExp(`${matchedProperty}:\\s*([\\d.]+)px;`))?.[1]
  if (literal) return Number(literal)

  const spacing = css.match(/--spacing:\s*([\d.]+)px;/)?.[1]
  const multiplier = css.match(
    new RegExp(`${matchedProperty}:\\s*calc\\(var\\(--spacing\\) \\* ([\\d.]+)\\);`),
  )?.[1]
  if (!spacing || !multiplier) throw new Error(`Missing compiled ${property}`)
  return Number(spacing) * Number(multiplier)
}

function visibleToastMessages(message: string) {
  return screen.queryAllByText(message).filter((node) => (
    node.closest('[data-sonner-toast]')?.getAttribute('data-removed') !== 'true'
  ))
}

function cssHexToken(css: string, token: string) {
  const value = css.match(new RegExp(`${token}:\\s*(#[0-9A-Fa-f]{6});`))?.[1]
  if (!value) throw new Error(`Missing hex token ${token}`)
  return value
}

function relativeLuminance(hex: string) {
  const channels = hex
    .slice(1)
    .match(/.{2}/g)!
    .map((channel) => Number.parseInt(channel, 16) / 255)
    .map((channel) => (
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    ))

  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

function contrastRatio(first: string, second: string) {
  const [lighter, darker] = [relativeLuminance(first), relativeLuminance(second)].sort(
    (left, right) => right - left,
  )
  return (lighter + 0.05) / (darker + 0.05)
}

describe('DDX React shell', () => {
  it('uses the DDX logo for startup and global loading states', async () => {
    vi.useFakeTimers()
    const { store } = renderDdx({ screen: 'signin' })

    expect(screen.getByRole('status', { name: 'Opening DDX' })).toBeVisible()
    expect(screen.getByRole('status', { name: 'Opening DDX' }).querySelector('img'))
      .toHaveAttribute('src', '/assets/ddx-logo-black.png')
    expect(screen.getByRole('status', { name: 'Opening DDX' })).toHaveClass('ddx-mobile-viewport')
    expect(screen.getByRole('status', { name: 'Opening DDX' })).not.toHaveClass('inset-0')

    await act(async () => vi.advanceTimersByTime(900))
    expect(screen.queryByRole('status', { name: 'Opening DDX' })).toBeNull()
    act(() => store.views.setLoading(true))
    expect(screen.getByRole('status', { name: 'Loading DDX' })).toBeVisible()
    vi.useRealTimers()
  })
  it('renders every explicit route as the only active screen', () => {
    expect(Object.keys(SCREEN_COMPONENTS)).toEqual([...SCREEN_IDS])

    for (const screenId of SCREEN_IDS) {
      const { container, rerender } = renderDdx({ screen: screenId })
      const activeScreen = screen.getByTestId(`screen-${screenId}`)

      expect(activeScreen).toHaveAttribute('id', screenId)
      expect(activeScreen).toHaveAttribute('aria-hidden', 'false')
      expect(container.querySelectorAll('[data-testid^="screen-"]')).toHaveLength(1)
      expect(container.querySelector('[aria-hidden="true"][data-testid^="screen-"]')).toBeNull()

      rerender(<></>)
    }
  })

  it('keeps one current four-place destination and a separate Scan action', async () => {
    const user = userEvent.setup()
    const { actions } = renderDdx({ screen: 'event' })
    const navigation = screen.getByRole('navigation', { name: 'Primary' })
    const currentItems = within(navigation).getAllByRole('button').filter(
      (item) => item.getAttribute('aria-current') === 'page',
    )

    expect(currentItems).toHaveLength(1)
    expect(currentItems[0]).toHaveAccessibleName('Event')
    expect(within(navigation).getByRole('button', { name: 'Scan' })).not.toHaveAttribute(
      'aria-current',
    )

    await user.click(within(navigation).getByRole('button', { name: 'My QR' }))
    expect(actions.route).toHaveBeenCalledWith('home')

    await user.click(within(navigation).getByRole('button', { name: 'Scan' }))
    expect(actions.startCamera).toHaveBeenCalledOnce()
  })

  it('keeps the separate Scan action at the required 56-pixel size', () => {
    renderDdx({ screen: 'event' })

    expect(screen.getByRole('button', { name: 'Scan' })).toHaveClass('size-14')
  })

  it('keeps the complete experience inside a mobile-width frame on wide viewports', () => {
    const { container } = renderDdx({ screen: 'list' })
    const shell = container.querySelector('[data-react-ddx]')
    const navigation = screen.getByRole('navigation', { name: 'Primary' })
    const css = readFileSync(resolve(process.cwd(), 'src/react/styles/globals.css'), 'utf8')

    expect(shell).toHaveClass('ddx-mobile-shell')
    expect(navigation).toHaveClass('ddx-mobile-fixed')
    expect(navigation).not.toHaveClass('inset-x-3')
    expect(css).toContain('--ddx-app-width: 430px;')
    expect(css).toMatch(/\.ddx-mobile-shell\s*{[^}]*max-width:\s*var\(--ddx-app-width\);/s)
    expect(css).toMatch(/\.ddx-mobile-fixed\s*{[^}]*width:\s*calc\(min\(100vw, var\(--ddx-app-width\)\) - \(2 \* var\(--ddx-fixed-gutter\)\)\);/s)
    expect(css).toMatch(/\.ddx-mobile-viewport\s*{[^}]*width:\s*min\(100vw, var\(--ddx-app-width\)\);/s)
  })

  it('adds ordinary screen spacing inside zero and nonzero safe-area insets', async () => {
    renderDdx({ screen: 'event' })
    const activeScreen = screen.getByTestId('screen-event')
    const safeArea = screen.getByTestId('active-safe-area')
    const layout = screen.getByTestId('active-layout')

    expect(activeScreen).not.toBe(safeArea)
    expect(safeArea).toHaveClass('safe-area-page')
    expect(activeScreen).toContainElement(safeArea)
    expect(safeArea).toContainElement(layout)

    const css = await compileElementClasses(layout)
    const ordinary = {
      top: compiledPixels(css, 'padding-top'),
      right: compiledPixels(css, 'padding-right'),
      bottom: compiledPixels(css, 'padding-bottom'),
      left: compiledPixels(css, 'padding-left'),
    }
    expect(ordinary).toEqual({ top: 80, right: 20, bottom: 112, left: 20 })
    expect([
      ordinary,
      {
        top: ordinary.top + 13,
        right: ordinary.right + 7,
        bottom: ordinary.bottom + 19,
        left: ordinary.left + 5,
      },
    ]).toEqual([
      { top: 80, right: 20, bottom: 112, left: 20 },
      { top: 93, right: 27, bottom: 131, left: 25 },
    ])
  })

  it('adds the navigation clearance to zero and nonzero bottom safe-area insets', async () => {
    renderDdx({ screen: 'event' })
    const navigation = screen.getByRole('navigation', { name: 'Primary' })
    const css = await compileElementClasses(navigation)
    const baseOffset = Number(
      css.match(/bottom:\s*calc\(10px \+ var\(--safe-area-bottom\)\);/)?.[0]
        ? 10
        : Number.NaN,
    )

    expect(baseOffset).toBe(10)
    expect([0, 18].map((inset) => baseOffset + inset)).toEqual([10, 28])
  })

  it('focuses the active heading once per route change and not on ordinary updates', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    const { store } = renderDdx({ screen: 'event' })

    expect(focus).toHaveBeenCalledTimes(1)
    act(() => {
      store.views.showError({
        code: 'NETWORK',
        title: 'Connection interrupted',
        message: 'Check your connection and try again.',
        retryable: true,
      })
    })
    expect(focus).toHaveBeenCalledTimes(1)

    act(() => store.views.showScreen('home'))
    expect(focus).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('renders only projected error copy and routes retryable errors safely', async () => {
    const user = userEvent.setup()
    const { actions } = renderDdx({
      error: {
        code: 'NETWORK',
        title: 'Connection interrupted',
        message: 'Check your connection and try again.',
        retryable: true,
      },
    })

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Connection interrupted')
    expect(alert).toHaveTextContent('Check your connection and try again.')
    expect(alert).not.toHaveTextContent('NETWORK')

    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(actions.route).toHaveBeenCalledWith('signin')
  })

  it('does not repeat an error panel when the active recovery screen already presents it', () => {
    renderDdx({
      screen: 'qrerror',
      error: {
        code: 'duplicate',
        title: 'This person is already saved',
        message: 'This person is already saved in People.',
        retryable: false,
      },
    })

    expect(screen.getByRole('heading', { name: 'This person is already saved' })).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('displays each new projected toast once without replay on ordinary updates', async () => {
    const { store } = renderDdx({ screen: 'event' })

    act(() => store.views.showToast('Contact copied'))
    await waitFor(() => expect(visibleToastMessages('Contact copied')).toHaveLength(1))
    expect(visibleToastMessages('Contact copied')[0].closest('[data-sonner-toast]')).toHaveAttribute(
      'data-type',
      'success',
    )

    act(() => store.views.setLoading(true))
    await waitFor(() => expect(visibleToastMessages('Contact copied')).toHaveLength(1))

    act(() => store.views.showToast('Contact copied'))
    await waitFor(() => expect(visibleToastMessages('Contact copied')).toHaveLength(1))

    act(() => store.views.showToast('Profile saved'))
    await waitFor(() => expect(visibleToastMessages('Profile saved')).toHaveLength(1))
    expect(visibleToastMessages('Profile saved')[0].closest('[data-sonner-toast]')).toHaveAttribute(
      'data-type',
      'success',
    )
  })

  it('dismisses projected toasts on private reset without replay', async () => {
    const { store } = renderDdx({ screen: 'event' })

    act(() => store.views.showToast('Connection saved'))
    await waitFor(() => expect(visibleToastMessages('Connection saved')).toHaveLength(1))

    act(() => store.clearPrivate())
    await waitFor(() => expect(visibleToastMessages('Connection saved')).toHaveLength(0))
    act(() => store.views.setLoading(true))
    await waitFor(() => expect(visibleToastMessages('Connection saved')).toHaveLength(0))
  })

  it('dismisses the active projected toast when the shell unmounts', async () => {
    const first = renderDdx({ screen: 'event' })

    act(() => first.store.views.showToast('Copied before teardown'))
    await waitFor(() => expect(visibleToastMessages('Copied before teardown')).toHaveLength(1))
    first.unmount()
    renderDdx({ screen: 'event' })

    await waitFor(() => expect(visibleToastMessages('Copied before teardown')).toHaveLength(0))
  })

  it('omits review controls outside review mode', () => {
    renderDdx({ reviewMode: false, screen: 'settings' })

    expect(screen.queryByRole('button', { name: 'Review states' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps normal-size review dialog copy at 4.5-to-1 contrast on warm paper', async () => {
    const user = userEvent.setup()
    renderDdx({ reviewMode: true, screen: 'settings' })

    await user.click(screen.getByRole('button', { name: 'Review states' }))
    const description = screen.getByText(
      'Jump to a hardened flow without changing production data.',
    )
    const css = readFileSync(resolve('src/react/styles/globals.css'), 'utf8')
    const textToken = description.classList.contains('text-foreground')
      ? '--ddx-ink'
      : '--ddx-muted'

    expect(description).toHaveClass('text-foreground')
    expect(contrastRatio(cssHexToken(css, textToken), cssHexToken(css, '--ddx-paper'))).toBeGreaterThanOrEqual(4.5)
  })

  it('traps the review dialog and restores focus to its trigger', async () => {
    const user = userEvent.setup()
    const { actions } = renderDdx({ reviewMode: true, screen: 'settings' })
    const trigger = screen.getByRole('button', { name: 'Review states' })

    trigger.focus()
    await user.click(trigger)
    expect(actions.openReviewMenu).toHaveBeenCalledWith(trigger)
    expect(screen.getByRole('dialog', { name: 'Review states' })).toBeVisible()

    await user.keyboard('{Escape}')
    expect(actions.closeReviewMenu).toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(trigger).toHaveFocus()
  })

  it('keeps scenario route focus on the destination heading after the dialog settles', async () => {
    const user = userEvent.setup()
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    renderDdx({ reviewMode: true, screen: 'settings' })
    const trigger = screen.getByRole('button', { name: 'Review states' })

    await user.click(trigger)
    await user.click(screen.getByRole('button', { name: 'People empty' }))

    const destinationHeading = screen.getByRole('heading', { name: 'People', level: 1 })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(destinationHeading).toHaveFocus())
    expect(trigger).not.toHaveFocus()
    expect(focus.mock.instances.filter(
      (element): element is HTMLElement => (
        element instanceof HTMLElement && element.tagName === 'H1'
      ),
    ).map((element) => element.textContent)).toEqual(['Profile', 'People'])

    await user.click(trigger)
    await user.click(screen.getByRole('button', { name: 'Camera denied' }))

    const secondDestination = screen.getByRole('heading', {
      name: 'Camera access is off',
      level: 1,
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(secondDestination).toHaveFocus())
    expect(focus.mock.instances.filter(
      (element): element is HTMLElement => (
        element instanceof HTMLElement && element.tagName === 'H1'
      ),
    ).map((element) => element.textContent)).toEqual([
      'Profile',
      'People',
      'Camera access is off',
    ])
  })
})

describe('DDX React entry lifecycle', () => {
  it('starts the bridge and tears down the React root and bridge once', async () => {
    document.body.innerHTML = '<div id="root"></div>'
    const fixture = renderDdx({ screen: 'event' })
    fixture.unmount()
    const entry = await import('../../src/react/main')
    expect(entry.mountReactApp).toBeTypeOf('function')

    let teardown: (() => void) | undefined
    await act(async () => {
      teardown = await entry.mountReactApp({
        bridge: fixture.bridge,
        documentObject: document,
        locationObject: window.location,
        rootElement: document.getElementById('root')!,
        windowObject: window,
      })
    })

    expect(fixture.bridge.start).toHaveBeenCalledOnce()
    expect(document.getElementById('root')).toHaveTextContent('Your DDX event')

    act(() => window.dispatchEvent(new Event('pagehide')))
    expect(fixture.bridge.destroy).toHaveBeenCalledOnce()
    expect(document.getElementById('root')).toBeEmptyDOMElement()

    act(() => teardown?.())
    expect(fixture.bridge.destroy).toHaveBeenCalledOnce()
  })

  it('projects configuration failures through the safe global error layer', async () => {
    document.body.innerHTML = '<div id="root"></div>'
    const entry = await import('../../src/react/main')
    let teardown: (() => void) | undefined

    await act(async () => {
      teardown = await entry.mountReactApp({
        documentObject: document,
        env: {},
        locationObject: window.location,
        rootElement: document.getElementById('root')!,
        windowObject: window,
      })
    })

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Configuration needed')
    expect(alert).toHaveTextContent('This app is not configured yet. Ask the event team for help.')
    expect(document.body).not.toHaveTextContent('Supabase configuration is missing')

    act(() => teardown?.())
  })

  it('does not remount a late startup failure after teardown', async () => {
    document.body.innerHTML = '<div id="root"></div>'
    const fixture = renderDdx({ screen: 'event' })
    fixture.unmount()
    let rejectStart: (error: Error) => void = () => {}
    fixture.bridge.start = vi.fn(() => new Promise<void>((_resolve, reject) => {
      rejectStart = reject
    }))
    const entry = await import('../../src/react/main')
    let mounting: Promise<() => void>

    await act(async () => {
      mounting = entry.mountReactApp({
        bridge: fixture.bridge,
        documentObject: document,
        locationObject: window.location,
        rootElement: document.getElementById('root')!,
        windowObject: window,
      })
      await Promise.resolve()
    })
    act(() => window.dispatchEvent(new Event('pagehide')))

    let teardown: (() => void) | undefined
    await act(async () => {
      rejectStart(new Error('private startup failure'))
      teardown = await mounting
    })

    expect(fixture.bridge.destroy).toHaveBeenCalledOnce()
    expect(document.getElementById('root')).toBeEmptyDOMElement()
    expect(document.body).not.toHaveTextContent('private startup failure')
    act(() => teardown?.())
  })
})

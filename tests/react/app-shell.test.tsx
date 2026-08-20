import { act, cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SCREEN_IDS } from '../../src/state.js'
import { SCREEN_COMPONENTS } from '../../src/react/screens/screen-registry'
import { renderDdx } from '../../src/react/test/render-ddx'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('DDX React shell', () => {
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

  it('omits review controls outside review mode', () => {
    renderDdx({ reviewMode: false, screen: 'settings' })

    expect(screen.queryByRole('button', { name: 'Review states' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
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

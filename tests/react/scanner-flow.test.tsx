import { act, cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderDdx } from '../../src/react/test/render-ddx'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('DDX React scanner boundary', () => {
  it('binds exactly one scanner video and releases it without routing away on unmount', () => {
    const rendered = renderDdx({ screen: 'scan' })
    const video = screen.getByLabelText('DDX QR scanner')

    expect(document.querySelectorAll('[data-camera-view]')).toHaveLength(1)
    expect(document.querySelectorAll('#scan img, #scan canvas')).toHaveLength(0)
    expect(rendered.bridge.bindCameraVideo).toHaveBeenCalledWith(video)

    rendered.unmount()
    expect(rendered.bridge.bindCameraVideo).toHaveBeenLastCalledWith(null)
    expect(rendered.actions.leaveScanner).not.toHaveBeenCalled()
  })

  it('asks for camera access only after the explicit primer action', async () => {
    const user = userEvent.setup()
    const { actions } = renderDdx({ screen: 'camperm' })

    expect(actions.startCamera).not.toHaveBeenCalled()
    expect(screen.getByText('No images are saved.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Open camera' }))
    expect(actions.startCamera).toHaveBeenCalledOnce()
  })

  it.each([
    ['invalid', 'That isn’t a DDX badge', 'Scan again', 'home'],
    ['self', 'This is your own badge', 'Scan again', 'home'],
    ['duplicate', 'This person is already saved', 'Open existing connection', 'scan'],
  ] as const)('renders the safe %s QR outcome with approved recovery actions', async (code, title, primary, secondaryRoute) => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'qrerror' })
    act(() => store.views.showError({ code, title, message: 'Safe recovery copy', retryable: false }))

    expect(screen.getByRole('heading', { name: title })).toBeVisible()
    expect(within(screen.getByTestId('screen-qrerror')).getByText('Safe recovery copy')).toBeVisible()
    await user.click(screen.getByRole('button', { name: primary }))
    if (code === 'duplicate') expect(actions.route).toHaveBeenCalledWith('detail')
    else expect(actions.route).toHaveBeenCalledWith('scan')
    act(() => store.views.showScreen('qrerror'))
    await user.click(screen.getByRole('button', { name: code === 'duplicate' ? 'Scan again' : 'My QR' }))
    expect(actions.route).toHaveBeenCalledWith(secondaryRoute)
  })

  it('uses the safe camera-denied projection and retries only on demand', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'camdenied' })
    act(() => store.views.showError({
      code: 'CAMERA_DENIED',
      title: 'Camera access is off',
      message: 'Turn on camera access in this browser, then try again.',
      retryable: true,
    }))

    expect(within(screen.getByTestId('screen-camdenied')).getByText('Turn on camera access in this browser, then try again.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Try camera again' }))
    expect(actions.startCamera).toHaveBeenCalledOnce()
  })
})

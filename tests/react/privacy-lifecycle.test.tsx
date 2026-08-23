import { act, cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderDdx } from '../../src/react/test/render-ddx'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('React private lifecycle', () => {
  it('removes a selected person and private contact synchronously', () => {
    const { store } = renderDdx({ screen: 'detail' })
    act(() => store.views.renderPerson({
      connectionId: '11111111-1111-4111-8111-111111111111',
      eventId: '21111111-1111-4111-8111-111111111111',
      attendeeId: '31111111-1111-4111-8111-111111111111',
      connectedAt: '2026-09-17T18:00:00.000Z',
      displayName: 'Maya Chen',
      email: 'maya@example.test',
      phone: '+1 619 555 0142',
      note: 'Private follow-up',
      tags: ['Follow up'],
    }))
    expect(screen.getByText('maya@example.test')).toBeVisible()

    act(() => store.clearPrivate())
    expect(screen.queryByText('maya@example.test')).toBeNull()
    expect(screen.queryByText('Private follow-up')).toBeNull()
    expect(store.getSnapshot().person).toBeNull()
  })

  it('erases a QR draw that settles after private clear', async () => {
    let painted = false
    let finish!: () => void
    const pending = new Promise<void>((resolve) => { finish = resolve })
    const clearRect = vi.fn(() => { painted = false })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ clearRect } as never)
    const rendered = renderDdx({ screen: 'home' })
    vi.mocked(rendered.bridge.renderMyQr).mockImplementation(async (canvas) => {
      await rendered.store.takeQrRenderer()?.(canvas)
    })

    await act(async () => {
      await rendered.store.views.renderMyQr({
        payload: 'private-test-payload',
        drawQr: vi.fn(async () => {
          await pending
          painted = true
        }),
      })
    })
    act(() => rendered.store.clearPrivate())
    finish()

    await waitFor(() => expect(clearRect).toHaveBeenCalled())
    await waitFor(() => expect(painted).toBe(false))
    expect(rendered.container.innerHTML).not.toContain('private-test-payload')
  })

  it('unbinds the camera without overwriting the route that removed the scanner', () => {
    const rendered = renderDdx({ screen: 'scan' })
    act(() => {
      rendered.store.clearPrivate()
      rendered.store.views.showScreen('signin')
    })
    expect(rendered.bridge.bindCameraVideo).toHaveBeenLastCalledWith(null)
    expect(rendered.actions.leaveScanner).not.toHaveBeenCalled()
  })
})

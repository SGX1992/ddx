import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'

import { SCREEN_IDS } from '../../src/state.js'
import { renderDdx } from '../../src/react/test/render-ddx'

afterEach(cleanup)

describe('React accessibility contract', () => {
  it('gives every route one focusable primary heading', () => {
    for (const id of SCREEN_IDS) {
      const rendered = renderDdx({ screen: id })
      const route = screen.getByTestId(`screen-${id}`)
      const headings = route.querySelectorAll('h1')
      expect(headings, id).toHaveLength(1)
      expect(headings[0], id).toHaveAttribute('tabindex', '-1')
      rendered.unmount()
    }
  })

  it('names every interactive control on the migrated routes', () => {
    for (const id of SCREEN_IDS) {
      const rendered = renderDdx({ screen: id })
      const route = screen.getByTestId(`screen-${id}`)
      for (const role of ['button', 'textbox', 'checkbox', 'link', 'searchbox'] as const) {
        for (const control of within(route).queryAllByRole(role)) {
          expect(control, `${id}: ${control.outerHTML}`).toHaveAccessibleName()
        }
      }
      rendered.unmount()
    }
  })

  it('keeps one current navigation destination and focuses each routed heading', async () => {
    const user = userEvent.setup()
    const { actions } = renderDdx({ screen: 'event' })
    expect(screen.getAllByRole('button', { current: 'page' })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'My QR' }))
    expect(actions.route).toHaveBeenCalledWith('home')
    expect(screen.getByRole('heading', { level: 1, name: 'My QR' })).toHaveFocus()
    expect(screen.getAllByRole('button', { current: 'page' })).toHaveLength(1)
  })
})

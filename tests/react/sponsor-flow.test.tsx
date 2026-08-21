import { act, cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderDdx } from '../../src/react/test/render-ddx'

const SPONSOR = {
  id: '11111111-1111-4111-8111-111111111111',
  eventId: '21111111-1111-4111-8111-111111111111',
  eventName: 'DDX San Diego',
  slug: 'freshform',
  name: 'FreshForm capture',
  description: 'Collect opted-in follow-ups.',
  logoUrl: null,
}

const PERSON = {
  connectionId: '31111111-1111-4111-8111-111111111111',
  eventId: SPONSOR.eventId,
  attendeeId: '41111111-1111-4111-8111-111111111111',
  connectedAt: '2026-09-17T18:00:00.000Z',
  displayName: 'Maya Chen',
  firstName: 'Maya',
  lastName: 'Chen',
  jobTitle: 'Head of Design',
  company: 'Dscout',
  location: 'San Diego, CA',
  avatarUrl: null,
  conversationPrompt: null,
  profileTags: [],
  context: 'Sponsor capture',
  email: 'maya@example.test',
  phone: null,
  linkedinUrl: null,
  noteId: null,
  note: '',
  tags: [],
  noteUpdatedAt: null,
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('DDX sponsor consent boundary', () => {
  it('keeps consent controlled and enables only the approved next scan', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'sponsor' })
    act(() => store.views.renderSponsor({ sponsor: SPONSOR, count: 7, enabled: true, consent: false }))

    const checkbox = screen.getByRole('checkbox', { name: /consented to sponsor follow-up/i })
    expect(checkbox).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Scan next badge' })).toBeDisabled()

    await user.click(checkbox)
    expect(actions.setSponsorConsent).toHaveBeenCalledWith(true)

    act(() => store.views.setSponsorConsent(true))
    expect(checkbox).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Scan next badge' }))
    expect(actions.startSponsorScan).toHaveBeenCalledOnce()

    act(() => store.views.setSponsorConsent(false))
    expect(checkbox).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Scan next badge' })).toBeDisabled()
  })

  it('keeps the private-note drawer controlled and delegates exit', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'sponsor' })
    act(() => store.views.renderSponsor({ sponsor: SPONSOR, count: 2, enabled: true, consent: false }))

    expect(screen.queryByLabelText('Optional private sponsor note')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Add a private note' }))
    expect(actions.setSponsorNotesVisible).toHaveBeenCalledWith(true)

    act(() => store.views.setSponsorNotesVisible(true))
    expect(screen.getByLabelText('Optional private sponsor note')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Hide private note' })).toHaveAttribute('aria-expanded', 'true')

    await user.click(screen.getByRole('button', { name: 'Exit sponsor capture' }))
    expect(actions.exitSponsor).toHaveBeenCalledOnce()
  })

  it('keeps sponsor note typing local while save status re-renders', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'sponsor' })
    act(() => {
      store.views.renderSponsor({ sponsor: SPONSOR, count: 2, enabled: true, consent: false })
      store.views.renderPerson(PERSON)
      store.views.setSponsorNotesVisible(true)
    })
    vi.mocked(actions.updateNote).mockImplementation((connectionId) => {
      store.views.setNoteStatus(connectionId, 'pending')
    })

    await user.type(screen.getByLabelText('Optional private sponsor note'), 'Sponsor follow-up')
    expect(actions.updateNote).toHaveBeenLastCalledWith(PERSON.connectionId, 'Sponsor follow-up')
  })

  it('renders sponsor membership absence without exposing capture controls', () => {
    renderDdx({ screen: 'sponsor' })
    expect(screen.getByText('Sponsor access is not enabled for this account.')).toBeVisible()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Scan next badge' })).toBeNull()
  })
})

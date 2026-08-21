import { act, cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderDdx } from '../../src/react/test/render-ddx'

const MAYA_ID = '61111111-1111-4111-8111-111111111111'
const CONNECTION_ID = '71111111-1111-4111-8111-111111111111'

const PUBLIC_MAYA = {
  attendeeId: MAYA_ID,
  displayName: 'Maya Chen',
  company: 'Dscout',
  location: 'San Diego, CA',
  linkedinUrl: 'https://www.linkedin.com/in/mayachen',
  avatarUrl: 'https://images.example/maya.webp',
  jobTitle: 'Head of Design',
  profileTags: ['product design', 'research systems'],
  attendeeType: 'Partner',
  connectionId: null,
  requestId: null,
  requestStatus: null,
  requestDirection: null,
}

const CONNECTED_MAYA = {
  connectionId: CONNECTION_ID,
  eventId: '11111111-1111-4111-8111-111111111111',
  attendeeId: MAYA_ID,
  connectedAt: '2026-09-17T17:42:00.000Z',
  displayName: 'Maya Chen',
  firstName: 'Maya',
  lastName: 'Chen',
  jobTitle: 'Head of Design',
  company: 'Dscout',
  location: 'San Diego, CA',
  avatarUrl: null,
  conversationPrompt: 'Running diary studies with AI agents',
  profileTags: ['product design', 'research systems'],
  context: 'Table Talks',
  hasNote: true,
}

const MAYA_PERSON = {
  ...CONNECTED_MAYA,
  avatarUrl: 'https://images.example/maya-connected.webp',
  email: 'maya@example.test',
  phone: '+1 619 555 0142',
  linkedinUrl: 'https://www.linkedin.com/in/mayachen',
  noteId: '81111111-1111-4111-8111-111111111111',
  note: 'Met after the research panel',
  tags: ['Follow up'],
  noteUpdatedAt: '2026-09-17T17:45:00.000Z',
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('DDX People and connection privacy', () => {
  it('renders public discovery data without private contact details and requests a connection', async () => {
    const user = userEvent.setup()
    const { actions, container, store } = renderDdx({ screen: 'list' })

    act(() => store.views.renderDirectory([PUBLIC_MAYA], { query: '' }))

    const card = screen.getByRole('article', { name: 'Maya Chen' })
    expect(within(card).getByText('Head of Design · Dscout')).toBeVisible()
    expect(within(card).getByText('Partner')).toBeVisible()
    expect(within(card).getByRole('img', { name: 'Maya Chen' })).toHaveAttribute('src', PUBLIC_MAYA.avatarUrl)
    expect(within(card).getByText('San Diego, CA')).toBeVisible()
    const linkedin = within(card).getByRole('link', { name: 'Open Maya Chen on LinkedIn' })
    expect(linkedin).toHaveClass('text-linkedin', 'rounded-full')
    expect(linkedin.parentElement).toContainElement(
      within(card).getByRole('button', { name: 'Request to connect with Maya Chen' }),
    )
    expect(container).not.toHaveTextContent('maya@example.test')
    expect(container).not.toHaveTextContent('+1 619')

    await user.click(within(card).getByRole('button', { name: 'Request to connect with Maya Chen' }))
    expect(actions.requestConnection).toHaveBeenCalledWith(MAYA_ID)
  })

  it('renders incoming, outgoing, and connected request states with exact actions', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'list' })
    const incoming = {
      ...PUBLIC_MAYA,
      requestId: '91111111-1111-4111-8111-111111111111',
      requestStatus: 'pending',
      requestDirection: 'incoming',
    }
    const outgoing = {
      ...PUBLIC_MAYA,
      attendeeId: 'a1111111-1111-4111-8111-111111111111',
      displayName: 'Jordan Reyes',
      requestId: 'b1111111-1111-4111-8111-111111111111',
      requestStatus: 'pending',
      requestDirection: 'outgoing',
    }
    const connected = {
      ...PUBLIC_MAYA,
      attendeeId: 'c1111111-1111-4111-8111-111111111111',
      displayName: 'Ari Patel',
      connectionId: 'd1111111-1111-4111-8111-111111111111',
    }

    act(() => store.views.renderDirectory([incoming, outgoing, connected]))
    await user.click(screen.getByRole('button', { name: 'Accept Maya Chen' }))
    expect(actions.respondToConnection).toHaveBeenCalledWith(incoming.requestId, 'accepted')
    await user.click(screen.getByRole('button', { name: 'Decline Maya Chen' }))
    expect(actions.respondToConnection).toHaveBeenCalledWith(incoming.requestId, 'declined')
    expect(screen.getByRole('button', { name: 'Connection requested from Jordan Reyes' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'View connection with Ari Patel' }))
    expect(actions.openPerson).toHaveBeenCalledWith(connected.connectionId)
  })

  it('searches name, role, company, and tags through the existing people action', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'list' })
    act(() => {
      store.views.renderConnections([CONNECTED_MAYA], { query: '' })
      store.views.renderDirectory([PUBLIC_MAYA], { query: '' })
    })

    await user.type(screen.getByRole('searchbox', { name: 'Search people' }), 'research systems')
    expect(actions.setPeopleQuery).toHaveBeenLastCalledWith('research systems')
    expect(screen.getAllByText('Maya Chen')).toHaveLength(2)
  })

  it('shows private details only for a connected person and wires contact actions', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'detail' })
    act(() => store.views.renderPerson(MAYA_PERSON))

    expect(screen.getByText('maya@example.test')).toBeVisible()
    expect(screen.getByText('+1 619 555 0142')).toBeVisible()
    expect(screen.getByRole('img', { name: 'Maya Chen' })).toHaveAttribute('src', MAYA_PERSON.avatarUrl)
    expect(screen.getByRole('link', { name: 'Open Maya Chen on LinkedIn' })).toHaveClass('text-linkedin')

    await user.click(screen.getByRole('button', { name: "Copy Maya Chen's email" }))
    expect(actions.copyContact).toHaveBeenCalledWith(CONNECTION_ID, 'email')
    await user.click(screen.getByRole('button', { name: 'Email Maya Chen' }))
    expect(actions.emailPerson).toHaveBeenCalledWith(CONNECTION_ID)
  })

  it('keeps the private note local to the selected connection and replaces it atomically', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'detail' })
    act(() => store.views.renderPerson(MAYA_PERSON))

    const note = screen.getByRole('textbox', { name: 'Private note' })
    await user.clear(note)
    await user.type(note, 'Follow up Thursday')
    expect(actions.updateNote).toHaveBeenLastCalledWith(CONNECTION_ID, 'Follow up Thursday')

    act(() => store.views.renderPerson({
      ...MAYA_PERSON,
      connectionId: 'e1111111-1111-4111-8111-111111111111',
      attendeeId: 'f1111111-1111-4111-8111-111111111111',
      displayName: 'Jordan Reyes',
      note: 'Send portfolio link',
      tags: [],
    }))

    expect(screen.getByRole('textbox', { name: 'Private note' })).toHaveValue('Send portfolio link')
    expect(screen.getByText('Saved automatically')).toBeVisible()
  })

  it('uses pressed states for private follow-up tags without optimistic mutation', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'detail' })
    act(() => store.views.renderPerson(MAYA_PERSON))

    expect(screen.getByRole('button', { name: 'Follow up' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Hiring' }))
    expect(actions.togglePersonTag).toHaveBeenCalledWith(CONNECTION_ID, 'Hiring')
    expect(screen.getByRole('button', { name: 'Hiring' })).toHaveAttribute('aria-pressed', 'false')
  })
})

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
  email: 'maya@example.test',
  phone: '+1 619 555 0142',
  conversationPrompt: 'Running diary studies with AI agents',
  note: 'Never expose this note',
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
  attendeeType: 'Partner',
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
    expect(within(card).getByText('Dscout')).toBeVisible()
    expect(within(card).queryByText('Head of Design')).toBeNull()
    expect(within(card).queryByText('Partner')).toBeNull()
    expect(within(card).getByRole('img', { name: 'Maya Chen' })).toHaveAttribute('src', PUBLIC_MAYA.avatarUrl)
    expect(within(card).queryByText('San Diego, CA')).toBeNull()
    expect(within(card).queryByText('product design')).toBeNull()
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

  it('opens an unconnected public profile and keeps private details hidden', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'list' })
    act(() => store.views.renderDirectory([PUBLIC_MAYA], { query: '' }))

    await user.click(screen.getByRole('button', { name: "View Maya Chen's public profile" }))

    const publicProfile = screen.getByRole('dialog')
    expect(publicProfile).toHaveClass('ddx-mobile-viewport')
    expect(publicProfile).not.toHaveClass('inset-0')
    expect(within(publicProfile).getByRole('heading', { name: 'Maya Chen' })).toBeVisible()
    expect(within(publicProfile).getByText('Head of Design · Dscout')).toBeVisible()
    expect(within(publicProfile).getByText('product design')).toBeVisible()
    expect(within(publicProfile).getByText('research systems')).toBeVisible()
    expect(within(publicProfile).getByText('Partner')).toBeVisible()
    expect(within(publicProfile).getByRole('region', { name: 'Public profile details' })).toBeVisible()
    expect(within(publicProfile).queryByText('maya@example.test')).toBeNull()
    expect(within(publicProfile).queryByText('+1 619 555 0142')).toBeNull()
    expect(within(publicProfile).queryByText(/Running diary studies with AI agents/)).toBeNull()
    expect(within(publicProfile).queryByText('Never expose this note')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Connect with Maya Chen' }))
    expect(actions.requestConnection).toHaveBeenCalledWith(MAYA_ID)
    await user.click(screen.getByRole('button', { name: 'Back to people' }))
    expect(screen.getByRole('heading', { name: 'People' })).toBeVisible()
  })

  it('renders every public field as a labeled profile component instead of explanatory copy', async () => {
    const user = userEvent.setup()
    const { store } = renderDdx({ screen: 'list' })
    act(() => store.views.renderDirectory([PUBLIC_MAYA], { query: '' }))

    await user.click(screen.getByRole('button', { name: "View Maya Chen's public profile" }))

    const publicProfile = screen.getByRole('dialog')
    const details = within(publicProfile).getByRole('region', { name: 'Public profile details' })
    expect(within(details).getByText('Role')).toBeVisible()
    expect(within(details).getByText('Head of Design')).toBeVisible()
    expect(within(details).getByText('Company')).toBeVisible()
    expect(within(details).getByText('Dscout')).toBeVisible()
    expect(within(details).getByText('Location')).toBeVisible()
    expect(within(details).getByText('San Diego, CA')).toBeVisible()
    expect(within(details).getByText('Attendee type')).toBeVisible()
    expect(within(details).getByText('Partner')).toBeVisible()
    expect(within(details).getByText('Interests')).toBeVisible()
    expect(within(details).getByText('product design')).toBeVisible()
    expect(within(details).getByText('research systems')).toBeVisible()
    expect(within(details).getByRole('link', { name: 'Open Maya Chen on LinkedIn' })).toHaveAttribute(
      'href',
      PUBLIC_MAYA.linkedinUrl,
    )
    expect(within(publicProfile).queryByText(/Attendees see your photo/)).toBeNull()
    expect(within(publicProfile).queryByText('maya@example.test')).toBeNull()
    expect(within(publicProfile).queryByText('+1 619 555 0142')).toBeNull()
  })

  it('presents public details as one readable profile information list', async () => {
    const user = userEvent.setup()
    const { store } = renderDdx({ screen: 'list' })
    act(() => store.views.renderDirectory([PUBLIC_MAYA], { query: '' }))

    await user.click(screen.getByRole('button', { name: "View Maya Chen's public profile" }))

    const publicProfile = screen.getByRole('dialog')
    const information = within(publicProfile).getByRole('list', { name: 'Public profile information' })
    expect(within(information).getAllByRole('listitem')).toHaveLength(8)
    expect(within(information).getByRole('link', { name: 'Open Maya Chen on LinkedIn' })).toBeVisible()
  })

  it('keeps every public field visible while an outgoing request is pending', async () => {
    const user = userEvent.setup()
    const { store } = renderDdx({ screen: 'list' })
    act(() => store.views.renderDirectory([{
      ...PUBLIC_MAYA,
      requestId: '91111111-1111-4111-8111-111111111111',
      requestStatus: 'pending',
      requestDirection: 'outgoing',
    }], { query: '' }))

    await user.click(screen.getByRole('tab', { name: 'Requests 1' }))
    await user.click(screen.getByRole('tab', { name: 'Sent 1' }))
    await user.click(screen.getByRole('button', { name: "View Maya Chen's public profile" }))

    const publicProfile = screen.getByRole('dialog')
    expect(within(publicProfile).getByRole('img', { name: 'Maya Chen' })).toHaveAttribute('src', PUBLIC_MAYA.avatarUrl)
    expect(within(publicProfile).getByRole('heading', { name: 'Maya Chen' })).toBeVisible()
    expect(within(publicProfile).getByText('Head of Design · Dscout')).toBeVisible()
    expect(within(publicProfile).getByText('San Diego, CA')).toBeVisible()
    expect(within(publicProfile).getByText('product design')).toBeVisible()
    expect(within(publicProfile).getByText('research systems')).toBeVisible()
    expect(within(publicProfile).getByText('Partner')).toBeVisible()
    expect(within(publicProfile).getByRole('link', { name: 'Open Maya Chen on LinkedIn' })).toHaveAttribute(
      'href',
      PUBLIC_MAYA.linkedinUrl,
    )
    expect(within(publicProfile).getByRole('button', { name: 'Connection requested from Maya Chen' })).toBeDisabled()
    expect(within(publicProfile).queryByText('maya@example.test')).toBeNull()
    expect(within(publicProfile).queryByText('+1 619 555 0142')).toBeNull()
    expect(within(publicProfile).queryByText(/Running diary studies with AI agents/)).toBeNull()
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
      ...CONNECTED_MAYA,
      attendeeId: 'c1111111-1111-4111-8111-111111111111',
      displayName: 'Ari Patel',
      connectionId: 'd1111111-1111-4111-8111-111111111111',
    }

    act(() => {
      store.views.renderConnections([connected], { query: '' })
      store.views.renderDirectory([incoming, outgoing])
    })
    await user.click(screen.getByRole('button', { name: 'Accept Maya Chen' }))
    expect(actions.respondToConnection).toHaveBeenCalledWith(incoming.requestId, 'accepted')
    await user.click(screen.getByRole('button', { name: 'Decline Maya Chen' }))
    expect(actions.respondToConnection).toHaveBeenCalledWith(incoming.requestId, 'declined')
    await user.click(screen.getByRole('tab', { name: 'Sent 1' }))
    expect(screen.getByRole('button', { name: 'Connection requested from Jordan Reyes' })).toBeDisabled()
    await user.click(screen.getByRole('tab', { name: 'Connections 1' }))
    await user.click(screen.getByRole('button', { name: 'Open Ari Patel' }))
    expect(actions.openPerson).toHaveBeenCalledWith(connected.connectionId)
  })

  it('organizes discovery, connections, received requests, and sent requests in the People tabs', async () => {
    const user = userEvent.setup()
    const { store } = renderDdx({ screen: 'list' })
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

    act(() => {
      store.views.renderConnections([CONNECTED_MAYA], { query: '' })
      store.views.renderDirectory([incoming, outgoing], { query: '' })
    })

    expect(screen.getByRole('tab', { name: 'Requests 2' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Received 1' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Accept Maya Chen' })).toBeVisible()
    expect(screen.queryByText('Jordan Reyes')).toBeNull()

    await user.click(screen.getByRole('tab', { name: 'Sent 1' }))
    expect(screen.getByRole('button', { name: 'Connection requested from Jordan Reyes' })).toBeDisabled()
    expect(screen.queryByText('Maya Chen')).toBeNull()

    await user.click(screen.getByRole('tab', { name: 'Connections 1' }))
    expect(screen.getByRole('button', { name: 'Open Maya Chen' })).toBeVisible()

    await user.click(screen.getByRole('tab', { name: 'Browse' }))
    expect(screen.getByText('No attendees to browse right now.')).toBeVisible()
  })

  it('shows locked email and phone rows on an unconnected public profile', async () => {
    const user = userEvent.setup()
    const { store } = renderDdx({ screen: 'list' })
    act(() => store.views.renderDirectory([PUBLIC_MAYA], { query: '' }))

    await user.click(screen.getByRole('button', { name: "View Maya Chen's public profile" }))

    const information = within(screen.getByRole('dialog')).getByRole('list', { name: 'Public profile information' })
    expect(within(information).getByText('Email')).toBeVisible()
    expect(within(information).getByText('Phone')).toBeVisible()
    expect(within(information).getAllByText('Available after connecting')).toHaveLength(2)
    expect(within(information).queryByText('maya@example.test')).toBeNull()
    expect(within(information).queryByText('+1 619 555 0142')).toBeNull()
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
    expect(screen.getByText('Maya Chen')).toBeVisible()
    await user.click(screen.getByRole('tab', { name: 'Connections 1' }))
    expect(screen.getByText('Maya Chen')).toBeVisible()
  })

  it('shows private details only for a connected person and wires contact actions', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'detail' })
    act(() => store.views.renderPerson(MAYA_PERSON))

    expect(screen.getByText('maya@example.test')).toBeVisible()
    expect(screen.getByText('+1 619 555 0142')).toBeVisible()
    expect(screen.getByText(/Running diary studies with AI agents/)).toBeVisible()
    expect(screen.getByText('product design')).toBeVisible()
    expect(screen.getByText('research systems')).toBeVisible()
    expect(screen.getByText('Partner')).toBeVisible()
    expect(screen.getByText(
      'Your email, phone when provided, and conversation prompt become available to that person.',
    )).toBeVisible()
    expect(screen.getByDisplayValue('Met after the research panel')).toBeVisible()
    expect(screen.getByRole('img', { name: 'Maya Chen' })).toHaveAttribute('src', MAYA_PERSON.avatarUrl)
    expect(screen.getByRole('link', { name: 'Open Maya Chen on LinkedIn' })).toHaveClass('text-linkedin')

    const emailRow = screen.getByRole('group', { name: 'Email' })
    expect(within(emailRow).getByText('maya@example.test')).toBeVisible()
    expect(within(emailRow).getByRole('button', { name: "Copy Maya Chen's email" })).toBeVisible()
    expect(screen.queryByText('Copy email')).toBeNull()
    await user.click(within(emailRow).getByRole('button', { name: "Copy Maya Chen's email" }))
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

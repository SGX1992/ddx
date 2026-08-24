import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderDdx } from '../../src/react/test/render-ddx'

const EVENT = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'san-diego-26',
  name: 'DDX San Diego',
  startsAt: '2026-09-17T16:00:00.000Z',
  endsAt: '2026-09-18T01:00:00.000Z',
  timezone: 'America/Los_Angeles',
  venue: 'Park & Market',
  city: 'San Diego, CA',
  status: 'active',
}

const AGENDA = [
  {
    id: '21111111-1111-4111-8111-111111111111',
    eventId: EVENT.id,
    title: 'Research systems',
    description: 'Build a durable research practice.',
    startsAt: '2026-09-17T17:00:00.000Z',
    endsAt: '2026-09-17T17:45:00.000Z',
    location: 'Main Stage',
    track: 'Main Stage',
    speakerNames: ['Maya Chen'],
    status: 'live',
    saved: false,
  },
  {
    id: '31111111-1111-4111-8111-111111111111',
    eventId: EVENT.id,
    title: 'Designing with evidence',
    description: 'A practical workshop.',
    startsAt: '2026-09-17T17:00:00.000Z',
    endsAt: '2026-09-17T17:45:00.000Z',
    location: 'Workshop Room',
    track: 'Workshop',
    speakerNames: ['Jordan Reyes'],
    status: 'upcoming',
    saved: true,
  },
  {
    id: '41111111-1111-4111-8111-111111111111',
    eventId: EVENT.id,
    title: 'Morning welcome',
    description: null,
    startsAt: '2026-09-17T16:00:00.000Z',
    endsAt: '2026-09-17T16:30:00.000Z',
    location: 'Foyer',
    track: 'Foyer',
    speakerNames: [],
    status: 'past',
    saved: false,
  },
] as const

const ORIGINAL_EVENT_PHOTO = 'https://images.squarespace-cdn.com/content/v1/6484538437497e658ccebff0/1768757562327-RN33JOR9JU39MCMUMYZO/22_ASA5590.jpg?format=1500w'
const ORIGINAL_PARTNERS = ['FreshForm', 'San Diego Design Week', 'dscout', 'GAIN Conversion', 'Burnham Center']

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('DDX Event, My QR, and Agenda', () => {
  it('personalizes the badge with the attendee full name and registration type', () => {
    const { store } = renderDdx({ screen: 'home' })
    act(() => {
      store.views.renderAuth({ profile: {
        id: 'attendee-1', displayName: 'Gauravi Linjara', firstName: 'Gauravi', lastName: 'Linjara',
      } })
      store.views.renderEvent({ event: EVENT, registration: { attendeeType: 'Speaker', badgeNumber: '0417' } })
    })

    expect(screen.getByRole('heading', { name: 'Gauravi Linjara' })).toBeVisible()
    expect(screen.getByText('DDX ’26 · Speaker')).toBeVisible()
  })

  it('uses the separate first and last names instead of a stale lowercase display name', () => {
    const { store } = renderDdx({ screen: 'home' })
    act(() => store.views.renderAuth({ profile: {
      id: 'attendee-1', displayName: 'gauravilinjara', firstName: 'Gauravi', lastName: 'Linjara',
    } }))

    expect(screen.getByRole('heading', { name: 'Gauravi Linjara' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'gauravilinjara' })).toBeNull()
  })

  it('keeps the QR connection explanation to two intentional lines', () => {
    renderDdx({ screen: 'home' })

    expect(screen.getByText('One person scans. Both of you connect.')).toHaveClass('block')
    expect(screen.getByText('The moment and session are saved.')).toHaveClass('block')
  })

  it('uses a restrained utility treatment for the badge label', () => {
    renderDdx({ screen: 'home' })

    expect(screen.getByText('Your badge')).toHaveClass(
      'font-medium',
      'tracking-[0.10em]',
      'text-foreground/70',
    )
  })

  it('places the supplied DDX logo on the homepage photo', () => {
    renderDdx({ screen: 'home' })

    const logo = within(screen.getByTestId('legacy-event-photo')).getByRole('img', { name: 'DDX' })
    expect(logo).toHaveAttribute('src', '/assets/ddx-logo.webp')
    expect(logo).toHaveClass('h-[30px]', 'w-[92px]', 'invert')
    expect(existsSync(resolve('public/assets/ddx-logo.webp'))).toBe(true)
  })

  it('uses the supplied DDX logo in the Event header', () => {
    const { store } = renderDdx({ screen: 'event' })
    act(() => store.views.renderEvent({ event: EVENT }))

    const header = screen.getByRole('heading', { name: 'DDX San Diego' }).closest('header')
    expect(header).not.toBeNull()
    const logo = within(header as HTMLElement).getByRole('img', { name: 'DDX' })
    expect(logo.tagName).toBe('IMG')
    expect(logo).toHaveAttribute('src', '/assets/ddx-logo.webp')
    expect(logo).toHaveClass('h-[30px]', 'w-[92px]', 'invert')
  })

  it('restores the original event photography and partner artwork', () => {
    const rendered = renderDdx({ screen: 'home' })
    const homePhoto = screen.getByTestId('legacy-event-photo')
    expect(homePhoto).toHaveStyle({ backgroundImage: expect.stringContaining(ORIGINAL_EVENT_PHOTO) })

    act(() => rendered.store.views.showScreen('connected'))
    const connectionPhoto = screen.getByTestId('legacy-connection-photo')
    expect(connectionPhoto).toHaveStyle({ backgroundImage: expect.stringContaining(ORIGINAL_EVENT_PHOTO) })

    act(() => {
      rendered.store.views.renderEvent({ event: EVENT, agendaCount: AGENDA.length, nextSession: AGENDA[0] })
      rendered.store.views.showScreen('event')
    })
    expect(screen.getByRole('heading', { name: 'Partners' })).toBeVisible()
    expect(screen.getByRole('img', { name: 'DDX San Diego partner logos' })).toBeVisible()
    for (const partner of ORIGINAL_PARTNERS) expect(screen.queryByText(partner)).toBeNull()
    expect(screen.queryByText('Presenting partner')).toBeNull()
  })

  it('renders the supplied partner artwork once without cropped duplicate tiles', () => {
    const { store } = renderDdx({ screen: 'event' })
    act(() => store.views.renderEvent({ event: EVENT }))

    const partners = screen.getByTestId('event-partners')
    const logos = within(partners).getAllByRole('img')
    expect(logos).toHaveLength(1)
    expect(logos[0]).toHaveAttribute('src', '/assets/ddx-san-diego-partners.webp')
    expect(logos[0]).toHaveClass('object-contain')

    expect(existsSync(resolve('public/assets/ddx-san-diego-partners.webp'))).toBe(true)
  })

  it('makes incoming connection requests prominent from the Event home', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'event' })
    act(() => store.views.renderDirectory([{
      attendeeId: '61111111-1111-4111-8111-111111111111',
      displayName: 'Maya Chen',
      company: 'Dscout',
      location: 'San Diego, CA',
      linkedinUrl: 'https://www.linkedin.com/in/mayachen',
      avatarUrl: null,
      jobTitle: 'Head of Design',
      profileTags: ['research systems'],
      attendeeType: 'Partner',
      connectionId: null,
      requestId: '91111111-1111-4111-8111-111111111111',
      requestStatus: 'pending',
      requestDirection: 'incoming',
    }]))

    const alert = screen.getByRole('button', { name: 'View 1 connection request' })
    expect(alert).toBeVisible()
    await user.click(alert)
    expect(actions.route).toHaveBeenCalledWith('list')
    expect(screen.getByRole('tab', { name: 'Requests 1' })).toHaveAttribute('aria-selected', 'true')
  })

  it('opens only validated event utilities and copies available venue Wi-Fi', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'event' })

    act(() => {
      store.views.renderEvent({ event: EVENT, agendaCount: AGENDA.length, nextSession: AGENDA[0] })
      store.views.renderEventHub({
        agendaUrl: 'https://www.ddxconference.com/agenda',
        mapsUrl: 'https://maps.google.com/?q=Park+Market',
        venueMapUrl: 'javascript:alert(1)',
        whatsappUrl: 'http://example.test/not-secure',
        wifiName: 'Park & Market Guest',
        wifiPassword: 'private-password',
      })
    })

    expect(screen.getByRole('heading', { name: 'DDX San Diego' })).toBeVisible()
    expect(screen.getByTestId('legacy-event-utilities')).toHaveClass(
      'compact-event-utility-list',
      'bg-[#111]',
    )
    expect(screen.getByTestId('legacy-event-utilities')).not.toHaveClass('gap-3')
    expect(screen.getByRole('link', { name: 'Agenda' })).toHaveAttribute(
      'href',
      'https://www.ddxconference.com/agenda',
    )
    expect(screen.getByRole('link', { name: 'Agenda' })).toHaveClass(
      'min-h-[60px]',
      'border-b',
    )
    expect(screen.getByRole('link', { name: 'Find venue' })).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('link', { name: 'Find venue' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    )
    expect(screen.queryByRole('link', { name: 'Floor plan' })).toBeNull()
    expect(screen.getByText('Floor plan').closest('[aria-disabled="true"]')).not.toBeNull()
    expect(screen.queryByRole('link', { name: 'WhatsApp group' })).toBeNull()

    await user.click(screen.getByRole('button', { name: /^Venue Wi-Fi/ }))
    expect(actions.copyWifi).toHaveBeenCalledOnce()
    expect(screen.getByText('Park & Market Guest')).toBeVisible()
  })

  it('shows passwordless UCSD guest Wi-Fi and copies the network name', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'event' })

    act(() => {
      store.views.renderEvent({ event: EVENT })
      store.views.renderEventHub({ wifiName: 'UCSD-GUEST', wifiPassword: null })
    })

    const wifiButton = screen.getByRole('button', { name: /^Venue Wi-Fi/ })
    expect(wifiButton).toBeEnabled()
    expect(screen.queryByText('Copy venue Wi-Fi')).toBeNull()
    expect(screen.getByText('UCSD-GUEST · No password required')).toBeVisible()

    await user.click(wifiButton)
    expect(actions.copyWifi).toHaveBeenCalledOnce()
  })

  it('uses the WhatsApp logo for the WhatsApp group link', () => {
    const { store } = renderDdx({ screen: 'event' })

    act(() => {
      store.views.renderEvent({ event: EVENT })
      store.views.renderEventHub({ whatsappUrl: 'https://chat.whatsapp.com/example' })
    })

    const link = screen.getByRole('link', { name: 'WhatsApp group' })
    expect(link.querySelector('svg[data-brand-icon="whatsapp"]')).not.toBeNull()
  })

  it('opens the approved floor plan and event feedback destinations', () => {
    const { store } = renderDdx({ screen: 'event' })

    act(() => {
      store.views.renderEvent({ event: EVENT })
      store.views.renderEventHub({
        venueMapUrl: 'https://ddxconference.com/sandiego/floorplan',
        feedbackUrl: 'https://sgx.notion.site/14af9c27f8dc48b0b787cf3b2dfd7956?pvs=105',
      })
    })

    expect(screen.getByRole('link', { name: 'Floor plan' })).toHaveAttribute(
      'href',
      'https://ddxconference.com/sandiego/floorplan',
    )
    expect(screen.getByRole('link', { name: 'Event feedback' })).toHaveAttribute(
      'href',
      'https://sgx.notion.site/14af9c27f8dc48b0b787cf3b2dfd7956?pvs=105',
    )
  })

  it('renders unavailable event utilities as disabled non-links', () => {
    const { store } = renderDdx({ screen: 'event' })

    act(() => {
      store.views.renderEvent({ event: EVENT })
      store.views.renderEventHub({})
    })

    expect(screen.queryByRole('link', { name: 'Agenda' })).toBeNull()
    expect(screen.getByText('Agenda').closest('[aria-disabled="true"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: /^Venue Wi-Fi/ })).toBeDisabled()
  })

  it('keeps the private QR payload outside React and erases the canvas backing store', async () => {
    const clearRect = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ clearRect } as never)
    const drawQr = vi.fn(async (canvas: HTMLCanvasElement) => {
      canvas.width = 280
      canvas.height = 280
    })
    const rendered = renderDdx({ screen: 'home' })
    vi.mocked(rendered.bridge.renderMyQr).mockImplementation(async (canvas) => {
      await rendered.store.takeQrRenderer()?.(canvas)
    })

    await act(async () => {
      await rendered.store.views.renderMyQr({
        payload: 'ddx://connect/v1/private-value',
        drawQr,
      })
    })

    const canvas = screen.getByRole('img', { name: 'Your DDX QR code' }) as HTMLCanvasElement
    await waitFor(() => expect(drawQr).toHaveBeenCalledWith(canvas, 'ddx://connect/v1/private-value'))
    expect(rendered.container.innerHTML).not.toContain('ddx://connect/v1/private-value')
    expect(rendered.container.querySelectorAll('canvas')).toHaveLength(1)

    const previousWidth = canvas.width
    rendered.unmount()
    expect(clearRect).toHaveBeenCalledWith(0, 0, previousWidth, canvas.height)
    expect(canvas.width).toBe(previousWidth)
  })

  it('keeps agenda search and filters controlled and sends exact save actions', async () => {
    const user = userEvent.setup()
    const { actions, store } = renderDdx({ screen: 'agenda' })

    act(() => {
      store.views.renderEvent({ event: EVENT })
      store.views.renderAgenda(AGENDA, { query: '', filter: 'all' })
    })

    await user.type(screen.getByRole('searchbox', { name: 'Search sessions' }), 'research')
    expect(actions.setAgendaQuery).toHaveBeenLastCalledWith('research')

    await user.click(screen.getByRole('button', { name: 'My schedule' }))
    expect(actions.setAgendaFilter).toHaveBeenCalledWith('mine')

    await user.click(screen.getByRole('button', { name: 'Save Research systems' }))
    expect(actions.toggleAgenda).toHaveBeenCalledWith(AGENDA[0].id)
  })

  it('groups exact start times and exposes live, upcoming, and past session states', () => {
    const { store } = renderDdx({ screen: 'agenda' })

    act(() => {
      store.views.renderEvent({ event: EVENT })
      store.views.renderAgenda(AGENDA, { query: '', filter: 'all' })
    })

    const liveSlot = screen.getByTestId(`agenda-slot-${AGENDA[0].startsAt}`)
    expect(within(liveSlot).getByText('Live')).toBeVisible()
    expect(within(liveSlot).getByText('Research systems')).toBeVisible()
    expect(within(liveSlot).getByText('Designing with evidence')).toBeVisible()
    expect(screen.getByTestId(`agenda-slot-${AGENDA[2].startsAt}`)).toHaveTextContent('Past')
    expect(screen.getByRole('button', { name: 'Remove Designing with evidence' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByTestId('agenda-list')).toHaveClass('min-w-0')
  })
})

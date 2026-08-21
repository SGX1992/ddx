import { describe, expect, it, vi } from 'vitest'

import { createReactViewStore } from '../../src/react/view-store'

describe('React view store', () => {
  it('commits a new frozen display-only auth snapshot and clears private projections', () => {
    const store = createReactViewStore()
    const first = store.getSnapshot()

    store.views.renderAuth({
      email: 'person@example.test',
      profile: { displayName: 'A Person' },
      session: { access_token: 'access_token', refresh_token: 'refresh_token' },
      otp: '123456',
      qr_token: 'qr_token',
    } as never)

    const second = store.getSnapshot()
    expect(second).not.toBe(first)
    expect(Object.isFrozen(second)).toBe(true)
    expect(Object.isFrozen(second.auth)).toBe(true)
    expect(Object.isFrozen(second.auth.profile)).toBe(true)
    expect(second.auth.email).toBe('person@example.test')
    expect(JSON.stringify(second)).not.toMatch(/access_token|refresh_token|qr_token|123456/)

    store.views.renderConnections([{
      connectionId: 'connection-1',
      attendeeId: 'attendee-1',
      displayName: 'Connected Person',
      email: 'connected@example.test',
      phone: '+15555550100',
      note: 'Private connection note',
      tags: ['Qualified lead'],
    }])
    store.views.renderDirectory([{
      attendeeId: 'attendee-2',
      displayName: 'Public Person',
      avatarUrl: 'https://images.example/public.webp',
      jobTitle: 'Design lead',
      profileTags: ['Service design'],
      attendeeType: 'Speaker',
      email: 'must-not-project@example.test',
      phone: '+15555550101',
      note: 'Must not project',
      tags: ['Private tag'],
    }] as never)
    expect(store.getSnapshot().directory[0]).toMatchObject({
      avatarUrl: 'https://images.example/public.webp',
      jobTitle: 'Design lead',
      profileTags: ['Service design'],
      attendeeType: 'Speaker',
    })
    store.views.renderPerson({
      connectionId: 'connection-1',
      attendeeId: 'attendee-1',
      displayName: 'Connected Person',
      note: 'Owner-visible note',
      tags: ['Qualified lead'],
    })
    store.views.renderSponsor({
      sponsor: { id: 'sponsor-1', name: 'Sponsor' },
      person: null,
      count: 3,
      enabled: true,
      consent: true,
    })
    store.views.setSponsorNotesVisible(true)
    store.views.setNoteStatus('connection-1', 'pending')
    store.views.showError({ code: 'NETWORK', title: 'Offline', message: 'Try again', retryable: true })
    store.views.showToast('x'.repeat(200))

    const beforeClear = store.getSnapshot()
    expect(JSON.stringify(beforeClear.directory)).not.toMatch(/must-not-project|Private tag|email|phone|note|tags/)
    expect(JSON.stringify(beforeClear.connections)).not.toMatch(/connected@example|5555550100|Private connection note|Qualified lead/)
    expect(beforeClear.person?.note).toBe('Owner-visible note')
    expect(beforeClear.sponsorNotesVisible).toBe(true)
    expect(beforeClear.toast?.message).toHaveLength(160)

    const clearVersion = beforeClear.auth.clearVersion
    store.views.renderAuth({
      email: 'person@example.test', profile: { displayName: 'A Person' }, clearSensitive: true,
    })
    expect(store.getSnapshot().auth.clearVersion).toBe(clearVersion + 1)

    store.clearPrivate()
    const cleared = store.getSnapshot()
    expect(cleared.auth.email).toBe('')
    expect(cleared.person).toBeNull()
    expect(cleared.connections).toEqual([])
    expect(cleared.directory).toEqual([])
    expect(cleared.sponsor).toBeNull()
    expect(cleared.sponsorNotesVisible).toBe(false)
    expect(cleared.noteStatus).toBeNull()
    expect(cleared.error).toBeNull()
    expect(cleared.toast).toBeNull()
  })

  it('copies and recursively freezes nested arrays before notifying a captured subscriber set', () => {
    const store = createReactViewStore()
    const speakerNames = ['First Speaker']
    const calls: string[] = []
    let unsubscribeSecond = () => {}
    store.subscribe(() => {
      calls.push('first')
      unsubscribeSecond()
    })
    unsubscribeSecond = store.subscribe(() => calls.push('second'))

    store.views.renderAgenda([{
      id: 'agenda-1',
      eventId: 'event-1',
      title: 'Safe session',
      speakerNames,
    }])
    speakerNames.push('Late mutation')

    const snapshot = store.getSnapshot()
    expect(snapshot.agenda[0]?.speakerNames).toEqual(['First Speaker'])
    expect(Object.isFrozen(snapshot.agenda)).toBe(true)
    expect(Object.isFrozen(snapshot.agenda[0])).toBe(true)
    expect(Object.isFrozen(snapshot.agenda[0]?.speakerNames)).toBe(true)
    expect(calls).toEqual(['first', 'second'])
  })

  it('keeps QR payload and renderer private while exposing a versioned canvas renderer', async () => {
    const store = createReactViewStore()
    const drawQr = vi.fn(async () => {})
    const canvas = document.createElement('canvas')

    await store.views.renderMyQr({
      profile: { displayName: 'A Person' },
      payload: 'qr:private-payload',
      drawQr,
    })

    expect(JSON.stringify(store.getSnapshot())).not.toContain('qr:private-payload')
    expect(store.getSnapshot().myQrVersion).toBeGreaterThan(0)
    await store.takeQrRenderer()?.(canvas)
    expect(drawQr).toHaveBeenCalledWith(canvas, 'qr:private-payload')

    store.clearPrivate()
    expect(store.takeQrRenderer()).toBeNull()
  })

  it('keeps the event slice null when the controller renders an empty event', () => {
    const store = createReactViewStore()

    store.views.renderEvent({ event: null, currentUser: null, nextSession: null, agendaCount: 0 })

    expect(store.getSnapshot().event).toBeNull()
  })

  it('does not revive a stale current user when auth explicitly clears its profile', () => {
    const store = createReactViewStore()

    store.views.renderAuth({
      email: '', currentUser: { displayName: 'Stale Person' }, profile: null, clearSensitive: true,
    })

    expect(store.getSnapshot().auth.profile).toBeNull()
  })
})

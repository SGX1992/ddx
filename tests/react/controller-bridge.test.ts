import { describe, expect, it, vi } from 'vitest'

import { createControllerBridge } from '../../src/react/controller-bridge'

const USER_ID = '11111111-1111-4111-8111-111111111111'
const ATTENDEE_ID = '22222222-2222-4222-8222-222222222222'
const EVENT_ID = '33333333-3333-4333-8333-333333333333'
const AGENDA_ID = '44444444-4444-4444-8444-444444444444'
const CONNECTION_ID = '55555555-5555-4555-8555-555555555555'
const PERSON_ID = '66666666-6666-4666-8666-666666666666'
const QR_TOKEN = 'private-registration-token-12345678'

function services(overrides: { agenda?: unknown[]; connections?: unknown[] } = {}) {
  return {
    async loadEventContext() {
      return {
        event: {
          id: EVENT_ID,
          slug: 'ddx-test',
          name: 'DDX Test',
          startsAt: '2026-09-17T16:00:00.000Z',
          endsAt: '2026-09-18T03:00:00.000Z',
          timezone: 'America/Los_Angeles',
          venue: 'Test Venue',
          city: 'San Diego',
          status: 'active',
        },
        attendee: {
          id: ATTENDEE_ID,
          displayName: 'A Person',
          firstName: 'A',
          lastName: 'Person',
          profileTags: [],
        },
        registration: { qrToken: QR_TOKEN },
      }
    },
    async loadAgenda() { return overrides.agenda ?? [] },
    async loadConnections() { return overrides.connections ?? [] },
    async loadSponsorContext() { return null },
    async loadDirectory() { return [] },
  }
}

describe('controller bridge', () => {
  it('starts the camera after the scan video mounts instead of failing silently on the primer', async () => {
    const video = document.createElement('video')
    const scanner = { start: vi.fn(async () => {}), destroy: vi.fn() }
    const scannerFactory = vi.fn(() => scanner)
    const bridge = createControllerBridge({
      document,
      location: { hash: '#camperm', search: '' },
      window,
      config: { isDevelopment: false },
      auth: {
        async getSession() { return { user: { id: USER_ID, email: 'person@example.test' } } },
        onAuthStateChange() { return () => {} },
        async requestOtp() {},
        async verifyEmailOtp() {},
        async signOut() {},
      },
      data: services(),
      scannerFactory,
      renderQr: async () => {},
      offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    })

    await bridge.start()
    expect(bridge.store.getSnapshot().screen).toBe('camperm')

    await bridge.actions.startCamera()
    expect(bridge.store.getSnapshot().screen).toBe('scan')
    expect(scannerFactory).not.toHaveBeenCalled()

    bridge.bindCameraVideo(video)
    await vi.waitFor(() => expect(scanner.start).toHaveBeenCalledOnce())
    expect(scannerFactory).toHaveBeenCalledWith(video, expect.any(Function), expect.any(Function))
  })

  it('injects the currently bound camera and keeps sessions and QR payloads out of snapshots', async () => {
    const video = document.createElement('video')
    const canvas = document.createElement('canvas')
    const scanner = { start: vi.fn(async () => {}), destroy: vi.fn() }
    const scannerFactory = vi.fn(() => scanner)
    const drawQr = vi.fn(async () => {})
    const session = {
      user: { id: USER_ID, email: 'person@example.test' },
      access_token: 'private-access-token',
      refresh_token: 'private-refresh-token',
    }
    const bridge = createControllerBridge({
      document,
      location: { hash: '#camperm', search: '' },
      window,
      config: { isDevelopment: false },
      auth: {
        async getSession() { return session },
        onAuthStateChange() { return () => {} },
        async requestOtp() {},
        async verifyEmailOtp() {},
        async signOut() {},
      },
      data: services(),
      scannerFactory,
      renderQr: drawQr,
      offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    })

    bridge.bindCameraVideo(video)
    await bridge.start()
    await bridge.actions.startCamera()

    expect(scannerFactory).toHaveBeenCalledWith(video, expect.any(Function), expect.any(Function))
    await bridge.renderMyQr(canvas)
    expect(drawQr).toHaveBeenCalledWith(canvas, expect.any(String))
    const serialized = JSON.stringify(bridge.store.getSnapshot())
    expect(serialized).not.toContain('qr:')
    expect(serialized).not.toContain(QR_TOKEN)
    expect(serialized).not.toContain('private-access-token')
    expect(serialized).not.toContain('private-refresh-token')
  })

  it('clears private projections synchronously on destroy before late startup work resolves', async () => {
    let resolveSession: (session: unknown) => void = () => {}
    const sessionPromise = new Promise((resolve) => { resolveSession = resolve })
    const bridge = createControllerBridge({
      document,
      location: { hash: '', search: '' },
      window,
      config: { isDevelopment: false },
      auth: {
        getSession() { return sessionPromise },
        onAuthStateChange() { return () => {} },
        async requestOtp() {},
        async verifyEmailOtp() {},
        async signOut() {},
      },
      data: services(),
      offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    })
    const starting = bridge.start()
    bridge.store.views.renderAuth({ email: 'private@example.test', profile: { displayName: 'Private' } })
    bridge.store.views.renderPerson({
      connectionId: 'connection-1', attendeeId: 'attendee-1', displayName: 'Private', note: 'Sponsor note',
    })
    bridge.store.views.setSponsorNotesVisible(true)
    const notifications: string[] = []
    bridge.store.subscribe(() => notifications.push(JSON.stringify(bridge.store.getSnapshot())))
    bridge.destroy()

    expect(bridge.store.getSnapshot().auth.email).toBe('')
    expect(bridge.store.getSnapshot().person).toBeNull()
    expect(bridge.store.getSnapshot().sponsorNotesVisible).toBe(false)
    expect(notifications.length).toBeGreaterThan(0)
    for (const value of notifications) {
      expect(value).not.toMatch(/private@example|Sponsor note/)
    }

    resolveSession({
      user: { id: USER_ID, email: 'late@example.test' },
      access_token: 'late-private-token',
    })
    await starting
    expect(JSON.stringify(bridge.store.getSnapshot())).not.toMatch(/late@example|late-private-token|Sponsor note/)
  })

  it('atomically clears private projections before principal-clear notifications', async () => {
    let authListener: ((event: string, session: unknown) => void) | null = null
    const bridge = createControllerBridge({
      document,
      location: { hash: '', search: '' },
      window,
      config: { isDevelopment: false },
      auth: {
        async getSession() { return null },
        onAuthStateChange(listener: (event: string, session: unknown) => void) {
          authListener = listener
          return () => {}
        },
        async requestOtp() {},
        async verifyEmailOtp() {},
        async signOut() {},
      },
      data: services(),
      offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    })
    await bridge.start()
    bridge.store.views.renderAuth({ email: 'private@example.test', profile: { displayName: 'Private' } })
    bridge.store.views.renderConnections([{ connectionId: 'connection-1', note: 'Private list note' }])
    bridge.store.views.renderPerson({
      connectionId: 'connection-1', attendeeId: 'attendee-1', displayName: 'Private', note: 'Private selected note',
    })
    bridge.store.views.renderSponsor({
      sponsor: { id: 'sponsor-1', name: 'Private sponsor' }, count: 1, enabled: true, consent: true,
    })
    bridge.store.views.setSponsorNotesVisible(true)
    const notifiedSnapshots: string[] = []
    bridge.store.subscribe(() => notifiedSnapshots.push(JSON.stringify(bridge.store.getSnapshot())))

    expect(authListener).not.toBeNull()
    const notifyAuth = (listener: ((event: string, session: unknown) => void) | null) => {
      if (!listener) throw new Error('auth listener was not installed')
      listener('SIGNED_OUT', null)
    }
    notifyAuth(authListener)

    expect(notifiedSnapshots.length).toBeGreaterThan(0)
    for (const value of notifiedSnapshots) {
      expect(value).not.toMatch(/private@example|Private list note|Private selected note|Private sponsor/)
    }
  })

  it('cannot republish the old principal when a clear subscriber reenters routing', async () => {
    const bridge = createControllerBridge({
      document,
      location: { hash: '#event', search: '' },
      window,
      config: { isDevelopment: false },
      auth: {
        async getSession() {
          return { user: { id: USER_ID, email: 'old-principal@example.test' } }
        },
        onAuthStateChange() { return () => {} },
        async requestOtp() {},
        async verifyEmailOtp() {},
        async signOut() {},
      },
      data: services({
        agenda: [{
          id: AGENDA_ID,
          eventId: EVENT_ID,
          title: 'Prior principal session',
          description: 'Prior principal agenda metadata',
          startsAt: '2026-09-17T17:00:00.000Z',
          endsAt: '2026-09-17T17:30:00.000Z',
          location: 'Prior room',
          track: 'main-stage',
          speakerNames: ['Prior Speaker'],
        }],
        connections: [{
          connectionId: CONNECTION_ID,
          eventId: EVENT_ID,
          attendeeId: PERSON_ID,
          connectedAt: '2026-09-17T17:05:00.000Z',
          displayName: 'Prior Connection',
          note: 'Prior private note',
          tags: ['Follow up'],
        }],
      }),
      offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    })
    await bridge.start()
    expect(bridge.store.getSnapshot().auth.email).toBe('old-principal@example.test')
    expect(bridge.store.getSnapshot().agenda[0]?.id).toBe(AGENDA_ID)
    expect(bridge.store.getSnapshot().connections[0]).toMatchObject({
      connectionId: CONNECTION_ID,
      attendeeId: PERSON_ID,
      connectedAt: '2026-09-17T17:05:00.000Z',
      hasNote: true,
    })
    const notifiedSnapshots: string[] = []
    let reentered = false
    bridge.store.subscribe(() => {
      const snapshot = bridge.store.getSnapshot()
      notifiedSnapshots.push(JSON.stringify(snapshot))
      if (!reentered && snapshot.auth.email === '') {
        reentered = true
        void bridge.actions.route('event')
      }
    })

    await bridge.actions.signOut()

    expect(reentered).toBe(true)
    expect(notifiedSnapshots.length).toBeGreaterThan(0)
    expect(notifiedSnapshots.find((value) => (
      value.includes(CONNECTION_ID)
      && value.includes(PERSON_ID)
      && value.includes('2026-09-17T17:05:00.000Z')
      && value.includes('"hasNote":true')
    ))).toBeUndefined()
    for (const value of notifiedSnapshots) {
      for (const priorPrincipalValue of [
        'old-principal@example.test',
        'A Person',
        EVENT_ID,
        AGENDA_ID,
        CONNECTION_ID,
        PERSON_ID,
        '2026-09-17T17:00:00.000Z',
        '2026-09-17T17:30:00.000Z',
        '2026-09-17T17:05:00.000Z',
        '"hasNote":true',
      ]) {
        expect(value).not.toContain(priorPrincipalValue)
      }
    }
    await bridge.actions.route('event')
    expect(bridge.store.getSnapshot().event).toBeNull()
    expect(bridge.store.getSnapshot().agenda).toEqual([])
    expect(bridge.store.getSnapshot().connections).toEqual([])
  })

  it('completes principal cleanup when one clear subscriber throws', async () => {
    let authSignOutReached = false
    const bridge = createControllerBridge({
      document,
      location: { hash: '#event', search: '' },
      window,
      config: { isDevelopment: false },
      auth: {
        async getSession() {
          return { user: { id: USER_ID, email: 'throwing-principal@example.test' } }
        },
        onAuthStateChange() { return () => {} },
        async requestOtp() {},
        async verifyEmailOtp() {},
        async signOut() { authSignOutReached = true },
      },
      data: services(),
      offlineQueue: { list: () => [], enqueue() {}, removeTerminal() {}, clear() {} },
    })
    await bridge.start()
    expect(bridge.store.getSnapshot().auth.email).toBe('throwing-principal@example.test')
    const subscriberFailure = new Error('subscriber failed during principal clear')
    const unsubscribeThrowing = bridge.store.subscribe(() => { throw subscriberFailure })
    const followingSnapshots: string[] = []
    bridge.store.subscribe(() => followingSnapshots.push(JSON.stringify(bridge.store.getSnapshot())))

    await expect(bridge.actions.signOut()).resolves.toBeUndefined()
    unsubscribeThrowing()

    expect(authSignOutReached).toBe(true)
    expect(followingSnapshots.length).toBeGreaterThan(0)
    for (const value of followingSnapshots) {
      expect(value).not.toMatch(/throwing-principal@example\.test|A Person/)
    }
    await bridge.actions.route('event')
    expect(JSON.stringify(bridge.store.getSnapshot())).not.toMatch(/throwing-principal@example\.test|A Person/)
  })
})

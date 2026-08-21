import { createRoot } from 'react-dom/client'

import type { ScreenId } from '../src/state.js'
import type { DdxActions, ReviewScenario } from '../src/react/actions'
import { App } from '../src/react/app'
import type { ControllerBridge } from '../src/react/controller-bridge'
import { createReactViewStore } from '../src/react/view-store'
import '../src/react/styles/globals.css'

const ID = {
  attendee: '11111111-1111-4111-8111-111111111111',
  connection: '21111111-1111-4111-8111-111111111111',
  event: '31111111-1111-4111-8111-111111111111',
  request: '41111111-1111-4111-8111-111111111111',
}
const event = { id: ID.event, slug: 'san-diego-26', name: 'DDX San Diego', startsAt: '2026-09-17T16:00:00.000Z', endsAt: '2026-09-18T01:00:00.000Z', timezone: 'America/Los_Angeles', venue: 'Park & Market', city: 'San Diego, CA', status: 'active' }
const agenda = [{ id: '51111111-1111-4111-8111-111111111111', eventId: ID.event, title: 'Research systems', description: 'A durable research practice.', startsAt: '2026-09-17T17:00:00.000Z', endsAt: '2026-09-17T17:45:00.000Z', location: 'Main Stage', track: 'Main Stage', speakerNames: ['Maya Chen'], status: 'upcoming', saved: false }]
const publicPerson = { attendeeId: ID.attendee, displayName: 'Maya Chen', company: 'Dscout', location: 'San Diego, CA', linkedinUrl: 'https://www.linkedin.com/in/maya-chen', connectionId: null, requestId: null, requestStatus: null, requestDirection: null }
const person = { connectionId: ID.connection, eventId: ID.event, attendeeId: ID.attendee, connectedAt: '2026-09-17T17:45:00.000Z', displayName: 'Maya Chen', firstName: 'Maya', lastName: 'Chen', jobTitle: 'Head of Design', company: 'Dscout', location: 'San Diego, CA', avatarUrl: null, conversationPrompt: 'Research systems', profileTags: ['product design'], context: 'Table Talks', email: 'maya@example.test', phone: '+1 619 555 0142', linkedinUrl: 'https://www.linkedin.com/in/maya-chen', noteId: null, note: '', tags: [], noteUpdatedAt: null }

type Harness = ReturnType<typeof createHarness>

function createHarness() {
  const store = createReactViewStore()
  const callLog = new Map<string, unknown[]>()
  let authState: 'none' | 'incomplete' | 'complete' = 'none'
  let directoryState: 'empty' | 'public' | 'incoming' | 'connected' = 'empty'
  let cameraState: 'granted' | 'denied' = 'granted'
  let scanState: 'valid' | 'invalid' | 'self' | 'duplicate' | 'offline' = 'valid'
  let sponsorState: 'success' | 'error' = 'success'
  const record = (name: string, value?: unknown) => callLog.set(name, [...(callLog.get(name) ?? []), value])
  const seed = () => {
    store.views.renderEvent({ event, agendaCount: agenda.length, nextSession: agenda[0] })
    store.views.renderEventHub({ agendaUrl: 'https://www.ddxconference.com/agenda', mapsUrl: 'https://maps.google.com/', wifiName: 'DDX Guest', wifiPassword: 'test-only' })
    store.views.renderAgenda(agenda, { query: '', filter: 'all' })
    store.views.renderSponsor({ sponsor: { id: '61111111-1111-4111-8111-111111111111', eventId: ID.event, eventName: event.name, slug: 'freshform', name: 'FreshForm capture', description: 'Opted-in follow-ups', logoUrl: null }, count: 4, enabled: true, consent: false })
  }
  const renderDirectory = () => {
    if (directoryState === 'empty') store.views.renderDirectory([])
    if (directoryState === 'public') store.views.renderDirectory([publicPerson])
    if (directoryState === 'incoming') store.views.renderDirectory([{ ...publicPerson, requestId: ID.request, requestStatus: 'pending', requestDirection: 'incoming' }])
    if (directoryState === 'connected') store.views.renderDirectory([{ ...publicPerson, connectionId: ID.connection }])
  }
  const route = (screen: ScreenId) => {
    const publicRoutes = new Set<ScreenId>(['signin', 'sent', 'notfound', 'autherror'])
    store.views.showScreen(authState === 'none' && !publicRoutes.has(screen) ? 'signin' : screen)
  }
  const actions: DdxActions = {
    route,
    requestOtp: (email) => { record('auth:request', email); store.views.renderAuth({ email }); route('sent'); return null },
    verifyOtp: (_email, code) => { record('auth:verify', code); authState = 'complete'; seed(); route('home'); return null },
    saveProfile: async (input) => { record('profile:update', input) },
    finishOnboarding: async (input) => { record('profile:update', input); authState = 'complete'; seed(); route('home') },
    openProfile: () => route('settings'), closeProfile: () => route('list'),
    signOut: async () => { record('auth:signout'); authState = 'none'; store.clearPrivate(); route('signin') },
    setAgendaQuery: (query) => { record('agenda:query', query); store.views.renderAgenda(agenda.filter((row) => row.title.toLowerCase().includes(query.toLowerCase())), { query, filter: store.getSnapshot().agendaFilter }) },
    setAgendaFilter: (filter) => store.views.renderAgenda(agenda, { query: store.getSnapshot().agendaQuery, filter }), toggleAgenda: (id) => record('agenda:toggle', id),
    setPeopleQuery: (query) => { record('people:query', query); const visible = query.toLowerCase().includes('maya@example.test') ? [] : [publicPerson].filter((row) => `${row.displayName} ${row.company}`.toLowerCase().includes(query.toLowerCase())); store.views.renderDirectory(visible, { query }) },
    openPerson: () => { store.views.renderPerson(person); route('detail') }, togglePersonTag: (id, tag) => record('person:tag', { id, tag }), updateNote: (id, note) => record('person:note', { id, note }), copyContact: async () => {}, emailPerson: () => {},
    requestConnection: async (id) => { record('connection:request', id); directoryState = 'public'; store.views.renderDirectory([{ ...publicPerson, requestId: ID.request, requestStatus: 'pending', requestDirection: 'outgoing' }]) },
    respondToConnection: async (id, decision) => { record(`connection:${decision}`, id); if (decision === 'accepted') { directoryState = 'connected'; renderDirectory() } },
    copyWifi: async () => record('wifi:copy'),
    startCamera: async () => { record('camera:start'); if (cameraState === 'denied') { store.views.showError({ code: 'CAMERA_DENIED', title: 'Camera access is off', message: 'Enable camera access.', retryable: true }); route('camdenied'); return } if (scanState === 'offline') return route('networkerror'); if (scanState === 'valid') { store.views.renderPerson(person); return route('connected') } store.views.showError({ code: scanState, title: scanState === 'self' ? 'This is your own badge' : scanState === 'duplicate' ? 'This person is already saved' : 'That isn’t a DDX badge', message: 'Safe recovery copy', retryable: false }); route('qrerror') },
    leaveScanner: () => route('home'), retryPendingScan: async () => { store.views.renderPerson(person); route('connected') },
    setSponsorConsent: (consent) => store.views.setSponsorConsent(consent),
    startSponsorScan: async () => { record('sponsor:scan', sponsorState); store.views.setSponsorConsent(false); if (sponsorState === 'error') store.views.showError({ code: 'NETWORK', title: 'Could not save', message: 'Try again.', retryable: true }) },
    exitSponsor: () => route('home'), setSponsorNotesVisible: (visible) => store.views.setSponsorNotesVisible(visible),
    openReviewMenu: () => store.views.openDialog(), closeReviewMenu: () => store.views.closeDialog(), setReviewScenario: (_scenario: ReviewScenario) => {},
  }
  const bridge: ControllerBridge = { store, actions, start: async () => {}, destroy: () => store.clearPrivate(), bindCameraVideo: () => {}, renderMyQr: async () => {} }
  createRoot(document.getElementById('root')!).render(<App bridge={bridge} />)
  return {
    authRestore(state: typeof authState) { authState = state; store.clearPrivate(); if (state !== 'none') { store.views.renderAuth({ email: 'attendee@example.test', profile: state === 'complete' ? { id: '71111111-1111-4111-8111-111111111111', displayName: 'Avery Stone', firstName: 'Avery', lastName: 'Stone', profileTags: [] } : null }); seed(); route(state === 'incomplete' ? 'onboard' : 'event') } else route('signin') },
    directorySet(state: typeof directoryState) { directoryState = state; renderDirectory() },
    cameraSet(state: typeof cameraState) { cameraState = state }, scanSet(state: typeof scanState) { scanState = state }, sponsorSet(state: typeof sponsorState) { sponsorState = state },
    route, count(name: string) { return callLog.get(name)?.length ?? 0 }, last(name: string) { return callLog.get(name)?.at(-1) },
  }
}

declare global { interface Window { __DDX_HARNESS__: Harness } }
window.__DDX_HARNESS__ = createHarness()

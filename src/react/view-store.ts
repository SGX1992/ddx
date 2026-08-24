import type { ScreenId } from '../state.js'
import type { AgendaFilter } from './actions'
import type {
  AgendaView,
  ConnectedPersonView,
  ConnectionView,
  DdxViewSnapshot,
  DirectoryPersonView,
  EventHubView,
  EventView,
  ProfileView,
  RegistrationView,
  SafeUiError,
  SponsorView,
} from './model'

type UnknownRecord = Record<string, unknown>
type QrRenderer = (canvas: HTMLCanvasElement) => Promise<void>

export type ReactViewSink = {
  showScreen(screen: ScreenId): void
  setLoading(loading: unknown): void
  renderAuth(value?: UnknownRecord): void
  renderEvent(value?: UnknownRecord): void
  renderEventHub(value?: UnknownRecord): void
  renderAgenda(rows?: readonly UnknownRecord[], options?: UnknownRecord): void
  renderConnections(rows?: readonly UnknownRecord[], options?: UnknownRecord): void
  renderDirectory(rows?: readonly UnknownRecord[], options?: UnknownRecord): void
  renderPerson(person?: UnknownRecord | null): void
  renderMyQr(value?: UnknownRecord): Promise<void>
  renderSponsor(value?: UnknownRecord): void
  setNoteStatus(connectionId: unknown, status: unknown): void
  setSponsorConsent(consent: unknown): void
  setSponsorNotesVisible(visible: unknown): void
  showError(error?: UnknownRecord | null): void
  showToast(message: unknown): void
  setReviewMode(enabled: unknown): void
  burst(): void
  openDialog(): void
  closeDialog(): void
  renderTabs(): void
  focusScreenDestination(): void
}

export type ViewStore = {
  getSnapshot(): DdxViewSnapshot
  subscribe(listener: () => void): () => void
  clearPrivate(): void
  views: ReactViewSink
  takeQrRenderer(): QrRenderer | null
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function record(value: unknown): UnknownRecord {
  return value !== null && typeof value === 'object' ? value as UnknownRecord : {}
}

function count(value: unknown): number {
  return Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : 0
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function projectProfile(value: unknown): ProfileView | null {
  if (value === null || typeof value !== 'object') return null
  const source = record(value)
  return {
    id: text(source.id),
    displayName: text(source.displayName),
    firstName: optionalText(source.firstName),
    lastName: optionalText(source.lastName),
    jobTitle: optionalText(source.jobTitle),
    company: optionalText(source.company),
    location: optionalText(source.location),
    avatarUrl: optionalText(source.avatarUrl),
    conversationPrompt: optionalText(source.conversationPrompt),
    linkedinUrl: optionalText(source.linkedinUrl),
    phone: optionalText(source.phone),
    profileTags: strings(source.profileTags),
  }
}

function projectAgenda(value: unknown): AgendaView {
  const source = record(value)
  return {
    id: text(source.id),
    eventId: text(source.eventId),
    title: text(source.title),
    description: optionalText(source.description),
    startsAt: text(source.startsAt),
    endsAt: text(source.endsAt),
    location: optionalText(source.location),
    track: optionalText(source.track),
    speakerNames: strings(source.speakerNames),
    status: optionalText(source.status),
    saved: source.saved === true,
  }
}

function projectEvent(value: unknown): EventView | null {
  const outer = record(value)
  const candidate = Object.hasOwn(outer, 'event') ? outer.event : value
  if (candidate === null || typeof candidate !== 'object') return null
  const source = record(candidate)
  return {
    id: text(source.id),
    slug: text(source.slug),
    name: text(source.name),
    startsAt: text(source.startsAt),
    endsAt: text(source.endsAt),
    timezone: text(source.timezone),
    venue: optionalText(source.venue),
    city: optionalText(source.city),
    status: text(source.status),
    nextSession: outer.nextSession ? projectAgenda(outer.nextSession) : null,
    agendaCount: count(outer.agendaCount),
  }
}

function projectRegistration(value: unknown): RegistrationView | null {
  if (value === null || typeof value !== 'object') return null
  const source = record(value)
  return {
    attendeeType: optionalText(source.attendeeType),
    badgeNumber: optionalText(source.badgeNumber),
  }
}

function projectEventHub(value: unknown): EventHubView {
  const source = record(value)
  return {
    agendaUrl: optionalText(source.agendaUrl),
    mapsUrl: optionalText(source.mapsUrl),
    venueMapUrl: optionalText(source.venueMapUrl),
    feedbackUrl: optionalText(source.feedbackUrl),
    whatsappUrl: optionalText(source.whatsappUrl),
    wifiName: optionalText(source.wifiName),
    wifiAvailable: (typeof source.wifiName === 'string' && source.wifiName.length > 0)
      || (typeof source.wifiPassword === 'string' && source.wifiPassword.length > 0),
    wifiPasswordRequired: typeof source.wifiPassword === 'string' && source.wifiPassword.length > 0,
  }
}

function projectConnection(value: unknown): ConnectionView {
  const source = record(value)
  return {
    connectionId: text(source.connectionId),
    eventId: text(source.eventId),
    attendeeId: text(source.attendeeId),
    connectedAt: text(source.connectedAt),
    displayName: text(source.displayName),
    firstName: optionalText(source.firstName),
    lastName: optionalText(source.lastName),
    jobTitle: optionalText(source.jobTitle),
    company: optionalText(source.company),
    location: optionalText(source.location),
    avatarUrl: optionalText(source.avatarUrl),
    conversationPrompt: optionalText(source.conversationPrompt),
    profileTags: strings(source.profileTags),
    attendeeType: optionalText(source.attendeeType),
    context: optionalText(source.context),
    hasNote: Boolean(optionalText(source.note)) || strings(source.tags).length > 0 || source.hasNote === true,
  }
}

function projectDirectoryPerson(value: unknown): DirectoryPersonView {
  const source = record(value)
  const requestStatus = ['pending', 'accepted', 'declined'].includes(text(source.requestStatus))
    ? text(source.requestStatus) as DirectoryPersonView['requestStatus']
    : null
  const requestDirection = ['incoming', 'outgoing'].includes(text(source.requestDirection))
    ? text(source.requestDirection) as DirectoryPersonView['requestDirection']
    : null
  return {
    attendeeId: text(source.attendeeId),
    displayName: text(source.displayName),
    company: optionalText(source.company),
    location: optionalText(source.location),
    linkedinUrl: optionalText(source.linkedinUrl),
    avatarUrl: optionalText(source.avatarUrl),
    jobTitle: optionalText(source.jobTitle),
    profileTags: strings(source.profileTags),
    attendeeType: optionalText(source.attendeeType),
    connectionId: optionalText(source.connectionId),
    requestId: optionalText(source.requestId),
    requestStatus,
    requestDirection,
  }
}

function projectConnectedPerson(value: unknown): ConnectedPersonView | null {
  if (value === null || typeof value !== 'object') return null
  const source = record(value)
  return {
    connectionId: text(source.connectionId),
    eventId: text(source.eventId),
    attendeeId: text(source.attendeeId),
    connectedAt: text(source.connectedAt),
    displayName: text(source.displayName),
    firstName: optionalText(source.firstName),
    lastName: optionalText(source.lastName),
    jobTitle: optionalText(source.jobTitle),
    company: optionalText(source.company),
    location: optionalText(source.location),
    avatarUrl: optionalText(source.avatarUrl),
    conversationPrompt: optionalText(source.conversationPrompt),
    profileTags: strings(source.profileTags),
    attendeeType: optionalText(source.attendeeType),
    context: optionalText(source.context),
    email: optionalText(source.email),
    phone: optionalText(source.phone),
    linkedinUrl: optionalText(source.linkedinUrl),
    noteId: optionalText(source.noteId),
    note: text(source.note),
    tags: strings(source.tags),
    noteUpdatedAt: optionalText(source.noteUpdatedAt),
  }
}

function projectSponsor(value: unknown): SponsorView | null {
  const outer = record(value)
  if (outer.sponsor === null || typeof outer.sponsor !== 'object') return null
  const source = record(outer.sponsor)
  return {
    id: text(source.id),
    eventId: text(source.eventId),
    eventName: text(source.eventName),
    slug: text(source.slug),
    name: text(source.name),
    description: optionalText(source.description),
    logoUrl: optionalText(source.logoUrl),
    count: count(outer.count),
  }
}

function projectError(value: unknown): SafeUiError | null {
  if (value === null || typeof value !== 'object') return null
  const source = record(value)
  return {
    code: text(source.code),
    title: text(source.title),
    message: text(source.message),
    retryable: source.retryable === true,
  }
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child)
    Object.freeze(value)
  }
  return value
}

const EMPTY_EVENT_HUB: EventHubView = {
  agendaUrl: null,
  mapsUrl: null,
  venueMapUrl: null,
  feedbackUrl: null,
  whatsappUrl: null,
  wifiName: null,
  wifiAvailable: false,
  wifiPasswordRequired: false,
}

function initialSnapshot(): DdxViewSnapshot {
  return deepFreeze({
    screen: 'signin',
    loading: false,
    auth: { email: '', profile: null, clearVersion: 0 },
    event: null,
    registration: null,
    eventHub: { ...EMPTY_EVENT_HUB },
    agenda: [],
    agendaQuery: '',
    agendaFilter: 'all',
    connections: [],
    peopleQuery: '',
    directory: [],
    person: null,
    noteStatus: null,
    myQrVersion: 0,
    sponsor: null,
    sponsorEnabled: false,
    sponsorConsent: false,
    sponsorNotesVisible: false,
    error: null,
    toast: null,
    reviewMode: false,
    reviewMenuOpen: false,
    connectedBurstVersion: 0,
  })
}

export function createReactViewStore(): ViewStore {
  let snapshot = initialSnapshot()
  let qrRenderer: QrRenderer | null = null
  let qrRevision = 0
  let toastId = 0
  const listeners = new Set<() => void>()

  const commit = (patch: Partial<DdxViewSnapshot>) => {
    snapshot = deepFreeze({ ...snapshot, ...patch })
    const committedListeners = [...listeners]
    for (const listener of committedListeners) {
      try {
        listener()
      } catch {}
    }
  }

  const views: ReactViewSink = {
    showScreen(screen) {
      commit({ screen })
    },
    setLoading(loading) {
      commit({ loading: loading === true })
    },
    renderAuth(value = {}) {
      const profile = Object.hasOwn(value, 'profile') ? value.profile : value.currentUser
      commit({
        auth: {
          email: text(value.email),
          profile: projectProfile(profile),
          clearVersion: snapshot.auth.clearVersion + (value.clearSensitive === true ? 1 : 0),
        },
      })
    },
    renderEvent(value = {}) {
      commit({
        event: projectEvent(value),
        registration: projectRegistration(value.registration),
      })
    },
    renderEventHub(value = {}) {
      commit({ eventHub: projectEventHub(value) })
    },
    renderAgenda(rows = [], options = {}) {
      commit({
        agenda: rows.map(projectAgenda),
        agendaQuery: text(options.query),
        agendaFilter: text(options.filter) as AgendaFilter || 'all',
      })
    },
    renderConnections(rows = [], options = {}) {
      commit({
        connections: rows.map(projectConnection),
        peopleQuery: text(options.query),
      })
    },
    renderDirectory(rows = [], options = {}) {
      commit({
        directory: rows.map(projectDirectoryPerson),
        peopleQuery: text(options.query),
      })
    },
    renderPerson(person = null) {
      commit({ person: projectConnectedPerson(person), noteStatus: person ? 'saved' : null })
    },
    async renderMyQr(value = {}) {
      const payload = typeof value.payload === 'string' ? value.payload : null
      const drawQr = typeof value.drawQr === 'function'
        ? value.drawQr as (canvas: HTMLCanvasElement, payload: string) => Promise<void> | void
        : null
      const revision = ++qrRevision
      qrRenderer = payload && drawQr
        ? async (canvas) => {
            if (revision !== qrRevision) return
            await drawQr(canvas, payload)
          }
        : null
      commit({ myQrVersion: snapshot.myQrVersion + 1 })
    },
    renderSponsor(value = {}) {
      commit({
        sponsor: projectSponsor(value),
        sponsorEnabled: value.enabled === true,
        sponsorConsent: value.consent === true,
      })
    },
    setNoteStatus(connectionId, status) {
      if (snapshot.person?.connectionId !== text(connectionId)) return
      const noteStatus = ['saved', 'pending', 'error'].includes(text(status))
        ? text(status) as DdxViewSnapshot['noteStatus']
        : null
      commit({ noteStatus })
    },
    setSponsorConsent(consent) {
      commit({ sponsorConsent: consent === true })
    },
    setSponsorNotesVisible(visible) {
      commit({ sponsorNotesVisible: visible === true })
    },
    showError(error = null) {
      commit({ error: projectError(error) })
    },
    showToast(message) {
      toastId += 1
      commit({ toast: { id: toastId, message: text(message).slice(0, 160) } })
    },
    setReviewMode(enabled) {
      commit({ reviewMode: enabled === true })
    },
    burst() {
      commit({ connectedBurstVersion: snapshot.connectedBurstVersion + 1 })
    },
    openDialog() {
      commit({ reviewMenuOpen: true })
    },
    closeDialog() {
      commit({ reviewMenuOpen: false })
    },
    renderTabs() {},
    focusScreenDestination() {},
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    clearPrivate() {
      qrRevision += 1
      qrRenderer = null
      commit({
        auth: { email: '', profile: null, clearVersion: snapshot.auth.clearVersion + 1 },
        event: null,
        registration: null,
        agenda: [],
        agendaQuery: '',
        agendaFilter: 'all',
        connections: [],
        peopleQuery: '',
        directory: [],
        person: null,
        noteStatus: null,
        myQrVersion: snapshot.myQrVersion + 1,
        sponsor: null,
        sponsorEnabled: false,
        sponsorConsent: false,
        sponsorNotesVisible: false,
        error: null,
        toast: null,
        reviewMenuOpen: false,
      })
    },
    views,
    takeQrRenderer: () => qrRenderer,
  }
}

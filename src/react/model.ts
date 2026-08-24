import type { ScreenId } from '../state.js'
import type { AgendaFilter } from './actions'

export type ProfileView = Readonly<{
  id: string
  displayName: string
  firstName: string | null
  lastName: string | null
  jobTitle: string | null
  company: string | null
  location: string | null
  avatarUrl: string | null
  conversationPrompt: string | null
  linkedinUrl: string | null
  phone?: string | null
  profileTags: readonly string[]
}>

export type EventView = Readonly<{
  id: string
  slug: string
  name: string
  startsAt: string
  endsAt: string
  timezone: string
  venue: string | null
  city: string | null
  status: string
  nextSession: AgendaView | null
  agendaCount: number
}>

export type RegistrationView = Readonly<{
  attendeeType: string | null
  badgeNumber: string | null
}>

export type EventHubView = Readonly<{
  agendaUrl: string | null
  mapsUrl: string | null
  venueMapUrl: string | null
  feedbackUrl: string | null
  whatsappUrl: string | null
  wifiName: string | null
  wifiAvailable: boolean
  wifiPasswordRequired: boolean
}>

export type AgendaView = Readonly<{
  id: string
  eventId: string
  title: string
  description: string | null
  startsAt: string
  endsAt: string
  location: string | null
  track: string | null
  speakerNames: readonly string[]
  status: string | null
  saved: boolean
}>

export type ConnectionView = Readonly<{
  connectionId: string
  eventId: string
  attendeeId: string
  connectedAt: string
  displayName: string
  firstName: string | null
  lastName: string | null
  jobTitle: string | null
  company: string | null
  location: string | null
  avatarUrl: string | null
  conversationPrompt: string | null
  profileTags: readonly string[]
  attendeeType: string | null
  context: string | null
  hasNote: boolean
}>

export type PublicDirectoryPersonView = Readonly<{
  attendeeId: string
  displayName: string
  company: string | null
  location: string | null
  linkedinUrl: string | null
  avatarUrl: string | null
  jobTitle: string | null
  profileTags: readonly string[]
  attendeeType: string | null
  connectionId: string | null
  requestId: string | null
  requestStatus: 'pending' | 'accepted' | 'declined' | null
  requestDirection: 'incoming' | 'outgoing' | null
}>

export type DirectoryPersonView = PublicDirectoryPersonView

export type ConnectedPersonView = Readonly<{
  connectionId: string
  eventId: string
  attendeeId: string
  connectedAt: string
  displayName: string
  firstName: string | null
  lastName: string | null
  jobTitle: string | null
  company: string | null
  location: string | null
  avatarUrl: string | null
  conversationPrompt: string | null
  profileTags: readonly string[]
  attendeeType: string | null
  context: string | null
  email: string | null
  phone: string | null
  linkedinUrl: string | null
  noteId: string | null
  note: string
  tags: readonly string[]
  noteUpdatedAt: string | null
}>

export type PersonView = ConnectedPersonView

export type SponsorView = Readonly<{
  id: string
  eventId: string
  eventName: string
  slug: string
  name: string
  description: string | null
  logoUrl: string | null
  count: number
}>

export type SafeUiError = Readonly<{
  code: string
  title: string
  message: string
  retryable: boolean
}>

export type DdxViewSnapshot = Readonly<{
  screen: ScreenId
  loading: boolean
  auth: Readonly<{ email: string; profile: ProfileView | null; clearVersion: number }>
  event: EventView | null
  registration: RegistrationView | null
  eventHub: EventHubView
  agenda: readonly AgendaView[]
  agendaQuery: string
  agendaFilter: AgendaFilter
  connections: readonly ConnectionView[]
  peopleQuery: string
  directory: readonly DirectoryPersonView[]
  person: PersonView | null
  noteStatus: 'saved' | 'pending' | 'error' | null
  myQrVersion: number
  sponsor: SponsorView | null
  sponsorEnabled: boolean
  sponsorConsent: boolean
  sponsorNotesVisible: boolean
  error: SafeUiError | null
  toast: Readonly<{ id: number; message: string }> | null
  reviewMode: boolean
  reviewMenuOpen: boolean
  connectedBurstVersion: number
}>

export type AuthView = DdxViewSnapshot['auth']
export type UiStatus = Readonly<Pick<
  DdxViewSnapshot,
  'loading' | 'noteStatus' | 'error' | 'toast' | 'connectedBurstVersion'
>>
export type ReviewMode = Readonly<Pick<DdxViewSnapshot, 'reviewMode' | 'reviewMenuOpen'>>

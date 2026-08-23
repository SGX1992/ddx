export type AgendaFilter = 'all' | 'mine' | 'main-stage' | 'foyer' | 'workshop' | 'networking'
export type PersonTag = 'Follow up' | 'Hiring' | 'Qualified lead' | 'Same industry' | 'Send demo' | 'Wants intro'
export type ConnectionDecision = 'accepted' | 'declined'
export type ReviewScenario = 'camera-denied' | 'cold-scan' | 'duplicate-scan' | 'expired-code' | 'guest-not-found' | 'invalid-qr' | 'offline-save' | 'people-empty' | 'self-scan' | 'sponsor'
export type ProfileInput = {
  firstName: string; lastName: string; jobTitle: string; company: string
  location: string; linkedinUrl: string; phone: string; profileTags: string[]
  conversationPrompt: string
  avatarFile?: Blob
}
export type DdxActions = {
  route(screen: import('../state.js').ScreenId): Promise<void> | void
  requestOtp(email: string): Promise<unknown> | null
  verifyOtp(email: string, code: string): Promise<unknown> | null
  saveProfile(input: ProfileInput): Promise<unknown>
  finishOnboarding(input: ProfileInput): Promise<unknown>
  openProfile(): Promise<void> | void
  closeProfile(): Promise<void> | void
  signOut(): Promise<void>
  setAgendaQuery(query: string): void
  setAgendaFilter(filter: AgendaFilter): void
  toggleAgenda(sessionId: string): void
  setPeopleQuery(query: string): void
  openPerson(connectionId: string): void
  togglePersonTag(connectionId: string, tag: PersonTag): void
  updateNote(connectionId: string, note: string): void
  copyContact(connectionId: string, kind: 'email' | 'phone'): Promise<void> | void
  emailPerson(connectionId: string): void
  requestConnection(attendeeId: string): Promise<void>
  respondToConnection(requestId: string, decision: ConnectionDecision): Promise<void>
  copyWifi(): Promise<void>
  startCamera(): Promise<void>
  leaveScanner(): Promise<void> | void
  retryPendingScan(): Promise<void>
  setSponsorConsent(consent: boolean): void
  startSponsorScan(): Promise<void>
  exitSponsor(): Promise<void> | void
  setSponsorNotesVisible(visible: boolean): void
  openReviewMenu(trigger: HTMLElement): void
  closeReviewMenu(): void
  setReviewScenario(scenario: ReviewScenario): Promise<void> | void
}

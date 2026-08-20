import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { describe, expect, expectTypeOf, it } from 'vitest'

import type {
  AgendaFilter,
  ConnectionDecision,
  DdxActions,
  PersonTag,
  ProfileInput,
  ReviewScenario,
} from '../../src/react/actions'

describe('DDX controller action contract', () => {
  it('type-checks against the project contract', () => {
    expect(() => execFileSync(
      resolve('node_modules/.bin/tsc'),
      ['--noEmit', '--pretty', 'false'],
      { stdio: 'pipe' },
    )).not.toThrow()
  })

  it('accepts the approved action names and signatures', () => {
    const actions = {
      route: async (_screen: import('../../src/state.js').ScreenId) => {},
      requestOtp: (_email: string) => null,
      verifyOtp: (_email: string, _code: string) => null,
      saveProfile: async (_input: ProfileInput) => {},
      finishOnboarding: async (_input: ProfileInput) => {},
      openProfile: () => {},
      closeProfile: () => {},
      signOut: async () => {},
      setAgendaQuery: (_query: string) => {},
      setAgendaFilter: (_filter: AgendaFilter) => {},
      toggleAgenda: (_sessionId: string) => {},
      setPeopleQuery: (_query: string) => {},
      openPerson: (_connectionId: string) => {},
      togglePersonTag: (_connectionId: string, _tag: PersonTag) => {},
      updateNote: (_connectionId: string, _note: string) => {},
      copyContact: (_connectionId: string, _kind: 'email' | 'phone') => {},
      emailPerson: (_connectionId: string) => {},
      requestConnection: async (_attendeeId: string) => {},
      respondToConnection: async (_requestId: string, _decision: ConnectionDecision) => {},
      copyWifi: async () => {},
      startCamera: async () => {},
      leaveScanner: () => {},
      retryPendingScan: async () => {},
      setSponsorConsent: (_consent: boolean) => {},
      startSponsorScan: async () => {},
      exitSponsor: () => {},
      setSponsorNotesVisible: (_visible: boolean) => {},
      openReviewMenu: (_trigger: HTMLElement) => {},
      closeReviewMenu: () => {},
      setReviewScenario: (_scenario: ReviewScenario) => {},
    } satisfies DdxActions

    expect(Object.keys(actions).sort()).toEqual([
      'closeProfile', 'closeReviewMenu', 'copyContact', 'copyWifi', 'emailPerson',
      'exitSponsor', 'finishOnboarding', 'leaveScanner', 'openPerson', 'openProfile',
      'openReviewMenu', 'requestConnection', 'requestOtp', 'respondToConnection',
      'retryPendingScan', 'route', 'saveProfile', 'setAgendaFilter', 'setAgendaQuery',
      'setPeopleQuery', 'setReviewScenario', 'setSponsorConsent',
      'setSponsorNotesVisible', 'signOut', 'startCamera', 'startSponsorScan',
      'toggleAgenda', 'togglePersonTag', 'updateNote', 'verifyOtp',
    ].sort())
    expectTypeOf(actions).toMatchTypeOf<DdxActions>()
  })
})

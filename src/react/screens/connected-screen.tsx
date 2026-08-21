import { Check } from 'lucide-react'

import { DdxButton } from '../components/ddx/ddx-button'
import { PersonRow } from '../components/ddx/person-row'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens, UtilitySheet } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type ConnectedScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

function ConnectedScreen({ actions, headingRef, id, view }: ConnectedScreenProps) {
  const person = view.person
  return (
    <EventLens aria-hidden="false" className="min-h-dvh" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage data-testid="active-safe-area">
        <div className="mx-auto w-full max-w-md px-5 pb-28 pt-20" data-testid="active-layout">
          <span aria-hidden="true" className="flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Check className="size-7" />
          </span>
          <p className="mt-7 text-xs font-extrabold uppercase tracking-[0.18em] text-primary">Connection saved</p>
          <h1 className="mt-2 text-5xl font-extrabold leading-[0.95] tracking-[-0.055em]" ref={headingRef} tabIndex={-1}>You’re connected</h1>
          <p className="mt-4 text-sm leading-6 text-white/70">You can both find this conversation in People.</p>
          {person ? (
            <UtilitySheet className="mt-8 rounded-[var(--radius-lg)] p-4">
              <PersonRow company={person.company} displayName={person.displayName} location={person.location} role={person.jobTitle} />
              <DdxButton className="mt-4 w-full" onClick={() => actions.openPerson(person.connectionId)} type="button">View connection</DdxButton>
            </UtilitySheet>
          ) : (
            <DdxButton className="mt-8 w-full" onClick={() => void actions.route('list')} type="button">View people</DdxButton>
          )}
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { ConnectedScreen }
export type { ConnectedScreenProps }

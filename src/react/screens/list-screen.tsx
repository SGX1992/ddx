import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'

import { ConnectionCard } from '../components/ddx/connection-card'
import { DirectoryCard } from '../components/ddx/directory-card'
import { DdxWordmark } from '../components/ddx/ddx-wordmark'
import { PublicProfileSheet } from '../components/ddx/public-profile-sheet'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { UtilitySheet } from '../components/ddx/surfaces'
import { Input } from '../components/ui/input'
import type { ConnectionView, DirectoryPersonView } from '../model'
import type { ScreenComponentProps } from './screen-registry'

type ListScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>
type PeopleSection = 'browse' | 'connections' | 'requests'
type RequestSection = 'received' | 'sent'

function matchesConnection(person: ConnectionView, query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return [person.displayName, person.jobTitle, person.company, ...person.profileTags]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(needle))
}

function matchesDirectory(person: DirectoryPersonView, query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return [person.displayName, person.jobTitle, person.company, person.location, person.attendeeType, ...person.profileTags]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(needle))
}

function ListScreen({ actions, headingRef, id, view }: ListScreenProps) {
  const [query, setQuery] = useState(view.peopleQuery)
  const [selectedPublicId, setSelectedPublicId] = useState<string | null>(null)
  const [selectedSection, setSelectedSection] = useState<PeopleSection | null>(null)
  const [selectedRequestSection, setSelectedRequestSection] = useState<RequestSection | null>(null)
  useEffect(() => setQuery(view.peopleQuery), [view.peopleQuery])
  const connections = useMemo(() => view.connections.filter((person) => matchesConnection(person, query)), [query, view.connections])
  const directory = useMemo(() => view.directory.filter((person) => matchesDirectory(person, query)), [query, view.directory])
  const browse = directory.filter((person) => !person.connectionId && person.requestStatus !== 'pending')
  const received = directory.filter((person) => person.requestStatus === 'pending' && person.requestDirection === 'incoming')
  const sent = directory.filter((person) => person.requestStatus === 'pending' && person.requestDirection === 'outgoing')
  const activeSection = selectedSection ?? (received.length ? 'requests' : 'browse')
  const activeRequestSection = selectedRequestSection ?? (received.length ? 'received' : 'sent')
  const selectedPublicPerson = view.directory.find((person) => person.attendeeId === selectedPublicId) ?? null

  const tabClassName = (active: boolean) => active
    ? 'min-h-10 flex-1 rounded-xl bg-night px-2.5 text-xs font-extrabold text-white'
    : 'min-h-10 flex-1 rounded-xl px-2.5 text-xs font-extrabold text-foreground/55'

  return (
    <UtilitySheet aria-hidden="false" className="min-h-dvh rounded-none" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage aria-hidden={selectedPublicPerson ? 'true' : undefined} data-testid="active-safe-area">
        <div className="mx-auto w-full max-w-md px-5 pb-32 pt-5" data-testid="active-layout">
          <DdxWordmark />
          <p className="mt-8 text-xs font-extrabold uppercase tracking-[0.16em]">Your event network</p>
          <h1 className="mt-2 text-5xl font-extrabold tracking-[-0.055em]" ref={headingRef} tabIndex={-1}>People</h1>
          <p className="mt-2 text-sm text-foreground/65">Find attendees before the event and keep every connection in one place.</p>

          <div aria-label="People sections" className="mt-5 flex gap-1 rounded-2xl bg-foreground/[0.06] p-1" role="tablist">
            <button aria-selected={activeSection === 'browse'} className={tabClassName(activeSection === 'browse')} onClick={() => setSelectedSection('browse')} role="tab" type="button">Browse</button>
            <button aria-selected={activeSection === 'connections'} className={tabClassName(activeSection === 'connections')} onClick={() => setSelectedSection('connections')} role="tab" type="button">Connections {connections.length}</button>
            <button aria-selected={activeSection === 'requests'} className={tabClassName(activeSection === 'requests')} onClick={() => setSelectedSection('requests')} role="tab" type="button">Requests {received.length + sent.length}</button>
          </div>

          <label className="relative mt-6 block">
            <span className="sr-only">Search people</span>
            <Search aria-hidden="true" className="absolute left-4 top-1/2 z-10 size-5 -translate-y-1/2 text-foreground/55" />
            <Input
              aria-label="Search people"
              className="h-12 rounded-2xl bg-card pl-12"
              onChange={(event) => {
                setQuery(event.target.value)
                actions.setPeopleQuery(event.target.value)
              }}
              placeholder="Name, role, company, or interest"
              type="search"
              value={query}
            />
          </label>

          {activeSection === 'connections' ? (
            <section aria-labelledby="connections-heading" className="mt-7" role="tabpanel">
              <div className="flex items-end justify-between gap-3">
                <h2 className="text-xs font-extrabold uppercase tracking-[0.16em]" id="connections-heading">Your connections</h2>
                <span className="text-xs font-bold text-foreground/55">{connections.length}</span>
              </div>
              {connections.length ? <div className="mt-2 grid gap-2">
                {connections.map((person) => <ConnectionCard actions={actions} key={person.connectionId} person={person} />)}
              </div> : <p className="mt-2 rounded-2xl border border-foreground/10 bg-card p-4 text-sm text-foreground/65">Your accepted and scanned connections will appear here.</p>}
            </section>
          ) : null}

          {activeSection === 'browse' ? <section aria-labelledby="discover-heading" className="mt-7" role="tabpanel">
            <div className="flex items-end justify-between gap-3">
              <h2 className="text-xs font-extrabold uppercase tracking-[0.16em]" id="discover-heading">Discover attendees</h2>
              <span className="text-xs font-bold text-foreground/55">{browse.length}</span>
            </div>
            {browse.length ? (
              <div className="mt-2 grid gap-2">
                {browse.map((person) => (
                  <DirectoryCard
                    actions={actions}
                    key={person.attendeeId}
                    onOpen={() => setSelectedPublicId(person.attendeeId)}
                    person={person}
                  />
                ))}
              </div>
            ) : (
              <p className="mt-2 rounded-2xl border border-foreground/10 bg-card p-4 text-sm text-foreground/65">
                {query ? 'No attendees match this search.' : 'No attendees to browse right now.'}
              </p>
            )}
          </section> : null}

          {activeSection === 'requests' ? <section aria-labelledby="requests-heading" className="mt-7" role="tabpanel">
            <div className="flex items-end justify-between gap-3">
              <h2 className="text-xs font-extrabold uppercase tracking-[0.16em]" id="requests-heading">Connection requests</h2>
              <span className="text-xs font-bold text-foreground/55">{received.length + sent.length}</span>
            </div>
            <div aria-label="Request sections" className="mt-3 flex gap-1 border-b border-foreground/10 pb-2" role="tablist">
              <button aria-selected={activeRequestSection === 'received'} className={tabClassName(activeRequestSection === 'received')} onClick={() => setSelectedRequestSection('received')} role="tab" type="button">Received {received.length}</button>
              <button aria-selected={activeRequestSection === 'sent'} className={tabClassName(activeRequestSection === 'sent')} onClick={() => setSelectedRequestSection('sent')} role="tab" type="button">Sent {sent.length}</button>
            </div>
            {(activeRequestSection === 'received' ? received : sent).length ? (
              <div className="mt-3 grid gap-2">
                {(activeRequestSection === 'received' ? received : sent).map((person) => (
                  <DirectoryCard actions={actions} key={person.attendeeId} onOpen={() => setSelectedPublicId(person.attendeeId)} person={person} />
                ))}
              </div>
            ) : <p className="mt-3 rounded-2xl border border-foreground/10 bg-card p-4 text-sm text-foreground/65">{activeRequestSection === 'received' ? 'No requests waiting for you.' : 'You have no pending sent requests.'}</p>}
          </section> : null}
        </div>
      </SafeAreaPage>
      {selectedPublicPerson ? (
        <PublicProfileSheet
          actions={actions}
          onClose={() => setSelectedPublicId(null)}
          person={selectedPublicPerson}
        />
      ) : null}
    </UtilitySheet>
  )
}

export { ListScreen }
export type { ListScreenProps }

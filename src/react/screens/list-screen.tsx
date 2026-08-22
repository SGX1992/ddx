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
  useEffect(() => setQuery(view.peopleQuery), [view.peopleQuery])
  const connections = useMemo(() => view.connections.filter((person) => matchesConnection(person, query)), [query, view.connections])
  const directory = useMemo(() => view.directory.filter((person) => matchesDirectory(person, query)), [query, view.directory])
  const selectedPublicPerson = view.directory.find((person) => person.attendeeId === selectedPublicId) ?? null

  return (
    <UtilitySheet aria-hidden="false" className="min-h-dvh rounded-none" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage aria-hidden={selectedPublicPerson ? 'true' : undefined} data-testid="active-safe-area">
        <div className="mx-auto w-full max-w-md px-5 pb-32 pt-5" data-testid="active-layout">
          <DdxWordmark />
          <p className="mt-8 text-xs font-extrabold uppercase tracking-[0.16em]">Your event network</p>
          <h1 className="mt-2 text-5xl font-extrabold tracking-[-0.055em]" ref={headingRef} tabIndex={-1}>People</h1>
          <p className="mt-2 text-sm text-foreground/65">Find attendees before the event and keep every connection in one place.</p>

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

          {connections.length ? (
            <section aria-labelledby="connections-heading" className="mt-7">
              <div className="flex items-end justify-between gap-3">
                <h2 className="text-xs font-extrabold uppercase tracking-[0.16em]" id="connections-heading">Your connections</h2>
                <span className="text-xs font-bold text-foreground/55">{connections.length}</span>
              </div>
              <div className="mt-2 grid gap-2">
                {connections.map((person) => <ConnectionCard actions={actions} key={person.connectionId} person={person} />)}
              </div>
            </section>
          ) : null}

          <section aria-labelledby="discover-heading" className="mt-7">
            <div className="flex items-end justify-between gap-3">
              <h2 className="text-xs font-extrabold uppercase tracking-[0.16em]" id="discover-heading">Discover attendees</h2>
              <span className="text-xs font-bold text-foreground/55">{directory.length}</span>
            </div>
            {directory.length ? (
              <div className="mt-2 grid gap-2">
                {directory.map((person) => (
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
                {query ? 'No attendees match this search.' : 'More attendee profiles will appear here as they join.'}
              </p>
            )}
          </section>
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

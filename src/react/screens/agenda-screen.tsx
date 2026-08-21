import { useEffect, useMemo, useState } from 'react'
import { Bookmark, ChevronLeft, MapPin, Search } from 'lucide-react'

import type { AgendaFilter } from '../actions'
import { DdxButton } from '../components/ddx/ddx-button'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens } from '../components/ddx/surfaces'
import { Input } from '../components/ui/input'
import type { AgendaView } from '../model'
import type { ScreenComponentProps } from './screen-registry'

type AgendaScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

const FILTERS: ReadonlyArray<{ label: string; value: AgendaFilter }> = [
  { label: 'All', value: 'all' },
  { label: 'My schedule', value: 'mine' },
  { label: 'Main stage', value: 'main-stage' },
  { label: 'Workshop', value: 'workshop' },
  { label: 'Foyer', value: 'foyer' },
  { label: 'Networking', value: 'networking' },
]

function normalizeTrack(track: string | null): AgendaFilter {
  const value = (track || '').toLowerCase()
  if (value.includes('work')) return 'workshop'
  if (value.includes('foyer')) return 'foyer'
  if (value.includes('network') || value.includes('lobby')) return 'networking'
  return 'main-stage'
}

function sessionMatches(session: AgendaView, query: string, filter: AgendaFilter) {
  if (filter === 'mine' && !session.saved) return false
  if (filter !== 'all' && filter !== 'mine' && normalizeTrack(session.track) !== filter) return false
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return [session.title, session.description, session.location, session.track, ...session.speakerNames]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(needle))
}

function timeLabel(value: string, timezone: string) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: timezone || 'UTC',
    }).format(new Date(value))
  } catch {
    return 'Time TBA'
  }
}

function groupStatus(rows: readonly AgendaView[]) {
  if (rows.some((row) => row.status === 'live')) return 'Live'
  if (rows.length > 0 && rows.every((row) => row.status === 'past')) return 'Past'
  return 'Upcoming'
}

function AgendaScreen({ actions, headingRef, id, view }: AgendaScreenProps) {
  const [query, setQuery] = useState(view.agendaQuery)

  useEffect(() => setQuery(view.agendaQuery), [view.agendaQuery])

  const groups = useMemo(() => {
    const grouped = new Map<string, AgendaView[]>()
    for (const session of view.agenda) {
      if (!sessionMatches(session, query, view.agendaFilter)) continue
      const existing = grouped.get(session.startsAt)
      if (existing) existing.push(session)
      else grouped.set(session.startsAt, [session])
    }
    return [...grouped.entries()].sort(([left], [right]) => left.localeCompare(right))
  }, [query, view.agenda, view.agendaFilter])

  return (
    <EventLens aria-hidden="false" className="min-h-dvh" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage data-testid="active-safe-area">
        <div className="mx-auto w-full max-w-md px-5 pb-32 pt-5" data-testid="active-layout">
          <header className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-start gap-3">
            <DdxButton aria-label="Back to event" onClick={() => void actions.route('event')} type="button" variant="icon">
              <ChevronLeft aria-hidden="true" />
            </DdxButton>
            <div className="min-w-0 text-center">
              <p className="truncate text-xs font-extrabold uppercase tracking-[0.16em] text-primary">{view.event?.name || 'DDX Connect'}</p>
              <h1 className="mt-1 text-4xl font-extrabold tracking-[-0.05em]" ref={headingRef} tabIndex={-1}>Agenda</h1>
            </div>
            <span className="size-11" />
          </header>

          <label className="relative mt-7 block">
            <span className="sr-only">Search sessions</span>
            <Search aria-hidden="true" className="absolute left-4 top-1/2 z-10 size-5 -translate-y-1/2 text-foreground/60" />
            <Input
              aria-label="Search sessions"
              className="h-12 rounded-2xl border-white/10 bg-background pl-12 text-foreground"
              onChange={(event) => {
                setQuery(event.target.value)
                actions.setAgendaQuery(event.target.value)
              }}
              placeholder="Search sessions"
              type="search"
              value={query}
            />
          </label>

          <div aria-label="Agenda filters" className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5 pb-2" role="group">
            {FILTERS.map((filter) => {
              const active = view.agendaFilter === filter.value
              return (
                <button
                  aria-pressed={active}
                  className={active
                    ? 'min-h-11 shrink-0 rounded-full bg-primary px-4 text-sm font-extrabold text-primary-foreground'
                    : 'min-h-11 shrink-0 rounded-full border border-white/20 px-4 text-sm font-bold text-white/75'}
                  key={filter.value}
                  onClick={() => actions.setAgendaFilter(filter.value)}
                  type="button"
                >
                  {filter.label}
                </button>
              )
            })}
          </div>

          <div className="mt-5 min-w-0 space-y-5" data-testid="agenda-list">
            {groups.length === 0 ? (
              <div className="rounded-[var(--radius-lg)] border border-white/15 p-6 text-center text-sm text-white/70">No sessions match this view.</div>
            ) : groups.map(([startsAt, sessions]) => {
              const status = groupStatus(sessions)
              return (
                <section className="min-w-0" data-testid={`agenda-slot-${startsAt}`} key={startsAt}>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <h2 className="text-lg font-extrabold">{timeLabel(startsAt, view.event?.timezone || 'UTC')}</h2>
                    <span className={status === 'Live'
                      ? 'rounded-full bg-primary px-3 py-1 text-xs font-extrabold text-primary-foreground'
                      : 'rounded-full border border-white/20 px-3 py-1 text-xs font-bold text-white/70'}>
                      {status}
                    </span>
                  </div>
                  <div className="grid min-w-0 gap-2">
                    {sessions.map((session) => (
                      <article className={session.saved
                        ? 'min-w-0 rounded-2xl bg-primary p-4 text-primary-foreground'
                        : 'min-w-0 rounded-2xl bg-background p-4 text-foreground'} key={session.id}>
                        <div className="flex min-w-0 items-start gap-3">
                          <div className="min-w-0 flex-1">
                            <h3 className="break-words text-base font-extrabold leading-tight">{session.title}</h3>
                            {session.speakerNames.length ? <p className="mt-1 break-words text-sm opacity-70">{session.speakerNames.join(', ')}</p> : null}
                            {session.location ? (
                              <p className="mt-3 flex min-w-0 items-center gap-1.5 text-xs font-bold opacity-70">
                                <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                                <span className="truncate">{session.location}</span>
                              </p>
                            ) : null}
                          </div>
                          <button
                            aria-label={`${session.saved ? 'Remove' : 'Save'} ${session.title}`}
                            aria-pressed={session.saved}
                            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-current/20"
                            onClick={() => actions.toggleAgenda(session.id)}
                            type="button"
                          >
                            <Bookmark aria-hidden="true" className={session.saved ? 'size-5 fill-current' : 'size-5'} />
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { AgendaScreen }
export type { AgendaScreenProps }

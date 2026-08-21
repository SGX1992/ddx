import { ChevronRight } from 'lucide-react'

import type { DdxActions } from '../../actions'
import type { ConnectionView } from '../../model'
import { PersonRow } from './person-row'

type ConnectionCardProps = {
  actions: Pick<DdxActions, 'openPerson'>
  person: ConnectionView
}

function ConnectionCard({ actions, person }: ConnectionCardProps) {
  return (
    <article aria-label={person.displayName} className="min-w-0 rounded-2xl border border-foreground/10 bg-card p-3 shadow-sm">
      <PersonRow
        action={(
          <button
            aria-label={`Open ${person.displayName}`}
            className="flex size-11 items-center justify-center rounded-full border border-foreground/15"
            onClick={() => actions.openPerson(person.connectionId)}
            type="button"
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
        )}
        company={person.company}
        displayName={person.displayName}
        avatarUrl={person.avatarUrl}
        location={person.location}
        role={person.jobTitle}
        tags={person.profileTags}
      />
    </article>
  )
}

export { ConnectionCard }
export type { ConnectionCardProps }

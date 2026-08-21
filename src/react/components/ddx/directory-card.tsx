import { Check, Clock3, UserPlus, X } from 'lucide-react'

import type { ConnectionDecision, DdxActions } from '../../actions'
import type { PublicDirectoryPersonView } from '../../model'
import { LinkedInIcon } from './linkedin-icon'
import { PersonRow } from './person-row'

type DirectoryCardProps = {
  actions: Pick<DdxActions, 'openPerson' | 'requestConnection' | 'respondToConnection'>
  person: PublicDirectoryPersonView
}

function safeLinkedIn(value: string | null) {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function actionButton(label: string, onClick: () => void, icon: React.ReactNode, primary = false) {
  return (
    <button
      aria-label={label}
      className={primary
        ? 'flex min-h-11 min-w-11 items-center justify-center rounded-full bg-night px-3 text-xs font-extrabold text-white'
        : 'flex min-h-11 min-w-11 items-center justify-center rounded-full border border-foreground/15 px-3 text-xs font-extrabold'}
      onClick={onClick}
      type="button"
    >
      {icon}
      <span className="sr-only">{label}</span>
    </button>
  )
}

function DirectoryCard({ actions, person }: DirectoryCardProps) {
  const linkedin = safeLinkedIn(person.linkedinUrl)
  let requestAction: React.ReactNode

  if (person.connectionId) {
    requestAction = actionButton(
      `View connection with ${person.displayName}`,
      () => actions.openPerson(person.connectionId!),
      <Check aria-hidden="true" className="size-4" />,
      true,
    )
  } else if (person.requestStatus === 'pending' && person.requestDirection === 'incoming' && person.requestId) {
    const respond = (decision: ConnectionDecision) => void actions.respondToConnection(person.requestId!, decision)
    requestAction = (
      <>
        {actionButton(`Decline ${person.displayName}`, () => respond('declined'), <X aria-hidden="true" className="size-4" />)}
        {actionButton(`Accept ${person.displayName}`, () => respond('accepted'), <Check aria-hidden="true" className="size-4" />, true)}
      </>
    )
  } else if (person.requestStatus === 'pending') {
    requestAction = (
      <button
        aria-label={`Connection requested from ${person.displayName}`}
        className="flex min-h-11 min-w-11 cursor-not-allowed items-center justify-center rounded-full border border-foreground/15 px-3 text-foreground/50"
        disabled
        type="button"
      >
        <Clock3 aria-hidden="true" className="size-4" />
      </button>
    )
  } else {
    requestAction = actionButton(
      `Request to connect with ${person.displayName}`,
      () => void actions.requestConnection(person.attendeeId),
      <UserPlus aria-hidden="true" className="size-4" />,
      true,
    )
  }

  return (
    <article aria-label={person.displayName} className="min-w-0 rounded-2xl border border-foreground/10 bg-card p-3 shadow-sm">
      <PersonRow
        action={(
          <>
            {linkedin ? (
              <a
                aria-label={`Open ${person.displayName} on LinkedIn`}
                className="flex size-11 items-center justify-center rounded-full border border-linkedin/25 text-linkedin transition-colors hover:bg-linkedin/10"
                href={linkedin}
                rel="noopener noreferrer"
                target="_blank"
              >
                <LinkedInIcon aria-hidden="true" className="size-[18px]" />
              </a>
            ) : null}
            {requestAction}
          </>
        )}
        attendeeType={person.attendeeType}
        avatarUrl={person.avatarUrl}
        company={person.company}
        displayName={person.displayName}
        location={person.location}
        role={person.jobTitle}
        tags={person.profileTags}
      />
    </article>
  )
}

export { DirectoryCard }
export type { DirectoryCardProps }

import type { ReactNode } from 'react'

type PersonRowProps = {
  action?: ReactNode
  attendeeType?: string | null
  avatarUrl?: string | null
  company?: string | null
  displayName: string
  location?: string | null
  onOpen?: () => void
  role?: string | null
  tags?: readonly string[]
}

function initials(name: string) {
  const value = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  return value || 'DDX'
}

function PersonRow({ action, attendeeType, avatarUrl, company, displayName, location, onOpen, role, tags = [] }: PersonRowProps) {
  const details = [role, company].filter(Boolean).join(' · ')
  const identity = (
    <>
      {avatarUrl ? (
        <img alt={displayName} className="size-10 shrink-0 rounded-full bg-night object-cover" src={avatarUrl} />
      ) : (
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-night text-xs font-extrabold text-primary">
          {initials(displayName)}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="block truncate text-sm font-extrabold">{displayName || 'DDX attendee'}</span>
          {attendeeType ? <span className="shrink-0 rounded-full bg-primary/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide">{attendeeType}</span> : null}
        </span>
        {details ? <span className="mt-0.5 block truncate text-xs text-foreground/65">{details}</span> : null}
        {location ? <span className="mt-0.5 block truncate text-xs text-foreground/55">{location}</span> : null}
        {tags.length ? <span className="mt-1 block truncate text-[10px] font-bold text-foreground/55">{tags.slice(0, 3).join(' · ')}</span> : null}
      </span>
    </>
  )

  return (
    <div className="flex min-w-0 items-center gap-3">
      {onOpen ? (
        <button
          aria-label={`View ${displayName}'s public profile`}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          onClick={onOpen}
          type="button"
        >
          {identity}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3">{identity}</div>
      )}
      {action ? <span className="flex shrink-0 items-center gap-1.5">{action}</span> : null}
    </div>
  )
}

export { PersonRow }
export type { PersonRowProps }

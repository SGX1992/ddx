import type { ReactNode } from 'react'

type PersonRowProps = {
  action?: ReactNode
  company?: string | null
  displayName: string
  location?: string | null
  role?: string | null
}

function initials(name: string) {
  const value = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  return value || 'DDX'
}

function PersonRow({ action, company, displayName, location, role }: PersonRowProps) {
  const details = [role, company].filter(Boolean).join(' · ')

  return (
    <div className="flex min-w-0 items-center gap-3">
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-night text-xs font-extrabold text-primary">
        {initials(displayName)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-extrabold">{displayName || 'DDX attendee'}</span>
        {details ? <span className="mt-0.5 block truncate text-xs text-foreground/65">{details}</span> : null}
        {location ? <span className="mt-0.5 block truncate text-xs text-foreground/55">{location}</span> : null}
      </span>
      {action ? <span className="flex shrink-0 items-center gap-1.5">{action}</span> : null}
    </div>
  )
}

export { PersonRow }
export type { PersonRowProps }

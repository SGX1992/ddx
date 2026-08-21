import type { Ref } from 'react'

import type { EventView } from '../../model'

type EventHeaderProps = {
  event: EventView | null
  headingRef?: Ref<HTMLHeadingElement>
}

function dateLabel(event: EventView | null) {
  if (!event?.startsAt) return 'Your DDX event'
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      day: 'numeric',
      timeZone: event.timezone || 'UTC',
    }).format(new Date(event.startsAt))
  } catch {
    return 'Event day'
  }
}

function EventHeader({ event, headingRef }: EventHeaderProps) {
  const location = [event?.venue, event?.city].filter(Boolean).join(' · ')

  return (
    <header>
      <div className="flex items-center justify-between gap-4">
        <img
          alt="DDX"
          className="h-[30px] w-[92px] object-contain brightness-0 invert"
          src="/assets/ddx-logo.webp"
        />
        <span className="rounded-full border border-white/20 px-3 py-2 text-xs font-bold text-white/70">
          {event?.slug ? event.slug.replaceAll('-', ' ').replace(/\b\w/g, (value) => value.toUpperCase()) : 'DDX Connect'}
        </span>
      </div>
      <p className="mt-10 text-xs font-extrabold uppercase tracking-[0.18em] text-primary">
        Your event lens
      </p>
      <h1
        className="mt-2 break-words text-5xl font-extrabold leading-[0.92] tracking-[-0.055em]"
        ref={headingRef}
        tabIndex={-1}
      >
        {event?.name || 'Your DDX event'}
      </h1>
      <p className="mt-4 font-serif text-3xl italic leading-none text-primary">{dateLabel(event)}</p>
      {location ? <p className="mt-4 text-sm text-white/75">{location}</p> : null}
    </header>
  )
}

export { EventHeader }
export type { EventHeaderProps }

import { BriefcaseBusiness, Building2, Copy, Mail, MapPin, MessageCircle, Phone } from 'lucide-react'
import { useState } from 'react'

import type { DdxActions, PersonTag } from '../../actions'
import type { PersonView } from '../../model'
import { Textarea } from '../ui/textarea'
import { DdxButton } from './ddx-button'
import { IconFrame } from './icon-frame'
import { LinkedInIcon } from './linkedin-icon'
import { PersonRow } from './person-row'

const TAGS: readonly PersonTag[] = ['Follow up', 'Hiring', 'Qualified lead', 'Same industry', 'Send demo', 'Wants intro']

type PersonDetailProps = {
  actions: Pick<DdxActions, 'copyContact' | 'emailPerson' | 'togglePersonTag' | 'updateNote'>
  noteStatus: 'saved' | 'pending' | 'error' | null
  person: PersonView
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

function DetailRow({ action, icon, label, value }: { action?: React.ReactNode; icon: React.ReactElement; label: string; value: string }) {
  return (
    <div aria-label={label} className="flex min-w-0 items-center gap-3 border-b border-foreground/10 py-3 last:border-b-0" role="group">
      <IconFrame className="size-10 rounded-xl bg-muted">{icon}</IconFrame>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-bold text-foreground/60">{label}</span>
        <span className="mt-0.5 block break-words text-sm font-extrabold">{value}</span>
      </span>
      {action}
    </div>
  )
}

function PersonDetail({ actions, noteStatus, person }: PersonDetailProps) {
  const [note, setNote] = useState(person.note)
  const linkedin = safeLinkedIn(person.linkedinUrl)
  const status = noteStatus === 'pending'
    ? 'Saving…'
    : noteStatus === 'error' ? 'Couldn’t save yet' : 'Saved automatically'

  return (
    <div className="min-w-0">
      <section className="rounded-[var(--radius-lg)] bg-card p-4 shadow-sm">
        <PersonRow
          attendeeType={person.attendeeType}
          avatarUrl={person.avatarUrl}
          company={person.company}
          displayName={person.displayName}
          location={person.location}
          role={person.jobTitle}
          tags={person.profileTags}
        />
        {person.context ? <p className="mt-4 text-xs font-bold text-foreground/60">Met at {person.context}</p> : null}
        {person.conversationPrompt ? (
          <blockquote className="mt-4 border-l-2 border-primary pl-3 font-serif text-lg italic leading-snug">
            “{person.conversationPrompt}”
          </blockquote>
        ) : null}
      </section>

      <section aria-labelledby="contact-heading" className="mt-5">
        <h2 className="text-xs font-extrabold uppercase tracking-[0.16em]" id="contact-heading">Connected details</h2>
        <p className="mt-2 text-xs leading-5 text-foreground/60">
          Your email, phone when provided, and conversation prompt become available to that person.
        </p>
        <div className="mt-2 overflow-hidden rounded-[var(--radius-lg)] bg-card px-4 shadow-sm">
          {person.jobTitle ? <DetailRow icon={<BriefcaseBusiness aria-hidden="true" />} label="Role" value={person.jobTitle} /> : null}
          {person.company ? <DetailRow icon={<Building2 aria-hidden="true" />} label="Company" value={person.company} /> : null}
          {person.location ? <DetailRow icon={<MapPin aria-hidden="true" />} label="Location" value={person.location} /> : null}
          {person.email ? (
            <DetailRow
              action={(
                <DdxButton aria-label={`Copy ${person.displayName}'s email`} onClick={() => void actions.copyContact(person.connectionId, 'email')} type="button" variant="icon">
                  <Copy aria-hidden="true" />
                </DdxButton>
              )}
              icon={<Mail aria-hidden="true" />}
              label="Email"
              value={person.email}
            />
          ) : null}
          {person.phone ? (
            <DetailRow
              action={(
                <DdxButton aria-label={`Copy ${person.displayName}'s phone number`} onClick={() => void actions.copyContact(person.connectionId, 'phone')} type="button" variant="icon">
                  <Copy aria-hidden="true" />
                </DdxButton>
              )}
              icon={<Phone aria-hidden="true" />}
              label="Phone"
              value={person.phone}
            />
          ) : null}
        </div>
      </section>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {person.email ? (
          <DdxButton aria-label={`Email ${person.displayName}`} className="col-span-2 gap-2" onClick={() => actions.emailPerson(person.connectionId)} type="button">
            <Mail aria-hidden="true" className="size-4" /> Email {person.firstName || person.displayName}
          </DdxButton>
        ) : null}
        {linkedin ? (
          <a aria-label={`Open ${person.displayName} on LinkedIn`} className="col-span-2 flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-[#0A66C2]/25 bg-[#E8F2FC] px-4 text-sm font-extrabold text-linkedin" href={linkedin} rel="noopener noreferrer" target="_blank">
            <LinkedInIcon aria-hidden="true" /> LinkedIn
          </a>
        ) : null}
      </div>

      <section aria-labelledby="private-note-heading" className="mt-7">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-foreground" id="private-note-heading">Private follow-up</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-[-0.035em]">Only you can see this</h2>
          </div>
          <span aria-live="polite" className="shrink-0 text-xs font-bold text-foreground/60">{status}</span>
        </div>
        <label className="mt-3 block">
          <span className="mb-2 block text-sm font-extrabold">Private note</span>
          <Textarea
            aria-label="Private note"
            className="min-h-28 resize-y bg-card"
            onChange={(event) => {
              setNote(event.target.value)
              actions.updateNote(person.connectionId, event.target.value)
            }}
            placeholder="What is worth remembering?"
            value={note}
          />
        </label>
        <div aria-label="Private follow-up tags" className="mt-3 flex flex-wrap gap-2" role="group">
          {TAGS.map((tag) => {
            const selected = person.tags.includes(tag)
            return (
              <button
                aria-pressed={selected}
                className={selected
                  ? 'min-h-11 rounded-full bg-night px-4 text-xs font-extrabold text-white'
                  : 'min-h-11 rounded-full border border-foreground/15 bg-card px-4 text-xs font-bold'}
                key={tag}
                onClick={() => actions.togglePersonTag(person.connectionId, tag)}
                type="button"
              >
                {tag}
              </button>
            )
          })}
        </div>
      </section>

      {person.profileTags.length ? (
        <section aria-labelledby="interests-heading" className="mt-7">
          <h2 className="text-xs font-extrabold uppercase tracking-[0.16em]" id="interests-heading">Interests</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {person.profileTags.map((tag) => <span className="rounded-full bg-muted px-3 py-2 text-xs font-bold" key={tag}>{tag}</span>)}
          </div>
        </section>
      ) : null}
    </div>
  )
}

export { PersonDetail }
export type { PersonDetailProps }

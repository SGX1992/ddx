import { BriefcaseBusiness, Building2, ChevronLeft, Clock3, ExternalLink, LockKeyhole, Mail, MapPin, Phone, Tag, TicketCheck, UserPlus } from 'lucide-react'

import type { DdxActions } from '../../actions'
import type { PublicDirectoryPersonView } from '../../model'
import { DdxButton } from './ddx-button'
import { DdxWordmark } from './ddx-wordmark'
import { LinkedInIcon } from './linkedin-icon'
import { SafeAreaPage } from './safe-area-page'

type PublicProfileSheetProps = {
  actions: Pick<DdxActions, 'requestConnection'>
  onClose: () => void
  person: PublicDirectoryPersonView
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'DDX'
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

function ProfileRow({ children, icon, label }: { children: React.ReactNode; icon: React.ReactElement; label: string }) {
  return (
    <li className="flex min-w-0 items-center gap-4 border-b border-foreground/10 px-4 py-4 last:border-b-0">
      <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-night text-primary [&_svg]:size-[19px]">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-foreground/48">{label}</p>
        {children}
      </div>
    </li>
  )
}

function PublicProfileSheet({ actions, onClose, person }: PublicProfileSheetProps) {
  const linkedin = safeLinkedIn(person.linkedinUrl)
  const linkedinLabel = linkedin ? new URL(linkedin).hostname.replace(/^www\./, '') + new URL(linkedin).pathname.replace(/\/$/, '') : null
  const details = [person.jobTitle, person.company].filter(Boolean).join(' · ')
  const pending = person.requestStatus === 'pending'

  return (
    <section aria-labelledby="public-profile-heading" aria-modal="true" className="ddx-mobile-viewport fixed inset-y-0 z-50 overflow-y-auto bg-background" role="dialog">
      <SafeAreaPage>
        <div className="mx-auto w-full max-w-md px-5 pb-12 pt-5">
          <DdxWordmark className="mb-6 h-6" />
          <header className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-3">
            <DdxButton aria-label="Back to people" onClick={onClose} type="button" variant="icon">
              <ChevronLeft aria-hidden="true" />
            </DdxButton>
            <p className="text-center text-xs font-extrabold uppercase tracking-[0.14em]">Public profile</p>
            <span className="size-11" />
          </header>

          <div className="mt-8 text-center">
            {person.avatarUrl ? (
              <img alt={person.displayName} className="mx-auto size-24 rounded-full bg-night object-cover" src={person.avatarUrl} />
            ) : (
              <span aria-hidden="true" className="mx-auto flex size-24 items-center justify-center rounded-full bg-night text-2xl font-extrabold text-primary">
                {initials(person.displayName)}
              </span>
            )}
            <h1 className="mt-3 text-4xl font-extrabold tracking-[-0.045em]" id="public-profile-heading">{person.displayName}</h1>
            {details ? <p className="mt-2 text-sm text-foreground/65">{details}</p> : null}
          </div>

          <section aria-label="Public profile details" className="mt-7">
            <p className="mb-3 px-1 text-[11px] font-extrabold uppercase tracking-[0.18em] text-foreground/55">Profile</p>
            <ul aria-label="Public profile information" className="overflow-hidden rounded-[24px] border border-foreground/10 bg-card shadow-[0_14px_40px_rgba(0,0,0,0.06)]">
              <ProfileRow icon={<BriefcaseBusiness />} label="Role">
                <p className="mt-1 break-words text-[15px] font-extrabold">{person.jobTitle || 'Not provided'}</p>
              </ProfileRow>
              <ProfileRow icon={<Building2 />} label="Company">
                <p className="mt-1 break-words text-[15px] font-extrabold">{person.company || 'Not provided'}</p>
              </ProfileRow>
              <ProfileRow icon={<MapPin />} label="Location">
                <p className="mt-1 break-words text-[15px] font-extrabold">{person.location || 'Not provided'}</p>
              </ProfileRow>
              <ProfileRow icon={<TicketCheck />} label="Attendee type">
                <span className="mt-2 inline-flex rounded-full bg-primary px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-primary-foreground">
                  {person.attendeeType || 'Not provided'}
                </span>
              </ProfileRow>
              <ProfileRow icon={<Tag />} label="Interests">
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {person.profileTags.length ? person.profileTags.map((tag) => (
                    <span className="rounded-full bg-primary/18 px-3 py-1.5 text-xs font-bold" key={tag}>{tag}</span>
                  )) : <span className="text-sm font-bold text-foreground/55">Not provided</span>}
                </div>
              </ProfileRow>
              <ProfileRow icon={<LinkedInIcon />} label="LinkedIn">
                {linkedin ? (
                  <a aria-label={`Open ${person.displayName} on LinkedIn`} className="mt-1 flex min-h-7 items-center justify-between gap-3 break-all text-[15px] font-extrabold text-linkedin" href={linkedin} rel="noopener noreferrer" target="_blank">
                    <span>{linkedinLabel}</span>
                    <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
                  </a>
                ) : <p className="mt-1 text-[15px] font-bold text-foreground/50">Not provided</p>}
              </ProfileRow>
              <ProfileRow icon={<Mail />} label="Email">
                <p className="mt-1 flex items-center gap-2 text-[14px] font-bold text-foreground/50"><LockKeyhole aria-hidden="true" className="size-3.5" />Available after connecting</p>
              </ProfileRow>
              <ProfileRow icon={<Phone />} label="Phone">
                <p className="mt-1 flex items-center gap-2 text-[14px] font-bold text-foreground/50"><LockKeyhole aria-hidden="true" className="size-3.5" />Available after connecting</p>
              </ProfileRow>
            </ul>
          </section>

          <div className="mt-4">
            <DdxButton
              aria-label={pending ? `Connection requested from ${person.displayName}` : `Connect with ${person.displayName}`}
              className="w-full gap-2"
              disabled={pending}
              onClick={() => void actions.requestConnection(person.attendeeId)}
              type="button"
            >
              {pending ? <Clock3 aria-hidden="true" className="size-4" /> : <UserPlus aria-hidden="true" className="size-4" />}
              {pending ? 'Request sent' : 'Connect'}
            </DdxButton>
          </div>
        </div>
      </SafeAreaPage>
    </section>
  )
}

export { PublicProfileSheet }
export type { PublicProfileSheetProps }

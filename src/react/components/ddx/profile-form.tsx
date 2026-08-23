import { useRef, useState } from 'react'
import {
  BriefcaseBusiness,
  Building2,
  Eye,
  Mail,
  MapPin,
  MessageCircle,
  NotebookPen,
  Phone,
  Tags,
  UserRound,
} from 'lucide-react'

import type { ProfileInput } from '../../actions'
import type { ProfileView } from '../../model'
import { DdxButton } from './ddx-button'
import { IconFrame } from './icon-frame'
import { LinkedInIcon } from './linkedin-icon'
import { LoadingOverlay } from './loading-overlay'
import { ProfileField } from './profile-field'
import { ProfilePhotoPicker } from './profile-photo-picker'

type ProfileDraft = {
  company: string
  conversationPrompt: string
  firstName: string
  jobTitle: string
  lastName: string
  linkedinUrl: string
  location: string
  phone: string
  profileTags: string
}

type ProfileFormProps = {
  clearVersion: number
  disabled?: boolean
  email?: string
  onSubmit(input: ProfileInput): Promise<unknown> | unknown
  profile: ProfileView | null
  submitLabel: string
}

const EMPTY_DRAFT: ProfileDraft = {
  company: '',
  conversationPrompt: '',
  firstName: '',
  jobTitle: '',
  lastName: '',
  linkedinUrl: '',
  location: '',
  phone: '',
  profileTags: '',
}

const LINKEDIN_PATTERN = '(?:[Hh][Tt][Tt][Pp][Ss]?://)?(?:[A-Za-z0-9\\-]+\\.)*[Ll][Ii][Nn][Kk][Ee][Dd][Ii][Nn](?:\\.com)?/in/.+'

function normalizeLinkedInUrl(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''

  const withoutScheme = trimmed.replace(/^https?:\/\//i, '')
  const shorthand = withoutScheme.match(/^(www\.)?linkedin(\.com)?\/in\/(.+)$/i)
  if (shorthand) {
    const host = shorthand[2] ? `${shorthand[1] ?? ''}linkedin.com` : 'www.linkedin.com'
    return `https://${host}/in/${shorthand[3]}`
  }

  if (/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

function profileDraft(profile: ProfileView | null): ProfileDraft {
  if (!profile) return { ...EMPTY_DRAFT }
  return {
    company: profile.company ?? '',
    conversationPrompt: profile.conversationPrompt ?? '',
    firstName: profile.firstName ?? '',
    jobTitle: profile.jobTitle ?? '',
    lastName: profile.lastName ?? '',
    linkedinUrl: profile.linkedinUrl ?? '',
    location: profile.location ?? '',
    phone: profile.phone ?? '',
    profileTags: profile.profileTags.join(', '),
  }
}

function profilePayload(draft: ProfileDraft, avatarFile: Blob | null): ProfileInput {
  const input: ProfileInput = {
    firstName: draft.firstName.trim(),
    lastName: draft.lastName.trim(),
    jobTitle: draft.jobTitle.trim(),
    company: draft.company.trim(),
    location: draft.location.trim(),
    linkedinUrl: normalizeLinkedInUrl(draft.linkedinUrl),
    phone: draft.phone.trim(),
    profileTags: draft.profileTags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 10),
    conversationPrompt: draft.conversationPrompt.trim(),
  }
  if (avatarFile) input.avatarFile = avatarFile
  return input
}

function ProfileForm({
  clearVersion,
  disabled = false,
  email = '',
  onSubmit,
  profile,
  submitLabel,
}: ProfileFormProps) {
  const profileId = profile?.id ?? ''
  const [draftState, setDraftState] = useState(() => ({
    clearVersion,
    draft: profileDraft(profile),
    profileId,
  }))
  const context = `${clearVersion}:${profileId}`
  const submitAttempt = useRef(0)
  const [pendingContext, setPendingContext] = useState<string | null>(null)
  const [photoState, setPhotoState] = useState<{ context: string; photo: Blob | null }>(() => ({
    context,
    photo: null,
  }))
  const versionChanged = draftState.clearVersion !== clearVersion
  const principalChanged = draftState.profileId !== profileId
  const activeDraft = versionChanged
    ? principalChanged ? profileDraft(profile) : EMPTY_DRAFT
    : principalChanged ? profileDraft(profile) : draftState.draft

  if (versionChanged || principalChanged) {
    submitAttempt.current += 1
    setDraftState({ clearVersion, draft: activeDraft, profileId })
  }
  const activePhoto = photoState.context === context ? photoState.photo : null
  if (photoState.context !== context) setPhotoState({ context, photo: null })

  const updateDraft = (field: keyof ProfileDraft, value: string) => {
    setDraftState({
      clearVersion,
      profileId,
      draft: { ...activeDraft, [field]: value },
    })
  }

  const submitting = pendingContext === context

  return (
    <form
      aria-label="Profile details"
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (disabled || submitting) return
        const attempt = ++submitAttempt.current
        setPendingContext(context)
        void Promise.resolve(onSubmit(profilePayload(activeDraft, activePhoto)))
          .catch(() => undefined)
          .finally(() => {
            if (attempt === submitAttempt.current) setPendingContext(null)
          })
      }}
    >
      {submitting ? (
        <LoadingOverlay label={submitLabel === 'Create my badge' ? 'Creating your profile' : 'Saving your profile'} />
      ) : null}
      <ProfilePhotoPicker
        currentUrl={profile?.avatarUrl ?? null}
        disabled={disabled || submitting}
        displayName={profile?.displayName || `${activeDraft.firstName} ${activeDraft.lastName}`.trim() || 'DDX attendee'}
        onChange={(photo) => setPhotoState({ context, photo })}
      />
      <div className="overflow-hidden rounded-[var(--radius-md)] border border-foreground/10 bg-card shadow-sm">
        <ProfileField
          autoComplete="given-name"
          disabled={disabled}
          icon={<UserRound aria-hidden="true" />}
          label="First name"
          name="profile-first-name"
          onChange={(event) => updateDraft('firstName', event.target.value)}
          placeholder="Your first name"
          required
          value={activeDraft.firstName}
        />
        <ProfileField
          autoComplete="family-name"
          disabled={disabled}
          icon={<UserRound aria-hidden="true" />}
          label="Last name"
          name="profile-last-name"
          onChange={(event) => updateDraft('lastName', event.target.value)}
          placeholder="Your last name"
          required
          value={activeDraft.lastName}
        />
        <ProfileField
          autoComplete="organization-title"
          disabled={disabled}
          icon={<BriefcaseBusiness aria-hidden="true" />}
          label="Role"
          name="profile-role"
          onChange={(event) => updateDraft('jobTitle', event.target.value)}
          placeholder="Add role"
          value={activeDraft.jobTitle}
        />
        <ProfileField
          autoComplete="organization"
          disabled={disabled}
          icon={<Building2 aria-hidden="true" />}
          label="Company"
          name="profile-company"
          onChange={(event) => updateDraft('company', event.target.value)}
          placeholder="Add company"
          value={activeDraft.company}
        />
        <ProfileField
          autoComplete="address-level2"
          disabled={disabled}
          icon={<MapPin aria-hidden="true" />}
          label="Location"
          name="profile-location"
          onChange={(event) => updateDraft('location', event.target.value)}
          placeholder="Add city or region"
          value={activeDraft.location}
        />
        <ProfileField
          autoComplete="email"
          className="text-foreground/45"
          description="Your sign-in email cannot be changed here"
          disabled={disabled}
          icon={<Mail aria-hidden="true" />}
          label="Email"
          name="profile-email"
          onChange={() => undefined}
          readOnly
          type="email"
          value={email}
        />
        <ProfileField
          autoComplete="tel"
          description="Optional · shared only after connecting"
          disabled={disabled}
          icon={<Phone aria-hidden="true" />}
          inputMode="tel"
          label="Phone number"
          name="profile-phone"
          onChange={(event) => updateDraft('phone', event.target.value)}
          placeholder="Add phone number"
          type="tel"
          value={activeDraft.phone}
        />
        <ProfileField
          autoComplete="url"
          description="Shown on your public event profile"
          disabled={disabled}
          icon={<LinkedInIcon title="LinkedIn" />}
          iconClassName="bg-[#E8F2FC] text-linkedin"
          inputMode="url"
          label="LinkedIn profile URL"
          name="profile-linkedin"
          onBlur={(event) => updateDraft('linkedinUrl', normalizeLinkedInUrl(event.target.value))}
          onChange={(event) => updateDraft('linkedinUrl', event.target.value)}
          pattern={LINKEDIN_PATTERN}
          placeholder="linkedin.com/in/you"
          type="text"
          value={activeDraft.linkedinUrl}
        />
        <ProfileField
          description="Comma-separated and searchable"
          disabled={disabled}
          icon={<Tags aria-hidden="true" />}
          label="Interests"
          name="profile-tags"
          onChange={(event) => updateDraft('profileTags', event.target.value)}
          placeholder="product design, UI strategy"
          value={activeDraft.profileTags}
        />
        <ProfileField
          description="A useful place to begin"
          disabled={disabled}
          icon={<MessageCircle aria-hidden="true" />}
          label="Conversation prompt"
          multiline
          name="profile-conversation-prompt"
          onChange={(event) => updateDraft('conversationPrompt', event.target.value)}
          placeholder="Add a conversation starter"
          value={activeDraft.conversationPrompt}
        />
      </div>

      <DdxButton className="w-full" disabled={disabled || submitting} type="submit">
        {submitting ? 'Saving…' : submitLabel}
      </DdxButton>

      <section aria-labelledby="profile-sharing-title" className="grid gap-2">
        <h2
          className="text-xs font-extrabold uppercase tracking-[0.14em] text-foreground"
          id="profile-sharing-title"
        >
          What others receive
        </h2>
        <div className="overflow-hidden rounded-[var(--radius-md)] border border-foreground/10 bg-card">
          <PrivacyRow icon={<Eye aria-hidden="true" />} title="Before you connect">
            Attendees see your photo, name, role, company, location, interests, LinkedIn, and attendee type.
          </PrivacyRow>
          <PrivacyRow icon={<Mail aria-hidden="true" />} title="After you connect">
            Your email, phone when provided, and conversation prompt become available to that person.
          </PrivacyRow>
          <PrivacyRow icon={<NotebookPen aria-hidden="true" />} title="Your notes stay private">
            Only you can see the notes and follow-up tags you save about someone.
          </PrivacyRow>
        </div>
      </section>
    </form>
  )
}

function PrivacyRow({
  children,
  icon,
  title,
}: {
  children: React.ReactNode
  icon: React.ReactElement
  title: string
}) {
  return (
    <div className="grid grid-cols-[44px_minmax(0,1fr)] items-start gap-3 border-b border-foreground/10 p-3 last:border-b-0">
      <IconFrame className="bg-foreground/[0.06]">{icon}</IconFrame>
      <div className="pt-0.5 text-sm leading-relaxed">
        <b className="block font-extrabold">{title}</b>
        <p className="mt-1 text-xs text-foreground">{children}</p>
      </div>
    </div>
  )
}

export { ProfileForm }
export type { ProfileFormProps }

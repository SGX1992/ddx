import { BadgeCheck } from 'lucide-react'

import { ProfileForm } from '../components/ddx/profile-form'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { UtilitySheet } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type OnboardScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

function initials(name: string): string {
  const value = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
  return value || '•'
}

function OnboardScreen({ actions, headingRef, id, view }: OnboardScreenProps) {
  const profile = view.auth.profile

  return (
    <UtilitySheet
      aria-hidden="false"
      className="min-h-dvh rounded-none"
      data-testid={`screen-${id}`}
      id={id}
    >
      <SafeAreaPage data-testid="active-safe-area">
        <div
          className="mx-auto w-full max-w-md px-5 pb-16 pt-12"
          data-testid="active-layout"
        >
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-foreground">
            Found on the guest list
          </p>
          <h1
            className="mt-2 text-4xl font-extrabold leading-none tracking-[-0.045em]"
            ref={headingRef}
            tabIndex={-1}
          >
            This is your <span className="ddx-editorial">badge</span>
          </h1>

          <div className="mt-6 flex items-center gap-3 rounded-[var(--radius-md)] bg-foreground p-4 text-white">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-extrabold text-primary-foreground">
              {initials(profile?.displayName ?? '')}
            </span>
            <div className="min-w-0">
              <b className="block truncate">{profile?.displayName || 'Your badge'}</b>
              <span className="flex items-center gap-1.5 text-xs text-white/65">
                <BadgeCheck aria-hidden="true" className="size-3.5" />
                Complete your profile
              </span>
            </div>
          </div>

          <p className="my-6 text-sm leading-relaxed text-foreground">
            Tell people who you are and what you care about. Your email stays private until you
            connect.
          </p>

          <ProfileForm
            clearVersion={view.auth.clearVersion}
            disabled={view.loading}
            email={view.auth.email}
            onSubmit={(input) => actions.finishOnboarding(input)}
            profile={profile}
            submitLabel="Create my badge"
          />
          <p className="mt-3 text-center text-xs text-foreground">
            You can change these details later.
          </p>
        </div>
      </SafeAreaPage>
    </UtilitySheet>
  )
}

export { OnboardScreen }
export type { OnboardScreenProps }

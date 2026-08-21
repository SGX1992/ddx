import { useState } from 'react'
import { ChevronLeft, LogOut } from 'lucide-react'

import { DdxButton } from '../components/ddx/ddx-button'
import { DdxWordmark } from '../components/ddx/ddx-wordmark'
import { ProfileForm } from '../components/ddx/profile-form'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { UtilitySheet } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type SettingsScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

function SettingsScreen({ actions, headingRef, id, view }: SettingsScreenProps) {
  const [signingOut, setSigningOut] = useState(false)

  return (
    <UtilitySheet
      aria-hidden="false"
      className="min-h-dvh rounded-none"
      data-testid={`screen-${id}`}
      id={id}
    >
      <SafeAreaPage data-testid="active-safe-area">
        <div
          className="mx-auto w-full max-w-md px-5 pb-32 pt-5"
          data-testid="active-layout"
        >
          <DdxWordmark className="mb-6 h-6" />
          <header className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-start gap-3">
            <DdxButton
              aria-label="Close profile"
              onClick={() => void actions.closeProfile()}
              type="button"
              variant="icon"
            >
              <ChevronLeft aria-hidden="true" />
            </DdxButton>
            <div className="text-center">
              <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-foreground">
                Your DDX badge
              </p>
              <h1
                className="mt-1 text-4xl font-extrabold leading-none tracking-[-0.045em]"
                ref={headingRef}
                tabIndex={-1}
              >
                Profile
              </h1>
              <p className="mt-2 text-xs text-foreground">
                What people see when you connect
              </p>
            </div>
            <span className="size-11" />
          </header>

          {signingOut ? (
            <div
              aria-live="polite"
              className="mt-10 flex min-h-44 items-center justify-center rounded-[var(--radius-lg)] bg-card text-sm font-extrabold"
            >
              Signing out…
            </div>
          ) : (
            <>
              <section aria-labelledby="identity-heading" className="mt-8 grid gap-3">
                <h2
                  className="text-xs font-extrabold uppercase tracking-[0.14em] text-foreground"
                  id="identity-heading"
                >
                  Identity
                </h2>
                <ProfileForm
                  clearVersion={view.auth.clearVersion}
                  disabled={view.loading}
                  onSubmit={(input) => actions.saveProfile(input)}
                  profile={view.auth.profile}
                  submitLabel="Save profile"
                />
                <p className="text-center text-xs text-foreground">
                  Updates your badge for new connections
                </p>
              </section>

              <DdxButton
                className="mt-8 w-full gap-2"
                onClick={() => {
                  setSigningOut(true)
                  try {
                    void Promise.resolve(actions.signOut()).catch(() => undefined)
                  } catch {}
                }}
                type="button"
                variant="danger"
              >
                <LogOut aria-hidden="true" className="size-4" />
                Sign out
              </DdxButton>
            </>
          )}
        </div>
      </SafeAreaPage>
    </UtilitySheet>
  )
}

export { SettingsScreen }
export type { SettingsScreenProps }

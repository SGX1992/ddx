import { useRef, useState } from 'react'

import { DdxButton } from '../components/ddx/ddx-button'
import { DdxField } from '../components/ddx/ddx-field'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type SignInScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

function SignInScreen({ actions, headingRef, id, view }: SignInScreenProps) {
  const clearVersion = view.auth.clearVersion
  const [emailDraft, setEmailDraft] = useState(() => ({
    clearVersion,
    email: view.auth.email,
  }))
  const requestAttempt = useRef(0)
  const observedClearVersion = useRef(clearVersion)
  const [pendingRequest, setPendingRequest] = useState<{
    clearVersion: number
    email: string | null
  }>(() => ({ clearVersion, email: null }))
  const email = emailDraft.clearVersion === clearVersion ? emailDraft.email : ''
  const pendingEmail = pendingRequest.clearVersion === clearVersion ? pendingRequest.email : null

  if (observedClearVersion.current !== clearVersion) {
    observedClearVersion.current = clearVersion
    requestAttempt.current += 1
    setPendingRequest({ clearVersion, email: null })
  }

  if (emailDraft.clearVersion !== clearVersion) {
    setEmailDraft({ clearVersion, email: '' })
  }

  const authenticated = view.auth.profile !== null
  const requestPending = pendingEmail === email.trim() && pendingEmail !== null

  return (
    <EventLens
      aria-hidden="false"
      className="min-h-dvh"
      data-testid={`screen-${id}`}
      id={id}
    >
      <SafeAreaPage data-testid="active-safe-area">
        <div
          className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-16 pt-6"
          data-testid="active-layout"
        >
          <header className="flex min-h-11 items-center justify-between gap-4">
            <img
              alt="DDX"
              className="h-[30px] w-[92px] object-contain brightness-0 invert"
              src="/assets/ddx-logo.webp"
            />
            <span className="rounded-full border border-white/20 px-3 py-2 text-xs font-bold">
              San Diego ’26
            </span>
          </header>
          <div className="my-auto grid gap-6 py-12">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-white/70">
                DDX Connect
              </p>
              <h1
                aria-label="Collect the room. San Diego ’26"
                className="mt-3 text-[42px] font-bold leading-[0.94] tracking-[-0.06em]"
                ref={headingRef}
                tabIndex={-1}
              >
                Collect
                <br />
                the room.
                <span className="ddx-entry-editorial ddx-editorial mt-3 block text-[32px] text-primary">
                  San Diego ’26
                </span>
              </h1>
              <p className="mt-5 max-w-sm text-sm leading-relaxed text-white/75">
                Enter the email on your DDX registration to make your badge and keep every
                conversation in one place.
              </p>
            </div>

            {authenticated ? (
              <section className="rounded-[var(--radius-lg)] bg-background p-5 text-foreground">
                <p className="text-sm font-extrabold">You’re already signed in</p>
                <p className="mt-2 text-sm leading-relaxed text-foreground">
                  Open your Profile to manage your DDX badge. Sign-in controls stay unavailable
                  while this session is active.
                </p>
                <DdxButton
                  className="mt-4 w-full"
                  onClick={() => void actions.openProfile()}
                  type="button"
                >
                  Open profile
                </DdxButton>
              </section>
            ) : (
              <form
                aria-label="DDX registration sign in"
                className="ddx-entry-form grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  const submittedEmail = email.trim()
                  if (!submittedEmail || requestPending || view.loading) return
                  const attempt = ++requestAttempt.current
                  setPendingRequest({ clearVersion, email: submittedEmail })
                  try {
                    void Promise.resolve(actions.requestOtp(submittedEmail))
                      .catch(() => undefined)
                      .finally(() => {
                        if (attempt === requestAttempt.current) {
                          setPendingRequest({ clearVersion, email: null })
                        }
                      })
                  } catch {
                    if (attempt === requestAttempt.current) {
                      setPendingRequest({ clearVersion, email: null })
                    }
                  }
                }}
              >
                <DdxField
                  autoComplete="email"
                  className="ddx-entry-input"
                  disabled={view.loading}
                  id="registration-email"
                  label="Registration email"
                  name="registration-email"
                  onChange={(event) => {
                    setEmailDraft({ clearVersion, email: event.target.value })
                  }}
                  placeholder="you@studio.com"
                  type="email"
                  value={email}
                />
                <DdxButton
                  className="ddx-entry-primary w-full"
                  disabled={view.loading || requestPending || email.trim().length === 0}
                  type="submit"
                >
                  {requestPending ? 'Sending code…' : 'Continue'}
                </DdxButton>
                <DdxButton
                  className="ddx-entry-secondary w-full text-white/70"
                  onClick={() => void actions.route('notfound')}
                  type="button"
                  variant="ghost"
                >
                  Ticket booked under someone else’s name?
                </DdxButton>
                <p className="text-center text-xs leading-relaxed text-white/55">
                  We’ll email a six-digit code and sign-in link. No password needed.
                </p>
              </form>
            )}
          </div>
          <p className="text-xs font-bold text-white/55">DDX San Diego · Sept 17</p>
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { SignInScreen }
export type { SignInScreenProps }

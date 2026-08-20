import { useRef, useState } from 'react'
import { ArrowLeft, Sparkles } from 'lucide-react'

import { DdxButton } from '../components/ddx/ddx-button'
import { OtpInput } from '../components/ddx/otp-input'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { UtilitySheet } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type SentScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

function SentScreen({ actions, headingRef, id, view }: SentScreenProps) {
  const email = view.auth.email
  const context = `${view.auth.clearVersion}:${email}`
  const observedContext = useRef(context)
  const verifyAttempt = useRef(0)
  const resendAttempt = useRef(0)
  const [verifyPendingContext, setVerifyPendingContext] = useState<string | null>(null)
  const [resendPendingContext, setResendPendingContext] = useState<string | null>(null)
  const [resetVersion, setResetVersion] = useState(0)

  if (observedContext.current !== context) {
    observedContext.current = context
    verifyAttempt.current += 1
    resendAttempt.current += 1
  }

  const verifyPending = verifyPendingContext === context
  const resendPending = resendPendingContext === context

  return (
    <UtilitySheet
      aria-hidden="false"
      className="min-h-dvh rounded-none"
      data-testid={`screen-${id}`}
      id={id}
    >
      <SafeAreaPage data-testid="active-safe-area">
        <div
          className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-16 pt-5"
          data-testid="active-layout"
        >
          <header className="flex min-h-11 items-center">
            <DdxButton
              aria-label="Back to sign in"
              onClick={() => void actions.route('signin')}
              type="button"
              variant="icon"
            >
              <ArrowLeft aria-hidden="true" />
            </DdxButton>
          </header>

          <div className="my-auto grid gap-7 py-10 text-center">
            <div>
              <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-foreground text-primary">
                <Sparkles aria-hidden="true" className="size-5" />
              </span>
              <p className="mt-5 text-xs font-extrabold uppercase tracking-[0.16em] text-muted-foreground">
                Check your email
              </p>
              <h1
                className="mt-2 text-4xl font-extrabold leading-none tracking-[-0.045em]"
                ref={headingRef}
                tabIndex={-1}
              >
                Enter your <span className="ddx-editorial">code</span>
              </h1>
              <p className="mt-4 text-sm text-foreground">We sent a six-digit code to</p>
              <div className="mt-2 flex min-h-11 flex-wrap items-center justify-center gap-2">
                <b className="break-all text-sm">{email || 'your email'}</b>
                <button
                  className="min-h-11 rounded-[var(--radius-sm)] px-3 text-sm font-extrabold underline underline-offset-4"
                  onClick={() => void actions.route('signin')}
                  type="button"
                >
                  Change email
                </button>
              </div>
            </div>

            <div className="text-left">
              <OtpInput
                clearVersion={view.auth.clearVersion}
                disabled={view.loading}
                onSubmit={(code) => {
                  const attempt = ++verifyAttempt.current
                  const attemptContext = context
                  setVerifyPendingContext(attemptContext)
                  let result: Promise<unknown>
                  try {
                    result = Promise.resolve(actions.verifyOtp(email, code))
                  } catch {
                    result = Promise.reject()
                  }
                  return result
                    .then((value) => {
                      if (
                        value !== null
                        && attempt === verifyAttempt.current
                        && observedContext.current === attemptContext
                      ) {
                        setResetVersion((version) => version + 1)
                      }
                      return value
                    })
                    .catch(() => null)
                    .finally(() => {
                      if (attempt === verifyAttempt.current) setVerifyPendingContext(null)
                    })
                }}
                resetVersion={resetVersion}
                submitting={verifyPending}
              />
            </div>

            <div className="flex min-h-11 items-center justify-center gap-2 text-sm">
              <span className="text-foreground">Didn’t get it?</span>
              <button
                className="min-h-11 rounded-[var(--radius-sm)] px-3 font-extrabold text-foreground underline underline-offset-4 disabled:opacity-50"
                disabled={view.loading || resendPending || !email}
                onClick={() => {
                  const attempt = ++resendAttempt.current
                  const attemptContext = context
                  setResendPendingContext(attemptContext)
                  let result: Promise<unknown>
                  try {
                    result = Promise.resolve(actions.requestOtp(email))
                  } catch {
                    result = Promise.reject()
                  }
                  void result
                    .then((value) => {
                      if (
                        value !== null
                        && attempt === resendAttempt.current
                        && observedContext.current === attemptContext
                      ) {
                        setResetVersion((version) => version + 1)
                      }
                    })
                    .catch(() => undefined)
                    .finally(() => {
                      if (attempt === resendAttempt.current) setResendPendingContext(null)
                    })
                }}
                type="button"
              >
                Resend code
              </button>
            </div>
          </div>
        </div>
      </SafeAreaPage>
    </UtilitySheet>
  )
}

export { SentScreen }
export type { SentScreenProps }

import { useRef, useState } from 'react'
import { ArrowLeft, BadgeCheck, CircleAlert, WifiOff } from 'lucide-react'

import type { ScreenId } from '../../state.js'
import { DdxButton } from '../components/ddx/ddx-button'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type RecoveryScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

function ConnectingScreen({ actions, headingRef, id, view }: RecoveryScreenProps) {
  const [retrying, setRetrying] = useState(false)

  return (
    <RecoveryLayout
      actions={actions}
      heading={<>Saving your <span className="ddx-editorial text-primary">connection</span></>}
      headingRef={headingRef}
      icon={<BadgeCheck aria-hidden="true" />}
      id={id}
      status="Connection recognized"
    >
      <p className="text-sm leading-relaxed text-white/70">
        The badge is recognized. We’re attaching the DDX moment and checking that this connection
        is not already in your list.
      </p>
      <div className="flex min-h-11 items-center gap-3 rounded-[var(--radius-md)] border border-white/15 px-4 text-sm font-bold">
        <span className="size-2 animate-pulse rounded-full bg-primary" />
        Adding the DDX moment
      </div>
      <DdxButton
        className="w-full"
        disabled={view.loading || retrying}
        onClick={() => {
          setRetrying(true)
          void Promise.resolve(actions.retryPendingScan())
            .catch(() => undefined)
            .finally(() => setRetrying(false))
        }}
        type="button"
        variant="secondary"
      >
        Finish connection now
      </DdxButton>
    </RecoveryLayout>
  )
}

function AuthErrorScreen({ actions, headingRef, id, view }: RecoveryScreenProps) {
  const attempt = useRef(0)
  const [requesting, setRequesting] = useState(false)
  const canRequest = view.auth.profile === null && view.auth.email.length > 0

  return (
    <RecoveryLayout
      actions={actions}
      backRoute="qrteaser"
      heading={<>That code <span className="ddx-editorial text-primary">expired</span></>}
      headingRef={headingRef}
      icon={<CircleAlert aria-hidden="true" />}
      id={id}
    >
      <p className="text-sm leading-relaxed text-white/70">
        Codes are short-lived for your security. The pending badge is still waiting, so you won’t
        need to scan again.
      </p>
      <div className="rounded-[var(--radius-md)] bg-white/10 p-4 text-sm leading-relaxed">
        <b className="block text-white">Your pending scan is safe</b>
        <span className="text-white/70">We’ll finish saving it after verification.</span>
      </div>
      {canRequest ? (
        <DdxButton
          className="w-full"
          disabled={view.loading || requesting}
          onClick={() => {
            const currentAttempt = ++attempt.current
            setRequesting(true)
            let result: Promise<unknown>
            try {
              result = Promise.resolve(actions.requestOtp(view.auth.email))
            } catch {
              result = Promise.reject()
            }
            void result
              .catch(() => undefined)
              .finally(() => {
                if (currentAttempt === attempt.current) setRequesting(false)
              })
          }}
          type="button"
        >
          Send a new code
        </DdxButton>
      ) : null}
      <DdxButton
        className="w-full"
        onClick={() => void actions.route('qrteaser')}
        type="button"
        variant="secondary"
      >
        Back to badge
      </DdxButton>
    </RecoveryLayout>
  )
}

function NetworkErrorScreen({ actions, headingRef, id, view }: RecoveryScreenProps) {
  const [retrying, setRetrying] = useState(false)

  return (
    <RecoveryLayout
      actions={actions}
      backRoute="qrteaser"
      heading={<>Couldn’t save <span className="ddx-editorial text-primary">yet</span></>}
      headingRef={headingRef}
      icon={<WifiOff aria-hidden="true" />}
      id={id}
      status="Saved on this device"
    >
      <p className="text-sm leading-relaxed text-white/70">
        The venue connection dropped. We kept this badge on this device and will retry when you’re
        back online.
      </p>
      <DdxButton
        className="w-full"
        disabled={view.loading || retrying}
        onClick={() => {
          setRetrying(true)
          void Promise.resolve(actions.retryPendingScan())
            .catch(() => undefined)
            .finally(() => setRetrying(false))
        }}
        type="button"
      >
        Try again
      </DdxButton>
      <DdxButton
        className="w-full"
        onClick={() => void actions.route('home')}
        type="button"
        variant="secondary"
      >
        Keep going
      </DdxButton>
    </RecoveryLayout>
  )
}

function RecoveryLayout({
  actions,
  backRoute,
  children,
  heading,
  headingRef,
  icon,
  id,
  status,
}: {
  actions: RecoveryScreenProps['actions']
  backRoute?: ScreenId
  children: React.ReactNode
  heading: React.ReactNode
  headingRef: RecoveryScreenProps['headingRef']
  icon: React.ReactElement
  id: ScreenId
  status?: string
}) {
  return (
    <EventLens
      aria-hidden="false"
      className="min-h-dvh"
      data-testid={`screen-${id}`}
      id={id}
    >
      <SafeAreaPage data-testid="active-safe-area">
        <div
          className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-16 pt-5"
          data-testid="active-layout"
        >
          <header className="flex min-h-11 items-center justify-between gap-4">
            {backRoute ? (
              <DdxButton
                aria-label="Back"
                onClick={() => void actions.route(backRoute)}
                type="button"
                variant="icon"
              >
                <ArrowLeft aria-hidden="true" />
              </DdxButton>
            ) : <span className="size-11" />}
            {status ? (
              <span className="rounded-full border border-white/20 px-3 py-2 text-xs font-bold text-white/75">
                {status}
              </span>
            ) : <span />}
            <span className="size-11" />
          </header>
          <div className="my-auto grid gap-5 py-10">
            <span className="flex size-11 items-center justify-center rounded-[var(--radius-sm)] bg-primary text-primary-foreground [&_svg]:size-5">
              {icon}
            </span>
            <h1
              className="text-4xl font-extrabold leading-[0.95] tracking-[-0.045em]"
              ref={headingRef}
              tabIndex={-1}
            >
              {heading}
            </h1>
            {children}
          </div>
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { AuthErrorScreen, ConnectingScreen, NetworkErrorScreen }

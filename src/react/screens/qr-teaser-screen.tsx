import { ArrowLeft, BadgeCheck } from 'lucide-react'

import { DdxButton } from '../components/ddx/ddx-button'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens, UtilitySheet } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type QrTeaserScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id'>

function QrTeaserScreen({ actions, headingRef, id }: QrTeaserScreenProps) {
  return (
    <EventLens
      aria-hidden="false"
      className="min-h-dvh"
      data-testid={`screen-${id}`}
      id={id}
    >
      <SafeAreaPage data-testid="active-safe-area">
        <div className="mx-auto min-h-dvh w-full max-w-md" data-testid="active-layout">
          <div className="px-5 pb-10 pt-5">
            <header className="flex min-h-11 items-center justify-between gap-3">
              <DdxButton
                aria-label="Back to sign in"
                onClick={() => void actions.route('signin')}
                type="button"
                variant="icon"
              >
                <ArrowLeft aria-hidden="true" />
              </DdxButton>
              <span className="rounded-full border border-white/20 px-3 py-2 text-xs font-bold text-white/75">
                You just scanned
              </span>
              <span className="size-11" />
            </header>
            <div className="pt-16">
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-white/60">
                DDX San Diego · Table Talks
              </p>
              <h1
                className="mt-3 text-5xl font-extrabold leading-[0.92] tracking-[-0.05em]"
                ref={headingRef}
                tabIndex={-1}
              >
                You met <span className="ddx-editorial block text-primary">a DDX attendee.</span>
              </h1>
              <p className="mt-4 text-sm text-white/70">Save this connection in under a minute.</p>
            </div>
          </div>
          <UtilitySheet className="mt-8 grid gap-4 p-5 pb-10">
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-foreground text-primary">
                <BadgeCheck aria-hidden="true" className="size-5" />
              </span>
              <div>
                <b className="block">DDX attendee</b>
                <span className="text-xs text-muted-foreground">Badge recognized</span>
              </div>
            </div>
            <div className="rounded-[var(--radius-md)] bg-card p-4 text-sm leading-relaxed">
              <b className="block">Your scan is held safely</b>
              <span className="text-muted-foreground">
                Continue and we’ll finish saving this person after verification.
              </span>
            </div>
            <DdxButton className="w-full" onClick={() => void actions.route('signin')} type="button">
              Continue to save
            </DdxButton>
            <DdxButton
              className="w-full"
              onClick={() => void actions.route('signin')}
              type="button"
              variant="secondary"
            >
              Sign in to save this connection
            </DdxButton>
          </UtilitySheet>
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { QrTeaserScreen }
export type { QrTeaserScreenProps }

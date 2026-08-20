import { ArrowLeft, SearchX } from 'lucide-react'

import { DdxButton } from '../components/ddx/ddx-button'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { UtilitySheet } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type NotFoundScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id'>

function NotFoundScreen({ actions, headingRef, id }: NotFoundScreenProps) {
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
          <DdxButton
            aria-label="Back to sign in"
            className="self-start"
            onClick={() => void actions.route('signin')}
            type="button"
            variant="icon"
          >
            <ArrowLeft aria-hidden="true" />
          </DdxButton>
          <div className="my-auto grid gap-5 py-10 text-center">
            <span className="mx-auto flex size-11 items-center justify-center rounded-[var(--radius-sm)] bg-foreground text-primary">
              <SearchX aria-hidden="true" className="size-5" />
            </span>
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-muted-foreground">
                Registration check
              </p>
              <h1
                className="mt-2 text-4xl font-extrabold leading-none tracking-[-0.045em]"
                ref={headingRef}
                tabIndex={-1}
              >
                Not on the <span className="ddx-editorial">guest list yet</span>
              </h1>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Try the email used for your DDX ticket, or ask the welcome desk for help.
            </p>
            <div className="rounded-[var(--radius-md)] bg-card p-4 text-left text-sm leading-relaxed">
              <b className="block">Nothing was lost</b>
              <span className="text-muted-foreground">
                Your pending connection will still be here when you return.
              </span>
            </div>
            <DdxButton className="w-full" onClick={() => void actions.route('signin')} type="button">
              Try another email
            </DdxButton>
            <p className="text-xs text-muted-foreground">
              At the event? The welcome desk can add you to the list.
            </p>
          </div>
        </div>
      </SafeAreaPage>
    </UtilitySheet>
  )
}

export { NotFoundScreen }
export type { NotFoundScreenProps }

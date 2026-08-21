import { ChevronLeft } from 'lucide-react'

import { DdxButton } from '../components/ddx/ddx-button'
import { PersonDetail } from '../components/ddx/person-detail'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { UtilitySheet } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type DetailScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

function DetailScreen({ actions, headingRef, id, view }: DetailScreenProps) {
  return (
    <UtilitySheet aria-hidden="false" className="min-h-dvh rounded-none" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage data-testid="active-safe-area">
        <div className="mx-auto w-full max-w-md px-5 pb-32 pt-5" data-testid="active-layout">
          <header className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-start gap-3">
            <DdxButton aria-label="Back to people" onClick={() => void actions.route('list')} type="button" variant="icon">
              <ChevronLeft aria-hidden="true" />
            </DdxButton>
            <div className="min-w-0 text-center">
              <p className="text-xs font-extrabold uppercase tracking-[0.16em]">Connection</p>
              <h1 className="mt-1 truncate text-3xl font-extrabold tracking-[-0.045em]" ref={headingRef} tabIndex={-1}>
                {view.person?.displayName || 'Connection'}
              </h1>
            </div>
            <span className="size-11" />
          </header>

          {view.person ? (
            <div className="mt-7">
              <PersonDetail actions={actions} key={view.person.connectionId} noteStatus={view.noteStatus} person={view.person} />
            </div>
          ) : (
            <p className="mt-8 rounded-2xl border border-foreground/10 bg-card p-5 text-center text-sm text-foreground/65">Choose a connection from People to see their details.</p>
          )}
        </div>
      </SafeAreaPage>
    </UtilitySheet>
  )
}

export { DetailScreen }
export type { DetailScreenProps }

import { ChevronLeft } from 'lucide-react'

import { DdxButton } from '../components/ddx/ddx-button'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { ScannerStage } from '../components/ddx/scanner-stage'
import { EventLens } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type ScanScreenProps = Pick<ScreenComponentProps, 'actions' | 'bridge' | 'headingRef' | 'id'>

function ScanScreen({ actions, bridge, headingRef, id }: ScanScreenProps) {
  return (
    <EventLens aria-hidden="false" className="min-h-dvh" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage data-testid="active-safe-area">
        <div className="mx-auto w-full max-w-md px-5 pb-10 pt-5" data-testid="active-layout">
          <header className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-3">
            <DdxButton aria-label="Close scanner" onClick={() => void actions.leaveScanner()} type="button" variant="icon">
              <ChevronLeft aria-hidden="true" />
            </DdxButton>
            <div className="text-center">
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-primary">DDX QR only</p>
              <h1 className="mt-1 text-2xl font-extrabold tracking-[-0.04em]" ref={headingRef} tabIndex={-1}>Scan a badge</h1>
            </div>
            <span className="size-11" />
          </header>
          <div className="mt-5">
            <ScannerStage actions={actions} bridge={bridge} />
          </div>
          <p className="mt-4 text-center text-xs leading-5 text-white/65">The camera sees only long enough to read the QR. No image is saved.</p>
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { ScanScreen }
export type { ScanScreenProps }

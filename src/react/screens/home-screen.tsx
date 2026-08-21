import { DdxWordmark } from '../components/ddx/ddx-wordmark'
import { QrBadge } from '../components/ddx/qr-badge'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type HomeScreenProps = Pick<ScreenComponentProps, 'bridge' | 'headingRef' | 'id' | 'view'>

function HomeScreen({ bridge, headingRef, id, view }: HomeScreenProps) {
  return (
    <EventLens aria-hidden="false" className="min-h-dvh" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage data-testid="active-safe-area">
        <div className="mx-auto w-full max-w-md px-5 pb-32 pt-6" data-testid="active-layout">
          <DdxWordmark className="text-white" />
          <div className="mb-7 mt-9 text-center">
            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-primary">Your badge</p>
            <h1 className="mt-2 text-4xl font-extrabold tracking-[-0.05em]" ref={headingRef} tabIndex={-1}>
              My QR
            </h1>
            <p className="mt-2 text-sm text-white/70">Let another attendee scan this code to connect.</p>
          </div>
          <QrBadge render={bridge.renderMyQr} version={view.myQrVersion} />
          <p className="mx-auto mt-6 max-w-xs text-center text-xs leading-5 text-white/65">
            Only one of you needs to scan. Your connection is saved for both people.
          </p>
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { HomeScreen }
export type { HomeScreenProps }

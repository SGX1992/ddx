import { CameraOff, ChevronLeft } from 'lucide-react'

import { DdxButton } from '../components/ddx/ddx-button'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type CameraDeniedScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

function CameraDeniedScreen({ actions, headingRef, id, view }: CameraDeniedScreenProps) {
  return (
    <EventLens aria-hidden="false" className="min-h-dvh" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage data-testid="active-safe-area">
        <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-16 pt-5" data-testid="active-layout">
          <DdxButton aria-label="Back" onClick={() => void actions.route('camperm')} type="button" variant="icon">
            <ChevronLeft aria-hidden="true" />
          </DdxButton>
          <div className="my-auto grid gap-5 py-10">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              <CameraOff aria-hidden="true" className="size-6" />
            </span>
            <h1 className="text-4xl font-extrabold leading-[0.95] tracking-[-0.05em]" ref={headingRef} tabIndex={-1}>{view.error?.title || 'Camera access is off'}</h1>
            <p className="text-sm leading-6 text-white/70">{view.error?.message || 'Turn on camera access in your browser settings, then come back and retry. No images are stored.'}</p>
            <DdxButton className="w-full" disabled={view.loading} onClick={() => void actions.startCamera()} type="button">Try camera again</DdxButton>
            <DdxButton className="w-full" onClick={() => void actions.route('home')} type="button" variant="secondary">My QR</DdxButton>
          </div>
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { CameraDeniedScreen }
export type { CameraDeniedScreenProps }

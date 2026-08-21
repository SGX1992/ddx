import { Camera, Check, ChevronLeft } from 'lucide-react'

import { DdxButton } from '../components/ddx/ddx-button'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { UtilitySheet } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type CameraPermissionScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

function CameraPermissionScreen({ actions, headingRef, id, view }: CameraPermissionScreenProps) {
  return (
    <UtilitySheet aria-hidden="false" className="min-h-dvh rounded-none" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage data-testid="active-safe-area">
        <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-16 pt-5" data-testid="active-layout">
          <DdxButton aria-label="Back" onClick={() => void actions.leaveScanner()} type="button" variant="icon">
            <ChevronLeft aria-hidden="true" />
          </DdxButton>
          <div className="my-auto py-10">
            <span className="flex size-16 items-center justify-center rounded-2xl bg-night text-primary">
              <Camera aria-hidden="true" className="size-7" />
            </span>
            <p className="mt-7 text-xs font-extrabold uppercase tracking-[0.16em]">Before the scanner</p>
            <h1 className="mt-2 text-4xl font-extrabold leading-[0.96] tracking-[-0.05em]" ref={headingRef} tabIndex={-1}>Use your camera to read a DDX badge</h1>
            <ul className="mt-7 grid gap-4 text-sm leading-6">
              <PermissionItem>Used only to recognize DDX QR codes.</PermissionItem>
              <PermissionItem><b>No images are saved.</b> Nothing is stored or uploaded.</PermissionItem>
              <PermissionItem>You can turn camera access off in your browser at any time.</PermissionItem>
            </ul>
            <DdxButton className="mt-8 w-full" disabled={view.loading} onClick={() => void actions.startCamera()} type="button">Open camera</DdxButton>
            <p className="mt-3 text-center text-xs text-foreground/65">Your browser will ask for permission before scanning.</p>
          </div>
        </div>
      </SafeAreaPage>
    </UtilitySheet>
  )
}

function PermissionItem({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-[#16834B]" />
      <span>{children}</span>
    </li>
  )
}

export { CameraPermissionScreen }
export type { CameraPermissionScreenProps }

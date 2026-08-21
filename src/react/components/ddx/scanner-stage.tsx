import { useLayoutEffect, useRef } from 'react'

import type { DdxActions } from '../../actions'
import type { ControllerBridge } from '../../controller-bridge'

type ScannerStageProps = {
  actions: Pick<DdxActions, 'leaveScanner'>
  bridge: Pick<ControllerBridge, 'bindCameraVideo'>
}

function ScannerStage({ actions, bridge }: ScannerStageProps) {
  const ref = useRef<HTMLVideoElement>(null)

  useLayoutEffect(() => {
    bridge.bindCameraVideo(ref.current)
    return () => {
      bridge.bindCameraVideo(null)
      void actions.leaveScanner()
    }
  }, [actions, bridge])

  return (
    <div className="relative min-h-[560px] overflow-hidden rounded-[32px] bg-black">
      <video
        aria-label="DDX QR scanner"
        autoPlay
        className="absolute inset-0 size-full object-cover"
        data-camera-view
        muted
        playsInline
        ref={ref}
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-8 rounded-[30px] border border-white/25">
        <span className="absolute -left-px -top-px h-14 w-14 rounded-tl-[28px] border-l-4 border-t-4 border-primary" />
        <span className="absolute -right-px -top-px h-14 w-14 rounded-tr-[28px] border-r-4 border-t-4 border-primary" />
        <span className="absolute -bottom-px -left-px h-14 w-14 rounded-bl-[28px] border-b-4 border-l-4 border-primary" />
        <span className="absolute -bottom-px -right-px h-14 w-14 rounded-br-[28px] border-b-4 border-r-4 border-primary" />
      </div>
      <p className="absolute inset-x-10 bottom-12 rounded-full bg-night/90 px-4 py-3 text-center text-sm font-extrabold text-white">
        Fit the QR code inside the frame
      </p>
    </div>
  )
}

export { ScannerStage }
export type { ScannerStageProps }

import { createAppController } from '../app.js'
import type { DdxActions } from './actions'
import { createReactViewStore, type ViewStore } from './view-store'

export type ControllerBridgeOptions = {
  document: Document
  location: Pick<Location, 'hash' | 'search'>
  window: Window
  auth: unknown
  data: unknown
  [key: string]: unknown
}

export type ControllerBridge = {
  store: ViewStore
  actions: DdxActions
  start(): Promise<void>
  destroy(): void
  bindCameraVideo(video: HTMLVideoElement | null): void
  renderMyQr(canvas: HTMLCanvasElement): Promise<void>
}

export function createControllerBridge(options: ControllerBridgeOptions): ControllerBridge {
  const store = createReactViewStore()
  let cameraVideo: HTMLVideoElement | null = null
  let destroyed = false
  const controller = createAppController({
    ...options,
    views: store.views,
    delegateDomEvents: false,
    getCameraVideo: () => cameraVideo,
    clearPrivateViews: store.clearPrivate,
  })

  return {
    store,
    actions: controller.actions as unknown as DdxActions,
    async start() {
      if (destroyed) return
      await controller.start()
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      cameraVideo = null
      store.clearPrivate()
      controller.destroy()
    },
    bindCameraVideo(video) {
      cameraVideo = destroyed ? null : video
      if (cameraVideo && controller.getState().screen === 'scan') {
        void controller.actions.startCamera()
      }
    },
    async renderMyQr(canvas) {
      await store.takeQrRenderer()?.(canvas)
    },
  }
}

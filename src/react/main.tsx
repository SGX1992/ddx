import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { createAuthRedirectUrl, createAuthService } from '../auth.js'
import { readEventHubConfig, readPublicConfig } from '../config.js'
import { createDataService } from '../data.js'
import { toUiError } from '../errors.js'
import { createSupabaseClient } from '../supabase-client.js'
import { App } from './app'
import { GlobalError } from './components/ddx/global-error'
import { createControllerBridge, type ControllerBridge } from './controller-bridge'
import { createReactViewStore } from './view-store'
import './styles/globals.css'

type MountReactAppOptions = {
  bridge?: ControllerBridge
  documentObject?: Document
  env?: Record<string, unknown>
  locationObject?: Location
  rootElement?: HTMLElement
  windowObject?: Window
}

export async function mountReactApp(options: MountReactAppOptions = {}): Promise<() => void> {
  const documentObject = options.documentObject ?? globalThis.document
  const locationObject = options.locationObject ?? globalThis.location
  const windowObject = options.windowObject ?? globalThis.window
  const rootElement = options.rootElement ?? documentObject.getElementById('root')
  if (!rootElement) throw new Error('DDX React root is missing')

  const root = createRoot(rootElement)
  let bridge: ControllerBridge | null = null
  let tornDown = false
  const teardown = () => {
    if (tornDown) return
    tornDown = true
    windowObject.removeEventListener('pagehide', teardown)
    root.unmount()
    bridge?.destroy()
  }
  windowObject.addEventListener('pagehide', teardown, { once: true })

  try {
    if (options.bridge) {
      bridge = options.bridge
    } else {
      const environment = options.env ?? import.meta.env
      const config = readPublicConfig(environment as ImportMetaEnv)
      const eventHub = readEventHubConfig(environment as ImportMetaEnv)
      const client = createSupabaseClient(config)
      const createBrowserAuth = createAuthService as (
        clientValue: typeof client,
        authOptions: { emailRedirectTo: string | null },
      ) => ReturnType<typeof createAuthService>
      const auth = createBrowserAuth(client, {
        emailRedirectTo: createAuthRedirectUrl(locationObject),
      })
      const data = createDataService(client)
      bridge = createControllerBridge({
        auth,
        client,
        config,
        data,
        document: documentObject,
        eventHub,
        location: locationObject,
        window: windowObject,
      })
    }

    root.render(
      <StrictMode>
        <App bridge={bridge} />
      </StrictMode>,
    )
    await bridge.start()
  } catch (error) {
    if (!tornDown) bridge?.destroy()
    bridge = null
    if (!tornDown) {
      const store = createReactViewStore()
      store.views.showError(toUiError(error))
      root.render(
        <StrictMode>
          <GlobalError error={store.getSnapshot().error} />
        </StrictMode>,
      )
    }
  }

  return teardown
}

if (typeof document !== 'undefined' && !import.meta.env.VITEST) {
  void mountReactApp()
}

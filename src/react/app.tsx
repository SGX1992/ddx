import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'

import type { ScreenId } from '../state.js'
import { BottomNavigation } from './components/ddx/bottom-navigation'
import { GlobalError } from './components/ddx/global-error'
import { LoadingOverlay } from './components/ddx/loading-overlay'
import { ReviewDialog } from './components/ddx/review-dialog'
import { Toaster } from './components/ui/sonner'
import type { ControllerBridge } from './controller-bridge'
import { SCREEN_COMPONENTS } from './screens/screen-registry'

const NAVIGATION_SCREENS = new Set<ScreenId>([
  'event',
  'agenda',
  'home',
  'list',
  'detail',
  'settings',
])

const DEDICATED_ERROR_SCREENS = new Set<ScreenId>([
  'autherror',
  'networkerror',
  'qrerror',
  'camdenied',
])

export function App({ bridge }: { bridge: ControllerBridge }) {
  const [introVisible, setIntroVisible] = useState(true)
  const view = useSyncExternalStore(
    bridge.store.subscribe,
    bridge.store.getSnapshot,
    bridge.store.getSnapshot,
  )
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusedScreen = useRef<ScreenId | null>(null)
  const activeToastId = useRef<string | null>(null)
  const scenarioRouteFocusPending = useRef(false)
  const Screen = SCREEN_COMPONENTS[view.screen]

  useEffect(() => {
    const timer = globalThis.setTimeout(() => setIntroVisible(false), 800)
    return () => globalThis.clearTimeout(timer)
  }, [])

  useLayoutEffect(() => {
    if (focusedScreen.current === view.screen) return
    focusedScreen.current = view.screen
    if (scenarioRouteFocusPending.current) return
    headingRef.current?.focus()
  }, [view.screen])

  useEffect(() => {
    if (!view.toast) {
      if (activeToastId.current) toast.dismiss(activeToastId.current)
      activeToastId.current = null
      return
    }

    const nextToastId = `ddx-toast-${view.toast.id}`
    if (activeToastId.current && activeToastId.current !== nextToastId) {
      toast.dismiss(activeToastId.current)
    }
    activeToastId.current = nextToastId
    toast.success(view.toast.message, { id: nextToastId })
  }, [view.toast])

  useEffect(() => () => {
    if (activeToastId.current) toast.dismiss(activeToastId.current)
    activeToastId.current = null
  }, [])

  return (
    <div className="ddx-mobile-shell" data-react-ddx>
      <Screen
        actions={bridge.actions}
        bridge={bridge}
        headingRef={headingRef}
        id={view.screen}
        view={view}
      />
      {NAVIGATION_SCREENS.has(view.screen) ? (
        <BottomNavigation actions={bridge.actions} screen={view.screen} />
      ) : null}
      {DEDICATED_ERROR_SCREENS.has(view.screen) ? null : (
        <GlobalError error={view.error} onRetry={() => void bridge.actions.route('signin')} />
      )}
      {view.reviewMode ? (
        <ReviewDialog
          actions={bridge.actions}
          onScenarioCloseAutoFocus={() => {
            headingRef.current?.focus()
            scenarioRouteFocusPending.current = false
          }}
          onScenarioSelect={() => {
            scenarioRouteFocusPending.current = true
          }}
          open={view.reviewMenuOpen}
        />
      ) : null}
      {introVisible ? (
        <LoadingOverlay label="Opening DDX" />
      ) : view.loading ? (
        <LoadingOverlay label="Loading DDX" />
      ) : null}
      <Toaster position="bottom-center" />
    </div>
  )
}

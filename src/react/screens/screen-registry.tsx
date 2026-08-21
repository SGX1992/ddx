import type { ComponentType, Ref } from 'react'

import type { ScreenId } from '../../state.js'
import type { DdxActions } from '../actions'
import type { ControllerBridge } from '../controller-bridge'
import type { DdxViewSnapshot } from '../model'
import { AgendaScreen } from './agenda-screen'
import { AuthErrorScreen, ConnectingScreen, NetworkErrorScreen } from './auth-recovery-screens'
import { CameraDeniedScreen } from './camera-denied-screen'
import { CameraPermissionScreen } from './camera-permission-screen'
import { ConnectedScreen } from './connected-screen'
import { DetailScreen } from './detail-screen'
import { EventScreen } from './event-screen'
import { HomeScreen } from './home-screen'
import { ListScreen } from './list-screen'
import { NotFoundScreen } from './not-found-screen'
import { OnboardScreen } from './onboard-screen'
import { PlaceholderScreen } from './placeholder-screen'
import { QrTeaserScreen } from './qr-teaser-screen'
import { QrErrorScreen } from './qr-result-screens'
import { ScanScreen } from './scan-screen'
import { SentScreen } from './sent-screen'
import { SettingsScreen } from './settings-screen'
import { SignInScreen } from './signin-screen'
import { SponsorScreen } from './sponsor-screen'

export type ScreenComponentProps = {
  actions: DdxActions
  bridge: ControllerBridge
  headingRef: Ref<HTMLHeadingElement>
  id: ScreenId
  view: DdxViewSnapshot
}

type ScreenComponent = ComponentType<ScreenComponentProps>

export const SCREEN_COMPONENTS = {
  signin: SignInScreen,
  sent: SentScreen,
  notfound: NotFoundScreen,
  qrteaser: QrTeaserScreen,
  connecting: ConnectingScreen,
  autherror: AuthErrorScreen,
  networkerror: NetworkErrorScreen,
  qrerror: QrErrorScreen,
  camdenied: CameraDeniedScreen,
  onboard: OnboardScreen,
  camperm: CameraPermissionScreen,
  home: HomeScreen,
  agenda: AgendaScreen,
  event: EventScreen,
  scan: ScanScreen,
  connected: ConnectedScreen,
  sponsor: SponsorScreen,
  list: ListScreen,
  detail: DetailScreen,
  settings: SettingsScreen,
} satisfies Record<ScreenId, ScreenComponent>

import type { ComponentType, Ref } from 'react'

import type { ScreenId } from '../../state.js'
import type { DdxActions } from '../actions'
import type { ControllerBridge } from '../controller-bridge'
import type { DdxViewSnapshot } from '../model'
import { AuthErrorScreen, ConnectingScreen, NetworkErrorScreen } from './auth-recovery-screens'
import { NotFoundScreen } from './not-found-screen'
import { OnboardScreen } from './onboard-screen'
import { PlaceholderScreen } from './placeholder-screen'
import { QrTeaserScreen } from './qr-teaser-screen'
import { SentScreen } from './sent-screen'
import { SettingsScreen } from './settings-screen'
import { SignInScreen } from './signin-screen'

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
  qrerror: ({ headingRef, id }) => (
    <PlaceholderScreen heading="That isn’t a DDX badge" headingRef={headingRef} id={id} surface="event" />
  ),
  camdenied: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Camera access is off" headingRef={headingRef} id={id} surface="event" />
  ),
  onboard: OnboardScreen,
  camperm: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Use your camera to read a DDX badge" headingRef={headingRef} id={id} surface="utility" />
  ),
  home: ({ headingRef, id }) => (
    <PlaceholderScreen heading="My QR" headingRef={headingRef} id={id} surface="utility" />
  ),
  agenda: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Agenda" headingRef={headingRef} id={id} surface="event" />
  ),
  event: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Your DDX event" headingRef={headingRef} id={id} surface="event" />
  ),
  scan: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Scan a DDX badge" headingRef={headingRef} id={id} surface="event" />
  ),
  connected: ({ headingRef, id }) => (
    <PlaceholderScreen heading="You’re connected" headingRef={headingRef} id={id} surface="event" />
  ),
  sponsor: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Sponsor capture" headingRef={headingRef} id={id} surface="event" />
  ),
  list: ({ headingRef, id }) => (
    <PlaceholderScreen heading="People" headingRef={headingRef} id={id} surface="utility" />
  ),
  detail: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Connection" headingRef={headingRef} id={id} surface="utility" />
  ),
  settings: SettingsScreen,
} satisfies Record<ScreenId, ScreenComponent>

import type { ComponentType, Ref } from 'react'

import type { ScreenId } from '../../state.js'
import type { DdxActions } from '../actions'
import type { ControllerBridge } from '../controller-bridge'
import type { DdxViewSnapshot } from '../model'
import { PlaceholderScreen } from './placeholder-screen'

export type ScreenComponentProps = {
  actions: DdxActions
  bridge: ControllerBridge
  headingRef: Ref<HTMLHeadingElement>
  id: ScreenId
  view: DdxViewSnapshot
}

type ScreenComponent = ComponentType<ScreenComponentProps>

export const SCREEN_COMPONENTS = {
  signin: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Collect the room" headingRef={headingRef} id={id} surface="event" />
  ),
  sent: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Enter your code" headingRef={headingRef} id={id} surface="utility" />
  ),
  notfound: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Not on the guest list yet" headingRef={headingRef} id={id} surface="utility" />
  ),
  qrteaser: ({ headingRef, id }) => (
    <PlaceholderScreen heading="You met a DDX attendee" headingRef={headingRef} id={id} surface="event" />
  ),
  connecting: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Saving your connection" headingRef={headingRef} id={id} surface="event" />
  ),
  autherror: ({ headingRef, id }) => (
    <PlaceholderScreen heading="That code expired" headingRef={headingRef} id={id} surface="event" />
  ),
  networkerror: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Couldn’t save yet" headingRef={headingRef} id={id} surface="event" />
  ),
  qrerror: ({ headingRef, id }) => (
    <PlaceholderScreen heading="That isn’t a DDX badge" headingRef={headingRef} id={id} surface="event" />
  ),
  camdenied: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Camera access is off" headingRef={headingRef} id={id} surface="event" />
  ),
  onboard: ({ headingRef, id }) => (
    <PlaceholderScreen heading="This is your badge" headingRef={headingRef} id={id} surface="utility" />
  ),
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
  settings: ({ headingRef, id }) => (
    <PlaceholderScreen heading="Profile" headingRef={headingRef} id={id} surface="utility" />
  ),
} satisfies Record<ScreenId, ScreenComponent>

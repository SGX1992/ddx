import { QrBadge } from '../components/ddx/qr-badge'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens } from '../components/ddx/surfaces'
import { DDX_EVENT_PHOTO_URL } from '../legacy-visuals'
import type { ScreenComponentProps } from './screen-registry'

type HomeScreenProps = Pick<ScreenComponentProps, 'bridge' | 'headingRef' | 'id' | 'view'>

function HomeScreen({ bridge, headingRef, id, view }: HomeScreenProps) {
  const location = [view.event?.venue, view.event?.city].filter(Boolean).join(' · ')
  const eventDate = view.event?.startsAt
    ? new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: view.event.timezone || 'UTC' }).format(new Date(view.event.startsAt))
    : 'Event date'
  const attendeeName = [view.auth.profile?.firstName, view.auth.profile?.lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ') || view.auth.profile?.displayName.trim() || 'My QR'

  return (
    <EventLens aria-hidden="false" className="min-h-dvh overflow-hidden" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage data-testid="active-safe-area">
        <div className="w-full pb-24" data-testid="active-layout">
          <header
            className="relative flex h-[250px] flex-col justify-end bg-cover bg-center px-5 pb-[62px] text-white"
            data-testid="legacy-event-photo"
            style={{ backgroundImage: `linear-gradient(180deg, rgba(6,6,6,.02), rgba(6,6,6,.8)), url('${DDX_EVENT_PHOTO_URL}')` }}
          >
            <img
              alt="DDX"
              className="absolute left-5 top-5 h-[30px] w-[92px] object-contain brightness-0 invert"
              src="/assets/ddx-logo.webp"
            />
            <p className="text-xs font-bold uppercase tracking-[0.14em]">Your Event Lens</p>
            <h2 className="mt-1 text-[34px] font-extrabold leading-none tracking-[-0.04em]">{view.event?.name || 'Your DDX event'}</h2>
            <p className="mt-2 text-[13px] text-white/80">{eventDate}{location ? ` · ${location}` : ''}</p>
          </header>
          <div className="relative -mt-[26px] min-h-[calc(100dvh-210px)] rounded-t-[30px] bg-background px-5 pb-32 pt-6 text-foreground">
            <div className="mb-5 text-center">
              <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-foreground/60">Your badge</p>
              <h1 className="mt-1 text-[34px] font-extrabold tracking-[-0.05em]" ref={headingRef} tabIndex={-1}>{attendeeName}</h1>
            </div>
            <QrBadge attendeeType={view.registration?.attendeeType} render={bridge.renderMyQr} version={view.myQrVersion} />
            <p className="mx-auto mt-4 max-w-[330px] text-center text-[13.5px] leading-5 text-muted-foreground">
              <b className="block text-foreground">One person scans. Both of you connect.</b>
              <span className="block">The moment and session are saved.</span>
            </p>
          </div>
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { HomeScreen }
export type { HomeScreenProps }

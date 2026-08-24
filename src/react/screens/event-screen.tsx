import { ArrowRight, CalendarDays, Map, MapPin, MessageSquareText, UserPlus, Wifi } from 'lucide-react'

import { EventHeader } from '../components/ddx/event-header'
import { EventUtilityRow } from '../components/ddx/event-utility-row'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens } from '../components/ddx/surfaces'
import { WhatsAppIcon } from '../components/ddx/whatsapp-icon'
import type { ScreenComponentProps } from './screen-registry'

type EventScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

function httpsUrl(value: string | null) {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function EventScreen({ actions, headingRef, id, view }: EventScreenProps) {
  const hub = view.eventHub
  const agendaUrl = httpsUrl(hub.agendaUrl)
  const mapsUrl = httpsUrl(hub.mapsUrl)
  const venueMapUrl = httpsUrl(hub.venueMapUrl)
  const feedbackUrl = httpsUrl(hub.feedbackUrl)
  const whatsappUrl = httpsUrl(hub.whatsappUrl)
  const incomingRequests = view.directory.filter((person) => (
    person.requestStatus === 'pending' && person.requestDirection === 'incoming'
  )).length

  return (
    <EventLens aria-hidden="false" className="min-h-dvh" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage data-testid="active-safe-area">
        <div className="mx-auto w-full max-w-md px-5 pb-28 pt-20" data-testid="active-layout">
          <EventHeader event={view.event} headingRef={headingRef} />
          {incomingRequests ? (
            <button
              aria-label={`View ${incomingRequests} connection ${incomingRequests === 1 ? 'request' : 'requests'}`}
              className="mt-6 flex min-h-[72px] w-full items-center gap-3 rounded-[18px] bg-primary px-4 text-left text-primary-foreground shadow-[0_12px_36px_rgba(255,235,0,0.16)]"
              onClick={() => void actions.route('list')}
              type="button"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-night text-primary"><UserPlus aria-hidden="true" className="size-5" /></span>
              <span className="min-w-0 flex-1"><b className="block text-[15px] font-extrabold">{incomingRequests} connection {incomingRequests === 1 ? 'request' : 'requests'}</b><span className="block text-xs font-semibold opacity-70">Review and respond in People</span></span>
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </button>
          ) : null}
          <section
            className={`${incomingRequests ? 'mt-5' : 'mt-8'} compact-event-utility-list overflow-hidden rounded-[18px] border border-white/10 bg-[#111] text-white`}
            data-testid="legacy-event-utilities"
          >
            <EventUtilityRow href={agendaUrl} icon={CalendarDays} label="Agenda" />
            <EventUtilityRow href={mapsUrl} icon={MapPin} label="Find venue" />
            <EventUtilityRow href={venueMapUrl} icon={Map} label="Floor plan" />
            <EventUtilityRow href={whatsappUrl} icon={WhatsAppIcon} label="WhatsApp group" />
            <EventUtilityRow href={feedbackUrl} icon={MessageSquareText} label="Event feedback" />
            <EventUtilityRow
              detail={hub.wifiName
                ? `${hub.wifiName}${hub.wifiPasswordRequired ? '' : ' · No password required'}`
                : 'Ask the event team'}
              disabled={!hub.wifiAvailable}
              icon={Wifi}
              label="Venue Wi-Fi"
              onClick={() => void actions.copyWifi()}
            />
          </section>
          <section aria-labelledby="event-partners-title" className="mt-8 pb-4">
            <h2 className="text-lg font-extrabold" id="event-partners-title">Partners</h2>
            <div
              className="mt-3 overflow-hidden rounded-[18px] border border-white/10 bg-[#111] px-4 py-5"
              data-testid="event-partners"
            >
              <img
                alt="DDX San Diego partner logos"
                className="block h-auto w-full object-contain"
                src="/assets/ddx-san-diego-partners.webp"
              />
            </div>
          </section>
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { EventScreen }
export type { EventScreenProps }

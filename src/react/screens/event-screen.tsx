import { CalendarDays, Map, MapPin, MessageCircle, Wifi } from 'lucide-react'

import { EventHeader } from '../components/ddx/event-header'
import { EventUtilityRow } from '../components/ddx/event-utility-row'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens, UtilitySheet } from '../components/ddx/surfaces'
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
  const whatsappUrl = httpsUrl(hub.whatsappUrl)

  return (
    <EventLens aria-hidden="false" className="min-h-dvh" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage data-testid="active-safe-area">
        <div className="mx-auto w-full max-w-md px-5 pb-28 pt-20" data-testid="active-layout">
          <EventHeader event={view.event} headingRef={headingRef} />
          <UtilitySheet className="-mx-5 mt-9 px-5 pb-8 pt-7">
            <div className="mb-4 flex items-end justify-between gap-4">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-foreground/65">Event essentials</p>
                <h2 className="mt-1 text-2xl font-extrabold tracking-[-0.035em]">Everything in reach</h2>
              </div>
              {view.event?.agendaCount ? <span className="text-xs font-bold text-foreground/60">{view.event.agendaCount} sessions</span> : null}
            </div>
            <div className="overflow-hidden rounded-[var(--radius-lg)] border border-foreground/10 bg-card px-3">
              <EventUtilityRow href={agendaUrl} icon={CalendarDays} label="Agenda" />
              <EventUtilityRow href={mapsUrl} icon={MapPin} label="Find venue" />
              <EventUtilityRow href={venueMapUrl} icon={Map} label="Venue map" />
              <EventUtilityRow href={whatsappUrl} icon={MessageCircle} label="WhatsApp group" />
              <EventUtilityRow
                detail={hub.wifiName || 'Ask the event team'}
                disabled={!hub.wifiAvailable}
                icon={Wifi}
                label="Copy venue Wi-Fi"
                onClick={() => void actions.copyWifi()}
              />
            </div>
          </UtilitySheet>
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { EventScreen }
export type { EventScreenProps }

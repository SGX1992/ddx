import { CalendarDays, Map, MapPin, MessageCircle, Wifi } from 'lucide-react'

import { EventHeader } from '../components/ddx/event-header'
import { EventUtilityRow } from '../components/ddx/event-utility-row'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens } from '../components/ddx/surfaces'
import { DDX_PARTNERS } from '../legacy-visuals'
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
          <section
            className="compact-event-utility-list mt-8 overflow-hidden rounded-[18px] border border-white/10 bg-[#111] text-white"
            data-testid="legacy-event-utilities"
          >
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
          </section>
          <section aria-labelledby="event-partners-title" className="mt-8 pb-4">
            <div className="flex items-end justify-between gap-4">
              <h2 className="text-lg font-extrabold" id="event-partners-title">Partners</h2>
              <span className="text-xs font-bold text-white/45">5 partners</span>
            </div>
            <div
              className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-[18px] border border-white/10 bg-white/10"
              data-testid="event-partners"
            >
              {DDX_PARTNERS.map((partner) => (
                <div
                  className={partner.presenting
                    ? 'col-span-2 flex min-h-[112px] flex-col justify-between bg-[#111] p-4'
                    : 'flex min-h-[112px] min-w-0 flex-col justify-between bg-[#111] p-3.5'}
                  data-testid={`partner-${partner.name}`}
                  key={partner.name}
                >
                  <div className={partner.presenting ? 'flex min-h-14 items-center' : 'flex min-h-12 items-center'}>
                    <svg
                      aria-label={`${partner.name} logo`}
                      className={partner.presenting ? 'h-12 w-full max-w-[220px]' : 'h-10 w-full'}
                      preserveAspectRatio="xMidYMid meet"
                      role="img"
                      viewBox={partner.viewBox}
                    >
                      <image
                        data-testid={`partner-art-${partner.name}`}
                        height="105"
                        href="/assets/ddx-san-diego-partners.webp"
                        width="1000"
                      />
                    </svg>
                  </div>
                  <div className="mt-3 border-t border-white/10 pt-2.5">
                    {partner.presenting ? <span className="mb-1 block text-[9px] font-extrabold uppercase tracking-[0.16em] text-primary">Presenting partner</span> : null}
                    <b className="block truncate text-[12px] font-bold text-white/65">{partner.name}</b>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { EventScreen }
export type { EventScreenProps }

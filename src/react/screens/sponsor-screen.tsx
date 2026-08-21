import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useState } from 'react'

import { DdxButton } from '../components/ddx/ddx-button'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens, UtilitySheet } from '../components/ddx/surfaces'
import { Textarea } from '../components/ui/textarea'
import type { PersonView } from '../model'
import type { ScreenComponentProps } from './screen-registry'

type SponsorScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

function SponsorScreen({ actions, headingRef, id, view }: SponsorScreenProps) {
  const sponsor = view.sponsor

  return (
    <EventLens aria-hidden="false" className="min-h-dvh" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage data-testid="active-safe-area">
        <div className="mx-auto w-full max-w-md px-5 pb-28 pt-20" data-testid="active-layout">
          <header className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-primary">Rapid loop</p>
              <h1 className="mt-2 break-words text-4xl font-extrabold leading-[0.95] tracking-[-0.05em]" ref={headingRef} tabIndex={-1}>{sponsor?.name || 'Sponsor capture'}</h1>
            </div>
            <DdxButton aria-label="Exit sponsor capture" onClick={() => void actions.exitSponsor()} type="button" variant="icon"><X aria-hidden="true" /></DdxButton>
          </header>

          {!view.sponsorEnabled || !sponsor ? (
            <UtilitySheet className="mt-8 rounded-[var(--radius-lg)] p-5">
              <p className="text-sm font-extrabold">Sponsor access is not enabled for this account.</p>
              <DdxButton className="mt-4 w-full" onClick={() => void actions.exitSponsor()} type="button">Return to My QR</DdxButton>
            </UtilitySheet>
          ) : (
            <>
              <div className="mt-7 flex items-end justify-between gap-4 border-y border-white/15 py-4">
                <div>
                  <span className="block text-xs font-bold text-white/60">Collected</span>
                  <strong className="mt-1 block text-4xl text-primary">{sponsor.count}</strong>
                </div>
                <p className="max-w-[180px] text-right text-xs leading-5 text-white/65">{sponsor.description || 'Confirm consent before every scan.'}</p>
              </div>

              <label className="mt-6 flex min-h-14 cursor-pointer items-start gap-3 rounded-2xl border border-white/15 p-4 text-sm leading-5">
                <input
                  checked={view.sponsorConsent}
                  className="mt-0.5 size-5 accent-[var(--ddx-yellow)]"
                  onChange={(event) => actions.setSponsorConsent(event.target.checked)}
                  type="checkbox"
                />
                <span>The attendee has consented to sponsor follow-up.</span>
              </label>

              <button
                aria-expanded={view.sponsorNotesVisible}
                className="mt-3 flex min-h-11 w-full items-center justify-between border-b border-white/20 text-left text-sm font-extrabold"
                onClick={() => actions.setSponsorNotesVisible(!view.sponsorNotesVisible)}
                type="button"
              >
                {view.sponsorNotesVisible ? 'Hide private note' : 'Add a private note'}
                {view.sponsorNotesVisible ? <ChevronUp aria-hidden="true" className="size-4" /> : <ChevronDown aria-hidden="true" className="size-4" />}
              </button>

              {view.sponsorNotesVisible ? (
                <div className="mt-3 rounded-2xl bg-white/10 p-3">
                  <SponsorNote actions={actions} key={view.person?.connectionId || 'empty'} person={view.person} />
                </div>
              ) : null}

              <DdxButton className="mt-7 w-full" disabled={!view.sponsorConsent || view.loading} onClick={() => void actions.startSponsorScan()} type="button">Scan next badge</DdxButton>
            </>
          )}
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

function SponsorNote({
  actions,
  person,
}: {
  actions: SponsorScreenProps['actions']
  person: PersonView | null
}) {
  const [note, setNote] = useState(person?.note || '')
  return (
    <Textarea
      aria-label="Optional private sponsor note"
      className="min-h-24 border-white/15 bg-night text-white placeholder:text-white/45"
      disabled={!person}
      onChange={(event) => {
        setNote(event.target.value)
        if (person) actions.updateNote(person.connectionId, event.target.value)
      }}
      placeholder={person ? 'Optional private note' : 'Scan an attendee before adding a note'}
      value={note}
    />
  )
}

export { SponsorScreen }
export type { SponsorScreenProps }

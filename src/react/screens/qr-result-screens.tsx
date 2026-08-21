import { CircleAlert, CopyCheck, ScanLine } from 'lucide-react'

import { DdxButton } from '../components/ddx/ddx-button'
import { SafeAreaPage } from '../components/ddx/safe-area-page'
import { EventLens } from '../components/ddx/surfaces'
import type { ScreenComponentProps } from './screen-registry'

type QrResultScreenProps = Pick<ScreenComponentProps, 'actions' | 'headingRef' | 'id' | 'view'>

const COPY = {
  invalid: {
    title: 'That isn’t a DDX badge',
    message: 'This code does not belong to an attendee. Point the scanner at the QR on a DDX badge.',
    primary: 'Scan again',
    primaryRoute: 'scan' as const,
    secondary: 'My QR',
    secondaryRoute: 'home' as const,
  },
  self: {
    title: 'This is your own badge',
    message: 'Ask the other attendee to show their badge. Only one of you needs to scan.',
    primary: 'Scan again',
    primaryRoute: 'scan' as const,
    secondary: 'My QR',
    secondaryRoute: 'home' as const,
  },
  duplicate: {
    title: 'This person is already saved',
    message: 'No duplicate was created. Their details are already waiting in People.',
    primary: 'Open existing connection',
    primaryRoute: 'detail' as const,
    secondary: 'Scan again',
    secondaryRoute: 'scan' as const,
  },
}

function resultKind(code: string | undefined): keyof typeof COPY {
  const value = (code || '').toLowerCase()
  if (value.includes('duplicate')) return 'duplicate'
  if (value.includes('self')) return 'self'
  return 'invalid'
}

function QrErrorScreen({ actions, headingRef, id, view }: QrResultScreenProps) {
  const kind = resultKind(view.error?.code)
  const fallback = COPY[kind]
  const title = view.error?.title || fallback.title
  const message = view.error?.message || fallback.message
  const Icon = kind === 'duplicate' ? CopyCheck : kind === 'self' ? ScanLine : CircleAlert

  return (
    <EventLens aria-hidden="false" className="min-h-dvh" data-testid={`screen-${id}`} id={id}>
      <SafeAreaPage data-testid="active-safe-area">
        <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-16 pt-5" data-testid="active-layout">
          <div className="my-auto grid gap-5 py-10">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground"><Icon aria-hidden="true" className="size-6" /></span>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-primary">Scanner recovery</p>
            <h1 className="text-4xl font-extrabold leading-[0.95] tracking-[-0.05em]" ref={headingRef} tabIndex={-1}>{title}</h1>
            <p className="text-sm leading-6 text-white/70">{message}</p>
            <DdxButton className="w-full" onClick={() => void actions.route(fallback.primaryRoute)} type="button">{fallback.primary}</DdxButton>
            <DdxButton className="w-full" onClick={() => void actions.route(fallback.secondaryRoute)} type="button" variant="secondary">{fallback.secondary}</DdxButton>
          </div>
        </div>
      </SafeAreaPage>
    </EventLens>
  )
}

export { QrErrorScreen }
export type { QrResultScreenProps }

import { CalendarDays, QrCode, ScanLine, UserRound, Users } from 'lucide-react'

import type { ScreenId } from '../../../state.js'
import type { DdxActions } from '../../actions'
import { cn } from '../../lib/utils'

const items = [
  { screen: 'event', label: 'Event', icon: CalendarDays },
  { screen: 'home', label: 'My QR', icon: QrCode },
  { screen: 'list', label: 'People', icon: Users },
  { screen: 'settings', label: 'Profile', icon: UserRound },
] as const

type BottomNavigationProps = {
  actions: Pick<DdxActions, 'route' | 'startCamera'>
  screen: ScreenId
}

function activePlace(screen: ScreenId): (typeof items)[number]['screen'] | null {
  if (screen === 'agenda') return 'event'
  if (screen === 'detail') return 'list'
  if (screen === 'event' || screen === 'home' || screen === 'list' || screen === 'settings') {
    return screen
  }
  return null
}

function BottomNavigation({ actions, screen }: BottomNavigationProps) {
  const active = activePlace(screen)

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-3 bottom-[max(10px,calc(var(--safe-area-bottom)+4px))] z-40 grid min-h-[68px] grid-cols-5 items-center rounded-[var(--radius-lg)] border border-white/10 bg-night px-1.5 py-1.5 text-white shadow-2xl"
    >
      {items.map(({ icon: Icon, label, screen: destination }, index) => {
        const current = active === destination
        return (
          <button
            aria-current={current ? 'page' : undefined}
            className={cn(
              'flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-sm)] px-1 text-[11px] font-semibold text-white/60 transition-[color,transform] active:scale-[0.97]',
              current && 'text-white',
              index === 2 && 'col-start-4',
            )}
            key={destination}
            onClick={() => void actions.route(destination)}
            type="button"
          >
            <span
              aria-hidden="true"
              className={cn(
                'flex h-7 w-8 items-center justify-center rounded-[10px] [&_svg]:size-5',
                current && 'bg-primary text-primary-foreground',
              )}
            >
              <Icon />
            </span>
            {label}
          </button>
        )
      })}
      <button
        aria-label="Scan"
        className="absolute left-1/2 top-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform active:scale-[0.96] [&_svg]:size-6"
        onClick={() => void actions.startCamera()}
        type="button"
      >
        <ScanLine aria-hidden="true" />
      </button>
    </nav>
  )
}

export { BottomNavigation }
export type { BottomNavigationProps }

import { useRef } from 'react'

import type { DdxActions, ReviewScenario } from '../../actions'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../ui/dialog'
import { DdxButton } from './ddx-button'

const scenarios: readonly Readonly<{ label: string; scenario: ReviewScenario }>[] = [
  { label: 'Cold scan', scenario: 'cold-scan' },
  { label: 'Guest not found', scenario: 'guest-not-found' },
  { label: 'Expired code', scenario: 'expired-code' },
  { label: 'Camera denied', scenario: 'camera-denied' },
  { label: 'Invalid QR', scenario: 'invalid-qr' },
  { label: 'Self scan', scenario: 'self-scan' },
  { label: 'Duplicate scan', scenario: 'duplicate-scan' },
  { label: 'Offline save', scenario: 'offline-save' },
  { label: 'Sponsor', scenario: 'sponsor' },
  { label: 'People empty', scenario: 'people-empty' },
]

type ReviewDialogProps = {
  actions: Pick<DdxActions, 'closeReviewMenu' | 'openReviewMenu' | 'setReviewScenario'>
  onScenarioCloseAutoFocus: () => void
  onScenarioSelect: () => void
  open: boolean
}

function ReviewDialog({
  actions,
  onScenarioCloseAutoFocus,
  onScenarioSelect,
  open,
}: ReviewDialogProps) {
  const scenarioRoutePending = useRef(false)

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        if (!nextOpen) actions.closeReviewMenu()
      }}
      open={open}
    >
      <DialogTrigger asChild>
        <DdxButton
          className="fixed right-4 top-[max(16px,var(--safe-area-top))] z-40"
          onClick={(event) => actions.openReviewMenu(event.currentTarget)}
          variant="secondary"
        >
          Review states
        </DdxButton>
      </DialogTrigger>
      <DialogContent
        className="max-h-[min(80dvh,620px)] overflow-y-auto bg-background text-foreground"
        onCloseAutoFocus={(event) => {
          if (!scenarioRoutePending.current) return
          scenarioRoutePending.current = false
          event.preventDefault()
          onScenarioCloseAutoFocus()
        }}
      >
        <DialogHeader>
          <DialogTitle>Review states</DialogTitle>
          <DialogDescription className="text-foreground">
            Jump to a hardened flow without changing production data.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 sm:grid-cols-2">
          {scenarios.map(({ label, scenario }) => (
            <DdxButton
              key={scenario}
              onClick={() => {
                scenarioRoutePending.current = true
                onScenarioSelect()
                void actions.setReviewScenario(scenario)
              }}
              variant="secondary"
            >
              {label}
            </DdxButton>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export { ReviewDialog }
export type { ReviewDialogProps }

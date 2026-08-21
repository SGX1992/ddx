import type { SafeUiError } from '../../model'
import { DdxButton } from './ddx-button'
import { StatusPanel } from './status-panel'

type GlobalErrorProps = {
  error: SafeUiError | null
  onRetry?: () => void
}

function GlobalError({ error, onRetry }: GlobalErrorProps) {
  if (!error) return null

  return (
    <div className="ddx-mobile-fixed ddx-mobile-overlay fixed bottom-[max(92px,calc(var(--safe-area-bottom)+74px))] z-50">
      <StatusPanel title={error.title} variant="error">
        <p>{error.message}</p>
        {error.retryable && onRetry ? (
          <DdxButton className="mt-3" onClick={onRetry} variant="secondary">
            Try again
          </DdxButton>
        ) : null}
      </StatusPanel>
    </div>
  )
}

export { GlobalError }
export type { GlobalErrorProps }

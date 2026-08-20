import { useLayoutEffect, useReducer, useRef } from 'react'

import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

import { DdxButton } from './ddx-button'

type OtpInputProps = {
  clearVersion: number
  disabled?: boolean
  onSubmit(code: string): Promise<unknown> | unknown
  resetVersion?: number
  submitting?: boolean
}

function OtpInput({
  clearVersion,
  disabled = false,
  onSubmit,
  resetVersion = 0,
  submitting = false,
}: OtpInputProps) {
  const resetKey = `${clearVersion}:${resetVersion}`
  const draft = useRef({ code: '', resetKey })
  const autoSubmitted = useRef(false)
  const [, redraw] = useReducer((version: number) => version + 1, 0)
  const interactionDisabled = disabled || submitting
  const resetPending = draft.current.resetKey !== resetKey

  if (resetPending) {
    draft.current.code = ''
    draft.current.resetKey = resetKey
    autoSubmitted.current = false
  }
  const activeCode = draft.current.code

  useLayoutEffect(() => () => {
    draft.current.code = ''
    draft.current.resetKey = ''
    autoSubmitted.current = false
  }, [])

  const submit = (code: string, force = false) => {
    if (!/^\d{6}$/.test(code) || interactionDisabled) return
    if (!force && autoSubmitted.current) return
    autoSubmitted.current = true
    try {
      void Promise.resolve(onSubmit(code)).catch(() => undefined)
    } catch {}
  }

  const updateCode = (code: string) => {
    draft.current.code = code
    if (code.length < 6) autoSubmitted.current = false
    redraw()
    if (code.length === 6) submit(code)
  }

  return (
    <div className="grid gap-3">
      <label className="text-sm font-extrabold text-foreground" htmlFor="verification-code">
        Verification code
      </label>
      <div
        className={cn(
          'relative grid min-h-14 grid-cols-6 gap-1.5 rounded-[var(--radius-md)] focus-within:outline focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-foreground focus-within:ring-[6px] focus-within:ring-primary',
          disabled && 'opacity-60',
        )}
      >
        <Input
          aria-describedby="verification-code-help"
          autoComplete="one-time-code"
          className="absolute inset-0 z-10 size-full min-h-14 cursor-text border-0 bg-transparent opacity-[0.01] caret-transparent shadow-none focus-visible:outline-none focus-visible:ring-0"
          disabled={interactionDisabled}
          id="verification-code"
          inputMode="numeric"
          maxLength={6}
          onChange={(event) => {
            const nextCode = event.target.value.replace(/\D/g, '').slice(0, 6)
            updateCode(nextCode)
          }}
          onPaste={(event) => {
            const pastedCode = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
            if (!pastedCode) return
            event.preventDefault()
            updateCode(pastedCode)
          }}
          pattern="[0-9]*"
          type="text"
          value={activeCode}
        />
        {Array.from({ length: 6 }, (_, index) => {
          const filled = index < activeCode.length
          const current = index === Math.min(activeCode.length, 5)
          return (
            <span
              aria-hidden="true"
              className={cn(
                'flex min-h-14 items-center justify-center rounded-[var(--radius-sm)] border border-foreground/15 bg-card text-xl font-extrabold',
                current && !disabled && 'border-foreground/40',
              )}
              data-filled={filled ? 'true' : 'false'}
              data-testid="otp-cell"
              key={index}
            >
              {filled ? '•' : ''}
            </span>
          )
        })}
      </div>
      <p className="text-xs leading-relaxed text-foreground" id="verification-code-help">
        Enter the newest six-digit code from your email.
      </p>
      <DdxButton
        className="w-full"
        disabled={disabled || submitting || activeCode.length !== 6}
        onClick={() => submit(activeCode, true)}
        type="button"
      >
        {submitting ? 'Checking…' : 'Verify code'}
      </DdxButton>
    </div>
  )
}

export { OtpInput }
export type { OtpInputProps }

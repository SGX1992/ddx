import * as React from 'react'

import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type DdxFieldProps = Omit<React.ComponentProps<typeof Input>, 'name'> & {
  label: React.ReactNode
  name: string
  description?: React.ReactNode
  error?: React.ReactNode
}

function DdxField({
  className,
  description,
  error,
  id,
  label,
  name,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  ...props
}: DdxFieldProps) {
  const fieldId = id ?? name
  const messageId = description || error ? `${fieldId}-message` : undefined
  const describedBy = [ariaDescribedBy, messageId].filter(Boolean).join(' ') || undefined

  return (
    <div className="grid gap-2">
      <label className="text-sm font-bold text-foreground" htmlFor={fieldId}>
        {label}
      </label>
      <Input
        aria-describedby={describedBy}
        aria-invalid={error ? true : ariaInvalid}
        className={cn(
          className,
          'min-h-11 rounded-[var(--radius-md)] border-foreground/15 bg-card px-4 text-base font-semibold text-foreground placeholder:text-muted-foreground focus-visible:border-foreground focus-visible:ring-0',
          error && 'border-destructive',
        )}
        id={fieldId}
        name={name}
        {...props}
      />
      {messageId && (
        <p
          id={messageId}
          role={error ? 'alert' : undefined}
          className={cn(
            'text-xs leading-relaxed',
            error ? 'font-semibold text-foreground' : 'text-muted-foreground',
          )}
        >
          {error ?? description}
        </p>
      )}
    </div>
  )
}

export { DdxField }
export type { DdxFieldProps }

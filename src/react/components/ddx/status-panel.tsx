import * as React from 'react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { cn } from '@/lib/utils'

type StatusPanelProps = Omit<React.ComponentProps<typeof Alert>, 'role' | 'title' | 'variant'> & {
  variant?: 'status' | 'error'
  title?: React.ReactNode
  children: React.ReactNode
}

function StatusPanel({
  children,
  className,
  title,
  variant = 'status',
  ...props
}: StatusPanelProps) {
  const semanticClassName =
    variant === 'error' ? 'bg-card text-destructive' : 'bg-card text-card-foreground'

  return (
    <Alert
      {...props}
      data-status={variant}
      role={variant === 'error' ? 'alert' : 'status'}
      variant={variant === 'error' ? 'destructive' : 'default'}
      className={cn(
        className,
        'rounded-[var(--radius-md)] border-foreground/15',
        semanticClassName,
      )}
    >
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

export { StatusPanel }
export type { StatusPanelProps }

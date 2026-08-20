import * as React from 'react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { cn } from '@/lib/utils'

type StatusPanelProps = Omit<React.ComponentProps<typeof Alert>, 'title' | 'variant'> & {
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
  return (
    <Alert
      data-status={variant}
      variant={variant === 'error' ? 'destructive' : 'default'}
      className={cn(className, 'rounded-[var(--radius-md)] border-foreground/15')}
      {...props}
    >
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

export { StatusPanel }
export type { StatusPanelProps }

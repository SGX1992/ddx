import * as React from 'react'

import { cn } from '@/lib/utils'

function EventLens({ className, ...props }: React.ComponentProps<'section'>) {
  return <section className={cn(className, 'bg-night text-white')} {...props} />
}

function UtilitySheet({ className, ...props }: React.ComponentProps<'section'>) {
  return (
    <section
      className={cn(
        className,
        'rounded-t-[var(--radius-lg)] bg-background text-foreground',
      )}
      {...props}
    />
  )
}

export { EventLens, UtilitySheet }

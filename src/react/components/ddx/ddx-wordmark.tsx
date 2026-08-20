import * as React from 'react'

import { cn } from '@/lib/utils'

type DdxWordmarkProps = React.ComponentProps<'div'> & {
  label?: string
}

function DdxWordmark({ className, label = 'DDX', ...props }: DdxWordmarkProps) {
  return (
    <div
      aria-label={label}
      role="img"
      className={cn('inline-flex items-center gap-2 text-current', className)}
      {...props}
    >
      <svg aria-hidden="true" className="h-4 w-[43px] shrink-0" viewBox="0 0 43 16">
        <path d="M0 0h5l8 8-8 8H0l8-8z" fill="currentColor" />
        <path d="M15 0h5l8 8-8 8h-5l8-8z" fill="currentColor" />
        <path d="M30 0h5l8 8-8 8h-5l8-8z" fill="var(--ddx-yellow)" />
      </svg>
      <span aria-hidden="true" className="text-[17px] font-extrabold tracking-[0.14em]">
        DDX
      </span>
    </div>
  )
}

export { DdxWordmark }
export type { DdxWordmarkProps }

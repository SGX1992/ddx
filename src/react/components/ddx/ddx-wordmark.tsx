import * as React from 'react'

import { cn } from '@/lib/utils'

type DdxWordmarkProps = React.ComponentProps<'img'> & {
  label?: string
}

function DdxWordmark({ className, label = 'DDX', ...props }: DdxWordmarkProps) {
  return (
    <img
      alt={label}
      className={cn('h-7 w-auto object-contain', className)}
      src="/assets/ddx-logo-black.png"
      {...props}
    />
  )
}

export { DdxWordmark }
export type { DdxWordmarkProps }

import * as React from 'react'

import { cn } from '@/lib/utils'

type IconFrameProps = Omit<React.ComponentProps<'span'>, 'children'> & {
  children: React.ReactElement
}

function IconFrame({ children, className, ...props }: IconFrameProps) {
  return (
    <span
      className={cn(
        className,
        'inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-card text-foreground [&_svg]:size-5',
      )}
      {...props}
    >
      {React.Children.only(children)}
    </span>
  )
}

export { IconFrame }
export type { IconFrameProps }

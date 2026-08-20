import * as React from 'react'
import { cva } from 'class-variance-authority'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const ddxButtonVariants = cva(
  'min-h-11 rounded-[var(--radius-sm)] px-5 text-sm font-extrabold tracking-[-0.01em] transition-[transform,opacity,background-color,color,border-color] active:scale-[0.97]',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
        secondary:
          'border border-foreground/15 bg-card text-foreground hover:bg-card/75',
        ghost: 'bg-transparent text-current hover:bg-current/10',
        danger:
          'border border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90',
        icon:
          'size-11 rounded-full border border-current/20 bg-transparent p-0 text-current hover:bg-current/10 [&_svg]:size-5',
      },
    },
    defaultVariants: {
      variant: 'primary',
    },
  },
)

type DdxButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'icon'

type DdxButtonProps = Omit<React.ComponentProps<typeof Button>, 'size' | 'variant'> & {
  variant?: DdxButtonVariant
}

function DdxButton({ className, variant = 'primary', ...props }: DdxButtonProps) {
  return (
    <Button
      data-ddx-variant={variant}
      variant="ghost"
      size="default"
      className={cn(className, ddxButtonVariants({ variant }))}
      {...props}
    />
  )
}

export { DdxButton }
export type { DdxButtonProps }

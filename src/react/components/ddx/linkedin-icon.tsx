import * as React from 'react'

import { cn } from '@/lib/utils'

type LinkedInIconProps = Omit<React.SVGProps<SVGSVGElement>, 'fill' | 'viewBox'> & {
  title?: string
}

function LinkedInIcon({
  'aria-label': ariaLabel,
  className,
  title,
  ...props
}: LinkedInIconProps) {
  const accessibleName = title ?? ariaLabel

  return (
    <svg
      {...props}
      aria-hidden={accessibleName ? undefined : true}
      aria-label={ariaLabel}
      className={cn('size-5 shrink-0', className)}
      fill="currentColor"
      focusable="false"
      role={accessibleName ? 'img' : undefined}
      viewBox="0 0 24 24"
    >
      {title && <title>{title}</title>}
      <path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.47-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45z" />
    </svg>
  )
}

export { LinkedInIcon }
export type { LinkedInIconProps }

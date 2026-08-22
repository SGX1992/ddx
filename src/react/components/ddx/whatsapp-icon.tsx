import * as React from 'react'

import { cn } from '@/lib/utils'

type WhatsAppIconProps = Omit<React.SVGProps<SVGSVGElement>, 'fill' | 'viewBox'> & {
  title?: string
}

function WhatsAppIcon({
  'aria-label': ariaLabel,
  className,
  title,
  ...props
}: WhatsAppIconProps) {
  const accessibleName = title ?? ariaLabel

  return (
    <svg
      {...props}
      aria-hidden={accessibleName ? undefined : true}
      aria-label={ariaLabel}
      className={cn('size-5 shrink-0', className)}
      data-brand-icon="whatsapp"
      fill="currentColor"
      focusable="false"
      role={accessibleName ? 'img' : undefined}
      viewBox="0 0 24 24"
    >
      {title && <title>{title}</title>}
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.149-.67.149-.198.297-.767.966-.94 1.164-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.009-.371-.011-.57-.011-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479s1.065 2.875 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.693.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.981.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.002-5.45 4.436-9.884 9.892-9.884a9.81 9.81 0 0 1 7.021 2.91 9.79 9.79 0 0 1 2.9 7.016c-.002 5.45-4.436 9.87-9.929 9.87m8.413-18.297A11.82 11.82 0 0 0 12.055 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.14 1.588 5.945L.057 24l6.305-1.654a11.9 11.9 0 0 0 5.689 1.448h.005c6.557 0 11.892-5.335 11.895-11.893a11.82 11.82 0 0 0-3.487-8.413Z" />
    </svg>
  )
}

export { WhatsAppIcon }
export type { WhatsAppIconProps }

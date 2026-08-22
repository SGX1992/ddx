import type * as React from 'react'
import { ArrowUpRight } from 'lucide-react'

import { cn } from '../../lib/utils'

type EventUtilityRowProps = {
  detail?: string | null
  disabled?: boolean
  href?: string | null
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>
  label: string
  onClick?: () => void
}

const rowClass = 'flex min-h-[60px] w-full min-w-0 items-center gap-3 border-b border-white/8 px-3.5 py-2.5 text-left text-white last:border-b-0'

function EventUtilityRow({ detail, disabled = false, href, icon: Icon, label, onClick }: EventUtilityRowProps) {
  const content = (
    <>
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-primary/10 text-primary [&_svg]:size-[18px]">
        <Icon aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold tracking-[-0.01em]">{label}</span>
        {detail ? <span className="mt-0.5 block truncate text-xs text-white/45">{detail}</span> : null}
      </span>
      {!disabled ? <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-white/40" /> : null}
    </>
  )

  if (href && !disabled) {
    return (
      <a className={rowClass} href={href} rel="noopener noreferrer" target="_blank">
        {content}
      </a>
    )
  }

  if (onClick) {
    return (
      <button className={cn(rowClass, disabled && 'cursor-not-allowed opacity-45')} disabled={disabled} onClick={onClick} type="button">
        {content}
      </button>
    )
  }

  return (
    <div aria-disabled="true" className={cn(rowClass, 'opacity-45')}>
      {content}
    </div>
  )
}

export { EventUtilityRow }
export type { EventUtilityRowProps }

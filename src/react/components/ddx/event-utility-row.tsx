import type { LucideIcon } from 'lucide-react'
import { ArrowUpRight } from 'lucide-react'

import { cn } from '../../lib/utils'
import { IconFrame } from './icon-frame'

type EventUtilityRowProps = {
  detail?: string | null
  disabled?: boolean
  href?: string | null
  icon: LucideIcon
  label: string
  onClick?: () => void
}

const rowClass = 'flex min-h-14 w-full min-w-0 items-center gap-3 border-b border-foreground/10 px-1 py-2 text-left last:border-b-0'

function EventUtilityRow({ detail, disabled = false, href, icon: Icon, label, onClick }: EventUtilityRowProps) {
  const content = (
    <>
      <IconFrame className="size-10 rounded-xl bg-muted">
        <Icon aria-hidden="true" />
      </IconFrame>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-extrabold">{label}</span>
        {detail ? <span className="mt-0.5 block truncate text-xs text-foreground/65">{detail}</span> : null}
      </span>
      {!disabled ? <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" /> : null}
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

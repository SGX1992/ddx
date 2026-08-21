import type { LucideIcon } from 'lucide-react'
import { ArrowUpRight } from 'lucide-react'

import { cn } from '../../lib/utils'

type EventUtilityRowProps = {
  detail?: string | null
  disabled?: boolean
  href?: string | null
  icon: LucideIcon
  label: string
  onClick?: () => void
}

const rowClass = 'flex min-h-[76px] w-full min-w-0 items-center gap-3 rounded-[var(--radius-md)] border border-white/10 bg-[#111] px-4 py-3 text-left text-white'

function EventUtilityRow({ detail, disabled = false, href, icon: Icon, label, onClick }: EventUtilityRowProps) {
  const content = (
    <>
      <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary [&_svg]:size-5">
        <Icon aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-extrabold">{label}</span>
        {detail ? <span className="mt-0.5 block truncate text-xs text-white/45">{detail}</span> : null}
      </span>
      {!disabled ? <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-white/60" /> : null}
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

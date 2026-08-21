import * as React from 'react'

import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

import { IconFrame } from './icon-frame'

type ProfileFieldProps = {
  autoComplete?: string
  className?: string
  description?: React.ReactNode
  disabled?: boolean
  icon: React.ReactElement
  iconClassName?: string
  label: React.ReactNode
  multiline?: boolean
  name: string
  onChange: React.ChangeEventHandler<HTMLInputElement | HTMLTextAreaElement>
  placeholder?: string
  readOnly?: boolean
  required?: boolean
  type?: React.HTMLInputTypeAttribute
  value: string
}

function ProfileField({
  autoComplete,
  className,
  description,
  disabled,
  icon,
  iconClassName,
  label,
  multiline = false,
  name,
  onChange,
  placeholder,
  readOnly,
  required,
  type = 'text',
  value,
}: ProfileFieldProps) {
  const descriptionId = description ? `${name}-description` : undefined
  const controlClassName = cn(
    'ddx-profile-control min-h-11 border-0 bg-transparent px-0 py-2 text-base font-semibold text-foreground shadow-none placeholder:text-muted-foreground focus-visible:ring-0 disabled:opacity-60',
    multiline && 'min-h-20 resize-y leading-relaxed',
    className,
  )

  return (
    <div className="grid grid-cols-[44px_minmax(0,1fr)] items-start gap-3 border-b border-foreground/10 px-3 py-2.5 last:border-b-0 focus-within:bg-primary/[0.06]">
      <IconFrame className="bg-foreground/[0.06]">
        {iconClassName ? (
          <span className={cn('flex size-11 items-center justify-center', iconClassName)}>
            {icon}
          </span>
        ) : icon}
      </IconFrame>
      <div className="min-w-0">
        <label className="block text-xs font-bold text-foreground" htmlFor={name}>
          {label}
        </label>
        {multiline ? (
          <Textarea
            aria-describedby={descriptionId}
            autoComplete={autoComplete}
            className={controlClassName}
            disabled={disabled}
            id={name}
            name={name}
            onChange={onChange}
            placeholder={placeholder}
            readOnly={readOnly}
            required={required}
            value={value}
          />
        ) : (
          <Input
            aria-describedby={descriptionId}
            autoComplete={autoComplete}
            className={controlClassName}
            disabled={disabled}
            id={name}
            name={name}
            onChange={onChange}
            placeholder={placeholder}
            readOnly={readOnly}
            required={required}
            type={type}
            value={value}
          />
        )}
        {description ? (
          <p className="pb-1 text-xs leading-relaxed text-foreground" id={descriptionId}>
            {description}
          </p>
        ) : null}
      </div>
    </div>
  )
}

export { ProfileField }
export type { ProfileFieldProps }

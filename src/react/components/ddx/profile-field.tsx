import * as React from 'react'

import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

type ProfileFieldProps = {
  autoComplete?: string
  className?: string
  description?: React.ReactNode
  disabled?: boolean
  icon: React.ReactElement
  iconClassName?: string
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']
  label: React.ReactNode
  multiline?: boolean
  name: string
  onBlur?: React.FocusEventHandler<HTMLInputElement | HTMLTextAreaElement>
  onChange: React.ChangeEventHandler<HTMLInputElement | HTMLTextAreaElement>
  pattern?: string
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
  inputMode,
  label,
  multiline = false,
  name,
  onBlur,
  onChange,
  pattern,
  placeholder,
  readOnly,
  required,
  type = 'text',
  value,
}: ProfileFieldProps) {
  const descriptionId = description ? `${name}-description` : undefined
  const controlClassName = cn(
    'ddx-profile-control min-h-11 border-0 bg-transparent px-0 py-0 text-sm font-semibold text-foreground shadow-none placeholder:font-medium placeholder:text-[#AAA9A2] focus-visible:ring-0 disabled:opacity-60',
    multiline && 'min-h-[60px] resize-y py-2 leading-relaxed',
    className,
  )

  return (
    <div className="ddx-profile-field grid min-h-[62px] grid-cols-[32px_minmax(0,1fr)] items-center gap-2.5 border-b border-foreground/10 px-3 py-2 last:border-b-0">
      <span
        className={cn('ddx-profile-icon inline-flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-[#EEEDE8] text-foreground [&_svg]:size-[17px]', iconClassName)}
        data-profile-icon={iconClassName ? 'linkedin' : undefined}
      >
        {iconClassName ? (
          <span className="flex size-8 items-center justify-center">
            {icon}
          </span>
        ) : icon}
      </span>
      <div className="grid min-w-0 gap-2">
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
            onBlur={onBlur}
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
            inputMode={inputMode}
            name={name}
            onBlur={onBlur}
            onChange={onChange}
            pattern={pattern}
            placeholder={placeholder}
            readOnly={readOnly}
            required={required}
            type={type}
            value={value}
          />
        )}
        {description ? (
          <p className="text-xs leading-relaxed text-foreground" id={descriptionId}>
            {description}
          </p>
        ) : null}
      </div>
    </div>
  )
}

export { ProfileField }
export type { ProfileFieldProps }

"use client"

import * as React from "react"
import * as CheckboxPrimitive from "@radix-ui/react-checkbox"
import { CheckIcon } from "lucide-react"

import { cn } from "@/lib/utils"

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        className,
        "peer group/checkbox relative inline-grid size-11 shrink-0 place-items-center rounded-[var(--radius-sm)] border border-transparent text-primary-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40"
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        data-slot="checkbox-control"
        className="pointer-events-none absolute size-5 rounded-[var(--radius-sm)] border border-input bg-background shadow-xs transition-colors group-data-[state=checked]/checkbox:border-primary group-data-[state=checked]/checkbox:bg-primary group-aria-invalid/checkbox:border-destructive"
      />
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="relative grid size-5 place-content-center text-current transition-none"
      >
        <CheckIcon className="size-3.5" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }

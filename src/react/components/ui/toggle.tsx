import * as React from "react"
import * as TogglePrimitive from "@radix-ui/react-toggle"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const toggleVariants = cva(
  "relative isolate inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-[color,box-shadow] outline-none before:pointer-events-none before:absolute before:inset-x-0 before:-z-10 before:rounded-[inherit] before:content-[''] before:transition-[color,box-shadow,background-color,border-color] hover:before:bg-muted hover:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[state=on]:before:bg-accent data-[state=on]:text-accent-foreground dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline:
          "bg-transparent before:border before:border-input before:shadow-xs hover:before:bg-accent hover:text-accent-foreground",
      },
      size: {
        default: "h-9 min-w-9 px-2 before:inset-y-1",
        sm: "h-8 min-w-8 px-1.5 before:inset-y-1.5",
        lg: "h-10 min-w-10 px-2.5 before:inset-y-0.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Toggle({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> &
  VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(
        toggleVariants({ variant, size, className }),
        "min-h-11 min-w-11"
      )}
      {...props}
    />
  )
}

export { Toggle, toggleVariants }

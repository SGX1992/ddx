import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "relative isolate inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none before:pointer-events-none before:absolute before:inset-x-0 before:-z-10 before:rounded-[inherit] before:content-[''] before:transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "text-primary-foreground before:bg-primary hover:before:bg-primary/90",
        destructive:
          "text-white before:bg-destructive hover:before:bg-destructive/90 focus-visible:ring-destructive/20 dark:before:bg-destructive/60 dark:focus-visible:ring-destructive/40",
        outline:
          "before:border before:bg-background before:shadow-xs hover:before:bg-accent hover:text-accent-foreground dark:before:border-input dark:before:bg-input/30 dark:hover:before:bg-input/50",
        secondary:
          "text-secondary-foreground before:bg-secondary hover:before:bg-secondary/80",
        ghost:
          "hover:before:bg-accent hover:text-accent-foreground dark:hover:before:bg-accent/50",
        link:
          "text-foreground underline-offset-4 hover:text-foreground/75 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2 before:inset-y-1 has-[>svg]:px-3",
        xs: "h-6 gap-1 rounded-md px-2 text-xs before:inset-y-2.5 has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 rounded-md px-3 before:inset-y-1.5 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 before:inset-y-0.5 has-[>svg]:px-4",
        icon: "size-9 before:inset-1",
        "icon-xs":
          "size-6 rounded-md before:inset-2.5 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8 before:inset-1.5",
        "icon-lg": "size-10 before:inset-0.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(
        buttonVariants({ variant, size, className }),
        "min-h-11 min-w-11"
      )}
      {...props}
    />
  )
}

export { Button, buttonVariants }

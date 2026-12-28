import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cn } from "@/lib/utils"

const VARIANT = {
  default: "btn-primary",
  outline: "btn-secondary",
  soft: "btn-soft",
  ghost: "btn-ghost",
  destructive: "btn-danger",
  link: "btn-link",
} as const

const SIZE = { default: "", sm: "btn-sm", lg: "btn-lg", icon: "btn-icon" } as const

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANT
  size?: keyof typeof SIZE
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return <Comp ref={ref} className={cn("btn", VARIANT[variant], SIZE[size], className)} {...props} />
  }
)
Button.displayName = "Button"

export { Button }

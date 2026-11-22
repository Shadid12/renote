import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

const buttonVariants = cva(
  "rn-button inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] border text-sm font-medium disabled:pointer-events-none disabled:opacity-55",
  {
    variants: {
      variant: {
        primary:
          "rn-button-primary border-transparent bg-accent text-accent-ink hover:bg-accent/90",
        secondary: "rn-button-secondary border-line bg-surface text-ink hover:bg-surface-muted",
        ghost: "rn-button-ghost border-transparent bg-transparent text-ink hover:bg-surface-muted",
        danger: "rn-button-danger border-transparent bg-danger text-danger-ink hover:bg-danger/90",
      },
      size: {
        sm: "h-8 px-2.5",
        md: "h-10 px-3.5",
        icon: "size-10",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  pending?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild,
  pending,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
          {children}
        </>
      )}
    </Comp>
  );
}

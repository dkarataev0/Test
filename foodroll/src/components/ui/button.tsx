"use client";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/telegram";

const button = cva(
  "inline-flex items-center justify-center gap-2 rounded-2xl font-medium transition active:scale-[.98] disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-olive select-none",
  {
    variants: {
      variant: {
        primary: "bg-olive text-olive-ink shadow-sm",
        accent: "bg-terra text-white shadow-sm",
        soft: "bg-olive-soft text-olive",
        outline: "border border-line bg-surface text-ink",
        ghost: "text-ink-soft hover:bg-cream",
        danger: "bg-danger/10 text-danger",
      },
      size: { sm: "h-9 px-3 text-sm", md: "h-11 px-4 text-[15px]", lg: "h-14 px-5 text-base", icon: "h-11 w-11" },
      block: { true: "w-full" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof button> { asChild?: boolean; loading?: boolean }

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, block, asChild, loading, children, onClick, ...p }, ref) => {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp ref={ref} className={cn(button({ variant, size, block }), className)} disabled={loading || p.disabled}
      onClick={(e: React.MouseEvent<HTMLButtonElement>) => { haptic.tap(); onClick?.(e); }} {...p}>
      {asChild ? children : <>{loading && <Loader2 className="size-4 animate-spin" aria-hidden />}{children}</>}
    </Comp>
  );
});
Button.displayName = "Button";

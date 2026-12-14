import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full px-2 text-micro font-medium ring-1 ring-inset", {
  variants: {
    variant: {
      default: "bg-primary/10 text-primary ring-primary/20",
      secondary: "bg-secondary text-muted-foreground ring-border",
      outline: "bg-transparent text-foreground ring-border-strong",
      success: "bg-success/10 text-success ring-success/20",
      warning: "bg-warning/10 text-warning ring-warning/25",
      danger: "bg-danger/10 text-danger ring-danger/20",
      info: "bg-info/10 text-info ring-info/20",
    },
  },
  defaultVariants: { variant: "default" },
});

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}
export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

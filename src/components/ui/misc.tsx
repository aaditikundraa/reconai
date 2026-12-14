import * as React from "react";
import * as T from "@radix-ui/react-tooltip";
import * as Tabs from "@radix-ui/react-tabs";
import * as CB from "@radix-ui/react-checkbox";
import * as SW from "@radix-ui/react-switch";
import * as DM from "@radix-ui/react-dropdown-menu";
import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export const TooltipProvider = T.Provider;
export function Tip({ content, children, side = "top" }: { content: React.ReactNode; children: React.ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  if (!content) return <>{children}</>;
  return (
    <T.Root delayDuration={150}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className="z-[70] max-w-xs rounded-md bg-slate-900 px-2.5 py-1.5 text-caption text-slate-50 shadow-float animate-in fade-in-0 zoom-in-95 dark:bg-slate-100 dark:text-slate-900">
          {content}
          <T.Arrow className="fill-slate-900 dark:fill-slate-100" />
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

export const TabsRoot = Tabs.Root;
export const TabsContent = Tabs.Content;
export function TabsList({ className, ...p }: React.ComponentPropsWithoutRef<typeof Tabs.List>) {
  return <Tabs.List className={cn("inline-flex h-9 items-center gap-0.5 rounded-lg bg-secondary p-1 text-muted-foreground ring-1 ring-inset ring-border/60", className)} {...p} />;
}
export function TabsTrigger({ className, ...p }: React.ComponentPropsWithoutRef<typeof Tabs.Trigger>) {
  return (
    <Tabs.Trigger
      className={cn("inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-table font-medium transition-colors hover:text-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[0_1px_2px_rgb(15_23_42/0.08)] dark:data-[state=active]:bg-border-strong/60", className)}
      {...p}
    />
  );
}

export function Checkbox({ className, checked, ...p }: React.ComponentPropsWithoutRef<typeof CB.Root>) {
  return (
    <CB.Root
      checked={checked}
      className={cn("peer flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border border-border-strong bg-card data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground", className)}
      {...p}
    >
      <CB.Indicator>{checked === "indeterminate" ? <Minus className="h-3 w-3" /> : <Check className="h-3 w-3" />}</CB.Indicator>
    </CB.Root>
  );
}

export function Switch({ className, ...p }: React.ComponentPropsWithoutRef<typeof SW.Root>) {
  return (
    <SW.Root className={cn("peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-input transition-colors data-[state=checked]:bg-primary", className)} {...p}>
      <SW.Thumb className="pointer-events-none block h-4 w-4 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-4" />
    </SW.Root>
  );
}

export const DropdownMenu = DM.Root;
export const DropdownMenuTrigger = DM.Trigger;
export function DropdownMenuContent({ className, ...p }: React.ComponentPropsWithoutRef<typeof DM.Content>) {
  return (
    <DM.Portal>
      <DM.Content sideOffset={6} className={cn("z-50 min-w-[14rem] overflow-hidden rounded-lg border bg-popover p-1 text-popover-foreground shadow-float animate-in fade-in-0 zoom-in-[0.98] slide-in-from-top-1", className)} {...p} />
    </DM.Portal>
  );
}
export function DropdownMenuItem({ className, ...p }: React.ComponentPropsWithoutRef<typeof DM.Item>) {
  return <DM.Item className={cn("relative flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-body outline-none focus:bg-secondary data-[disabled]:pointer-events-none data-[disabled]:opacity-50", className)} {...p} />;
}
export const DropdownMenuLabel = ({ className, ...p }: React.ComponentPropsWithoutRef<typeof DM.Label>) => <DM.Label className={cn("px-2 py-1.5 text-caption font-medium text-subtle", className)} {...p} />;
export const DropdownMenuSeparator = ({ className, ...p }: React.ComponentPropsWithoutRef<typeof DM.Separator>) => <DM.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} {...p} />;

export function Progress({ value, className, barClass }: { value: number; className?: string; barClass?: string }) {
  return (
    <div className={cn("relative h-1.5 w-full overflow-hidden rounded-full bg-secondary", className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full bg-primary transition-all duration-700", barClass)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn("relative overflow-hidden rounded-md bg-secondary", className)}>
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/60 to-transparent dark:via-white/5" />
    </div>
  );
}

export function Separator({ className }: { className?: string }) {
  return <div className={cn("h-px w-full bg-border", className)} />;
}

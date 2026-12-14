import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

/** Clicks on the guided-tour card must not dismiss an open dialog or drawer. */
function keepTour<E extends { target: EventTarget | null; preventDefault: () => void }>(handler?: (e: E) => void) {
  return (e: E) => {
    const t = e.target as HTMLElement | null;
    if (t?.closest?.("[data-tour-card]") || t?.closest?.("[data-sonner-toaster]")) e.preventDefault();
    handler?.(e);
  };
}

export function DialogContent({ className, children, wide, onInteractOutside, ...props }: React.ComponentPropsWithoutRef<typeof D.Content> & { wide?: boolean }) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px] dark:bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
      <D.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 grid max-h-[90vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto rounded-xl border bg-popover p-6 shadow-float scroll-thin data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.98] data-[state=open]:slide-in-from-bottom-1 data-[state=open]:duration-200",
          wide ? "max-w-4xl" : "max-w-lg",
          className,
        )}
        onInteractOutside={keepTour(onInteractOutside)}
        {...props}
      >
        {children}
        <D.Close className="absolute right-4 top-4 rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground" aria-label="Close">
          <X className="h-4 w-4" />
        </D.Close>
      </D.Content>
    </D.Portal>
  );
}
export const DialogHeader = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn("flex flex-col gap-1.5 pr-6", className)} {...p} />;
export const DialogFooter = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn("flex flex-wrap justify-end gap-2", className)} {...p} />;
export const DialogTitle = ({ className, ...p }: React.ComponentPropsWithoutRef<typeof D.Title>) => <D.Title className={cn("text-[18px] font-semibold leading-7 tracking-tight", className)} {...p} />;
export const DialogDescription = ({ className, ...p }: React.ComponentPropsWithoutRef<typeof D.Description>) => <D.Description className={cn("text-body text-muted-foreground", className)} {...p} />;

/** Right-hand slide-over panel built on the dialog primitive. */
export function SheetContent({ className, bodyClassName, onInteractOutside, children, title, description, ...props }: Omit<React.ComponentPropsWithoutRef<typeof D.Content>, "title"> & { title: React.ReactNode; description?: React.ReactNode; bodyClassName?: string }) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-40 bg-slate-950/25 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-200 dark:bg-black/50" />
      <D.Content
        className={cn(
          "fixed inset-y-0 right-0 z-40 flex w-full max-w-[860px] flex-col border-l bg-background shadow-float data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-right-8 data-[state=open]:duration-200",
          className,
        )}
        onInteractOutside={keepTour(onInteractOutside)}
        {...props}
      >
        <div className="flex items-start justify-between gap-4 border-b bg-card px-6 py-5">
          <div className="min-w-0">
            <D.Title className="text-[18px] font-semibold leading-7 tracking-tight">{title}</D.Title>
            {description ? <D.Description className="mt-0.5 text-table text-muted-foreground">{description}</D.Description> : <D.Description className="sr-only">Details</D.Description>}
          </div>
          <D.Close className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground" aria-label="Close panel">
            <X className="h-4 w-4" />
          </D.Close>
        </div>
        <div className={cn("flex-1 overflow-y-auto scroll-thin", bodyClassName)}>{children}</div>
      </D.Content>
    </D.Portal>
  );
}

/** Right-hand drawer used for exception, match and three-way details. */
export const SidePanel = SheetContent;

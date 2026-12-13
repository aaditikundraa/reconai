import * as React from "react";
import { ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import type { BreakType, SlaStatus } from "@/lib/types";
import { BREAK_INFO, USER_MAP, AUTO_MATCH_THRESHOLD } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Textarea, Label } from "./ui/input";
import { Tip } from "./ui/misc";

export function Avatar({ userId, size = 32, className }: { userId?: string; size?: number; className?: string }) {
  const u = userId ? USER_MAP[userId] : undefined;
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold text-white shadow-sm ring-2 ring-background", u?.color ?? "from-slate-400 to-slate-500", className)}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      aria-hidden
    >
      {u?.initials ?? "?"}
    </span>
  );
}

export function SlaDot({ sla, className }: { sla: SlaStatus; className?: string }) {
  return <span className={cn("inline-block h-2.5 w-2.5 rounded-full", sla === "red" ? "bg-danger" : sla === "amber" ? "bg-warning" : "bg-success", className)} />;
}

export function SlaBadge({ sla, age }: { sla: SlaStatus; age: number }) {
  return (
    <Badge variant={sla === "red" ? "danger" : sla === "amber" ? "warning" : "success"}>
      <SlaDot sla={sla} className="h-1.5 w-1.5" />
      {age}d {sla === "red" ? "· breached" : sla === "amber" ? "· due" : ""}
    </Badge>
  );
}

export function BreakBadge({ type, className }: { type?: BreakType; className?: string }) {
  if (!type) return null;
  const info = BREAK_INFO[type];
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", className)}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: info.color }} />
      {info.short}
    </span>
  );
}

export function Confidence({ value, className }: { value: number; className?: string }) {
  const tone = value >= AUTO_MATCH_THRESHOLD ? "text-success bg-success/10" : value >= 80 ? "text-primary bg-primary/10" : "text-warning bg-warning/15";
  return (
    <Tip content={value >= AUTO_MATCH_THRESHOLD ? "≥95%: auto-matched" : value >= 80 ? "80–94%: suggestion, needs a human decision" : "<80%: low confidence — flagged high-risk for approval"}>
      <span className={cn("inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-semibold num", tone, className)}>{value}%</span>
    </Tip>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, children, action }: { icon?: React.ElementType; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-card/50 px-6 py-14 text-center">
      <div className="rounded-full bg-secondary p-3">
        <Icon className="h-6 w-6 text-muted-foreground" />
      </div>
      <div className="max-w-md">
        <p className="font-semibold">{title}</p>
        {children ? <div className="mt-1 text-sm text-muted-foreground">{children}</div> : null}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, children, why }: { title: string; description?: React.ReactNode; children?: React.ReactNode; why?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
        {why ? <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-accent px-2 py-1 text-xs text-accent-foreground">💬 {why}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function Kpi({ label, value, sub, icon: Icon, tone = "default", tip }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: React.ElementType; tone?: "default" | "good" | "warn" | "bad"; tip?: string }) {
  const toneCls = tone === "good" ? "text-success" : tone === "warn" ? "text-warning" : tone === "bad" ? "text-danger" : "text-primary";
  const body = (
    <div className="rounded-xl border bg-card p-4 shadow-[0_1px_2px_rgba(16,24,40,.04)]">
      <div className="flex items-center justify-between">
        <p className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        {Icon ? <Icon className={cn("h-4 w-4", toneCls)} /> : null}
      </div>
      <p className="mt-2 text-[24px] font-semibold tracking-tight num">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  );
  return tip ? <Tip content={tip}>{body}</Tip> : body;
}

export function usePagination<T>(items: T[], pageSize = 25) {
  const [page, setPage] = React.useState(0);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  React.useEffect(() => {
    if (page > pages - 1) setPage(0);
  }, [pages, page]);
  return { page, pages, setPage, slice: items.slice(page * pageSize, (page + 1) * pageSize), total: items.length, pageSize };
}

export function Pager({ page, pages, setPage, total, pageSize }: { page: number; pages: number; setPage: (n: number) => void; total: number; pageSize: number }) {
  if (total <= pageSize) return <p className="px-1 py-3 text-xs text-muted-foreground">{total} row{total === 1 ? "" : "s"}</p>;
  return (
    <div className="flex items-center justify-between px-1 py-3 text-xs text-muted-foreground">
      <span className="num">
        {page * pageSize + 1}–{Math.min(total, (page + 1) * pageSize)} of {total}
      </span>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="xs" onClick={() => setPage(page - 1)} disabled={page === 0} aria-label="Previous page">
          <ChevronLeft />
        </Button>
        <span className="px-2 num">
          Page {page + 1} / {pages}
        </span>
        <Button variant="outline" size="xs" onClick={() => setPage(page + 1)} disabled={page >= pages - 1} aria-label="Next page">
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}

/** Dialog that insists on a reason (interview finding: "no consistent record of why I matched something"). */
export function ReasonDialog({
  open, onOpenChange, title, description, confirmLabel = "Submit", onConfirm, destructive, presets = [], children, minLength = 8, initialReason = "",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  onConfirm: (reason: string) => void;
  destructive?: boolean;
  presets?: string[];
  children?: React.ReactNode;
  minLength?: number;
  /** pre-filled reason (e.g. from a similar past case); the user can still edit it */
  initialReason?: string;
}) {
  const [reason, setReason] = React.useState(initialReason);
  React.useEffect(() => {
    if (open) setReason(initialReason);
  }, [open, initialReason]);
  const ok = reason.trim().length >= minLength;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription asChild><div>{description}</div></DialogDescription> : null}
        </DialogHeader>
        {children}
        <div className="grid gap-2">
          <Label htmlFor="reason">
            Reason <span className="text-danger">*</span> <span className="font-normal text-muted-foreground">— saved to the audit trail</span>
          </Label>
          <Textarea id="reason" data-tour="reason-input" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain why, in a sentence a reviewer or auditor will understand…" />
          {presets.length ? (
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <button key={p} type="button" onClick={() => setReason(p)} className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-secondary hover:text-foreground">
                  {p}
                </button>
              ))}
            </div>
          ) : null}
          {!ok && reason.length > 0 ? <p className="text-xs text-warning">Please write at least {minLength} characters.</p> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button data-tour="reason-submit" variant={destructive ? "destructive" : "default"} disabled={!ok} onClick={() => onConfirm(reason.trim())}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = "Confirm", onConfirm, destructive }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description: React.ReactNode; confirmLabel?: string; onConfirm: () => void; destructive?: boolean }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription asChild>
            <div>{description}</div>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-sm font-semibold">{children}</h2>
      {right}
    </div>
  );
}

const LEVEL_TONE: Record<1 | 2 | 3, string> = { 1: "bg-primary/12 text-primary", 2: "bg-warning/15 text-warning", 3: "bg-danger/15 text-danger" };

export function LevelChip({ level }: { level: 0 | 1 | 2 | 3 }) {
  if (!level) return <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">—</span>;
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${LEVEL_TONE[level]}`}>L{level}</span>;
}


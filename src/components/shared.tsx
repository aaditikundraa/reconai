import * as React from "react";
import { ArrowDownRight, ArrowUpRight, ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Inbox, Minus, Rows3, Rows4, Sparkles, X } from "lucide-react";
import type { BreakType, SlaStatus } from "@/lib/types";
import { BREAK_INFO, USER_MAP, AUTO_MATCH_THRESHOLD } from "@/lib/constants";
import { inr, inrShort } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Textarea, Label } from "./ui/input";
import { Tip } from "./ui/misc";

/* ============================================================== identity */

/** Persona identity colours: Robin indigo, Keshav teal, Pabitra amber. */
export const PERSONA_TONE: Record<string, { bg: string; text: string; ring: string; soft: string }> = {
  robin: { bg: "bg-persona-robin", text: "text-persona-robin", ring: "ring-persona-robin/40", soft: "bg-persona-robin/10" },
  keshav: { bg: "bg-persona-keshav", text: "text-persona-keshav", ring: "ring-persona-keshav/40", soft: "bg-persona-keshav/10" },
  pabitra: { bg: "bg-persona-pabitra", text: "text-persona-pabitra", ring: "ring-persona-pabitra/40", soft: "bg-persona-pabitra/10" },
};

export function Avatar({ userId, size = 32, className }: { userId?: string; size?: number; className?: string }) {
  const u = userId ? USER_MAP[userId] : undefined;
  const persona = userId ? PERSONA_TONE[userId] : undefined;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white ring-2 ring-background dark:text-slate-950",
        persona ? persona.bg : u ? "bg-slate-500 dark:bg-slate-400" : "bg-muted text-muted-foreground ring-1 ring-border dark:text-muted-foreground",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.38) }}
      aria-hidden
    >
      {u?.initials ?? "AI"}
    </span>
  );
}

/* ============================================================== numbers */

/**
 * Every ₹ figure in the app goes through here: Indian grouping (₹4,20,000) or
 * compact lakh/crore (₹4.2 L), always tabular, right-aligned when `align` is set.
 */
export function Amount({ value, short, decimals = false, sign, className, tone }: { value: number; short?: boolean; decimals?: boolean; sign?: boolean; className?: string; tone?: "auto" | "muted" }) {
  const text = short ? (sign && value > 0 ? "+" : "") + inrShort(value) : inr(value, { decimals, sign });
  return (
    <span className={cn("num whitespace-nowrap", tone === "auto" && (value < 0 ? "text-danger" : value > 0 ? "text-success" : ""), tone === "muted" && "text-muted-foreground", className)} title={short ? inr(value, { decimals: true }) : undefined}>
      {text}
    </span>
  );
}

/** Monospace chip for identifiers: EXC-1005, RRN, UTR, GL codes. */
export function IdChip({ children, className, ...rest }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cn("id-chip", className)} {...rest}>
      {children}
    </span>
  );
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Counts a number up from 0 on first render (skipped with reduced motion). */
export function useCountUp(target: number, ms = 700) {
  const [v, setV] = React.useState(() => (prefersReducedMotion() ? target : 0));
  React.useEffect(() => {
    if (prefersReducedMotion()) return setV(target);
    let raf = 0;
    const t0 = performance.now();
    const from = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      setV(from + (target - from) * e);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/** Animates the first number inside a string such as "83.3%", "₹4.2 L" or "1,706". */
function CountUp({ value }: { value: React.ReactNode }) {
  const m = typeof value === "number" ? ["", "", String(value), ""] : typeof value === "string" ? /^([^\d]*?)([\d,]+(?:\.\d+)?)(.*)$/.exec(value) : null;
  const raw = m ? Number(m[2].replace(/,/g, "")) : 0;
  const decimals = m && m[2].includes(".") ? m[2].split(".")[1].length : 0;
  const n = useCountUp(m ? raw : 0);
  if (!m) return <>{value}</>;
  const grouped = m[2].includes(",") || typeof value === "number";
  const txt = grouped ? n.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : n.toFixed(decimals);
  return (
    <>
      {m[1]}
      {txt}
      {m[3]}
    </>
  );
}

/** Tiny inline trend line. */
export function Sparkline({ data, className, tone = "primary", height = 28, width = 96 }: { data: number[]; className?: string; tone?: "primary" | "success" | "danger" | "warning"; height?: number; width?: number }) {
  if (data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const pts = data.map((d, i) => [(i / (data.length - 1)) * width, height - 2 - ((d - min) / span) * (height - 4)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const color = { primary: "hsl(var(--chart-1))", success: "hsl(var(--success))", danger: "hsl(var(--danger))", warning: "hsl(var(--warning))" }[tone];
  const id = React.useId();
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.18} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line} L${width},${height} L0,${height} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={2} fill={color} />
    </svg>
  );
}

/* ============================================================== status */

export type Status = "matched" | "suggested" | "exception" | "breached" | "pending" | "approved" | "rejected" | "rolled_back" | "late" | "missing" | "received" | "format_changed" | "draft" | "live" | "at_risk" | "on_track" | "info";

const STATUS: Record<Status, { label: string; variant: "success" | "warning" | "danger" | "info" | "default" | "secondary" }> = {
  matched: { label: "Matched", variant: "success" },
  suggested: { label: "Suggested", variant: "warning" },
  exception: { label: "Exception", variant: "danger" },
  breached: { label: "Breached", variant: "danger" },
  pending: { label: "Pending approval", variant: "warning" },
  approved: { label: "Approved", variant: "success" },
  rejected: { label: "Rejected", variant: "danger" },
  rolled_back: { label: "Rolled back", variant: "secondary" },
  late: { label: "Late", variant: "warning" },
  missing: { label: "Missing", variant: "danger" },
  received: { label: "Received", variant: "success" },
  format_changed: { label: "Format changed", variant: "info" },
  draft: { label: "Draft", variant: "secondary" },
  live: { label: "Live", variant: "success" },
  at_risk: { label: "At risk", variant: "warning" },
  on_track: { label: "On track", variant: "success" },
  info: { label: "Info", variant: "info" },
};

/** One consistent status vocabulary across the app. */
export function StatusBadge({ status, children, className, dot = true, ...rest }: { status: Status; children?: React.ReactNode; className?: string; dot?: boolean } & React.HTMLAttributes<HTMLSpanElement>) {
  const s = STATUS[status];
  return (
    <Badge variant={s.variant} className={className} {...rest}>
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden /> : null}
      {children ?? s.label}
    </Badge>
  );
}

export function SlaDot({ sla, className }: { sla: SlaStatus; className?: string }) {
  return (
    <span
      className={cn("inline-block h-2 w-2 shrink-0 rounded-full ring-2", sla === "red" ? "bg-danger ring-danger/20" : sla === "amber" ? "bg-warning ring-warning/20" : "bg-success ring-success/20", className)}
      aria-label={sla === "red" ? "Breached" : sla === "amber" ? "At risk" : "On track"}
      role="img"
    />
  );
}

export function SlaBadge({ sla, age, showAge = true }: { sla: SlaStatus; age: number; showAge?: boolean }) {
  return (
    <StatusBadge status={sla === "red" ? "breached" : sla === "amber" ? "at_risk" : "on_track"}>
      {sla === "red" ? "Breached" : sla === "amber" ? "Due today" : "On track"}
      {showAge ? ` · ${age}d` : null}
    </StatusBadge>
  );
}

/** Ageing as a small bar: green under SLA, amber on the day, red past it (3-day SLA, scale 0–15 days). */
export function AgeBar({ days, sla = 3, className }: { days: number; sla?: number; className?: string }) {
  const pctW = Math.min(100, (Math.max(days, 0.4) / 15) * 100);
  const tone = days > sla ? "bg-danger" : days === sla ? "bg-warning" : "bg-success";
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="relative h-1.5 w-14 overflow-hidden rounded-full bg-secondary" aria-hidden>
        <span className={cn("absolute inset-y-0 left-0 rounded-full", tone)} style={{ width: `${pctW}%` }} />
        <span className="absolute inset-y-0 w-px bg-foreground/30" style={{ left: `${(sla / 15) * 100}%` }} />
      </span>
      <span className="num text-caption text-muted-foreground">{days}d</span>
    </span>
  );
}

/** AI root cause: neutral pill with the type's dot and a sparkle to mark it as the model's call. */
export function BreakBadge({ type, className, ai }: { type?: BreakType; className?: string; ai?: boolean }) {
  if (!type) return null;
  const info = BREAK_INFO[type];
  return (
    <span className={cn("inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-full bg-card px-2 text-micro font-medium text-foreground ring-1 ring-inset ring-border-strong", className)}>
      {ai ? <Sparkles className="h-3 w-3 text-primary" aria-label="AI root cause" /> : <span className="h-1.5 w-1.5 rounded-full" style={{ background: info.color }} />}
      {info.short}
    </span>
  );
}

/** Confidence 0–100 with colour bands: ≥95 auto (green), 80–94 suggestion (accent), <80 low (amber). */
export function ConfidencePill({ value, className, size = "sm" }: { value: number; className?: string; size?: "sm" | "lg" }) {
  const band = value >= AUTO_MATCH_THRESHOLD ? "auto" : value >= 80 ? "suggest" : "low";
  const tone = band === "auto" ? "text-success bg-success/10 ring-success/20" : band === "suggest" ? "text-primary bg-primary/10 ring-primary/20" : "text-warning bg-warning/10 ring-warning/25";
  return (
    <Tip content={band === "auto" ? "≥95%: auto-matched" : band === "suggest" ? "80–94%: suggestion, needs a human decision" : "<80%: low confidence — flagged high-risk for approval"}>
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full font-semibold ring-1 ring-inset num",
          size === "lg" ? "h-8 px-3 text-[15px]" : "h-5 px-1.5 text-micro",
          tone,
          className,
        )}
      >
        <span className={cn("relative overflow-hidden rounded-full", size === "lg" ? "h-1.5 w-8" : "h-1 w-3")} aria-hidden>
          <span className="absolute inset-0 rounded-full bg-current opacity-20" />
          <span className="absolute inset-y-0 left-0 rounded-full bg-current" style={{ width: `${value}%` }} />
        </span>
        {value}%
      </span>
    </Tip>
  );
}
/** @deprecated use ConfidencePill */
export const Confidence = ConfidencePill;

/* ============================================================== layout */

export function EmptyState({ icon: Icon = Inbox, title, children, action, className }: { icon?: React.ElementType; title: string; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border-strong/70 bg-card/40 px-6 py-14 text-center", className)}>
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-card ring-1 ring-border">
        <Icon className="h-5 w-5 text-muted-foreground" />
      </div>
      <div className="max-w-md">
        <p className="text-body font-semibold">{title}</p>
        {children ? <div className="mt-1 text-table text-muted-foreground">{children}</div> : null}
      </div>
      {action}
    </div>
  );
}

/** Page title, one-line description, primary action(s) and optional filter row. */
export function PageHeader({ title, description, children, why, filters, eyebrow }: { title: string; description?: React.ReactNode; children?: React.ReactNode; why?: string; filters?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <div className="mb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-3xl">
          {eyebrow ? <div className="mb-1 text-caption font-medium text-subtle">{eyebrow}</div> : null}
          <h1 className="text-title">{title}</h1>
          {description ? <p className="mt-1 text-body text-muted-foreground">{description}</p> : null}
          {why ? (
            <p className="mt-3 inline-flex max-w-full items-start gap-2 rounded-md border-l-2 border-primary/60 bg-accent/60 py-1 pl-2.5 pr-3 text-caption text-accent-foreground">
              <span className="truncate">{why}</span>
            </p>
          ) : null}
        </div>
        {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
      </div>
      {filters ? <div className="mt-5 flex flex-wrap items-center gap-2">{filters}</div> : null}
    </div>
  );
}

/** Card with a section title, description and right-hand actions. */
export function SectionCard({
  title, description, actions, children, className, bodyClassName, flush, icon: Icon, ...rest
}: { title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode; className?: string; bodyClassName?: string; flush?: boolean; icon?: React.ElementType } & Omit<React.HTMLAttributes<HTMLDivElement>, "title">) {
  return (
    <section className={cn("rounded-xl border bg-card text-card-foreground", className)} {...rest}>
      {title || actions ? (
        <div className={cn("flex flex-wrap items-start justify-between gap-3 px-6 pt-5", flush ? "pb-4" : "pb-4")}>
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-section">
              {Icon ? <Icon className="h-4 w-4 text-muted-foreground" /> : null}
              {title}
            </h2>
            {description ? <p className="mt-0.5 text-table text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={cn(flush ? "" : "px-6 pb-6", bodyClassName)}>{children}</div>
    </section>
  );
}

/** KPI tile: label, value (counts up), delta vs yesterday with arrow and colour, optional sparkline. */
export function StatCard({
  label, value, sub, icon: Icon, tone = "default", tip, delta, deltaLabel = "vs yesterday", goodWhen = "up", spark, className, ...rest
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ElementType;
  tone?: "default" | "good" | "warn" | "bad";
  tip?: string;
  /** signed change, already formatted or numeric */
  delta?: { value: number; text?: string };
  deltaLabel?: string;
  goodWhen?: "up" | "down";
  spark?: number[];
  className?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "title">) {
  const toneCls = tone === "good" ? "text-success" : tone === "warn" ? "text-warning" : tone === "bad" ? "text-danger" : "text-muted-foreground";
  const dir = delta ? Math.sign(delta.value) : 0;
  const good = dir === 0 ? null : (dir > 0) === (goodWhen === "up");
  const body = (
    <div className={cn("flex h-full flex-col rounded-xl border bg-card p-5", className)} {...rest}>
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-caption font-medium text-muted-foreground">{label}</p>
        {Icon ? <Icon className={cn("h-4 w-4 shrink-0", toneCls)} aria-hidden /> : null}
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <p className={cn("text-metric num", tone === "bad" && "text-danger")}>
          <CountUp value={value} />
        </p>
        {spark ? <Sparkline data={spark} tone={tone === "bad" ? "danger" : "primary"} className="mb-1 shrink-0" /> : null}
      </div>
      <div className="mt-1.5 flex min-h-[16px] flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-muted-foreground">
        {delta ? (
          <span className={cn("inline-flex items-center gap-0.5 font-medium num", good === null ? "text-muted-foreground" : good ? "text-success" : "text-danger")}>
            {dir > 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : dir < 0 ? <ArrowDownRight className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
            {delta.text ?? Math.abs(delta.value)}
            <span className="font-normal text-subtle">{deltaLabel}</span>
          </span>
        ) : null}
        {sub ? <span className="min-w-0">{sub}</span> : null}
      </div>
    </div>
  );
  return tip ? <Tip content={tip}>{body}</Tip> : body;
}
/** @deprecated use StatCard */
export const Kpi = StatCard;

/* ============================================================== DataTable */

type Density = "compact" | "comfortable";
const DENSITY_KEY = "reconai-density";
export function useDensity() {
  const [d, setD] = React.useState<Density>(() => (typeof localStorage !== "undefined" && localStorage.getItem(DENSITY_KEY) === "compact" ? "compact" : "comfortable"));
  const set = (v: Density) => {
    setD(v);
    try {
      localStorage.setItem(DENSITY_KEY, v);
    } catch {
      /* ignore */
    }
  };
  return [d, set] as const;
}

export function DensityToggle({ density, onChange }: { density: Density; onChange: (d: Density) => void }) {
  return (
    <div className="inline-flex rounded-md border border-border-strong p-0.5" role="group" aria-label="Row density">
      {(["comfortable", "compact"] as const).map((d) => (
        <Tip key={d} content={d === "compact" ? "Compact rows" : "Comfortable rows"}>
          <button
            type="button"
            aria-pressed={density === d}
            aria-label={d === "compact" ? "Compact rows" : "Comfortable rows"}
            onClick={() => onChange(d)}
            className={cn("rounded-[5px] p-1 text-muted-foreground transition-colors hover:text-foreground", density === d && "bg-secondary text-foreground")}
          >
            {d === "compact" ? <Rows4 className="h-3.5 w-3.5" /> : <Rows3 className="h-3.5 w-3.5" />}
          </button>
        </Tip>
      ))}
    </div>
  );
}

/**
 * Frame for every data table: toolbar (title, filters, density), a scroll area with
 * a sticky header, an optional selection bar for bulk actions, and a footer (pager).
 * Rows are plain <table className="data-table"> markup inside.
 */
export function DataTable({
  title, description, toolbar, children, footer, selection, maxHeight, className, density: densityProp, onDensity, stickyFirst, ...rest
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  selection?: { count: number; onClear: () => void; actions: React.ReactNode };
  maxHeight?: number | string;
  className?: string;
  density?: Density;
  onDensity?: (d: Density) => void;
  stickyFirst?: boolean;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "title">) {
  const [own, setOwn] = useDensity();
  const density = densityProp ?? own;
  const setDensity = onDensity ?? setOwn;
  return (
    <div className={cn("overflow-hidden rounded-xl border bg-card", className)} {...rest}>
      {title || toolbar ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
          <div className="min-w-0">
            {title ? <h2 className="text-section">{title}</h2> : null}
            {description ? <p className="text-caption text-muted-foreground">{description}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {toolbar}
            <DensityToggle density={density} onChange={setDensity} />
          </div>
        </div>
      ) : null}
      {selection && selection.count > 0 ? (
        <div className="flex flex-wrap items-center gap-3 border-b bg-primary/[0.06] px-5 py-2 text-table animate-in fade-in-0 slide-in-from-top-1">
          <span className="font-medium num">{selection.count} selected</span>
          <button type="button" onClick={selection.onClear} className="inline-flex items-center gap-1 text-caption text-muted-foreground hover:text-foreground">
            <X className="h-3 w-3" /> Clear
          </button>
          <div className="ml-auto flex flex-wrap items-center gap-2">{selection.actions}</div>
        </div>
      ) : null}
      <div className={cn("overflow-auto scroll-thin", density === "compact" ? "density-compact" : "density-comfortable", stickyFirst && "sticky-first")} style={maxHeight ? { maxHeight } : undefined}>
        {children}
      </div>
      {footer ? <div className="border-t px-5">{footer}</div> : null}
    </div>
  );
}

/** Sortable column header with an icon showing the current direction. */
export function SortHeader<K extends string>({ label, k, sort, onSort, align = "left", className }: { label: React.ReactNode; k: K; sort: { key: K; dir: "asc" | "desc" }; onSort: (k: K) => void; align?: "left" | "right"; className?: string }) {
  const active = sort.key === k;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ChevronUp : ChevronDown;
  return (
    <th className={cn(align === "right" && "text-right", className)} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => onSort(k)} className={cn("inline-flex items-center gap-1 rounded hover:text-foreground", active && "text-foreground", align === "right" && "flex-row-reverse")}>
        {label}
        <Icon className={cn("h-3 w-3", !active && "opacity-40")} />
      </button>
    </th>
  );
}

/** Row of filter chips; clicking an active chip clears it. */
export function FilterChip({ active, onClick, children, count, ...rest }: { active?: boolean; onClick: () => void; children: React.ReactNode; count?: number } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick">) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!active}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-caption font-medium transition-colors",
        active ? "border-primary/40 bg-primary/10 text-primary" : "border-border-strong bg-card text-muted-foreground hover:border-border-strong hover:text-foreground",
      )}
      {...rest}
    >
      {children}
      {count !== undefined ? <span className={cn("num", active ? "text-primary/80" : "text-subtle")}>{count}</span> : null}
    </button>
  );
}

/** Saved-view tabs strip (All, Mine, Breaching SLA…). */
export function ViewTabs<K extends string>({ views, value, onChange }: { views: { key: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="flex items-center gap-1 border-b" role="tablist">
      {views.map((v) => (
        <button
          key={v.key}
          role="tab"
          type="button"
          aria-selected={value === v.key}
          onClick={() => onChange(v.key)}
          className={cn(
            "relative -mb-px inline-flex h-10 items-center gap-2 border-b-2 px-3 text-body font-medium transition-colors",
            value === v.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {v.label}
          {v.count !== undefined ? <span className={cn("rounded-full px-1.5 text-micro num", value === v.key ? "bg-primary/10 text-primary" : "bg-secondary text-muted-foreground")}>{v.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Spinner for async-looking actions. */
export function Spinner({ className }: { className?: string }) {
  return <span className={cn("inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent", className)} role="status" aria-label="Loading" />;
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
  if (total <= pageSize) return <p className="px-1 py-3 text-caption text-muted-foreground num">{total} row{total === 1 ? "" : "s"}</p>;
  return (
    <div className="flex items-center justify-between px-1 py-2.5 text-caption text-muted-foreground">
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
                <button key={p} type="button" onClick={() => setReason(p)} className="rounded-full border border-border-strong px-2.5 py-0.5 text-caption text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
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
      <h2 className="text-section">{children}</h2>
      {right}
    </div>
  );
}

const LEVEL_TONE: Record<1 | 2 | 3, string> = { 1: "bg-primary/10 text-primary ring-primary/20", 2: "bg-warning/10 text-warning ring-warning/25", 3: "bg-danger/10 text-danger ring-danger/20" };

export function LevelChip({ level }: { level: 0 | 1 | 2 | 3 }) {
  if (!level) return <span className="inline-flex h-5 items-center rounded-full bg-secondary px-2 text-micro font-medium text-muted-foreground">—</span>;
  return <span className={`inline-flex h-5 items-center rounded-full px-2 font-mono text-micro font-semibold ring-1 ring-inset ${LEVEL_TONE[level]}`}>L{level}</span>;
}


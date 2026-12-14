import { Sparkles, XCircle } from "lucide-react";
import type { Txn } from "@/lib/types";
import { THREE_WAY_INFO, type ThreeWayRow } from "@/lib/threeWay";
import { scorePair } from "@/lib/matching/engine";
import { PROCESS_MAP, SOURCE_LABEL } from "@/lib/constants";
import { useApp } from "@/store/useApp";
import { useThreeWay } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { Amount, Confidence } from "./shared";
import { RecordCard, RESULT_STYLE } from "./RecordView";
import { Dialog, SheetContent } from "./ui/dialog";
import { Tip } from "./ui/misc";

/** Semantic colours for three-way statuses: green = agrees, amber = posting gap, red = money gap, blue = info, neutral = rare. */
export const THREE_WAY_TONE: Record<ThreeWayRow["status"], { dot: string; badge: string; bar: string }> = {
  ALL_THREE: { dot: "bg-success", badge: "bg-success/10 text-success ring-success/20", bar: "bg-success" },
  BANK_SWITCH_NO_GL: { dot: "bg-warning", badge: "bg-warning/10 text-warning ring-warning/25", bar: "bg-warning" },
  SWITCH_GL_NO_BANK: { dot: "bg-danger", badge: "bg-danger/10 text-danger ring-danger/20", bar: "bg-danger" },
  BANK_GL_NO_SWITCH: { dot: "bg-info", badge: "bg-info/10 text-info ring-info/20", bar: "bg-info/70" },
  BANK_ONLY: { dot: "bg-info", badge: "bg-info/10 text-info ring-info/20", bar: "bg-info" },
  SWITCH_ONLY: { dot: "bg-subtle", badge: "bg-muted text-muted-foreground ring-border", bar: "bg-subtle" },
  GL_ONLY: { dot: "bg-muted-foreground", badge: "bg-muted text-muted-foreground ring-border", bar: "bg-muted-foreground/60" },
  DUPLICATE: { dot: "bg-danger", badge: "bg-danger/10 text-danger ring-danger/20", bar: "bg-danger/60" },
};

export function ThreeWayStatusBadge({ status }: { status: ThreeWayRow["status"] }) {
  const i = THREE_WAY_INFO[status];
  const t = THREE_WAY_TONE[status];
  return (
    <span className={cn("inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-caption font-medium ring-1 ring-inset", t.badge)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", t.dot)} />
      {i.label}
    </span>
  );
}

export function ThreeWayDrawer() {
  const drawer = useApp((s) => s.drawer);
  const close = useApp((s) => s.closeDrawer);
  const rows = useThreeWay();
  const r = drawer?.type === "threeway" ? rows.find((x) => x.id === drawer.id) : undefined;
  return (
    <Dialog open={!!r} onOpenChange={(o) => !o && close()}>
      {r ? <ThreeWayPanel r={r} /> : null}
    </Dialog>
  );
}

function PairExplain({ a, b }: { a?: Txn; b?: Txn }) {
  if (!a || !b) return null;
  const s = scorePair(a, b);
  return (
    <div className="rounded-lg border p-4">
      <div className="mb-2.5 flex items-center justify-between text-table">
        <span className="font-medium">
          {SOURCE_LABEL[a.source]} ↔ {SOURCE_LABEL[b.source]}
        </span>
        <Confidence value={s.confidence} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {s.breakdown.map((f) => (
          <Tip key={f.field} content={f.note}>
            <span className={cn("rounded-full border px-2 py-0.5 text-micro num", RESULT_STYLE[f.result])}>
              {f.field} {f.points}/{f.weight}
            </span>
          </Tip>
        ))}
      </div>
    </div>
  );
}

function Missing({ label }: { label: string }) {
  return (
    <div className="flex min-h-[180px] flex-col items-center justify-center rounded-lg border border-dashed border-danger/40 bg-danger/[0.04] p-4 text-center text-table">
      <XCircle className="mb-2 h-5 w-5 text-danger" />
      <p className="font-semibold text-danger">{label}</p>
      <p className="mt-1 text-muted-foreground">No record found by RRN/UTR or by amount + date (±1 day).</p>
    </div>
  );
}

function ThreeWayPanel({ r }: { r: ThreeWayRow }) {
  const info = THREE_WAY_INFO[r.status];
  return (
    <SheetContent
      className="max-w-[1100px]"
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span className="id-chip">{r.id}</span> <Amount value={r.amount} className="text-section" /> <ThreeWayStatusBadge status={r.status} />
        </span>
      }
      description={`Three-way view · ${PROCESS_MAP[r.process]?.name ?? r.process} · reference ${r.ref}`}
    >
      <div className="space-y-6 p-6">
        <div className="rounded-lg border border-primary/20 bg-primary/[0.05] p-4">
          <p className="mb-1.5 flex items-center gap-1.5 text-caption font-semibold text-primary">
            <Sparkles className="h-3.5 w-3.5" /> Why ReconAI placed it here
          </p>
          <p className="text-body">
            {r.note}{" "}
            {r.keyedBy === "reference" ? "Records were tied on the RRN/UTR first." : r.keyedBy === "amount_date" ? "No shared reference, so they were tied on identical amount and a date within ±1 day." : "Nothing on the other sides shares its reference, amount or date."}
          </p>
          <p className="mt-2 text-table text-muted-foreground">
            <span className="font-medium text-foreground">Next step:</span> {info.meaning}
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {(["switch", "bank", "gl"] as const).map((k) => (
            <div key={k}>
              <p className="mb-2 text-caption font-medium text-muted-foreground">{k === "switch" ? "Switch file" : k === "bank" ? "Bank statement" : "General ledger"}</p>
              {r[k] ? <RecordCard t={r[k]!} highlight={r.duplicateOf !== undefined} /> : <Missing label={`Missing in ${k === "gl" ? "GL" : k === "bank" ? "Bank" : "Switch"}`} />}
            </div>
          ))}
        </div>
        {r.duplicateOf ? <p className="text-table text-muted-foreground">Duplicate of <span className="id-chip">{r.duplicateOf}</span>, which is already placed in another row.</p> : null}

        <div>
          <p className="mb-3 text-section">Field-by-field, pair by pair</p>
          <div className="grid gap-3 md:grid-cols-3">
            <PairExplain a={r.switch} b={r.bank} />
            <PairExplain a={r.bank} b={r.gl} />
            <PairExplain a={r.switch} b={r.gl} />
          </div>
          {[r.switch, r.bank, r.gl].filter(Boolean).length < 2 ? <p className="text-table text-muted-foreground">Only one source holds this item, so there is nothing to compare.</p> : null}
        </div>
      </div>
    </SheetContent>
  );
}

import { Sparkles } from "lucide-react";
import type { Txn } from "@/lib/types";
import { THREE_WAY_INFO, type ThreeWayRow } from "@/lib/threeWay";
import { scorePair } from "@/lib/matching/engine";
import { PROCESS_MAP, SOURCE_LABEL } from "@/lib/constants";
import { inr } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { useThreeWay } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { Confidence } from "./shared";
import { RecordCard, RESULT_STYLE } from "./RecordView";
import { Dialog, SheetContent } from "./ui/dialog";
import { Tip } from "./ui/misc";

export function ThreeWayStatusBadge({ status }: { status: ThreeWayRow["status"] }) {
  const i = THREE_WAY_INFO[status];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium" style={{ borderColor: i.color + "55", color: i.color, background: i.color + "14" }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: i.color }} />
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
    <div className="rounded-lg border p-3">
      <div className="mb-2 flex items-center justify-between text-sm">
        <span className="font-medium">
          {SOURCE_LABEL[a.source]} ↔ {SOURCE_LABEL[b.source]}
        </span>
        <Confidence value={s.confidence} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {s.breakdown.map((f) => (
          <Tip key={f.field} content={f.note}>
            <span className={cn("rounded-full border px-2 py-0.5 text-[11px]", RESULT_STYLE[f.result])}>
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
    <div className="flex min-h-[180px] flex-col items-center justify-center rounded-lg border-2 border-dashed border-danger/40 bg-danger/5 p-3 text-center text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-danger">{label}</p>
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
          {r.id} · <span className="num">{inr(r.amount)}</span> <ThreeWayStatusBadge status={r.status} />
        </span>
      }
      description={`Three-way view · ${PROCESS_MAP[r.process]?.name ?? r.process} · reference ${r.ref}`}
    >
      <div className="space-y-6 p-6">
        <div className="rounded-lg border border-primary/25 bg-primary/5 p-4">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
            <Sparkles className="h-3.5 w-3.5" /> Why ReconAI placed it here
          </p>
          <p className="text-[14px] leading-relaxed">
            {r.note}{" "}
            {r.keyedBy === "reference" ? "Records were tied on the RRN/UTR first." : r.keyedBy === "amount_date" ? "No shared reference, so they were tied on identical amount and a date within ±1 day." : "Nothing on the other sides shares its reference, amount or date."}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            <b>Next step:</b> {info.meaning}
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {(["switch", "bank", "gl"] as const).map((k) => (
            <div key={k}>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{k === "switch" ? "Switch file" : k === "bank" ? "Bank statement" : "General ledger"}</p>
              {r[k] ? <RecordCard t={r[k]!} highlight={r.duplicateOf !== undefined} /> : <Missing label={`Missing in ${k === "gl" ? "GL" : k === "bank" ? "Bank" : "Switch"}`} />}
            </div>
          ))}
        </div>
        {r.duplicateOf ? <p className="text-sm text-muted-foreground">Duplicate of <span className="font-mono">{r.duplicateOf}</span>, which is already placed in another row.</p> : null}

        <div>
          <p className="mb-2 text-sm font-semibold">Field-by-field, pair by pair</p>
          <div className="grid gap-3 md:grid-cols-3">
            <PairExplain a={r.switch} b={r.bank} />
            <PairExplain a={r.bank} b={r.gl} />
            <PairExplain a={r.switch} b={r.gl} />
          </div>
          {[r.switch, r.bank, r.gl].filter(Boolean).length < 2 ? <p className="text-sm text-muted-foreground">Only one source holds this item, so there is nothing to compare.</p> : null}
        </div>
      </div>
    </SheetContent>
  );
}

import * as React from "react";
import { Check, Eye, Search, Triangle, X } from "lucide-react";
import type { ProcessCode } from "@/lib/types";
import { THREE_WAY_INFO, THREE_WAY_ORDER, summarizeThreeWay, type ThreeWayStatus } from "@/lib/threeWay";
import { PROCESS_MAP } from "@/lib/constants";
import { fmtDate, inr, inrShort, pct } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { useThreeWay } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { EmptyState, PageHeader, Pager, usePagination } from "@/components/shared";
import { QuickStart } from "@/components/QuickStart";
import { ThreeWayStatusBadge } from "@/components/ThreeWayDrawer";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Tip } from "@/components/ui/misc";

const REQUIRED: ThreeWayStatus[] = ["ALL_THREE", "BANK_SWITCH_NO_GL", "SWITCH_GL_NO_BANK", "BANK_ONLY", "DUPLICATE"];

function Mark({ ok }: { ok: boolean }) {
  return ok ? (
    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-success/15 text-success" aria-label="present">
      <Check className="h-3.5 w-3.5" />
    </span>
  ) : (
    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-danger/15 text-danger" aria-label="missing">
      <X className="h-3.5 w-3.5" />
    </span>
  );
}

export default function ThreeWay() {
  const { files, openThreeWay } = useApp();
  const rows = useThreeWay();
  const [status, setStatus] = React.useState<ThreeWayStatus | "BREAKS" | "">("BREAKS");
  const [proc, setProc] = React.useState<ProcessCode | "">("");
  const [q, setQ] = React.useState("");
  const summary = React.useMemo(() => summarizeThreeWay(rows), [rows]);
  const shown = summary.filter((s) => REQUIRED.includes(s.status) || s.count > 0);
  const total = rows.length;
  const totalValue = summary.reduce((a, s) => a + s.value, 0);

  const filtered = React.useMemo(() => {
    const ql = q.trim().toLowerCase();
    return rows
      .filter((r) => (status === "BREAKS" ? r.status !== "ALL_THREE" : !status || r.status === status))
      .filter((r) => !proc || r.process === proc)
      .filter((r) => !ql || r.ref.toLowerCase().includes(ql) || String(r.amount).includes(ql) || [r.bank, r.switch, r.gl].some((t) => t && (t.id.toLowerCase().includes(ql) || t.text.toLowerCase().includes(ql))))
      .sort((a, b) => THREE_WAY_ORDER.indexOf(a.status) - THREE_WAY_ORDER.indexOf(b.status) || b.amount - a.amount);
  }, [rows, status, proc, q]);
  const pg = usePagination(filtered, 25);

  if (!files.bank || !files.switch || !files.gl) return <QuickStart title="Three-way reconciliation" />;
  const procs = [...new Set(rows.map((r) => r.process))];

  return (
    <div>
      <PageHeader
        title="Three-way reconciliation"
        description="Switch file ↔ Bank statement ↔ General ledger for UPI and IMPS. Keyed on RRN/UTR first, then amount + date (±1 day)."
        why={"Keshav: “Two-way tells me bank and GL agree — not whether the switch said the money should be there at all.”"}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3 xl:grid-cols-6" data-tour="threeway-strip">
        <button
          onClick={() => setStatus("")}
          className={cn("rounded-xl border bg-card p-3 text-left shadow-[0_1px_2px_rgba(16,24,40,.04)] transition hover:border-primary/40", status === "" && "ring-2 ring-primary/40")}
        >
          <p className="min-h-[28px] text-[11px] font-medium uppercase leading-tight tracking-wide text-muted-foreground">All items</p>
          <p className="mt-1 text-xl font-semibold num">{total}</p>
          <p className="text-xs text-muted-foreground num">{inrShort(totalValue)}</p>
        </button>
        {shown.map((s) => (
          <button
            key={s.status}
            onClick={() => setStatus(s.status)}
            className={cn("rounded-xl border bg-card p-3 text-left shadow-[0_1px_2px_rgba(16,24,40,.04)] transition hover:border-primary/40", status === s.status && "ring-2 ring-primary/40")}
          >
            <p className="flex min-h-[28px] items-start gap-1.5 text-[11px] font-medium uppercase leading-tight tracking-wide text-muted-foreground">
              <span className="mt-0.5 h-2 w-2 shrink-0 rounded-full" style={{ background: THREE_WAY_INFO[s.status].color }} />
              <span>{THREE_WAY_INFO[s.status].label}</span>
            </p>
            <p className="mt-1 text-xl font-semibold num">{s.count}</p>
            <p className="text-xs text-muted-foreground num">{inrShort(s.value)}</p>
          </button>
        ))}
      </div>

      <Card className="mb-4">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Triangle className="h-4 w-4 text-primary" /> Where every rupee sits
          </CardTitle>
          <CardDescription>
            {pct(total ? (summary[0].count / total) * 100 : 0)} of items agree in all three sources. Each bar segment is a status; hover for the count and value.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(["count", "value"] as const).map((k) => (
            <div key={k} className="mb-2 flex items-center gap-3">
              <span className="w-14 text-xs text-muted-foreground">{k === "count" ? "Items" : "Value"}</span>
              <div className="flex h-6 flex-1 overflow-hidden rounded-md bg-secondary">
                {shown
                  .filter((s) => s[k] > 0)
                  .map((s) => {
                    const w = (s[k] / (k === "count" ? total : totalValue)) * 100;
                    return (
                      <Tip key={s.status} content={`${THREE_WAY_INFO[s.status].label}: ${s.count} items · ${inr(s.value)}`}>
                        <button
                          aria-label={THREE_WAY_INFO[s.status].label}
                          onClick={() => setStatus(s.status)}
                          className="h-full border-r border-background/60 transition hover:opacity-80"
                          style={{ width: `${Math.max(w, 0.8)}%`, background: THREE_WAY_INFO[s.status].color }}
                        />
                      </Tip>
                    );
                  })}
              </div>
            </div>
          ))}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {shown.map((s) => (
              <span key={s.status} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: THREE_WAY_INFO[s.status].color }} />
                {THREE_WAY_INFO[s.status].short}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <NativeSelect value={status} onChange={(e) => setStatus(e.target.value as ThreeWayStatus | "BREAKS" | "")} aria-label="Status filter">
          <option value="BREAKS">All breaks (not in all 3)</option>
          <option value="">Every item</option>
          {THREE_WAY_ORDER.map((s) => (
            <option key={s} value={s}>
              {THREE_WAY_INFO[s].label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={proc} onChange={(e) => setProc(e.target.value as ProcessCode | "")} aria-label="Process filter">
          <option value="">All processes</option>
          {procs.map((p) => (
            <option key={p} value={p}>
              {PROCESS_MAP[p].name}
            </option>
          ))}
        </NativeSelect>
        <div className="relative ml-auto">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search RRN/UTR, id, amount" className="w-64 pl-8" />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Triangle} title="Nothing matches these filters">
          Try “Every item” or clear the search.
        </EmptyState>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Item</th>
                  <th className="px-3 py-2.5 font-medium">RRN / ref</th>
                  <th className="px-3 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 text-right font-medium">Amount</th>
                  <th className="px-3 py-2.5 text-center font-medium">Bank</th>
                  <th className="px-3 py-2.5 text-center font-medium">Switch</th>
                  <th className="px-3 py-2.5 text-center font-medium">GL</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Keyed by</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {pg.slice.map((r, i) => (
                  <tr key={r.id} className="cursor-pointer border-t transition hover:bg-secondary/40" onClick={() => openThreeWay(r.id)} data-tour={i === 0 ? "threeway-row" : undefined}>
                    <td className="px-3 py-2.5">
                      <span className="font-mono text-xs font-medium text-primary">{r.id}</span>
                      <p className="text-[11px] text-muted-foreground">{PROCESS_MAP[r.process]?.short}</p>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs">{r.ref}</td>
                    <td className="px-3 py-2.5 text-xs">{fmtDate(r.date)}</td>
                    <td className="px-3 py-2.5 text-right font-medium num">{inr(r.amount)}</td>
                    <td className="px-3 py-2.5 text-center"><Mark ok={!!r.bank} /></td>
                    <td className="px-3 py-2.5 text-center"><Mark ok={!!r.switch} /></td>
                    <td className="px-3 py-2.5 text-center"><Mark ok={!!r.gl} /></td>
                    <td className="px-3 py-2.5"><ThreeWayStatusBadge status={r.status} /></td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">{r.keyedBy === "reference" ? "RRN/UTR" : r.keyedBy === "amount_date" ? "Amount + date" : "—"}</td>
                    <td className="px-3 py-2.5 text-right">
                      <Button size="xs" variant="ghost" aria-label={`Open ${r.id}`} onClick={(e) => { e.stopPropagation(); openThreeWay(r.id); }}>
                        <Eye />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t px-3">
            <Pager {...pg} />
          </div>
        </Card>
      )}
    </div>
  );
}

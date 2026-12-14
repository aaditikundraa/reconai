import * as React from "react";
import { Check, ChevronRight, Search, Triangle, X } from "lucide-react";
import type { ProcessCode } from "@/lib/types";
import { THREE_WAY_INFO, THREE_WAY_ORDER, summarizeThreeWay, type ThreeWayStatus } from "@/lib/threeWay";
import { PROCESS_MAP } from "@/lib/constants";
import { fmtDate, inr, pct } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { useThreeWay } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { Amount, DataTable, EmptyState, PageHeader, Pager, SectionCard, usePagination } from "@/components/shared";
import { QuickStart } from "@/components/QuickStart";
import { THREE_WAY_TONE, ThreeWayStatusBadge } from "@/components/ThreeWayDrawer";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Tip } from "@/components/ui/misc";

const REQUIRED: ThreeWayStatus[] = ["ALL_THREE", "BANK_SWITCH_NO_GL", "SWITCH_GL_NO_BANK", "BANK_ONLY", "DUPLICATE"];

function Mark({ ok }: { ok: boolean }) {
  return ok ? (
    <Check className="mx-auto h-4 w-4 text-success" strokeWidth={2.5} aria-label="present" />
  ) : (
    <X className="mx-auto h-4 w-4 text-danger" strokeWidth={2.5} aria-label="missing" />
  );
}

function StripCard({ label, count, value, dot, active, onClick }: { label: string; count: number; value: number; dot?: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn("rounded-xl border bg-card p-4 text-left transition-colors hover:border-border-strong", active && "border-primary/50 bg-primary/[0.04] ring-1 ring-primary/30")}
    >
      <p className="flex min-h-[32px] items-start gap-2 text-caption font-medium text-muted-foreground">
        {dot ? <span className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", dot)} /> : null}
        <span>{label}</span>
      </p>
      <p className="mt-2 text-[22px] font-semibold leading-7 tracking-tight num">{count}</p>
      <Amount value={value} short className="text-caption text-muted-foreground" />
    </button>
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

      <div className="mb-6 grid gap-3 sm:grid-cols-3 xl:grid-cols-6" data-tour="threeway-strip">
        <StripCard active={status === ""} onClick={() => setStatus("")} label="All items" count={total} value={totalValue} />
        {shown.map((s) => (
          <StripCard key={s.status} active={status === s.status} onClick={() => setStatus(s.status)} label={THREE_WAY_INFO[s.status].label} count={s.count} value={s.value} dot={THREE_WAY_TONE[s.status].dot} />
        ))}
      </div>

      <SectionCard
        className="mb-6"
        icon={Triangle}
        title="Where every rupee sits"
        description={`${pct(total ? (summary[0].count / total) * 100 : 0)} of items agree in all three sources · bar shows value; hover a segment for count and ₹.`}
      >
        <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
          {shown
            .filter((s) => s.value > 0)
            .map((s) => (
              <Tip key={s.status} content={`${THREE_WAY_INFO[s.status].label}: ${s.count} items · ${inr(s.value)}`}>
                <button
                  aria-label={`${THREE_WAY_INFO[s.status].label}: ${s.count} items`}
                  onClick={() => setStatus(s.status)}
                  className={cn("h-full transition-opacity first:rounded-l-full last:rounded-r-full hover:opacity-80", THREE_WAY_TONE[s.status].bar)}
                  style={{ width: `${Math.max((s.value / (totalValue || 1)) * 100, 0.8)}%` }}
                />
              </Tip>
            ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          {shown.map((s) => (
            <button key={s.status} onClick={() => setStatus(s.status)} className="flex items-center gap-2 text-caption text-muted-foreground hover:text-foreground">
              <span className={cn("h-2 w-2 rounded-full", THREE_WAY_TONE[s.status].dot)} />
              {THREE_WAY_INFO[s.status].short}
              <span className="font-medium text-foreground num">{totalValue ? Math.round((s.value / totalValue) * 100) : 0}%</span>
            </button>
          ))}
        </div>
      </SectionCard>

      <DataTable
        title="Items"
        description={`${filtered.length} shown`}
        stickyFirst
        toolbar={
          <>
            <NativeSelect value={status} onChange={(e) => setStatus(e.target.value as ThreeWayStatus | "BREAKS" | "")} aria-label="Status filter" className="h-8 w-auto">
              <option value="BREAKS">All breaks (not in all 3)</option>
              <option value="">Every item</option>
              {THREE_WAY_ORDER.map((s) => (
                <option key={s} value={s}>
                  {THREE_WAY_INFO[s].label}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect value={proc} onChange={(e) => setProc(e.target.value as ProcessCode | "")} aria-label="Process filter" className="h-8 w-auto">
              <option value="">All processes</option>
              {procs.map((p) => (
                <option key={p} value={p}>
                  {PROCESS_MAP[p].name}
                </option>
              ))}
            </NativeSelect>
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-4 w-4 text-subtle" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search RRN/UTR, id, amount" aria-label="Search three-way items" className="h-8 w-56 pl-8" />
            </div>
          </>
        }
        footer={filtered.length ? <Pager {...pg} /> : undefined}
      >
        {filtered.length === 0 ? (
          <EmptyState icon={Triangle} title="Nothing matches these filters" className="m-6">
            Try “Every item” or clear the search.
          </EmptyState>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>RRN / ref</th>
                <th>Date</th>
                <th className="text-right">Amount</th>
                <th className="w-16 !px-1 text-center">Bank</th>
                <th className="w-16 !px-1 text-center">Switch</th>
                <th className="w-16 !px-1 text-center">GL</th>
                <th>Status</th>
                <th>Keyed by</th>
                <th className="w-10"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {pg.slice.map((r, i) => (
                <tr key={r.id} className="cursor-pointer" onClick={() => openThreeWay(r.id)} data-tour={i === 0 ? "threeway-row" : undefined}>
                  <td>
                    <span className="id-chip">{r.id}</span>
                    <p className="mt-0.5 text-micro text-muted-foreground">{PROCESS_MAP[r.process]?.short}</p>
                  </td>
                  <td><span className="font-mono text-caption">{r.ref}</span></td>
                  <td className="whitespace-nowrap num">{fmtDate(r.date)}</td>
                  <td className="text-right"><Amount value={r.amount} className="font-medium" /></td>
                  <td className="!px-1 text-center"><Mark ok={!!r.bank} /></td>
                  <td className="!px-1 text-center"><Mark ok={!!r.switch} /></td>
                  <td className="!px-1 text-center"><Mark ok={!!r.gl} /></td>
                  <td><ThreeWayStatusBadge status={r.status} /></td>
                  <td className="text-muted-foreground">{r.keyedBy === "reference" ? "RRN/UTR" : r.keyedBy === "amount_date" ? "Amount + date" : "—"}</td>
                  <td className="text-right">
                    <Button size="xs" variant="ghost" aria-label={`Open ${r.id}`} onClick={(e) => { e.stopPropagation(); openThreeWay(r.id); }}>
                      <ChevronRight />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DataTable>
    </div>
  );
}

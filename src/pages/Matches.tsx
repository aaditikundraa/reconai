import * as React from "react";
import { toast } from "sonner";
import { Check, Eye, GitCompareArrows, Search, X } from "lucide-react";
import type { BreakType, Match, ReconId } from "@/lib/types";
import { BREAK_INFO, BREAK_TYPES, RECON_LABEL } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useApp } from "@/store/useApp";
import { useMe, useTxnMap } from "@/store/hooks";
import { Amount, BreakBadge, Confidence, DataTable, EmptyState, PageHeader, Pager, ReasonDialog, ViewTabs, usePagination } from "@/components/shared";
import { PASS_LABEL, STATUS_BADGE } from "@/components/MatchDrawer";
import { QuickStart } from "@/components/QuickStart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Checkbox, Tip } from "@/components/ui/misc";

type Tab = "suggested" | "pending_approval" | "auto" | "decided";

export default function Matches() {
  const me = useMe();
  const { matches, hasRun, acceptSuggestion, rejectSuggestion, openMatch } = useApp();
  const txns = useTxnMap();
  const [tab, setTab] = React.useState<Tab>("suggested");
  const [recon, setRecon] = React.useState<ReconId | "">("");
  const [bt, setBt] = React.useState<BreakType | "">("");
  const [q, setQ] = React.useState("");
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [bulk, setBulk] = React.useState<"accept" | "reject" | null>(null);

  const counts = {
    suggested: matches.filter((m) => m.status === "suggested").length,
    pending_approval: matches.filter((m) => m.status === "pending_approval").length,
    auto: matches.filter((m) => m.status === "auto").length,
    decided: matches.filter((m) => m.status === "accepted" || m.status === "rejected").length,
  };

  const rows = React.useMemo(() => {
    const ql = q.trim().toLowerCase();
    return matches
      .filter((m) => (tab === "decided" ? m.status === "accepted" || m.status === "rejected" : m.status === tab))
      .filter((m) => !recon || m.reconId === recon)
      .filter((m) => !bt || m.breakType === bt)
      .filter((m) => {
        if (!ql) return true;
        const recs = [...m.aIds, ...m.bIds].map((id) => txns[id]);
        return m.id.toLowerCase().includes(ql) || recs.some((t) => t && (t.text.toLowerCase().includes(ql) || t.ref.toLowerCase().includes(ql) || t.id.toLowerCase().includes(ql) || String(t.amount).includes(ql)));
      })
      .sort((a, b) => (tab === "suggested" ? a.confidence - b.confidence || a.id.localeCompare(b.id) : a.id.localeCompare(b.id)));
  }, [matches, tab, recon, bt, q, txns]);
  const pg = usePagination(rows, 25);

  if (!hasRun) return <QuickStart title="Suggested matches" />;
  const canAct = me && me.role !== "controller";
  const amountOf = (m: Match) => Math.max(...[...m.aIds, ...m.bIds].map((id) => txns[id]?.amount ?? 0));
  const allSel = pg.slice.length > 0 && pg.slice.every((m) => sel.has(m.id));

  return (
    <div>
      <PageHeader
        title="Suggested matches"
        description="Everything under 95% confidence waits here. Nothing below the threshold is ever auto-accepted."
        why={"Robin: “Not blindly. I'd want to see which fields matched and why.”"}
      />
      <ViewTabs
        value={tab}
        onChange={(v) => { setTab(v); setSel(new Set()); }}
        views={[
          { key: "suggested" as Tab, label: "Suggested", count: counts.suggested },
          { key: "pending_approval" as Tab, label: "Awaiting checker", count: counts.pending_approval },
          { key: "auto" as Tab, label: "Auto-matched", count: counts.auto },
          { key: "decided" as Tab, label: "Decided", count: counts.decided },
        ]}
      />
      <div className="mb-4 mt-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-[280px]">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search id, ref, narration, amount" className="h-8 rounded-full pl-8 text-table" aria-label="Search matches" />
        </div>
        <NativeSelect value={recon} onChange={(e) => setRecon(e.target.value as ReconId | "")} aria-label="Reconciliation" className={cn("h-8 rounded-full pl-3 text-caption font-medium", recon ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground")}>
          <option value="">All reconciliations</option>
          {(Object.keys(RECON_LABEL) as ReconId[]).map((r) => (
            <option key={r} value={r}>
              {RECON_LABEL[r]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={bt} onChange={(e) => setBt(e.target.value as BreakType | "")} aria-label="Break type" className={cn("h-8 rounded-full pl-3 text-caption font-medium", bt ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground")}>
          <option value="">All break types</option>
          {BREAK_TYPES.map((b) => (
            <option key={b} value={b}>
              {BREAK_INFO[b].label}
            </option>
          ))}
        </NativeSelect>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={GitCompareArrows} title={tab === "suggested" ? "No suggestions left to review" : "Nothing here"}>
          {tab === "suggested" ? "Every AI suggestion has been accepted or rejected. Accepted ones wait for a checker in the Approvals inbox." : "Try another tab or clear the filters."}
        </EmptyState>
      ) : (
        <DataTable
          title={`${rows.length} match${rows.length === 1 ? "" : "es"}`}
          selection={
            tab === "suggested" && canAct
              ? {
                  count: sel.size,
                  onClear: () => setSel(new Set()),
                  actions: (
                    <>
                      <Button size="xs" variant="success" onClick={() => setBulk("accept")}>
                        <Check /> Accept selected
                      </Button>
                      <Button size="xs" variant="outline" onClick={() => setBulk("reject")}>
                        <X /> Reject selected
                      </Button>
                    </>
                  ),
                }
              : undefined
          }
          footer={<Pager {...pg} />}
        >
            <table className="data-table">
              <thead>
                <tr>
                  {tab === "suggested" && canAct ? (
                    <th className="w-10">
                      <Checkbox
                        aria-label="Select page"
                        checked={allSel}
                        onCheckedChange={(v) => {
                          const n = new Set(sel);
                          pg.slice.forEach((m) => (v ? n.add(m.id) : n.delete(m.id)));
                          setSel(n);
                        }}
                      />
                    </th>
                  ) : null}
                  <th>Match</th>
                  <th>Records</th>
                  <th className="text-right">Amount</th>
                  <th>Pass</th>
                  <th>Break type</th>
                  <th>Confidence</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pg.slice.map((m, i) => {
                  const a = txns[m.aIds[0]];
                  return (
                    <tr key={m.id} data-selected={sel.has(m.id)} data-tour={i === 0 ? "first-match-row" : undefined}>
                      {tab === "suggested" && canAct ? (
                        <td>
                          <Checkbox
                            aria-label={`Select ${m.id}`}
                            checked={sel.has(m.id)}
                            onCheckedChange={(v) => {
                              const n = new Set(sel);
                              if (v) n.add(m.id);
                              else n.delete(m.id);
                              setSel(n);
                            }}
                          />
                        </td>
                      ) : null}
                      <td>
                        <button className="id-chip text-primary hover:underline" onClick={() => openMatch(m.id)}>
                          {m.id}
                        </button>
                        <p className="text-caption text-muted-foreground">{RECON_LABEL[m.reconId]}</p>
                      </td>
                      <td className="max-w-[340px]">
                        <p className="truncate text-caption">{a?.text}</p>
                        <p className="text-caption text-muted-foreground">
                          {m.aIds.join(", ")} ↔ {m.bIds.length > 2 ? `${m.bIds.length} records` : m.bIds.join(", ")}
                        </p>
                      </td>
                      <td className="text-right font-medium"><Amount value={amountOf(m)} decimals /></td>
                      <td className="text-caption text-muted-foreground">{PASS_LABEL[m.pass]}</td>
                      <td>{m.breakType ? <BreakBadge type={m.breakType} /> : <span className="text-caption text-muted-foreground">—</span>}</td>
                      <td>
                        <Confidence value={m.confidence} />
                        {tab === "decided" ? <Badge variant={STATUS_BADGE[m.status].v} className="ml-1.5">{STATUS_BADGE[m.status].label}</Badge> : null}
                      </td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1">
                          <Tip content="Open explanation">
                            <Button size="xs" variant="ghost" onClick={() => openMatch(m.id)} aria-label="View" data-tour={i === 0 ? "open-match" : undefined}>
                              <Eye />
                            </Button>
                          </Tip>
                          {tab === "suggested" && canAct ? (
                            <Button size="xs" variant="outline" onClick={() => openMatch(m.id)}>
                              Review
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
        </DataTable>
      )}

      <ReasonDialog
        open={bulk === "accept"}
        onOpenChange={(o) => !o && setBulk(null)}
        title={`Accept ${sel.size} suggestions`}
        description="Each becomes a separate proposal for the checker, with this reason attached."
        confirmLabel={`Accept ${sel.size}`}
        presets={["Reviewed each: reference in narration, amount and date agree."]}
        onConfirm={(r) => {
          let n = 0;
          sel.forEach((id) => (acceptSuggestion(id, r).ok ? n++ : null));
          toast.success(`${n} suggestions sent for approval`);
          setSel(new Set());
          setBulk(null);
        }}
      />
      <ReasonDialog
        open={bulk === "reject"}
        onOpenChange={(o) => !o && setBulk(null)}
        title={`Reject ${sel.size} suggestions`}
        destructive
        confirmLabel={`Reject ${sel.size}`}
        onConfirm={(r) => {
          let n = 0;
          sel.forEach((id) => (rejectSuggestion(id, r).ok ? n++ : null));
          toast.success(`${n} suggestions rejected and moved to exceptions`);
          setSel(new Set());
          setBulk(null);
        }}
      />
    </div>
  );
}

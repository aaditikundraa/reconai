import * as React from "react";
import { toast } from "sonner";
import { Check, Eye, GitCompareArrows, Search, X } from "lucide-react";
import type { BreakType, Match, ReconId } from "@/lib/types";
import { BREAK_INFO, BREAK_TYPES, RECON_LABEL } from "@/lib/constants";
import { inr } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { useMe, useTxnMap } from "@/store/hooks";
import { BreakBadge, Confidence, EmptyState, PageHeader, Pager, ReasonDialog, usePagination } from "@/components/shared";
import { PASS_LABEL, STATUS_BADGE } from "@/components/MatchDrawer";
import { QuickStart } from "@/components/QuickStart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Checkbox, TabsList, TabsRoot, TabsTrigger, Tip } from "@/components/ui/misc";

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
      <TabsRoot value={tab} onValueChange={(v) => { setTab(v as Tab); setSel(new Set()); }}>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <TabsList>
            <TabsTrigger value="suggested">Suggested <Badge variant="default">{counts.suggested}</Badge></TabsTrigger>
            <TabsTrigger value="pending_approval">Awaiting checker <Badge variant="warning">{counts.pending_approval}</Badge></TabsTrigger>
            <TabsTrigger value="auto">Auto-matched <Badge variant="success">{counts.auto}</Badge></TabsTrigger>
            <TabsTrigger value="decided">Decided <Badge variant="secondary">{counts.decided}</Badge></TabsTrigger>
          </TabsList>
          <div className="relative ml-auto">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search id, ref, narration, amount" className="w-64 pl-8" />
          </div>
          <NativeSelect value={recon} onChange={(e) => setRecon(e.target.value as ReconId | "")} aria-label="Reconciliation">
            <option value="">All reconciliations</option>
            {(Object.keys(RECON_LABEL) as ReconId[]).map((r) => (
              <option key={r} value={r}>
                {RECON_LABEL[r]}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect value={bt} onChange={(e) => setBt(e.target.value as BreakType | "")} aria-label="Break type">
            <option value="">All break types</option>
            {BREAK_TYPES.map((b) => (
              <option key={b} value={b}>
                {BREAK_INFO[b].label}
              </option>
            ))}
          </NativeSelect>
        </div>
      </TabsRoot>

      {tab === "suggested" && sel.size > 0 && canAct ? (
        <div className="mb-3 flex items-center gap-2 rounded-lg border bg-accent/60 px-3 py-2 text-sm">
          <span className="font-medium">{sel.size} selected</span>
          <Button size="xs" variant="success" onClick={() => setBulk("accept")}>
            <Check /> Accept selected
          </Button>
          <Button size="xs" variant="outline" onClick={() => setBulk("reject")}>
            <X /> Reject selected
          </Button>
          <button className="ml-auto text-xs text-muted-foreground hover:underline" onClick={() => setSel(new Set())}>
            Clear
          </button>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState icon={GitCompareArrows} title={tab === "suggested" ? "No suggestions left to review" : "Nothing here"}>
          {tab === "suggested" ? "Every AI suggestion has been accepted or rejected. Accepted ones wait for a checker in the Approvals inbox." : "Try another tab or clear the filters."}
        </EmptyState>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-secondary/50 text-left text-xs text-muted-foreground">
                <tr>
                  {tab === "suggested" && canAct ? (
                    <th className="w-10 px-3 py-2.5">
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
                  <th className="px-3 py-2.5 font-medium">Match</th>
                  <th className="px-3 py-2.5 font-medium">Records</th>
                  <th className="px-3 py-2.5 text-right font-medium">Amount</th>
                  <th className="px-3 py-2.5 font-medium">Pass</th>
                  <th className="px-3 py-2.5 font-medium">Break type</th>
                  <th className="px-3 py-2.5 font-medium">Confidence</th>
                  <th className="px-3 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pg.slice.map((m, i) => {
                  const a = txns[m.aIds[0]];
                  return (
                    <tr key={m.id} className="border-t transition hover:bg-secondary/40" data-tour={i === 0 ? "first-match-row" : undefined}>
                      {tab === "suggested" && canAct ? (
                        <td className="px-3 py-2.5">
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
                      <td className="px-3 py-2.5">
                        <button className="font-mono text-xs font-medium text-primary hover:underline" onClick={() => openMatch(m.id)}>
                          {m.id}
                        </button>
                        <p className="text-[11px] text-muted-foreground">{RECON_LABEL[m.reconId]}</p>
                      </td>
                      <td className="max-w-[340px] px-3 py-2.5">
                        <p className="truncate text-xs">{a?.text}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {m.aIds.join(", ")} ↔ {m.bIds.length > 2 ? `${m.bIds.length} records` : m.bIds.join(", ")}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium num">{inr(amountOf(m))}</td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">{PASS_LABEL[m.pass]}</td>
                      <td className="px-3 py-2.5">{m.breakType ? <BreakBadge type={m.breakType} /> : <span className="text-xs text-muted-foreground">—</span>}</td>
                      <td className="px-3 py-2.5">
                        <Confidence value={m.confidence} />
                        {tab === "decided" ? <Badge variant={STATUS_BADGE[m.status].v} className="ml-1.5">{STATUS_BADGE[m.status].label}</Badge> : null}
                      </td>
                      <td className="px-3 py-2.5 text-right">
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
          </div>
          <div className="border-t px-3">
            <Pager {...pg} />
          </div>
        </Card>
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

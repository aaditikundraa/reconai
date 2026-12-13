import * as React from "react";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { Check, Pencil, Sparkles, X } from "lucide-react";
import type { Match, Txn } from "@/lib/types";
import { AUTO_MATCH_THRESHOLD, RECON_LABEL, SOURCE_LABEL } from "@/lib/constants";
import { explainMatch, scorePair } from "@/lib/matching/engine";
import { inr } from "@/lib/format";
import { userName } from "@/lib/constants";
import { buildContext, oppositeSource } from "@/lib/classifier";
import { useApp } from "@/store/useApp";
import { useMe, useTxnMap } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { BreakBadge, Confidence, ReasonDialog } from "./shared";
import { RecordCard, RESULT_LABEL, RESULT_STYLE } from "./RecordView";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Dialog, SheetContent } from "./ui/dialog";
import { AuditList } from "./AuditList";

export const PASS_LABEL: Record<Match["pass"], string> = {
  exact: "Exact (amount + reference)",
  fuzzy_ref: "Fuzzy reference",
  amount_date: "Amount + date window",
  custom_rule: "Custom rule",
  one_to_many: "One-to-many (subset-sum)",
  reversal: "Reversal pairing",
  manual: "Manual match",
};

export const STATUS_BADGE: Record<Match["status"], { label: string; v: "success" | "default" | "warning" | "danger" | "secondary" }> = {
  auto: { label: "Auto-matched", v: "success" },
  suggested: { label: "Suggested — needs decision", v: "default" },
  pending_approval: { label: "Pending checker approval", v: "warning" },
  accepted: { label: "Accepted", v: "success" },
  rejected: { label: "Rejected", v: "danger" },
  rolled_back: { label: "Rolled back with its run", v: "secondary" },
};

const BAR_COLOR = { match: "hsl(var(--success))", partial: "hsl(var(--warning))", mismatch: "hsl(var(--danger))", na: "hsl(var(--muted-foreground))" };

export function MatchExplain({ m, compact }: { m: Match; compact?: boolean }) {
  const txns = useTxnMap();
  const { score, explanation, a, b } = explainMatch(m, txns);
  const data = score.breakdown.map((f) => ({ field: f.field, points: f.points, rest: Math.max(0, f.weight - f.points), max: f.weight, result: f.result }));
  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-primary/25 bg-primary/5 p-4" data-tour="match-explanation">
        <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
          <Sparkles className="h-3.5 w-3.5" /> Why ReconAI matched these
        </p>
        <p className="text-[14px] leading-relaxed">{explanation}</p>
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold">Field-by-field comparison</p>
        <div className="overflow-hidden rounded-lg border">
          <div className="grid grid-cols-[110px_1fr_1fr_90px] bg-secondary/60 px-3 py-2 text-xs font-medium text-muted-foreground">
            <span>Field</span>
            <span>{a.length > 1 ? `${a.length} records` : SOURCE_LABEL[a[0]?.source]}</span>
            <span>{b.length > 1 ? `${b.length} records` : SOURCE_LABEL[b[0]?.source]}</span>
            <span className="text-right">Result</span>
          </div>
          {score.breakdown.map((f) => (
            <div key={f.field} className={cn("grid grid-cols-[110px_1fr_1fr_90px] items-start gap-x-2 border-t px-3 py-2 text-[13px]", f.result === "match" ? "bg-success/[0.04]" : f.result === "partial" ? "bg-warning/[0.06]" : f.result === "mismatch" ? "bg-danger/[0.05]" : "")}>
              <span className="font-medium">{f.field}</span>
              <span className={cn("break-all rounded border px-1.5 py-0.5 font-mono text-[12px]", RESULT_STYLE[f.result])}>{f.aValue}</span>
              <span className={cn("break-all rounded border px-1.5 py-0.5 font-mono text-[12px]", RESULT_STYLE[f.result])}>{f.bValue}</span>
              <span className="text-right">
                <span className={cn("rounded-full border px-1.5 py-0.5 text-[11px] font-medium", RESULT_STYLE[f.result])}>{RESULT_LABEL[f.result]}</span>
              </span>
              <span />
              <span className="col-span-3 pt-1 text-xs text-muted-foreground">{f.note}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1 text-sm font-semibold">Contribution to the {m.confidence}% score</p>
        <div className="h-[170px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
              <CartesianGrid horizontal={false} strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis type="number" domain={[0, 40]} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
              <YAxis type="category" dataKey="field" width={74} tick={{ fontSize: 12, fill: "hsl(var(--foreground))" }} />
              <RTooltip
                cursor={{ fill: "hsl(var(--secondary))" }}
                contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }}
                formatter={(v: number, n, p) => (n === "rest" ? [`${v} points not earned`, "Gap"] : [`${v} of ${(p.payload as { max: number }).max} points`, "Contribution"])}
              />
              <Bar dataKey="points" stackId="s" barSize={14}>
                {data.map((d) => (
                  <Cell key={d.field} fill={BAR_COLOR[d.result]} />
                ))}
              </Bar>
              <Bar dataKey="rest" stackId="s" fill="hsl(var(--secondary))" radius={[0, 4, 4, 0]} barSize={14} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {!compact ? (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2">
            {a.map((t) => (
              <RecordCard key={t.id} t={t} />
            ))}
          </div>
          <div className="max-h-[420px] space-y-2 overflow-y-auto scroll-thin">
            {b.map((t) => (
              <RecordCard key={t.id} t={t} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function MatchDrawer() {
  const drawer = useApp((s) => s.drawer);
  const close = useApp((s) => s.closeDrawer);
  const matches = useApp((s) => s.matches);
  const m = drawer?.type === "match" ? matches.find((x) => x.id === drawer.id) : undefined;
  return (
    <Dialog open={!!m} onOpenChange={(o) => !o && close()}>
      {m ? <MatchPanel m={m} /> : null}
    </Dialog>
  );
}

function MatchPanel({ m }: { m: Match }) {
  const me = useMe();
  const { acceptSuggestion, rejectSuggestion, editSuggestion, audit, proposals, txns: allTxns, matches } = useApp();
  const txns = useTxnMap();
  const [dlg, setDlg] = React.useState<"accept" | "reject" | "edit" | null>(null);
  const [editTarget, setEditTarget] = React.useState<string>();
  const prop = proposals.find((p) => p.matchId === m.id);
  const history = audit.filter((e) => e.entityId === m.id || (prop && e.entityId === prop.id));
  const canAct = m.status === "suggested" && me && me.role !== "controller";

  const candidates = React.useMemo(() => {
    if (dlg !== "edit") return [];
    const anchor = txns[m.aIds[0]];
    if (!anchor) return [];
    const ctx = buildContext(allTxns, matches);
    const other = oppositeSource(m.reconId, anchor.source);
    const used = new Set<string>();
    for (const x of matches) if (x.reconId === m.reconId && x.id !== m.id && x.status !== "rejected") [...x.aIds, ...x.bIds].forEach((id) => used.add(id));
    return ctx.bySource[other]
      .filter((t) => !used.has(t.id))
      .map((t) => ({ t, s: scorePair(anchor, t) }))
      .filter((c) => c.s.confidence >= 40)
      .sort((x, y) => y.s.confidence - x.s.confidence)
      .slice(0, 6) as { t: Txn; s: ReturnType<typeof scorePair> }[];
  }, [dlg, m, txns, allTxns, matches]);

  const done = (r: { ok: boolean; message: string }) => {
    if (r.ok) toast.success(r.message);
    else toast.error(r.message);
    setDlg(null);
  };

  return (
    <SheetContent
      title={
        <span className="flex flex-wrap items-center gap-2">
          Match {m.id} <Confidence value={m.confidence} /> <BreakBadge type={m.breakType} />
        </span>
      }
      description={
        <span className="flex flex-wrap items-center gap-2">
          {RECON_LABEL[m.reconId]} · {PASS_LABEL[m.pass]} <Badge variant={STATUS_BADGE[m.status].v}>{STATUS_BADGE[m.status].label}</Badge>
        </span>
      }
    >
      <div className="space-y-6 p-6">
        {canAct ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3" data-tour="match-actions">
            <p className="mr-auto text-sm text-muted-foreground">
              {m.confidence < AUTO_MATCH_THRESHOLD ? `Under ${AUTO_MATCH_THRESHOLD}% — ReconAI never auto-accepts this. Your call:` : "Decide:"}
            </p>
            <Button size="sm" variant="success" onClick={() => setDlg("accept")} data-tour="accept-match">
              <Check /> Accept
            </Button>
            <Button size="sm" variant="outline" onClick={() => setDlg("edit")}>
              <Pencil /> Edit
            </Button>
            <Button size="sm" variant="outline" className="text-danger" onClick={() => setDlg("reject")}>
              <X /> Reject
            </Button>
          </div>
        ) : null}
        {m.status === "pending_approval" && prop ? (
          <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
            Proposed by <b>{me?.id === prop.maker ? "you" : userName(prop.maker)}</b> ({prop.id}) · “{prop.reason}” — waiting for a checker.
          </p>
        ) : null}
        <MatchExplain m={m} />
        <div>
          <p className="mb-2 text-sm font-semibold">Audit history</p>
          <AuditList entries={history} empty={m.status === "auto" ? "Auto-matched by the engine during the run. No manual actions." : "No actions yet."} />
        </div>
      </div>

      <ReasonDialog
        open={dlg === "accept"}
        onOpenChange={(o) => !o && setDlg(null)}
        title={`Accept ${m.id}`}
        description="Accepting sends this match to a checker (maker-checker). It is not final until approved."
        confirmLabel="Accept & send for approval"
        presets={["Reference found in narration; amount and date agree.", "Fee/GST difference agrees with merchant MDR agreement.", "Timing difference — value date T+1 confirmed on statement."]}
        onConfirm={(r) => done(acceptSuggestion(m.id, r))}
      />
      <ReasonDialog
        open={dlg === "reject"}
        onOpenChange={(o) => !o && setDlg(null)}
        title={`Reject ${m.id}`}
        description="The records move to the exceptions queue with an AI root-cause hint."
        destructive
        confirmLabel="Reject suggestion"
        presets={["Different beneficiary on closer inspection.", "Amount difference not explained by fees."]}
        onConfirm={(r) => done(rejectSuggestion(m.id, r))}
      />
      <ReasonDialog
        open={dlg === "edit"}
        onOpenChange={(o) => {
          if (!o) {
            setDlg(null);
            setEditTarget(undefined);
          }
        }}
        title={`Edit ${m.id}`}
        description={`Pick a different counterpart for ${m.aIds[0]}. The edited match goes to a checker.`}
        confirmLabel={editTarget ? `Propose ${m.aIds[0]} ↔ ${editTarget}` : "Choose a counterpart"}
        onConfirm={(r) => (editTarget ? done(editSuggestion(m.id, editTarget, r)) : toast.error("Choose a counterpart first"))}
      >
        <div className="max-h-64 space-y-1.5 overflow-y-auto scroll-thin">
          {candidates.length === 0 ? <p className="text-sm text-muted-foreground">No other plausible counterparts are open.</p> : null}
          {candidates.map(({ t, s }) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setEditTarget(t.id)}
              className={cn("flex w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left text-sm hover:bg-secondary", editTarget === t.id && "border-primary bg-primary/5")}
            >
              <span className="font-mono text-xs">{t.id}</span>
              <span className="flex-1 truncate text-xs text-muted-foreground">{t.text}</span>
              <span className="num">{inr(t.amount)}</span>
              <Confidence value={s.confidence} />
            </button>
          ))}
        </div>
      </ReasonDialog>
    </SheetContent>
  );
}

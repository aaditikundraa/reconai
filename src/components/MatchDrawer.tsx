import * as React from "react";
import { toast } from "sonner";
import { Check, CheckCircle2, CircleDot, MinusCircle, Pencil, Sparkles, X, XCircle } from "lucide-react";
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
import { RecordCard, RESULT_LABEL } from "./RecordView";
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


export function MatchExplain({ m, compact }: { m: Match; compact?: boolean }) {
  const txns = useTxnMap();
  const { score, explanation, a, b } = explainMatch(m, txns);
  const data = score.breakdown.map((f) => ({ field: f.field, points: f.points, rest: Math.max(0, f.weight - f.points), max: f.weight, result: f.result }));
  const earned = score.breakdown.reduce((a, f) => a + f.points, 0);
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-5 rounded-xl border bg-card p-5">
        <div className="relative h-20 w-20 shrink-0">
          <svg viewBox="0 0 36 36" className="h-20 w-20 -rotate-90" aria-hidden>
            <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3" className="stroke-secondary" />
            <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(m.confidence / 100) * 97.4} 97.4`} className={m.confidence >= AUTO_MATCH_THRESHOLD ? "stroke-success" : m.confidence >= 80 ? "stroke-primary" : "stroke-warning"} />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-[22px] font-semibold tracking-tight num">{m.confidence}%</span>
        </div>
        <div className="min-w-0">
          <p className="text-caption font-medium text-muted-foreground">Match confidence</p>
          <p className="mt-0.5 text-section">
            {m.confidence >= AUTO_MATCH_THRESHOLD ? "High — auto-matched" : m.confidence >= 80 ? "Good — needs a human decision" : "Low — flagged high-risk"}
          </p>
          <p className="mt-1 text-caption text-muted-foreground num">
            {earned} of {score.breakdown.reduce((a, f) => a + f.weight, 0)} points · {score.breakdown.filter((f) => f.result === "match").length} of {score.breakdown.length} fields agree
          </p>
        </div>
      </div>

      <div className="rounded-xl border-l-[3px] border-primary bg-accent/60 px-4 py-3.5" data-tour="match-explanation">
        <p className="mb-1 flex items-center gap-1.5 text-caption font-semibold text-primary">
          <Sparkles className="h-3.5 w-3.5" /> Why ReconAI matched these
        </p>
        <p className="text-body leading-relaxed text-foreground">{explanation}</p>
      </div>

      <div>
        <p className="mb-2 text-section">Field-by-field comparison</p>
        <div className="overflow-hidden rounded-xl border">
          <div className="grid grid-cols-[28px_96px_1fr_1fr] gap-x-3 border-b bg-secondary/50 px-4 py-2 text-caption font-medium text-muted-foreground">
            <span aria-hidden />
            <span>Field</span>
            <span>{a.length > 1 ? `${a.length} records` : SOURCE_LABEL[a[0]?.source]}</span>
            <span>{b.length > 1 ? `${b.length} records` : SOURCE_LABEL[b[0]?.source]}</span>
          </div>
          {score.breakdown.map((f) => {
            const Icon = f.result === "match" ? CheckCircle2 : f.result === "partial" ? CircleDot : f.result === "mismatch" ? XCircle : MinusCircle;
            const tone = f.result === "match" ? "text-success" : f.result === "partial" ? "text-warning" : f.result === "mismatch" ? "text-danger" : "text-subtle";
            return (
              <div key={f.field} className="grid grid-cols-[28px_96px_1fr_1fr] items-start gap-x-3 border-b px-4 py-2.5 text-table last:border-b-0">
                <Icon className={cn("mt-0.5 h-4 w-4", tone)} aria-label={RESULT_LABEL[f.result]} />
                <span className="font-medium">
                  {f.field}
                  <span className={cn("block text-micro font-medium", tone)}>{RESULT_LABEL[f.result]}</span>
                </span>
                <span className="break-all font-mono text-[12px]">{f.aValue}</span>
                <span className="break-all font-mono text-[12px]">{f.bValue}</span>
                <span />
                <span className="col-span-3 pt-1 text-caption text-muted-foreground">{f.note}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <p className="mb-3 text-section">Contribution to the {m.confidence}% score</p>
        <div className="space-y-2.5">
          {data.map((d) => (
            <div key={d.field} className="grid grid-cols-[96px_1fr_72px] items-center gap-3 text-table">
              <span className="text-muted-foreground">{d.field}</span>
              <span className="relative h-2 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${d.points} of ${d.max} points`}>
                <span className="absolute inset-y-0 left-0 rounded-full bg-primary transition-[width] duration-500" style={{ width: `${(d.points / Math.max(1, d.max)) * 100}%`, opacity: d.result === "match" ? 1 : 0.55 }} />
              </span>
              <span className="text-right num">
                <span className="font-medium">{d.points}</span>
                <span className="text-subtle"> / {d.max}</span>
              </span>
            </div>
          ))}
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
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 pl-4" data-tour="match-actions">
            <p className="mr-auto text-table text-muted-foreground">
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
          <p className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-table">
            Proposed by <b>{me?.id === prop.maker ? "you" : userName(prop.maker)}</b> ({prop.id}) · “{prop.reason}” — waiting for a checker.
          </p>
        ) : null}
        <MatchExplain m={m} />
        <div>
          <p className="mb-2 text-section">Audit history</p>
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

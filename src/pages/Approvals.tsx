import * as React from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AlertOctagon, Check, CheckCheck, Eye, Lock, ShieldCheck, X } from "lucide-react";
import type { Proposal } from "@/lib/types";
import { userName, FINANCE_WRITE_OFF_LIMIT } from "@/lib/constants";
import { canApprove, isHighRisk, needsFinance, riskReasons } from "@/lib/approvals";
import { fmtDateTime, inr } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { useMe } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { Amount, Avatar, ConfidencePill, EmptyState, PageHeader, ReasonDialog, StatusBadge, ViewTabs } from "@/components/shared";
import { MatchExplain } from "@/components/MatchDrawer";
import { QuickStart } from "@/components/QuickStart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Checkbox, Tip } from "@/components/ui/misc";

type Tab = "mine" | "all" | "mine_made" | "decided";

const TYPE_LABEL: Record<Proposal["type"], string> = { match: "Match", write_off: "Write-off", rule: "Rule go-live", run_rollback: "Run rollback", escalation_matrix: "Escalation matrix", process: "New process" };

export default function Approvals() {
  const me = useMe();
  const { proposals, hasRun, approve, reject, bulkApprove, matches, openException, openMatch } = useApp();
  const [tab, setTab] = React.useState<Tab>(me?.role === "analyst" ? "mine_made" : "mine");
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [rejecting, setRejecting] = React.useState<Proposal>();
  const [viewing, setViewing] = React.useState<Proposal>();
  const [focus, setFocus] = React.useState<string>();

  const open = proposals.filter((p) => p.status === "pending" || p.status === "pending_finance");
  const lists: Record<Tab, Proposal[]> = {
    mine: open.filter((p) => canApprove(p, me).ok),
    all: open,
    mine_made: proposals.filter((p) => p.maker === me?.id),
    decided: proposals.filter((p) => p.status === "approved" || p.status === "rejected"),
  };
  const rows = [...lists[tab]].sort((a, b) => (a.status === "pending_finance" ? -1 : 0) - (b.status === "pending_finance" ? -1 : 0) || b.createdAt.localeCompare(a.createdAt));
  const mineRef = React.useRef(lists.mine);
  mineRef.current = lists.mine;
  React.useEffect(() => {
    // Guided tour: "Do it for me" selects everything waiting for me, high-risk included, to show the bulk-approve block.
    const h = () => {
      setTab("mine");
      setSel(new Set(mineRef.current.map((p) => p.id)));
    };
    window.addEventListener("reconai:select-all-approvals", h);
    return () => window.removeEventListener("reconai:select-all-approvals", h);
  }, []);
  const selected = rows.filter((p) => sel.has(p.id));
  const selHigh = selected.filter(isHighRisk);

  if (!hasRun && proposals.length === 0) return <QuickStart title="Approvals" />;

  const act = (r: { ok: boolean; message: string }) => (r.ok ? toast.success : toast.error)(r.message);
  const selectable = (p: Proposal) => canApprove(p, me).ok;
  const current = rows.find((p) => p.id === focus) ?? rows[0];

  const Detail = ({ p }: { p: Proposal }) => {
    const chk = canApprove(p, me);
    const high = isHighRisk(p);
    const decided = p.status === "approved" || p.status === "rejected";
    return (
      <div className="rounded-xl border bg-card lg:sticky lg:top-20" aria-live="polite">
        <div className="flex items-start gap-3 border-b px-6 py-5">
          <Avatar userId={p.maker} size={36} className="ring-0" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="id-chip">{p.id}</span>
              <Badge variant={p.type === "write_off" || p.type === "run_rollback" ? "danger" : p.type === "match" ? "default" : "secondary"}>{TYPE_LABEL[p.type]}</Badge>
              {high ? <Badge variant="danger"><AlertOctagon className="h-3 w-3" /> High risk</Badge> : <Badge variant="success">Low risk</Badge>}
            </div>
            <h2 className="mt-2 text-section">{p.description}</h2>
            <p className="mt-0.5 text-caption text-muted-foreground">
              Proposed by {userName(p.maker)} · {fmtDateTime(p.createdAt)}
            </p>
          </div>
          {p.amount ? <Amount value={p.amount} className="text-[22px] font-semibold tracking-tight" /> : null}
        </div>
        <div className="space-y-5 px-6 py-5">
          <div>
            <p className="text-caption font-medium text-muted-foreground">Maker's reason</p>
            <p className="mt-1 border-l-2 pl-3 text-body">“{p.reason}”</p>
          </div>
          {high ? (
            <div>
              <p className="text-caption font-medium text-muted-foreground">Why it's high risk</p>
              <ul className="mt-1 space-y-1 text-table">
                {riskReasons(p).map((r) => (
                  <li key={r} className="flex items-center gap-2"><AlertOctagon className="h-3.5 w-3.5 text-danger" /> {r}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {p.confidence !== undefined ? <span className="flex items-center gap-1.5 text-caption text-muted-foreground">AI confidence <ConfidencePill value={p.confidence} /></span> : null}
            {needsFinance(p) ? <Badge variant="warning">2-stage: checker → Finance (&gt; {inr(FINANCE_WRITE_OFF_LIMIT, { decimals: false })})</Badge> : null}
            {p.status === "pending_finance" ? <Badge variant="warning">Stage 2 · awaiting Finance Controller</Badge> : null}
            {p.approvals.map((a) => (
              <Badge key={a.at} variant="success"><Check className="h-3 w-3" /> {userName(a.by)} ({a.stage})</Badge>
            ))}
            {p.rejection ? <span className="text-table text-danger">Rejected by {userName(p.rejection.by)}: “{p.rejection.reason}”</span> : null}
          </div>
          {!chk.ok && !decided ? (
            <p className="flex items-center gap-1.5 rounded-lg bg-secondary px-3 py-2 text-caption text-muted-foreground">
              <Lock className="h-3.5 w-3.5" /> {chk.reason}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t bg-secondary/30 px-6 py-3">
          <Button size="sm" variant="ghost" onClick={() => (p.matchId ? setViewing(p) : p.exceptionIds[0] ? openException(p.exceptionIds[0]) : setViewing(p))}>
            <Eye /> Review evidence
          </Button>
          {!decided ? (
            <div className="ml-auto flex items-center gap-2">
              <Tip content={chk.ok ? "" : chk.reason}>
                <span>
                  <Button size="sm" variant="outline" className="text-danger" disabled={!chk.ok} onClick={() => setRejecting(p)}>
                    <X /> Reject
                  </Button>
                </span>
              </Tip>
              <Tip content={chk.ok ? (needsFinance(p) && p.status === "pending" ? "Approve stage 1 — then routed to the Finance Controller" : "Approve") : chk.reason}>
                <span data-tour={p.type === "write_off" && p.amount === 300000 ? "approve-300k" : p.type === "run_rollback" ? "approve-rollback" : undefined}>
                  <Button size="sm" variant="success" disabled={!chk.ok} onClick={() => act(approve(p.id))}>
                    {chk.ok ? <Check /> : <Lock />} Approve
                  </Button>
                </span>
              </Tip>
            </div>
          ) : (
            <StatusBadge status={p.status === "approved" ? "approved" : "rejected"} className="ml-auto" />
          )}
        </div>
      </div>
    );
  };

  return (
    <div>
      <PageHeader
        title="Approvals"
        description="Maker-checker: every manual match, write-off and rule change needs a second person. High-risk items can't be bulk-approved."
        why={"Keshav: “1–2 hours a day approving, sometimes in bulk due to pressure.”"}
      />
      <ViewTabs
        value={tab}
        onChange={(v) => { setTab(v); setSel(new Set()); setFocus(undefined); }}
        views={[
          { key: "mine" as Tab, label: "Waiting for me", count: lists.mine.length },
          { key: "all" as Tab, label: "All pending", count: lists.all.length },
          { key: "mine_made" as Tab, label: "My proposals", count: lists.mine_made.length },
          { key: "decided" as Tab, label: "Decided", count: lists.decided.length },
        ]}
      />
      {tab === "mine" && rows.length ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-table text-muted-foreground num">{selected.length ? `${selected.length} selected` : "Select items to approve in bulk"}</span>
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setSel(new Set(rows.filter((p) => !isHighRisk(p)).map((p) => p.id)))}>
              Select all low-risk
            </Button>
            <Tip content={selHigh.length ? `Blocked: ${selHigh.map((p) => p.id).join(", ")} ${selHigh.length > 1 ? "are" : "is"} high-risk (over ₹1 L, under 80% confidence, or a write-off) and must be reviewed individually.` : selected.length ? `Approve ${selected.length} low-risk item(s)` : "Select items first"}>
              <span data-tour="bulk-approve">
                <Button
                  size="sm"
                  disabled={!selected.length || selHigh.length > 0}
                  onClick={() => {
                    act(bulkApprove(selected.map((p) => p.id)));
                    setSel(new Set());
                  }}
                >
                  {selHigh.length ? <Lock /> : <CheckCheck />} Bulk approve {selected.length ? `(${selected.length})` : ""}
                </Button>
              </span>
            </Tip>
          </div>
        </div>
      ) : null}
      <div className="mt-4" />

      {selHigh.length > 0 ? (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-danger/25 bg-danger/[0.06] px-4 py-3 text-table" data-tour="bulk-blocked" role="alert">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-danger/10 text-danger">
            <Lock className="h-4 w-4" />
          </span>
          <span>
            <b className="block text-body text-danger">Bulk approve is blocked</b>
            <span className="text-muted-foreground">{selHigh.length} selected item{selHigh.length > 1 ? "s are" : " is"} high-risk ({selHigh.map((p) => `${p.id}: ${riskReasons(p).map((r) => r[0].toLowerCase() + r.slice(1)).join(", ")}`).join("; ")}). Review and approve {selHigh.length > 1 ? "them" : "it"} one by one.</span>
          </span>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState icon={ShieldCheck} title={tab === "mine" ? "Nothing is waiting for you" : "Nothing here"}>
          {tab === "mine"
            ? me?.role === "analyst"
              ? "Analysts are makers — your proposals show under “My proposals”. Switch to Keshav (top-right) to approve them."
              : me?.role === "controller"
                ? "Write-offs above ₹1 L reach you after the Recon Manager approves them, as do matching-rule go-lives."
                : "All caught up."
            : "No proposals in this view."}
        </EmptyState>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div className="overflow-hidden rounded-xl border bg-card" role="listbox" aria-label="Proposals">
            {rows.map((p) => {
              const high = isHighRisk(p);
              const isFocus = current?.id === p.id;
              return (
                <div
                  key={p.id}
                  role="option"
                  aria-selected={isFocus}
                  tabIndex={0}
                  onClick={() => setFocus(p.id)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setFocus(p.id))}
                  className={cn("relative flex cursor-pointer gap-3 border-b px-4 py-3.5 transition-colors last:border-b-0 hover:bg-secondary/60 focus-visible:ring-inset", isFocus && "bg-accent/60 hover:bg-accent/60")}
                  data-tour={p.type === "write_off" && p.amount === 300000 ? "approval-300k" : undefined}
                >
                  {isFocus ? <span className="absolute inset-y-0 left-0 w-[3px] bg-primary" aria-hidden /> : null}
                  {tab === "mine" ? (
                    <span onClick={(e) => e.stopPropagation()} className="pt-0.5">
                      <Checkbox
                        aria-label={`Select ${p.id}`}
                        disabled={!selectable(p)}
                        checked={sel.has(p.id)}
                        onCheckedChange={(v) => { const n = new Set(sel); if (v) n.add(p.id); else n.delete(p.id); setSel(n); }}
                      />
                    </span>
                  ) : null}
                  <Avatar userId={p.maker} size={28} className="ring-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="id-chip">{p.id}</span>
                      <span className="text-caption text-muted-foreground">{TYPE_LABEL[p.type]}</span>
                      <span className="ml-auto">{p.amount ? <Amount value={p.amount} short className="text-table font-semibold" /> : null}</span>
                    </div>
                    <p className="mt-1 truncate text-table font-medium">{p.description}</p>
                    <p className="mt-0.5 truncate text-caption text-muted-foreground">
                      {userName(p.maker).split(" ")[0]} · “{p.reason}”
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {high ? <Badge variant="danger"><AlertOctagon className="h-3 w-3" /> High risk</Badge> : <Badge variant="success">Low risk</Badge>}
                      {p.status === "pending_finance" ? <StatusBadge status="pending">Stage 2 · Finance</StatusBadge> : p.status === "pending" ? <StatusBadge status="pending" /> : <StatusBadge status={p.status === "approved" ? "approved" : "rejected"} />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {current ? Detail({ p: current }) : null}
        </div>
      )}

      <ReasonDialog
        open={!!rejecting}
        onOpenChange={(o) => !o && setRejecting(undefined)}
        title={`Reject ${rejecting?.id}`}
        destructive
        confirmLabel="Reject & return to maker"
        presets={["Evidence insufficient — attach remitter confirmation.", "Amount difference not explained by fee schedule."]}
        onConfirm={(r) => {
          if (rejecting) act(reject(rejecting.id, r));
          setRejecting(undefined);
        }}
      />
      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(undefined)}>
        <DialogContent wide>
          <DialogHeader>
            <DialogTitle>{viewing?.id} · {viewing?.description}</DialogTitle>
            <DialogDescription>Proposed by {userName(viewing?.maker)} — “{viewing?.reason}”</DialogDescription>
          </DialogHeader>
          {viewing?.matchId && matches.find((x) => x.id === viewing.matchId) ? (
            <>
              <MatchExplain m={matches.find((x) => x.id === viewing.matchId)!} />
              <Button variant="outline" onClick={() => { openMatch(viewing.matchId!); setViewing(undefined); }}>Open full match panel</Button>
            </>
          ) : viewing?.type === "run_rollback" ? (
            <p className="text-body">
              Approving returns every match from <b>{viewing.runId}</b> to unmatched, raises exceptions for the freed records and recalculates the dashboards. See the{" "}
              <Link className="text-primary underline" to="/runs" onClick={() => setViewing(undefined)}>Run history</Link> for the run's statistics.
            </p>
          ) : viewing?.type === "process" ? (
            <p className="text-body">
              See the definition, sample-file test and match rate on the <Link className="text-primary underline" to="/processes" onClick={() => setViewing(undefined)}>Processes</Link> page. Once approved it goes live and appears in the Operations process grid.
            </p>
          ) : viewing?.type === "escalation_matrix" ? (
            <p className="text-body">
              Proposed matrix: <b>{viewing.description.replace(/^Change escalation matrix — /, "")}</b>. Compare it with the current one on{" "}
              <Link className="text-primary underline" to="/settings/escalation" onClick={() => setViewing(undefined)}>Settings → Escalation matrix</Link>.
            </p>
          ) : viewing?.type === "rule" ? (
            <p className="text-body">Open the <Link className="text-primary underline" to="/rules" onClick={() => setViewing(undefined)}>Rule sandbox</Link> to see the rule's conditions, backtest and version history.</p>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

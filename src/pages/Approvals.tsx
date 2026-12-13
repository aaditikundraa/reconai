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
import { Avatar, Confidence, EmptyState, PageHeader, ReasonDialog } from "@/components/shared";
import { MatchExplain } from "@/components/MatchDrawer";
import { QuickStart } from "@/components/QuickStart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Checkbox, TabsList, TabsRoot, TabsTrigger, Tip } from "@/components/ui/misc";

type Tab = "mine" | "all" | "mine_made" | "decided";

const TYPE_LABEL: Record<Proposal["type"], string> = { match: "Match", write_off: "Write-off", rule: "Rule go-live", run_rollback: "Run rollback", escalation_matrix: "Escalation matrix", process: "New process" };

export default function Approvals() {
  const me = useMe();
  const { proposals, hasRun, approve, reject, bulkApprove, matches, openException, openMatch } = useApp();
  const [tab, setTab] = React.useState<Tab>(me?.role === "analyst" ? "mine_made" : "mine");
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [rejecting, setRejecting] = React.useState<Proposal>();
  const [viewing, setViewing] = React.useState<Proposal>();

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

  return (
    <div>
      <PageHeader
        title="Approvals"
        description="Maker-checker: every manual match, write-off and rule change needs a second person. High-risk items can't be bulk-approved."
        why={"Keshav: “1–2 hours a day approving, sometimes in bulk due to pressure.”"}
      />
      <TabsRoot value={tab} onValueChange={(v) => { setTab(v as Tab); setSel(new Set()); }}>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <TabsList>
            <TabsTrigger value="mine">Waiting for me <Badge>{lists.mine.length}</Badge></TabsTrigger>
            <TabsTrigger value="all">All pending <Badge variant="secondary">{lists.all.length}</Badge></TabsTrigger>
            <TabsTrigger value="mine_made">My proposals <Badge variant="secondary">{lists.mine_made.length}</Badge></TabsTrigger>
            <TabsTrigger value="decided">Decided <Badge variant="secondary">{lists.decided.length}</Badge></TabsTrigger>
          </TabsList>
          {tab === "mine" && rows.length ? (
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
          ) : null}
        </div>
      </TabsRoot>

      {selHigh.length > 0 ? (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger" data-tour="bulk-blocked">
          <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <b>Bulk approve is blocked</b> — {selHigh.length} selected item{selHigh.length > 1 ? "s are" : " is"} high-risk ({selHigh.map((p) => `${p.id}: ${riskReasons(p).map((r) => r[0].toLowerCase() + r.slice(1)).join(", ")}`).join("; ")}). Review and approve {selHigh.length > 1 ? "them" : "it"} one by one.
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
        <div className="space-y-2.5">
          {rows.map((p) => {
            const chk = canApprove(p, me);
            const high = isHighRisk(p);
            const m = p.matchId ? matches.find((x) => x.id === p.matchId) : undefined;
            const decided = p.status === "approved" || p.status === "rejected";
            return (
              <Card key={p.id} className={cn("p-4 transition", sel.has(p.id) && "ring-2 ring-primary/40")} data-tour={p.type === "write_off" && p.amount === 300000 ? "approval-300k" : undefined}>
                <div className="flex flex-wrap items-start gap-3">
                  {tab === "mine" ? (
                    <Checkbox
                      className="mt-1"
                      aria-label={`Select ${p.id}`}
                      disabled={!selectable(p)}
                      checked={sel.has(p.id)}
                      onCheckedChange={(v) => { const n = new Set(sel); if (v) n.add(p.id); else n.delete(p.id); setSel(n); }}
                    />
                  ) : null}
                  <Avatar userId={p.maker} size={34} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">{p.id}</span>
                      <Badge variant={p.type === "write_off" || p.type === "run_rollback" ? "danger" : p.type === "match" ? "default" : "secondary"}>{TYPE_LABEL[p.type]}</Badge>
                      <span className="font-medium">{p.description}</span>
                    </div>
                    <p className="mt-1 text-sm">
                      <span className="text-muted-foreground">{userName(p.maker)} · {fmtDateTime(p.createdAt)} · </span>“{p.reason}”
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      {p.amount ? <span className="rounded-md bg-secondary px-2 py-0.5 font-semibold num">{inr(p.amount)}</span> : null}
                      {p.confidence !== undefined ? <span className="flex items-center gap-1 text-muted-foreground">AI <Confidence value={p.confidence} /></span> : null}
                      {high ? (
                        <Tip content={riskReasons(p).join(" · ")}>
                          <span><Badge variant="danger"><AlertOctagon className="h-3 w-3" /> High risk</Badge></span>
                        </Tip>
                      ) : (
                        <Badge variant="success">Low risk</Badge>
                      )}
                      {needsFinance(p) ? <Badge variant="warning">2-stage: checker → Finance (&gt; {inr(FINANCE_WRITE_OFF_LIMIT, { decimals: false })})</Badge> : null}
                      {p.status === "pending_finance" ? <Badge variant="warning">Stage 2 · awaiting Finance Controller</Badge> : null}
                      {p.approvals.map((a) => (
                        <Badge key={a.at} variant="success"><Check className="h-3 w-3" /> {userName(a.by)} ({a.stage})</Badge>
                      ))}
                      {decided ? <Badge variant={p.status === "approved" ? "success" : "danger"}>{p.status}</Badge> : null}
                      {p.rejection ? <span className="text-danger">Rejected by {userName(p.rejection.by)}: “{p.rejection.reason}”</span> : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => (p.matchId ? setViewing(p) : p.exceptionIds[0] ? openException(p.exceptionIds[0]) : setViewing(p))}>
                      <Eye /> Review
                    </Button>
                    {!decided ? (
                      <>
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
                      </>
                    ) : null}
                  </div>
                </div>
                {!chk.ok && !decided && p.maker === me?.id ? (
                  <p className="mt-3 flex items-center gap-1.5 rounded-md bg-secondary px-2.5 py-1.5 text-xs text-muted-foreground">
                    <Lock className="h-3.5 w-3.5" /> {chk.reason}
                  </p>
                ) : null}
                {m ? <p className="sr-only">{m.id}</p> : null}
              </Card>
            );
          })}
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
            <p className="text-sm">
              Approving returns every match from <b>{viewing.runId}</b> to unmatched, raises exceptions for the freed records and recalculates the dashboards. See the{" "}
              <Link className="text-primary underline" to="/runs" onClick={() => setViewing(undefined)}>Run history</Link> for the run's statistics.
            </p>
          ) : viewing?.type === "process" ? (
            <p className="text-sm">
              See the definition, sample-file test and match rate on the <Link className="text-primary underline" to="/processes" onClick={() => setViewing(undefined)}>Processes</Link> page. Once approved it goes live and appears in the Operations process grid.
            </p>
          ) : viewing?.type === "escalation_matrix" ? (
            <p className="text-sm">
              Proposed matrix: <b>{viewing.description.replace(/^Change escalation matrix — /, "")}</b>. Compare it with the current one on{" "}
              <Link className="text-primary underline" to="/settings/escalation" onClick={() => setViewing(undefined)}>Settings → Escalation matrix</Link>.
            </p>
          ) : viewing?.type === "rule" ? (
            <p className="text-sm">Open the <Link className="text-primary underline" to="/rules" onClick={() => setViewing(undefined)}>Rule sandbox</Link> to see the rule's conditions, backtest and version history.</p>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

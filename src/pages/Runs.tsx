import * as React from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { History, Lock, Play, RotateCcw, Undo2 } from "lucide-react";
import type { RunRecord } from "@/lib/types";
import { canProposeRollback, rolledBackThisWeek } from "@/lib/runs";
import { userName } from "@/lib/constants";
import { fmtDate, fmtDateTime, pct } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { useMe } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { Avatar, Kpi, PageHeader, ReasonDialog } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tip } from "@/components/ui/misc";

const STATUS: Record<RunRecord["status"], { label: string; v: "success" | "warning" | "secondary" | "danger" }> = {
  active: { label: "Active", v: "success" },
  superseded: { label: "Superseded", v: "secondary" },
  rollback_pending: { label: "Rollback pending", v: "warning" },
  rolled_back: { label: "Rolled back", v: "danger" },
};

export default function Runs() {
  const me = useMe();
  const { runs, proposeRunRollback, runReconciliation, hasRun } = useApp();
  const [rolling, setRolling] = React.useState<RunRecord>();
  const sorted = [...runs].sort((a, b) => b.ranAt.localeCompare(a.ranAt));
  const active = runs.find((r) => r.status === "active" || r.status === "rollback_pending");
  const week = rolledBackThisWeek(runs);
  const canRun = me && me.role !== "controller";

  return (
    <div>
      <PageHeader
        title="Run history"
        description="Every reconciliation run with who ran it and what it produced. A bad run can be rolled back as a whole — proposed by a maker, approved by a checker."
        why={"Keshav: “If a wrong rule or a duplicate file slips into a run, I need to undo the whole run — not 600 matches one by one.”"}
      >
        {hasRun ? (
          <Tip content={canRun ? "Starts a new run on the loaded files" : "Finance views runs; analysts and managers run them"}>
            <span>
              <Button variant="outline" disabled={!canRun} onClick={() => { const s = runReconciliation(); toast.success(`New run complete — ${pct(s.matchRate)} match rate`); }}>
                <Play /> Run again
              </Button>
            </span>
          </Tip>
        ) : null}
      </PageHeader>

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Runs on record" value={runs.length} icon={History} sub={`${runs.filter((r) => r.businessDate === "2026-12-10").length} for today's business date`} />
        <Kpi label="Current run" value={active?.id ?? "—"} icon={Play} tone={active ? "good" : "warn"} sub={active ? `${pct(active.stats.matchRate)} match · ${pct(active.stats.autoRate)} auto` : "Run reconciliation from the Workbench"} />
        <Kpi label="Rolled back this week" value={week.length} icon={Undo2} tone={week.length ? "warn" : "default"} sub={week.map((r) => r.id).join(", ") || "none"} />
        <Kpi label="Rollbacks pending" value={runs.filter((r) => r.status === "rollback_pending").length} icon={RotateCcw} sub="Approved in the Approvals inbox" />
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">Run</th>
                <th className="px-3 py-2.5 font-medium">Ran at</th>
                <th className="px-3 py-2.5 font-medium">Ran by</th>
                <th className="px-3 py-2.5 text-right font-medium">Records</th>
                <th className="px-3 py-2.5 text-right font-medium">Matched</th>
                <th className="px-3 py-2.5 text-right font-medium">Exceptions</th>
                <th className="px-3 py-2.5 text-right font-medium">Auto-match %</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const chk = canProposeRollback(r, me);
                return (
                  <React.Fragment key={r.id}>
                    <tr className={cn("border-t", r.status === "rolled_back" && "bg-danger/[0.03]")} data-tour={r.status === "active" ? "active-run" : undefined}>
                      <td className="px-3 py-2.5">
                        <span className="font-mono text-xs font-medium">{r.id}</span>
                        <p className="text-[11px] text-muted-foreground">Business date {fmtDate(r.businessDate)}{r.rerunOf ? ` · re-run of ${r.rerunOf}` : ""}</p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs">{fmtDateTime(r.ranAt)}</td>
                      <td className="px-3 py-2.5">
                        <span className="flex items-center gap-1.5 text-xs">
                          <Avatar userId={r.by} size={22} /> <span className="whitespace-nowrap">{userName(r.by)}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right num">{r.stats.totalRecords.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2.5 text-right num">{r.stats.matched.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2.5 text-right num">{r.stats.exceptions}</td>
                      <td className="px-3 py-2.5 text-right font-medium num">{pct(r.stats.autoRate)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <Badge variant={STATUS[r.status].v}>{STATUS[r.status].label}</Badge>
                        {r.dayClosed ? (
                          <Tip content="Business day closed — read-only">
                            <Lock className="ml-1.5 inline h-3.5 w-3.5 text-muted-foreground" />
                          </Tip>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="flex justify-end gap-1.5">
                          {r.status === "rolled_back" && !r.dayClosed ? (
                            <Tip content={canRun ? "Run reconciliation again on the same files" : "Analysts and managers run reconciliations"}>
                              <span>
                                <Button size="xs" variant="outline" disabled={!canRun} onClick={() => { const s = runReconciliation({ rerunOf: r.id }); toast.success(`Re-run complete — ${pct(s.matchRate)} match rate`); }} data-tour="rerun">
                                  <Play /> Re-run
                                </Button>
                              </span>
                            </Tip>
                          ) : null}
                          {r.status === "rollback_pending" ? (
                            <Link to="/approvals" className="text-xs text-warning underline">
                              {r.rollback?.proposalId} awaiting checker
                            </Link>
                          ) : null}
                          {r.status === "active" ? (
                            <Tip content={chk.ok ? "Propose returning every match of this run to unmatched" : chk.reason}>
                              <span>
                                <Button size="xs" variant="outline" className="text-danger" disabled={!chk.ok} onClick={() => setRolling(r)} data-tour="propose-rollback">
                                  <Undo2 /> Roll back
                                </Button>
                              </span>
                            </Tip>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                    {r.rollback ? (
                      <tr className={cn(r.status === "rolled_back" && "bg-danger/[0.03]")}>
                        <td colSpan={9} className="px-3 pb-2.5 pt-0 text-xs text-muted-foreground">
                          <Undo2 className="mr-1 inline h-3 w-3" />
                          {r.status === "rolled_back" ? "Rolled back" : "Rollback proposed"} — “{r.rollback.reason}” · proposed by {userName(r.rollback.requestedBy)} ({r.rollback.proposalId})
                          {r.rollback.approvedBy ? ` · approved by ${userName(r.rollback.approvedBy)} ${fmtDateTime(r.rollback.approvedAt!)}` : ""}
                          {r.rollback.matchesReleased !== undefined ? ` · ${r.rollback.matchesReleased} matches released, ${r.rollback.exceptionsRaised} exceptions raised` : ""}
                        </td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="mt-3 text-xs text-muted-foreground">Runs from closed business days are locked. Re-running today replaces today's matches; the earlier run stays here as “Superseded”.</p>

      <ReasonDialog
        open={!!rolling}
        onOpenChange={(o) => !o && setRolling(undefined)}
        title={`Roll back ${rolling?.id}`}
        destructive
        description={
          <span>
            Every match from this run ({rolling?.stats.matched.toLocaleString("en-IN")} matched records) returns to unmatched once a checker approves. Dashboards are recalculated and the reason goes to the audit trail.
          </span>
        }
        confirmLabel="Send rollback for approval"
        presets={["Wrong GL extract loaded — every GL match in this run is unreliable.", "A matching rule went live by mistake; undo its matches and re-run."]}
        onConfirm={(reason) => {
          if (!rolling) return;
          const res = proposeRunRollback(rolling.id, reason);
          (res.ok ? toast.success : toast.error)(res.message);
          if (res.ok) setRolling(undefined);
        }}
      />
    </div>
  );
}

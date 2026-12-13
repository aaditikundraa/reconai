import { Link } from "react-router-dom";
import { Boxes, Clock, Plus, ShieldCheck, Timer } from "lucide-react";
import { SOURCE_NAME, type ProcessDef } from "@/lib/processes";
import { PROCESS_MAP, userName } from "@/lib/constants";
import { fmtDate, pct } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { useMe } from "@/store/hooks";
import { PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tip } from "@/components/ui/misc";

export const PROCESS_STATUS: Record<ProcessDef["status"], { label: string; v: "success" | "warning" | "secondary" | "danger" }> = {
  live: { label: "Live", v: "success" },
  pending: { label: "Awaiting approval", v: "warning" },
  draft: { label: "Draft", v: "secondary" },
  rejected: { label: "Rejected", v: "danger" },
};

export default function Processes() {
  const me = useMe();
  const processes = useApp((s) => s.processes);
  const canCreate = me && me.role !== "controller";
  return (
    <div>
      <PageHeader
        title="Processes"
        description="Every reconciliation the team runs: its sources, matching keys, tolerances, SLA and owner. New ones go live only after a checker approves them."
        why={"Keshav: “Adding a new product means a ticket to IT and a six-week wait. I want to set it up myself — safely.”"}
      >
        <Tip content={canCreate ? "Four steps plus a test on the sample files" : "Analysts and managers configure processes; Finance approves them"}>
          <span>
            {canCreate ? (
              <Button asChild data-tour="new-process">
                <Link to="/processes/new">
                  <Plus /> New process
                </Link>
              </Button>
            ) : (
              <Button disabled>
                <Plus /> New process
              </Button>
            )}
          </span>
        </Tip>
      </PageHeader>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {processes.map((p) => (
          <Card key={p.id} className="flex flex-col p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{p.name}</p>
                <p className="text-xs text-muted-foreground">
                  {p.id} · {p.type === "three_way" ? "Three-way" : "Two-way"} · {p.prebuilt ? "pre-built" : `by ${userName(p.createdBy)}`}
                </p>
              </div>
              <Badge variant={PROCESS_STATUS[p.status].v}>{PROCESS_STATUS[p.status].label}</Badge>
            </div>
            <p className="mt-3 text-sm">{p.sources.map((s) => SOURCE_NAME[s.source]).join(" ↔ ")}</p>
            <p className="text-xs text-muted-foreground">{p.sources.map((s) => s.template).join(" · ")}</p>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
              {p.rails.map((r) => (
                <span key={r} className="rounded-full border px-2 py-0.5">{PROCESS_MAP[r].short}</span>
              ))}
              <span className="rounded-full bg-secondary px-2 py-0.5">±₹{p.keys.amountTol.toLocaleString("en-IN")}</span>
              <span className="rounded-full bg-secondary px-2 py-0.5">±{p.keys.dateTol} d</span>
              <span className="rounded-full bg-secondary px-2 py-0.5">ref {p.keys.refMode}</span>
            </div>
            <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> SLA {p.slaDays} d</span>
              <span className="flex items-center gap-1"><Timer className="h-3.5 w-3.5" /> cut-off {p.cutoff}</span>
              <span className="flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5" /> {userName(p.owner)}</span>
              {p.test ? <span className="flex items-center gap-1"><Boxes className="h-3.5 w-3.5" /> test {pct(p.test.matchRate)}</span> : null}
              {!p.prebuilt ? <span>{fmtDate(p.createdAt.slice(0, 10))}</span> : null}
              {p.status === "pending" ? <Link to="/approvals" className="text-warning underline">{p.proposalId}</Link> : null}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

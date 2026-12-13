import * as React from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Clock, Plus, Send, Siren, Trash2, Undo2 } from "lucide-react";
import type { ProcessCode } from "@/lib/types";
import { PROCESSES, USERS, userName } from "@/lib/constants";
import { DEFAULT_MATRIX, describeEscalation, matrixSummary, validateMatrix, type EscalationRule, type EscLevel } from "@/lib/escalation";
import { uniqueOpen } from "@/lib/metrics";
import { fmtDateTime, inrShort } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { useMe } from "@/store/hooks";
import { PageHeader, ReasonDialog } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Tip } from "@/components/ui/misc";

export default function EscalationMatrix() {
  const me = useMe();
  const { escalation, proposals, exceptions, audit, proposeEscalationMatrix } = useApp();
  const [draft, setDraft] = React.useState<EscalationRule[]>(escalation);
  const [confirm, setConfirm] = React.useState(false);
  React.useEffect(() => setDraft(escalation), [escalation]);
  const pending = proposals.find((p) => p.type === "escalation_matrix" && (p.status === "pending" || p.status === "pending_finance"));
  const canEdit = me && me.role !== "analyst" && !pending;
  const problems = validateMatrix(draft);
  const dirty = matrixSummary(draft) !== matrixSummary(escalation);
  const open = React.useMemo(() => uniqueOpen(exceptions), [exceptions]);
  const dist = (m: EscalationRule[]) => [0, 1, 2, 3].map((l) => open.filter((e) => describeEscalation(e, m).level === l).length);
  const now = dist(escalation);
  const next = dist(draft);
  const history = audit.filter((a) => a.entityId === "Escalation matrix").slice(-6).reverse();

  const update = (i: number, patch: Partial<EscalationRule>) => setDraft(draft.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <div className="max-w-5xl">
      <Link to="/settings" className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Settings
      </Link>
      <PageHeader
        title="Escalation matrix"
        description="Who owns an exception as it ages or grows. Each exception shows its level and when it escalates next."
        why={"Keshav: “I find out about a ₹10 L break when Finance calls me. It should come to me first — automatically.”"}
      />

      {pending ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2.5 text-sm">
          <Clock className="h-4 w-4 text-warning" />
          <span>
            <b>{pending.id}</b> by {userName(pending.maker)} is waiting for approval: {pending.description.replace(/^Change escalation matrix — /, "")}
          </span>
          <Link to="/approvals" className="ml-auto text-primary underline">Open approvals</Link>
        </div>
      ) : null}

      <Card className="mb-5">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Siren className="h-4 w-4 text-primary" /> Levels and triggers
          </CardTitle>
          <CardDescription>A level applies when the exception is at least that old <b>or</b> at least that amount. Process-specific rows override “All processes” at the same level.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Level</th>
                <th className="px-3 py-2 font-medium">Role / person</th>
                <th className="px-3 py-2 font-medium">Trigger by age (days ≥)</th>
                <th className="px-3 py-2 font-medium">Trigger by amount (₹ ≥)</th>
                <th className="px-3 py-2 font-medium">Process</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {draft.map((r, i) => (
                <tr key={i} className="border-t" data-tour={i === 1 ? "esc-row-l2" : undefined}>
                  <td className="px-3 py-2">
                    <NativeSelect value={r.level} disabled={!canEdit} onChange={(e) => update(i, { level: Number(e.target.value) as EscLevel })} aria-label="Level" className="w-20">
                      {[1, 2, 3].map((l) => <option key={l} value={l}>L{l}</option>)}
                    </NativeSelect>
                  </td>
                  <td className="px-3 py-2">
                    <NativeSelect value={r.userId} disabled={!canEdit} onChange={(e) => update(i, { userId: e.target.value })} aria-label="Person">
                      {USERS.filter((u) => u.canLogin).map((u) => <option key={u.id} value={u.id}>{u.name} — {u.title}</option>)}
                    </NativeSelect>
                  </td>
                  <td className="px-3 py-2">
                    <Input type="number" min={0} className="w-24" disabled={!canEdit} value={r.ageDays} onChange={(e) => update(i, { ageDays: Math.max(0, Math.round(Number(e.target.value))) })} aria-label="Age trigger in days" />
                  </td>
                  <td className="px-3 py-2">
                    <Input
                      type="number"
                      min={0}
                      step={10000}
                      className="w-32"
                      disabled={!canEdit}
                      placeholder="No amount trigger"
                      value={r.amount ?? ""}
                      onChange={(e) => update(i, { amount: e.target.value === "" ? null : Number(e.target.value) })}
                      aria-label="Amount trigger in rupees"
                    />
                    {r.amount ? <p className="mt-0.5 text-[11px] text-muted-foreground">{inrShort(r.amount)}</p> : null}
                  </td>
                  <td className="px-3 py-2">
                    <NativeSelect value={r.process} disabled={!canEdit} onChange={(e) => update(i, { process: e.target.value as ProcessCode | "ALL" })} aria-label="Process">
                      <option value="ALL">All processes</option>
                      {PROCESSES.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
                    </NativeSelect>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button size="icon" variant="ghost" aria-label="Remove row" disabled={!canEdit || draft.length <= 3} onClick={() => setDraft(draft.filter((_, j) => j !== i))}>
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-2 border-t px-3 py-3">
            <Button size="sm" variant="outline" disabled={!canEdit} onClick={() => setDraft([...draft, { level: 2, userId: "keshav", ageDays: 2, amount: null, process: "UPI_IN" }])}>
              <Plus /> Add process-specific row
            </Button>
            <Button size="sm" variant="ghost" disabled={!canEdit || !dirty} onClick={() => setDraft(escalation)}>
              <Undo2 /> Discard changes
            </Button>
            <Button size="sm" variant="ghost" disabled={!canEdit} onClick={() => setDraft(DEFAULT_MATRIX)}>
              Restore defaults
            </Button>
            <div className="flex-1" />
            <Tip content={!me || me.role === "analyst" ? "Owned by the Recon Manager and the Finance Controller" : pending ? "A change is already waiting for approval" : problems[0] ?? (dirty ? "A different approver must sign it off" : "Change something first")}>
              <span>
                <Button size="sm" disabled={!canEdit || !dirty || problems.length > 0} onClick={() => setConfirm(true)} data-tour="esc-submit">
                  <Send /> Submit for approval
                </Button>
              </span>
            </Tip>
          </div>
          {problems.length && dirty ? <p className="px-3 pb-3 text-xs text-danger">{problems.join(" ")}</p> : null}
        </CardContent>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Open exceptions by level</CardTitle>
            <CardDescription>{dirty ? "Current matrix → your draft" : "With the current matrix"}</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-4 gap-2 text-center">
            {["Not yet", "L1", "L2", "L3"].map((l, i) => (
              <div key={l} className="rounded-lg border p-2">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{l}</p>
                <p className="text-lg font-semibold num">
                  {now[i]}
                  {dirty && next[i] !== now[i] ? <span className="text-sm text-primary"> → {next[i]}</span> : null}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Change history</CardTitle>
            <CardDescription>From the audit trail</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {history.length === 0 ? <p className="text-muted-foreground">Defaults in force — no changes yet.</p> : null}
            {history.map((a) => (
              <div key={a.id} className="rounded-md bg-secondary/60 px-2.5 py-1.5">
                <p>
                  <b>{a.action}</b> · {userName(a.actor)} · {fmtDateTime(a.at)}
                </p>
                {a.reason ? <p className="text-muted-foreground">“{a.reason}”</p> : null}
              </div>
            ))}
            {escalation !== DEFAULT_MATRIX && matrixSummary(escalation) !== matrixSummary(DEFAULT_MATRIX) ? <Badge variant="secondary">Customised</Badge> : null}
          </CardContent>
        </Card>
      </div>

      <ReasonDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Submit escalation-matrix change"
        description={<span>New matrix: {matrixSummary(draft)}. It takes effect only after a different approver signs it off.</span>}
        confirmLabel="Send for approval"
        presets={["UPI volumes doubled for the festive season — escalate UPI breaks a day earlier.", "Finance wants visibility of ₹5 L+ breaks sooner."]}
        onConfirm={(reason) => {
          const r = proposeEscalationMatrix(draft, reason);
          (r.ok ? toast.success : toast.error)(r.message);
          if (r.ok) setConfirm(false);
        }}
      />
    </div>
  );
}

import * as React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowRight, ArrowUpRight, FlaskConical, History, Plus, RotateCcw, Save, Send, Trash2, TriangleAlert, CheckCircle2, ShieldCheck } from "lucide-react";
import type { MatchingRule, ProcessCode, RuleCondition, RuleField, RuleOperator, RuleState } from "@/lib/types";
import { PROCESSES, PROCESS_MAP, userName } from "@/lib/constants";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { useMe } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { Avatar, EmptyState, PageHeader, ReasonDialog } from "@/components/shared";
import { CHART, axisProps, gridProps, legendProps, tooltipStyle } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tip } from "@/components/ui/misc";

const STATE_BADGE: Record<RuleState, { label: string; variant: "secondary" | "warning" | "success" | "outline" }> = {
  draft: { label: "Draft", variant: "secondary" },
  pending: { label: "Pending approval", variant: "warning" },
  live: { label: "Live", variant: "success" },
  retired: { label: "Retired", variant: "outline" },
};

const FIELD_LABEL: Record<RuleField, string> = { amount: "Amount", date: "Value date", reference: "Reference" };
const OPS: Record<RuleField, RuleOperator[]> = { amount: ["within", "equals"], date: ["within", "equals"], reference: ["contains", "equals"] };
const UNIT: Record<RuleField, string> = { amount: "₹", date: "days", reference: "chars" };

export function describeCondition(c: RuleCondition): string {
  if (c.operator === "equals") return `${FIELD_LABEL[c.field]} matches exactly`;
  if (c.field === "amount") return `Amount within ±₹${c.tolerance}`;
  if (c.field === "date") return `Value date within ±${c.tolerance} day${c.tolerance === 1 ? "" : "s"}`;
  return `Reference shares ≥ ${c.tolerance} characters`;
}

export default function Rules() {
  const me = useMe();
  const { rules, createRule, updateRuleDraft, backtestRule, submitRule, rollbackRule, proposals } = useApp();
  const [params] = useSearchParams();
  const [selId, setSelId] = React.useState(params.get("rule") ?? rules[0]?.id);
  React.useEffect(() => {
    const r = params.get("rule");
    if (r) setSelId(r);
  }, [params]);
  const sel = rules.find((r) => r.id === selId) ?? rules[0];
  const [newOpen, setNewOpen] = React.useState(false);

  return (
    <div>
      <PageHeader
        title="Rule sandbox"
        description="Try a matching rule on the last 30 days before it touches production. Every change goes Draft → Pending → Live, with a second person's approval."
        why={"Keshav: “Changing a rule today means an IT ticket and three weeks. And we can't see what it would have done.”"}
      >
        <Button onClick={() => setNewOpen(true)}>
          <Plus /> New rule
        </Button>
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        <div className="space-y-2">
          {rules.map((r) => {
            const v = r.versions.find((x) => x.version === r.currentVersion)!;
            return (
              <button
                key={r.id}
                data-tour={`rule-${r.id}`}
                onClick={() => setSelId(r.id)}
                className={cn("w-full rounded-lg border bg-card p-3 text-left transition hover:border-primary/40", sel?.id === r.id && "border-primary ring-2 ring-primary/20")}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-muted-foreground">{r.id} · v{r.currentVersion}</span>
                  <Badge variant={STATE_BADGE[r.state].variant}>{STATE_BADGE[r.state].label}</Badge>
                </div>
                <p className="mt-1 text-sm font-medium leading-snug">{r.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {v.process === "ALL" ? "All processes" : PROCESS_MAP[v.process].name} · {v.conditions.length} condition{v.conditions.length === 1 ? "" : "s"}
                </p>
                {r.liveVersion && r.liveVersion !== r.currentVersion ? <p className="mt-1 text-[11px] text-success">v{r.liveVersion} is live in production</p> : null}
              </button>
            );
          })}
          <p className="px-1 pt-2 text-xs text-muted-foreground">
            Live rules run as an extra pass after the built-in matcher. Their matches are capped at 94% confidence, so they always land in the review queue — never auto-accepted.
          </p>
        </div>

        {sel ? (
          <RuleEditor
            key={`${sel.id}-${sel.currentVersion}-${sel.state}`}
            rule={sel}
            meId={me?.id ?? ""}
            canRollback={me?.role === "manager" || me?.role === "controller"}
            pendingProposal={proposals.find((p) => p.type === "rule" && p.ruleId === sel.id && (p.status === "pending" || p.status === "pending_finance"))?.id}
            onSave={(process, conds, note) => {
              const r = updateRuleDraft(sel.id, process, conds, note);
              (r.ok ? toast.success : toast.error)(r.message);
            }}
            onBacktest={() => {
              const res = backtestRule(sel.id);
              if (res) toast.success(`Backtest done: +${res.extraMatches} matches, ${res.falseMatches} false matches over 30 days.`);
            }}
            onSubmit={(reason) => {
              const r = submitRule(sel.id, reason);
              (r.ok ? toast.success : toast.error)(r.message);
            }}
            onRollback={(reason) => {
              const r = rollbackRule(sel.id, reason);
              (r.ok ? toast.success : toast.error)(r.message);
            }}
          />
        ) : (
          <EmptyState icon={FlaskConical} title="No rules yet">Create a rule to start testing.</EmptyState>
        )}
      </div>

      <NewRuleDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        onCreate={(name, process, conds, note) => {
          const id = createRule(name, process, conds, note);
          setSelId(id);
          setNewOpen(false);
          toast.success(`${id} created as a draft. Run the backtest next.`);
        }}
      />
    </div>
  );
}

function ConditionEditor({ conds, onChange, disabled }: { conds: RuleCondition[]; onChange: (c: RuleCondition[]) => void; disabled?: boolean }) {
  const set = (i: number, patch: Partial<RuleCondition>) => onChange(conds.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const used = new Set(conds.map((c) => c.field));
  const free = (["amount", "date", "reference"] as RuleField[]).filter((f) => !used.has(f));
  return (
    <div className="space-y-2">
      {conds.map((c, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border bg-secondary/40 p-2">
          <span className="w-10 text-center text-[11px] font-semibold uppercase text-muted-foreground">{i === 0 ? "If" : "and"}</span>
          <NativeSelect
            aria-label="Field"
            className="w-36"
            value={c.field}
            disabled={disabled}
            onChange={(e) => {
              const f = e.target.value as RuleField;
              set(i, { field: f, operator: OPS[f][0], tolerance: f === "amount" ? 5 : f === "date" ? 1 : 8 });
            }}
          >
            {(["amount", "date", "reference"] as RuleField[])
              .filter((f) => f === c.field || !used.has(f))
              .map((f) => (
                <option key={f} value={f}>
                  {FIELD_LABEL[f]}
                </option>
              ))}
          </NativeSelect>
          <NativeSelect aria-label="Operator" className="w-32" value={c.operator} disabled={disabled} onChange={(e) => set(i, { operator: e.target.value as RuleOperator })}>
            {OPS[c.field].map((o) => (
              <option key={o} value={o}>
                {o === "within" ? "is within ±" : o === "contains" ? "shares at least" : "equals exactly"}
              </option>
            ))}
          </NativeSelect>
          {c.operator !== "equals" ? (
            <div className="flex items-center gap-1.5">
              <Input
                aria-label="Tolerance"
                type="number"
                min={0}
                step={c.field === "amount" ? 1 : 1}
                className="w-24"
                value={c.tolerance}
                disabled={disabled}
                onChange={(e) => set(i, { tolerance: Math.max(0, Number(e.target.value)) })}
              />
              <span className="text-xs text-muted-foreground">{UNIT[c.field]}</span>
            </div>
          ) : null}
          <Button variant="ghost" size="icon" className="ml-auto h-8 w-8" aria-label="Remove condition" disabled={disabled || conds.length === 1} onClick={() => onChange(conds.filter((_, j) => j !== i))}>
            <Trash2 />
          </Button>
        </div>
      ))}
      {free.length && !disabled ? (
        <Button variant="outline" size="sm" onClick={() => onChange([...conds, { field: free[0], operator: OPS[free[0]][0], tolerance: free[0] === "amount" ? 5 : free[0] === "date" ? 1 : 8 }])}>
          <Plus /> Add condition
        </Button>
      ) : null}
    </div>
  );
}

function RuleEditor({
  rule, meId, canRollback, pendingProposal, onSave, onBacktest, onSubmit, onRollback,
}: {
  rule: MatchingRule;
  meId: string;
  canRollback: boolean;
  pendingProposal?: string;
  onSave: (p: ProcessCode | "ALL", c: RuleCondition[], note: string) => void;
  onBacktest: () => void;
  onSubmit: (reason: string) => void;
  onRollback: (reason: string) => void;
}) {
  const cur = rule.versions.find((v) => v.version === rule.currentVersion)!;
  const [process, setProcess] = React.useState<ProcessCode | "ALL">(cur.process);
  const [conds, setConds] = React.useState<RuleCondition[]>(cur.conditions);
  const [note, setNote] = React.useState(cur.note);
  const [submitOpen, setSubmitOpen] = React.useState(false);
  const [rollbackOpen, setRollbackOpen] = React.useState(false);
  const [running, setRunning] = React.useState(false);
  const dirty = process !== cur.process || JSON.stringify(conds) !== JSON.stringify(cur.conditions) || note !== cur.note;
  const locked = rule.state === "pending";
  const bt = cur.backtest;
  const prevLive = rule.liveVersion ? rule.versions.filter((v) => v.version < rule.liveVersion!).sort((a, b) => b.version - a.version)[0] : undefined;
  const risky = bt && bt.falseMatches > Math.max(2, bt.extraMatches * 0.1);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex-row items-start justify-between space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              {rule.name} <Badge variant={STATE_BADGE[rule.state].variant}>{STATE_BADGE[rule.state].label}</Badge>
            </CardTitle>
            <CardDescription>
              {rule.id} · editing v{rule.currentVersion} · by {userName(cur.createdBy)} on {fmtDate(cur.createdAt)}
              {rule.liveVersion ? ` · v${rule.liveVersion} live in production` : ""}
            </CardDescription>
          </div>
          {rule.state === "live" && prevLive ? (
            <Tip content={canRollback ? `Instantly restore v${prevLive.version}` : "Only the Recon Manager or Finance Controller can roll back"}>
              <span>
                <Button variant="outline" size="sm" disabled={!canRollback} onClick={() => setRollbackOpen(true)} data-tour="rollback">
                  <RotateCcw /> Roll back to v{prevLive.version}
                </Button>
              </span>
            </Tip>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {locked ? (
            <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <span>
                v{rule.currentVersion} is waiting for approval{pendingProposal ? <> as <Link to="/approvals" className="font-medium text-primary hover:underline">{pendingProposal}</Link></> : null}. It can't be edited until it is approved or rejected.
                {cur.createdBy === meId ? " You submitted it, so someone else has to approve it." : ""}
              </span>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-[220px_1fr]">
            <div className="grid gap-1.5">
              <Label>Applies to</Label>
              <NativeSelect value={process} disabled={locked} onChange={(e) => setProcess(e.target.value as ProcessCode | "ALL")}>
                <option value="ALL">All processes</option>
                {PROCESSES.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label>Change note</Label>
              <Input value={note} disabled={locked} onChange={(e) => setNote(e.target.value)} placeholder="Why does this rule exist?" />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Match two records when…</Label>
            <ConditionEditor conds={conds} onChange={setConds} disabled={locked} />
          </div>
          <div className="rounded-lg border border-primary/20 bg-primary/[0.05] px-4 py-3">
            <p className="text-caption font-medium text-primary">The rule, in plain English</p>
            <p className="mt-1 text-body">
              Match when <span className="font-medium">{conds.map(describeCondition).join(", and ") || "…"}</span>
              <span className="text-muted-foreground">{process !== "ALL" ? ` — only for ${PROCESS_MAP[process].name}` : " — for every process"}.</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t pt-4">
            <Button variant="outline" disabled={locked || !dirty} onClick={() => onSave(process, conds, note)}>
              <Save /> {rule.state === "live" ? `Save as draft v${Math.max(...rule.versions.map((v) => v.version)) + 1}` : "Save draft"}
            </Button>
            <Tip content={dirty ? "Save the draft first — the backtest runs on the saved version" : undefined}>
              <span>
                <Button
                  data-tour="run-backtest"
                  disabled={dirty || running || rule.state === "live"}
                  onClick={() => {
                    setRunning(true);
                    setTimeout(() => {
                      onBacktest();
                      setRunning(false);
                    }, 700);
                  }}
                >
                  <FlaskConical className={running ? "animate-pulse" : ""} /> {running ? "Replaying 30 days…" : bt ? "Re-run backtest" : "Run backtest (30 days)"}
                </Button>
              </span>
            </Tip>
            <Tip content={!bt ? "Run the backtest first — untested rules can't be submitted" : dirty ? "Save your changes first" : undefined}>
              <span>
                <Button variant="secondary" disabled={!bt || dirty || rule.state !== "draft"} onClick={() => setSubmitOpen(true)} data-tour="submit-rule">
                  <Send /> Submit for approval
                </Button>
              </span>
            </Tip>
          </div>
        </CardContent>
      </Card>

      <Card data-tour="backtest-result">
        <CardHeader>
          <CardTitle>Backtest · last 30 days</CardTitle>
          <CardDescription>Replays the rule against 30 days of history where analysts later confirmed the right answer.</CardDescription>
        </CardHeader>
        <CardContent>
          {bt ? (
            <>
              <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr_1fr]">
                <div className="rounded-lg bg-muted/50 p-4">
                  <p className="text-caption font-medium text-muted-foreground">Match rate, before → after</p>
                  <div className="mt-1.5 flex items-baseline gap-2 num">
                    <span className="text-[20px] font-semibold leading-7 text-muted-foreground">{bt.beforeRate}%</span>
                    <ArrowRight className="h-4 w-4 self-center text-subtle" aria-label="to" />
                    <span className="text-[20px] font-semibold leading-7">{bt.afterRate}%</span>
                    <span className={cn("ml-1 inline-flex items-center gap-0.5 whitespace-nowrap text-caption font-medium", bt.afterRate >= bt.beforeRate ? "text-success" : "text-danger")}>
                      {bt.afterRate >= bt.beforeRate ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                      {Math.abs(bt.afterRate - bt.beforeRate).toFixed(1)} pts
                    </span>
                  </div>
                </div>
                <Stat label="Extra matches" value={`+${bt.extraMatches}`} tone="good" />
                <Stat label="False matches" value={String(bt.falseMatches)} tone={bt.falseMatches ? "bad" : "good"} />
                <Stat label="Precision" value={`${bt.precision}%`} tone={bt.precision >= 90 ? "good" : "bad"} />
              </div>
              {risky ? (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-danger/25 bg-danger/[0.07] px-3 py-2.5 text-table text-danger" role="alert">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /> This rule would have created {bt.falseMatches} wrong matches. Tighten the tolerances before you submit it.
                </div>
              ) : (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-success/25 bg-success/[0.07] px-3 py-2.5 text-table text-success">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> Low false-match risk. Safe to submit for approval.
                </div>
              )}
              <div className="mt-4 h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={bt.days.map((d) => ({ ...d, label: fmtDate(d.date).slice(0, 6) }))} margin={{ left: -8, right: 12 }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="label" interval={4} {...axisProps} />
                    <YAxis domain={["dataMin - 1", "dataMax + 1"]} tickFormatter={(v: number) => `${v.toFixed(0)}%`} {...axisProps} />
                    <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [`${v.toFixed(1)}%`, n]} />
                    <Legend {...legendProps} />
                    <Line type="monotone" dataKey="before" name="Without rule" stroke={CHART.neutral} strokeDasharray="4 4" dot={false} />
                    <Line type="monotone" dataKey="after" name="With rule" stroke={CHART.accent} strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1 text-caption text-subtle">Last run {fmtDateTime(bt.ranAt)}</p>
            </>
          ) : (
            <EmptyState icon={FlaskConical} title="Not tested yet">Run the backtest to see extra matches, false matches and the before/after match rate.</EmptyState>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><History className="h-4 w-4" /> Version history</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="relative ml-3 border-l">
            {[...rule.versions].reverse().map((v) => {
              const isLive = rule.liveVersion === v.version;
              return (
                <li key={v.version} className="relative pb-5 pl-7 last:pb-0">
                  <span className={cn("absolute -left-[7px] top-1.5 h-3.5 w-3.5 rounded-full border-2 border-card", isLive ? "bg-success" : v.version === rule.currentVersion ? "bg-primary" : "bg-border-strong")} aria-hidden />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-table font-semibold">v{v.version}</span>
                    {isLive ? <Badge variant="success">Live</Badge> : null}
                    {v.version === rule.currentVersion && !isLive ? <Badge variant="secondary">{STATE_BADGE[rule.state].label}</Badge> : null}
                    <span className="flex items-center gap-1.5 text-caption text-muted-foreground">
                      <Avatar userId={v.createdBy} size={18} /> {userName(v.createdBy)} · <span className="num">{fmtDateTime(v.createdAt)}</span>
                    </span>
                    {v.backtest ? (
                      <span className="ml-auto text-caption text-muted-foreground num">
                        +{v.backtest.extraMatches} matches · <span className={v.backtest.falseMatches > 10 ? "text-danger" : undefined}>{v.backtest.falseMatches} false</span>
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-table">{v.conditions.map(describeCondition).join(" · ")} <span className="text-muted-foreground">· {v.process === "ALL" ? "All processes" : PROCESS_MAP[v.process].short}</span></p>
                  {v.note ? <p className="mt-1 border-l-2 border-border-strong pl-2.5 text-caption text-muted-foreground">“{v.note}”</p> : null}
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>

      <ReasonDialog
        open={submitOpen}
        onOpenChange={setSubmitOpen}
        title={`Submit ${rule.id} v${rule.currentVersion} for approval`}
        description="A different person (Recon Manager or Finance Controller) must approve before the rule goes live."
        confirmLabel="Submit"
        presets={bt ? [`Backtest: +${bt.extraMatches} matches, ${bt.falseMatches} false (${bt.precision}% precision)`] : []}
        onConfirm={(r) => {
          onSubmit(r);
          setSubmitOpen(false);
        }}
      />
      <ReasonDialog
        open={rollbackOpen}
        onOpenChange={setRollbackOpen}
        destructive
        title={`Roll back ${rule.id} to v${prevLive?.version}`}
        description={`v${rule.liveVersion} stops running from the next reconciliation run. v${prevLive?.version} becomes live again straight away.`}
        confirmLabel="Roll back"
        presets={["False matches reported by analysts after go-live", "Rolling back while we investigate a spike in suggestions"]}
        onConfirm={(r) => {
          onRollback(r);
          setRollbackOpen(false);
        }}
      />
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-lg bg-muted/50 p-4">
      <p className="text-caption font-medium text-muted-foreground">{label}</p>
      <p className={cn("mt-1.5 text-[20px] font-semibold leading-7 num", tone === "good" && "text-success", tone === "bad" && "text-danger")}>{value}</p>
    </div>
  );
}

function NewRuleDialog({ open, onOpenChange, onCreate }: { open: boolean; onOpenChange: (o: boolean) => void; onCreate: (name: string, p: ProcessCode | "ALL", c: RuleCondition[], note: string) => void }) {
  const [name, setName] = React.useState("");
  const [process, setProcess] = React.useState<ProcessCode | "ALL">("IMPS_IN");
  const [conds, setConds] = React.useState<RuleCondition[]>([{ field: "amount", operator: "within", tolerance: 2 }]);
  const [note, setNote] = React.useState("");
  React.useEffect(() => {
    if (open) {
      setName("");
      setNote("");
      setProcess("IMPS_IN");
      setConds([{ field: "amount", operator: "within", tolerance: 2 }, { field: "date", operator: "within", tolerance: 1 }]);
    }
  }, [open]);
  const ok = name.trim().length >= 4 && note.trim().length >= 8;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide>
        <DialogHeader>
          <DialogTitle>New matching rule</DialogTitle>
          <DialogDescription>New rules start as drafts. Nothing changes in production until the rule is backtested and approved.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="rule-name">Name</Label>
            <Input id="rule-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. IMPS inward — ±₹2 fee tolerance" />
          </div>
          <div className="grid gap-1.5">
            <Label>Applies to</Label>
            <NativeSelect value={process} onChange={(e) => setProcess(e.target.value as ProcessCode | "ALL")}>
              <option value="ALL">All processes</option>
              {PROCESSES.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
        <ConditionEditor conds={conds} onChange={setConds} />
        <div className="grid gap-1.5">
          <Label htmlFor="rule-note">
            Why is this rule needed? <span className="text-danger">*</span>
          </Label>
          <Textarea id="rule-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Partner bank deducts a ₹2 fee on some IMPS credits" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!ok} onClick={() => onCreate(name.trim(), process, conds, note.trim())}>
            <Plus /> Create draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


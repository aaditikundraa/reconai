import * as React from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, CheckCircle2, Clock, Gauge, Inbox, Shuffle, Sparkles, Timer, Users, Wand2 } from "lucide-react";
import { ANALYSTS, BREAK_INFO, BREAK_TYPES, PROCESS_MAP, USER_MAP } from "@/lib/constants";
import { AGE_BUCKETS, ageBucket } from "@/lib/classifier";
import { hhmm, processStats, uniqueOpen } from "@/lib/metrics";
import { imbalance, planAutoAssign, workload, type AssignmentPlanItem } from "@/lib/assign";
import { history } from "@/lib/history";
import { testProcess } from "@/lib/processes";
import { fmtDate, inr, inrShort, pct } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { useKpis, useMe } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { Avatar, BreakBadge, Kpi, PageHeader, SlaDot } from "@/components/shared";
import { QuickStart } from "@/components/QuickStart";
import { TodaysFiles } from "@/components/TodaysFiles";
import { axisTick, gridStroke, tooltipStyle } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress, Tip } from "@/components/ui/misc";

export default function Operations() {
  const me = useMe();
  const { hasRun, txns, matches, exceptions, applyAssignment, summary, processes } = useApp();
  const custom = React.useMemo(() => processes.filter((p) => p.status === "live" && !p.prebuilt).map((p) => ({ p, t: testProcess(p, txns) })), [processes, txns]);
  const k = useKpis();
  const [plan, setPlan] = React.useState<AssignmentPlanItem[]>();
  const stats = React.useMemo(() => processStats(txns, matches, exceptions), [txns, matches, exceptions]);
  const load = React.useMemo(() => workload(exceptions), [exceptions]);
  const imb = imbalance(load);
  const open = React.useMemo(() => uniqueOpen(exceptions), [exceptions]);
  const ageing = React.useMemo(
    () =>
      AGE_BUCKETS.map((b) => {
        const row: Record<string, number | string> = { bucket: b };
        for (const t of BREAK_TYPES) row[t] = open.filter((e) => ageBucket(e.ageDays) === b && e.rootCause.type === t).reduce((a, e) => a + e.amount, 0);
        return row;
      }),
    [open],
  );
  const trend = React.useMemo(() => {
    const d = history().days.slice(0, -1).map((x) => ({ date: fmtDate(x.date).slice(0, 6), rate: x.matchRate }));
    return [...d, { date: "Today", rate: +(summary?.matchRate ?? 0).toFixed(1) }];
  }, [summary]);

  if (!hasRun) return <QuickStart title="Operations dashboard" />;

  const unassigned = open.filter((e) => !e.assignee).length;
  const teamData = ANALYSTS.map((a) => ({ name: a.name.split(" ")[0], open: load[a.id], capacity: a.capacity ?? 12 }));
  const red = stats.filter((s) => s.sla === "red").length;
  const isManager = me?.role === "manager";

  return (
    <div>
      <PageHeader title="Operations dashboard" description="Every process, every break, every analyst — on one screen." why={"Keshav: “I walk around and ask… there's no single dashboard.”"}>
        <Tip content={isManager ? "Distribute unassigned exceptions by skill, load and complexity" : "Only the Recon Manager assigns work"}>
          <span>
            <Button onClick={() => setPlan(planAutoAssign(exceptions))} disabled={!isManager || unassigned === 0} data-tour="auto-assign">
              <Wand2 /> Auto-assign {unassigned ? `(${unassigned})` : ""}
            </Button>
          </span>
        </Tip>
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5" data-tour="ops-kpis">
        <Kpi label="Match rate" value={pct(k.matchRate)} sub={`${k.suggestions} AI suggestions pending`} icon={Gauge} tone={k.matchRate > 85 ? "good" : "default"} />
        <Kpi label="Open exceptions" value={k.openCount} sub={inr(k.openValue, { decimals: false })} icon={AlertTriangle} tone="warn" />
        <Kpi label="SLA breaches" value={k.slaBreaches} sub={`${inrShort(k.slaBreachValue)} older than 3 days`} icon={Clock} tone={k.slaBreaches ? "bad" : "good"} tip="Exceptions older than the 3-day SLA" />
        <Kpi label="Straight-through" value={summary?.autoMatched ?? 0} sub={`records auto-matched at ≥95% (${pct(k.autoRate)})`} icon={Sparkles} tone="good" tip="Matched with no human touch" />
        <Kpi label="Pending approvals" value={k.pendingApprovals} sub={<Link to="/approvals" className="text-primary hover:underline">Open inbox →</Link>} icon={Inbox} />
      </div>

      <Card className="mt-5" data-tour="process-grid">
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Process status · {stats.length + custom.length} processes</CardTitle>
            <CardDescription>% complete, open breaks, SLA light and projected finish vs cut-off (now 11:30 IST).</CardDescription>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><SlaDot sla="green" /> on track</span>
            <span className="flex items-center gap-1"><SlaDot sla="amber" /> at risk</span>
            <span className="flex items-center gap-1"><SlaDot sla="red" /> breached ({red})</span>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {stats.map((s) => (
            <Link
              key={s.code}
              to={`/exceptions?process=${s.code}`}
              className={cn(
                "rounded-lg border p-3 transition hover:-translate-y-0.5 hover:shadow-md",
                s.sla === "red" ? "border-danger/40 bg-danger/[0.04]" : s.sla === "amber" ? "border-warning/40 bg-warning/[0.05]" : "bg-card",
              )}
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">{s.short}</p>
                <SlaDot sla={s.sla} />
              </div>
              <p className="truncate text-[11px] text-muted-foreground">{s.name}</p>
              <div className="mt-2 flex items-end justify-between">
                <span className="text-xl font-semibold num">{s.pct.toFixed(0)}%</span>
                <span className={cn("text-xs num", s.openBreaks ? "text-danger" : "text-muted-foreground")}>{s.openBreaks} break{s.openBreaks === 1 ? "" : "s"}</span>
              </div>
              <Progress value={s.pct} className="mt-1.5 h-1.5" barClass={s.sla === "red" ? "bg-danger" : s.sla === "amber" ? "bg-warning" : "bg-success"} />
              <p className={cn("mt-2 flex items-center gap-1 text-[11px]", s.etaStatus === "red" ? "text-danger" : s.etaStatus === "amber" ? "text-warning" : "text-muted-foreground")}>
                <Timer className="h-3 w-3" /> ETA {s.openBreaks ? hhmm(s.etaMinutes) : "done"} · cut-off {hhmm(s.cutoff)}
              </p>
            </Link>
          ))}
          {custom.map(({ p, t }) => (
            <Link key={p.id} to="/processes" className="rounded-lg border border-primary/30 bg-primary/[0.03] p-3 transition hover:-translate-y-0.5 hover:shadow-md" data-tour="custom-process-tile">
              <div className="flex items-center justify-between">
                <p className="truncate text-sm font-semibold">{p.name}</p>
                <Badge variant="default" className="shrink-0">New</Badge>
              </div>
              <p className="truncate text-[11px] text-muted-foreground">{p.type === "three_way" ? "Three-way" : "Two-way"} · owner {USER_MAP[p.owner]?.name.split(" ")[0]}</p>
              <div className="mt-2 flex items-end justify-between">
                <span className="text-xl font-semibold num">{t.matchRate.toFixed(0)}%</span>
                <span className="text-xs text-muted-foreground num">{t.unmatched} open</span>
              </div>
              <Progress value={t.matchRate} className="mt-1.5 h-1.5" barClass="bg-primary" />
              <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground">
                <Timer className="h-3 w-3" /> SLA {p.slaDays} d · cut-off {p.cutoff}
              </p>
            </Link>
          ))}
        </CardContent>
      </Card>

      <TodaysFiles className="mt-5" />

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Ageing of open breaks</CardTitle>
            <CardDescription>Value (₹) by age bucket, stacked by AI root cause</CardDescription>
          </CardHeader>
          <CardContent className="h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ageing} margin={{ left: 4, right: 8 }}>
                <CartesianGrid vertical={false} stroke={gridStroke} strokeDasharray="3 3" />
                <XAxis dataKey="bucket" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => inrShort(v)} tick={axisTick} axisLine={false} tickLine={false} width={64} />
                <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [inr(v, { decimals: false }), BREAK_INFO[n as keyof typeof BREAK_INFO]?.label ?? n]} />
                <Legend formatter={(v: string) => <span className="text-xs text-muted-foreground">{BREAK_INFO[v as keyof typeof BREAK_INFO]?.short}</span>} iconSize={8} />
                {BREAK_TYPES.map((t, i) => (
                  <Bar key={t} dataKey={t} stackId="a" fill={BREAK_INFO[t].color} radius={i === BREAK_TYPES.length - 1 ? [4, 4, 0, 0] : 0} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div>
              <CardTitle>Team workload</CardTitle>
              <CardDescription>Open items per analyst vs daily capacity</CardDescription>
            </div>
            {imb.warning ? (
              <Badge variant="danger" className="max-w-[260px] whitespace-normal">
                <AlertTriangle className="h-3 w-3 shrink-0" /> Imbalance: {USER_MAP[imb.max]?.name.split(" ")[0]} has {imb.ratio.toFixed(1)}× the team average
              </Badge>
            ) : (
              <Badge variant="success"><CheckCircle2 className="h-3 w-3" /> Balanced</Badge>
            )}
          </CardHeader>
          <CardContent className="h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={teamData} margin={{ left: -12, right: 8 }}>
                <CartesianGrid vertical={false} stroke={gridStroke} strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} />
                <Tooltip {...tooltipStyle} />
                <Bar dataKey="open" name="Open items" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} barSize={34} />
                <Bar dataKey="capacity" name="Capacity" fill="hsl(var(--secondary))" radius={[4, 4, 0, 0]} barSize={10} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader>
          <CardTitle>Match rate · last 30 days</CardTitle>
          <CardDescription>ReconAI pilot started 11-Nov. Today's value updates live as decisions are made.</CardDescription>
        </CardHeader>
        <CardContent className="h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trend} margin={{ left: -8, right: 12 }}>
              <CartesianGrid vertical={false} stroke={gridStroke} strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={axisTick} interval={4} axisLine={false} tickLine={false} />
              <YAxis domain={[70, 100]} ticks={[70, 75, 80, 85, 90, 95, 100]} tick={axisTick} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} />
              <Tooltip {...tooltipStyle} formatter={(v: number) => [`${v}%`, "Match rate"]} />
              <ReferenceLine y={95} stroke="hsl(var(--success))" strokeDasharray="4 4" label={{ value: "target 95%", fontSize: 10, fill: "hsl(var(--success))", position: "insideTopRight" }} />
              <Line type="monotone" dataKey="rate" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Dialog open={!!plan} onOpenChange={(o) => !o && setPlan(undefined)}>
        <DialogContent wide>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Shuffle className="h-5 w-5 text-primary" /> Smart assignment preview</DialogTitle>
            <DialogDescription>
              {plan?.length} exceptions, most complex first. Complex breaks only go to analysts with ≥80% skill on that process; simple ones help juniors build skill. Nothing changes until you confirm.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 sm:grid-cols-5">
            {ANALYSTS.map((a) => {
              const n = plan?.filter((p) => p.analystId === a.id).length ?? 0;
              return (
                <div key={a.id} className="flex items-center gap-2 rounded-lg border p-2">
                  <Avatar userId={a.id} size={28} />
                  <div className="text-xs leading-tight">
                    <p className="font-medium">{a.name.split(" ")[0]}</p>
                    <p className="text-muted-foreground num">{load[a.id]} → {load[a.id] + n}</p>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="max-h-[46vh] overflow-y-auto rounded-lg border scroll-thin">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-secondary text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Exception</th>
                  <th className="px-3 py-2 font-medium">Break</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="px-3 py-2 font-medium">Goes to</th>
                  <th className="px-3 py-2 font-medium">Why</th>
                </tr>
              </thead>
              <tbody>
                {plan?.map((p) => {
                  const e = exceptions.find((x) => x.id === p.exceptionId)!;
                  return (
                    <tr key={p.exceptionId} className="border-t">
                      <td className="px-3 py-2 font-mono text-xs">{e.id} <span className="text-muted-foreground">· {PROCESS_MAP[e.process].short}</span></td>
                      <td className="px-3 py-2"><BreakBadge type={e.rootCause.type} /></td>
                      <td className="px-3 py-2 text-right num">{inr(e.amount)}</td>
                      <td className="px-3 py-2"><span className="flex items-center gap-1.5"><Avatar userId={p.analystId} size={20} /> {USER_MAP[p.analystId].name.split(" ")[0]}</span></td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{p.reason}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlan(undefined)}>Cancel</Button>
            <Button
              onClick={() => {
                const r = applyAssignment(plan ?? []);
                toast.success(r.message);
                setPlan(undefined);
              }}
            >
              <Users /> Confirm assignment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

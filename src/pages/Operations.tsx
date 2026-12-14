import * as React from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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
import { Avatar, BreakBadge, Kpi, PageHeader, SectionCard, SlaDot } from "@/components/shared";
import { QuickStart } from "@/components/QuickStart";
import { TodaysFiles } from "@/components/TodaysFiles";
import { CHART, SERIES, axisProps, axisTick, gridProps, inrTick, legendProps, tooltipStyle } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  const topCauses = React.useMemo(() => {
    const byType = BREAK_TYPES.map((t) => ({ t, v: open.filter((e) => e.rootCause.type === t).reduce((a, e) => a + e.amount, 0) })).sort((a, b) => b.v - a.v);
    return byType.slice(0, 3).map((x) => x.t);
  }, [open]);
  const ageingStack = React.useMemo(
    () =>
      ageing.map((row) => {
        const out: Record<string, number | string> = { bucket: row.bucket };
        let other = 0;
        for (const t of BREAK_TYPES) {
          if (topCauses.includes(t)) out[t] = row[t] as number;
          else other += row[t] as number;
        }
        out.OTHER = other;
        return out;
      }),
    [ageing, topCauses],
  );
  const hist = React.useMemo(() => history().days, []);
  const trend = React.useMemo(() => {
    const d = history().days.slice(0, -1).map((x) => ({ date: fmtDate(x.date).slice(0, 6), rate: x.matchRate }));
    return [...d, { date: "Today", rate: +(summary?.matchRate ?? 0).toFixed(1) }];
  }, [summary]);

  if (!hasRun) return <QuickStart title="Operations dashboard" />;

  const unassigned = open.filter((e) => !e.assignee).length;
  const teamData = ANALYSTS.map((a) => ({ name: a.name.split(" ")[0], open: load[a.id], capacity: a.capacity ?? 12 }));
  const red = stats.filter((s) => s.sla === "red").length;
  const RISK = { red: 0, amber: 1, green: 2 } as const;
  const sorted = [...stats].sort((a, b) => RISK[a.sla] - RISK[b.sla] || b.openBreaks - a.openBreaks || a.pct - b.pct);
  const y = hist[hist.length - 2];
  const last14 = hist.slice(-14);
  const avgLoad = teamData.reduce((a, t) => a + t.open, 0) / Math.max(1, teamData.length);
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

      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5" data-tour="ops-kpis">
        <Kpi label="Match rate" value={pct(k.matchRate)} delta={{ value: +(k.matchRate - y.matchRate).toFixed(1), text: `${Math.abs(k.matchRate - y.matchRate).toFixed(1)} pts` }} spark={[...last14.slice(0, -1).map((d) => d.matchRate), k.matchRate]} icon={Gauge} tone={k.matchRate > 85 ? "good" : "default"} />
        <Kpi label="Open exceptions" value={k.openCount} delta={{ value: k.openCount - y.openExceptions }} goodWhen="down" sub={inrShort(k.openValue)} icon={AlertTriangle} tone="warn" />
        <Kpi label="SLA breaches" value={k.slaBreaches} delta={{ value: k.slaBreaches - y.slaBreaches }} goodWhen="down" sub={`${inrShort(k.slaBreachValue)} past 3 days`} icon={Clock} tone={k.slaBreaches ? "bad" : "good"} tip="Exceptions older than the 3-day SLA" />
        <Kpi label="Straight-through" value={summary?.autoMatched ?? 0} sub={`auto-matched at ≥95% · ${pct(k.autoRate)}`} spark={[...last14.slice(0, -1).map((d) => d.autoRate), k.autoRate]} icon={Sparkles} tone="good" tip="Matched with no human touch" />
        <Kpi label="Pending approvals" value={k.pendingApprovals} sub={<Link to="/approvals" className="font-medium text-primary hover:underline">Open inbox →</Link>} icon={Inbox} />
      </div>

      <SectionCard
        className="mt-8"
        data-tour="process-grid"
        title={`Process status · ${stats.length + custom.length} processes`}
        description="Sorted by risk. % complete, open breaks, SLA light and projected finish vs cut-off (now 11:30 IST)."
        actions={
          <div className="flex items-center gap-3 text-caption text-muted-foreground">
            <span className="flex items-center gap-1.5"><SlaDot sla="red" /> Breached <span className="num text-foreground">{red}</span></span>
            <span className="flex items-center gap-1.5"><SlaDot sla="amber" /> At risk <span className="num text-foreground">{stats.filter((s) => s.sla === "amber").length}</span></span>
            <span className="flex items-center gap-1.5"><SlaDot sla="green" /> On track <span className="num text-foreground">{stats.filter((s) => s.sla === "green").length}</span></span>
          </div>
        }
        bodyClassName="grid gap-3 sm:grid-cols-3 lg:grid-cols-5"
      >
          {sorted.map((s) => (
            <Link
              key={s.code}
              to={`/exceptions?process=${s.code}`}
              className="group rounded-lg border bg-card p-3.5 transition-colors hover:border-border-strong hover:bg-secondary/40"
              aria-label={`${s.name}: ${s.pct.toFixed(0)}% complete, ${s.openBreaks} open breaks`}
            >
              <div className="flex items-center gap-2">
                <SlaDot sla={s.sla} />
                <p className="min-w-0 flex-1 truncate text-table font-semibold">{s.short}</p>
                <span className="text-caption font-medium num">{s.pct.toFixed(0)}%</span>
              </div>
              <Progress value={s.pct} className="mt-2.5 h-1" barClass={s.sla === "red" ? "bg-danger" : s.sla === "amber" ? "bg-warning" : "bg-primary"} />
              <div className="mt-2.5 flex items-center justify-between text-caption">
                <span className={cn("num", s.openBreaks ? "font-medium text-foreground" : "text-subtle")}>{s.openBreaks} break{s.openBreaks === 1 ? "" : "s"}</span>
                <span className={cn("flex items-center gap-1 num", s.etaStatus === "red" ? "text-danger" : s.etaStatus === "amber" ? "text-warning" : "text-subtle")}>
                  <Timer className="h-3 w-3" /> {s.openBreaks ? hhmm(s.etaMinutes) : "done"}
                  <span className="text-subtle">/ {hhmm(s.cutoff)}</span>
                </span>
              </div>
            </Link>
          ))}
          {custom.map(({ p, t }) => (
            <Link key={p.id} to="/processes" className="rounded-lg border border-primary/30 bg-primary/[0.03] p-3.5 transition-colors hover:bg-primary/[0.06]" data-tour="custom-process-tile">
              <div className="flex items-center gap-2">
                <Badge variant="default" className="shrink-0">New</Badge>
                <p className="min-w-0 flex-1 truncate text-table font-semibold">{p.name}</p>
                <span className="text-caption font-medium num">{t.matchRate.toFixed(0)}%</span>
              </div>
              <Progress value={t.matchRate} className="mt-2.5 h-1" barClass="bg-primary" />
              <div className="mt-2.5 flex items-center justify-between text-caption text-subtle">
                <span className="num">{t.unmatched} open</span>
                <span className="flex items-center gap-1"><Timer className="h-3 w-3" /> SLA {p.slaDays} d · {p.cutoff}</span>
              </div>
            </Link>
          ))}
      </SectionCard>

      <TodaysFiles className="mt-8" />

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <SectionCard title="Ageing of open breaks" description={`Value by age bucket · top 3 root causes, the rest as “Other”`}>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ageingStack} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="bucket" {...axisProps} />
                <YAxis tickFormatter={inrTick} {...axisProps} width={56} />
                <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [inr(v, { decimals: false }), n === "OTHER" ? "Other" : BREAK_INFO[n as keyof typeof BREAK_INFO]?.label ?? n]} />
                <Legend {...legendProps} formatter={(v: string) => <span className="text-caption text-muted-foreground">{v === "OTHER" ? "Other" : BREAK_INFO[v as keyof typeof BREAK_INFO]?.short}</span>} />
                {[...topCauses, "OTHER"].map((t, i, arr) => (
                  <Bar key={t} dataKey={t} stackId="a" fill={t === "OTHER" ? CHART.neutral2 : SERIES[i]} radius={i === arr.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={56} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title="Team workload"
          description="Open items per analyst · dashed line is the team average"
          actions={
            imb.warning ? (
              <Badge variant="danger" className="h-auto max-w-[260px] whitespace-normal py-0.5">
                <AlertTriangle className="h-3 w-3 shrink-0" /> {USER_MAP[imb.max]?.name.split(" ")[0]} has {imb.ratio.toFixed(1)}× the average
              </Badge>
            ) : (
              <Badge variant="success"><CheckCircle2 className="h-3 w-3" /> Balanced</Badge>
            )
          }
        >
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={teamData} layout="vertical" margin={{ left: 4, right: 24, top: 22 }}>
                <CartesianGrid {...gridProps} vertical horizontal={false} />
                <XAxis type="number" allowDecimals={false} {...axisProps} />
                <YAxis type="category" dataKey="name" {...axisProps} width={64} tick={{ ...axisTick, fill: "hsl(var(--foreground))", fontSize: 12 }} />
                <Tooltip {...tooltipStyle} formatter={(v: number, n: string) => [v, n === "open" ? "Open items" : "Daily capacity"]} />
                <ReferenceLine x={avgLoad} stroke={CHART.muted} strokeDasharray="4 4" label={{ value: `avg ${avgLoad.toFixed(1)}`, position: "top", fontSize: 11, fill: CHART.muted }} />
                <Bar dataKey="open" name="open" radius={[0, 4, 4, 0]} barSize={16}>
                  {teamData.map((t) => (
                    <Cell key={t.name} fill={t.open > avgLoad * 1.5 ? CHART.danger : CHART.accent} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      <SectionCard className="mt-6" title="Match rate · last 30 days" description="ReconAI pilot started 11-Nov. Today's value updates live as decisions are made.">
        <div className="h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trend} margin={{ left: -8, right: 12, top: 8 }}>
              <defs>
                <linearGradient id="mr-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor={CHART.accent} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={CHART.accent} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="date" interval={4} {...axisProps} />
              <YAxis domain={[70, 100]} ticks={[70, 80, 90, 100]} tickFormatter={(v) => `${v}%`} {...axisProps} />
              <Tooltip {...tooltipStyle} formatter={(v: number) => [`${v}%`, "Match rate"]} />
              <ReferenceLine y={95} stroke={CHART.success} strokeDasharray="4 4" label={{ value: "target 95%", fontSize: 11, fill: CHART.success, position: "insideTopRight" }} />
              <Area type="monotone" dataKey="rate" stroke={CHART.accent} strokeWidth={2} fill="url(#mr-fill)" dot={false} activeDot={{ r: 4 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>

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
            <table className="data-table">
              <thead>
                <tr>
                  <th>Exception</th>
                  <th>Break</th>
                  <th className="text-right">Amount</th>
                  <th>Goes to</th>
                  <th>Why</th>
                </tr>
              </thead>
              <tbody>
                {plan?.map((p) => {
                  const e = exceptions.find((x) => x.id === p.exceptionId)!;
                  return (
                    <tr key={p.exceptionId}>
                      <td className="whitespace-nowrap"><span className="id-chip">{e.id}</span> <span className="text-caption text-muted-foreground">· {PROCESS_MAP[e.process].short}</span></td>
                      <td><BreakBadge type={e.rootCause.type} /></td>
                      <td className="text-right num">{inr(e.amount)}</td>
                      <td><span className="flex items-center gap-1.5"><Avatar userId={p.analystId} size={20} /> {USER_MAP[p.analystId].name.split(" ")[0]}</span></td>
                      <td className="text-xs text-muted-foreground">{p.reason}</td>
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

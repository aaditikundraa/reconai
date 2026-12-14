import * as React from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, CalendarCheck2, CheckCircle2, ChevronDown, ChevronRight, CircleDashed, FileDown, FileSpreadsheet, IndianRupee, Inbox, Landmark, TrendingUp } from "lucide-react";
import { GL_ACCOUNTS, SUSPENSE_GL, BREAK_INFO, PROCESS_MAP, userName } from "@/lib/constants";
import { glBalances, uniqueOpen } from "@/lib/metrics";
import { slaOf } from "@/lib/classifier";
import { closeReadiness, roi } from "@/lib/finance";
import { closePackCsv, closePackPdf } from "@/lib/closePack";
import { history } from "@/lib/history";
import { fmtDate, inr, inrShort } from "@/lib/format";
import { downloadText, cn } from "@/lib/utils";
import { useApp } from "@/store/useApp";
import { useMe } from "@/store/hooks";
import { Amount, BreakBadge, Kpi, PageHeader, SectionCard, SlaBadge } from "@/components/shared";
import { QuickStart } from "@/components/QuickStart";
import { CHART, axisProps, gridProps, inrTick, tooltipStyle } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default function Finance() {
  const me = useMe();
  const { hasRun, exceptions, proposals, matches, summary, audit, baseline, openException } = useApp();
  const [openGl, setOpenGl] = React.useState<string | null>(SUSPENSE_GL);
  const [pdfBusy, setPdfBusy] = React.useState(false);

  const balances = React.useMemo(() => glBalances(exceptions), [exceptions]);
  const open = React.useMemo(() => uniqueOpen(exceptions), [exceptions]);
  const readiness = React.useMemo(() => closeReadiness(exceptions, proposals, matches, summary), [exceptions, proposals, matches, summary]);
  const suggestions = matches.filter((m) => m.status === "suggested").length;
  const r = React.useMemo(() => roi(summary, open.length, suggestions), [summary, open.length, suggestions]);
  const suspense = open.filter((e) => e.glAccount === SUSPENSE_GL).reduce((a, e) => a + e.amount, 0);
  const trend = React.useMemo(() => {
    const d = history().days.slice(0, -1).map((x) => ({ date: fmtDate(x.date).slice(0, 6), value: x.suspense }));
    return [...d, { date: "Today", value: suspense }];
  }, [suspense]);

  if (!hasRun) return <QuickStart title="Finance dashboard" />;

  const total = balances.reduce((a, g) => a + g.amount, 0);
  const finPending = proposals.filter((p) => p.status === "pending_finance");
  const writtenOff = proposals.filter((p) => p.type === "write_off" && p.status === "approved").reduce((a, p) => a + p.amount, 0);
  const suspDelta = baseline ? suspense - baseline.suspense : 0;

  const exportCsv = () => {
    downloadText(`ReconAI_close_pack_${fmtDate("2026-12-10")}.csv`, closePackCsv(exceptions));
    toast.success("Close pack CSV downloaded.");
  };
  const exportPdf = async () => {
    setPdfBusy(true);
    try {
      await closePackPdf({ exceptions, proposals, audit, summary, readiness, preparedBy: me?.name ?? "ReconAI" });
      toast.success("Close pack PDF downloaded.");
    } catch {
      toast.error("Could not build the PDF. Try the CSV export instead.");
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Finance dashboard"
        description="Unreconciled balances by GL account, suspense trend and month-end close readiness."
        why={"Pabitra: “I find out about a ₹3 lakh suspense item on day 6 of close. I need to see it on day 1.”"}
      >
        <Button variant="outline" onClick={exportCsv}>
          <FileSpreadsheet /> Export CSV
        </Button>
        <Button onClick={exportPdf} disabled={pdfBusy} data-tour="export-pdf">
          <FileDown /> {pdfBusy ? "Building PDF…" : "Export close pack (PDF)"}
        </Button>
      </PageHeader>

      <SectionCard className="mb-6" data-tour="close-meter" flush>
        <div className="grid gap-0 lg:grid-cols-[260px_minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="flex flex-col items-center justify-center gap-3 p-6">
            <RadialGauge pct={readiness.pct} tone={readiness.pct >= 85 ? "success" : readiness.pct >= 60 ? "warning" : "danger"} />
            <div className="text-center">
              <p className="text-section">Day {readiness.day} of {readiness.target}</p>
              <p className="text-caption text-muted-foreground">month-end close target</p>
            </div>
            <div className="flex gap-1" aria-hidden>
              {Array.from({ length: readiness.target }, (_, i) => (
                <span key={i} className={cn("h-1.5 w-6 rounded-full", i + 1 < readiness.day ? "bg-primary/40" : i + 1 === readiness.day ? "bg-primary" : "bg-muted")} />
              ))}
            </div>
          </div>
          <div className="border-t p-6 lg:border-l lg:border-t-0">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-2 text-section">
                <CalendarCheck2 className="h-4 w-4 text-muted-foreground" /> Close blockers
              </p>
              <Badge variant={readiness.blockers.length ? "danger" : "success"}>
                {readiness.blockers.length} blocker{readiness.blockers.length === 1 ? "" : "s"}
              </Badge>
            </div>
            {readiness.blockers.length ? (
              <div className="mt-3 divide-y rounded-lg border">
                {readiness.blockers.slice(0, 6).map((b) => {
                  const body = (
                    <>
                      <span className="min-w-0 flex-1 truncate">{b.label}</span>
                      <Amount value={b.amount} className="font-medium" />
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-subtle" />
                    </>
                  );
                  const cls = "flex w-full items-center gap-3 px-3 py-2 text-left text-table transition-colors hover:bg-muted/60";
                  return b.link.startsWith("/") ? (
                    <Link key={b.id} to={b.link} className={cls}>{body}</Link>
                  ) : (
                    <button key={b.id} onClick={() => openException(b.link)} className={cls}>{body}</button>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 flex items-center gap-2 text-table text-success"><CheckCircle2 className="h-4 w-4" /> Nothing is blocking close.</p>
            )}
            {readiness.blockers.length > 6 ? <p className="mt-2 text-caption text-muted-foreground">+{readiness.blockers.length - 6} more</p> : null}
          </div>
          <div className="border-t bg-muted/30 p-6 lg:border-l lg:border-t-0">
            <p className="text-section">Close checklist</p>
            <ul className="mt-3 space-y-1">
              {readiness.checks.map((c) => (
                <li key={c.id}>
                  <Link to={c.link} className="flex items-start gap-2.5 rounded-md p-1.5 text-table hover:bg-background">
                    {c.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-warning" />}
                    <span className="flex-1">
                      {c.label}
                      <span className="block text-caption text-muted-foreground">{c.detail}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </SectionCard>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Unreconciled balance" value={inrShort(total)} sub={`${open.length} open items across ${balances.length} GLs`} icon={Landmark} tone="warn" />
        <Kpi
          label="NEFT suspense (2190)"
          value={inrShort(suspense)}
          sub={
            suspDelta ? (
              <span className={cn("inline-flex items-center gap-0.5", suspDelta < 0 ? "text-success" : "text-danger")}>
                {suspDelta < 0 ? <ArrowDownRight className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                {inrShort(Math.abs(suspDelta))} since this morning
              </span>
            ) : (
              "Unchanged since this morning"
            )
          }
          icon={IndianRupee}
          tone={suspense > 100000 ? "bad" : "good"}
        />
        <Kpi label="Written off today" value={inrShort(writtenOff)} sub="approved write-offs, all in the audit trail" icon={TrendingUp} />
        <Kpi label="Awaiting your sign-off" value={finPending.length} sub={<Link to="/approvals" className="text-primary hover:underline">Write-offs above ₹1 L →</Link>} icon={Inbox} tone={finPending.length ? "warn" : "good"} />
      </div>

      <div className="mt-6 grid gap-6">
        <SectionCard data-tour="gl-table" title="Unreconciled balance by GL account" description="Click a row to drill into the items behind it." flush>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>GL account</th>
                    <th className="text-right">Balance</th>
                    <th className="text-right">Items</th>
                    <th className="text-right">Oldest</th>
                    <th>Main cause</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {balances.map((g) => {
                    const isOpen = openGl === g.gl;
                    return (
                      <React.Fragment key={g.gl}>
                        <tr
                          className={cn("cursor-pointer", g.gl === SUSPENSE_GL && "font-medium")}
                          data-selected={isOpen || undefined}
                          aria-expanded={isOpen}
                          onClick={() => setOpenGl(isOpen ? null : g.gl)}
                          data-tour={g.gl === SUSPENSE_GL ? "gl-2190" : undefined}
                        >
                          <td>
                            <span className="flex items-center gap-1.5">
                              {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-subtle" /> : <ChevronRight className="h-3.5 w-3.5 text-subtle" />}
                              <span className="id-chip">{g.gl}</span> <span className="whitespace-nowrap">{GL_ACCOUNTS[g.gl] ?? g.gl}</span>
                            </span>
                          </td>
                          <td className="whitespace-nowrap text-right"><Amount value={g.amount} /></td>
                          <td className="text-right num">{g.count}</td>
                          <td className={cn("text-right num", g.oldest > 3 && "text-danger")}>{g.oldest}d</td>
                          <td className="whitespace-nowrap">
                            {g.cause} <span className="text-caption text-muted-foreground">· {g.causeDetail}</span>
                          </td>
                          <td className="text-muted-foreground">{g.status}</td>
                        </tr>
                        {isOpen ? (
                          <tr className="bg-muted/40 hover:bg-muted/40">
                            <td colSpan={6} className="px-4 py-2">
                              <div className="space-y-1">
                                {g.items.map((e) => (
                                  <button key={e.id} onClick={() => openException(e.id)} className="flex w-full flex-wrap items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-background">
                                    <span className="id-chip">{e.id}</span>
                                    <BreakBadge type={e.rootCause.type} />
                                    <span className="text-muted-foreground">{PROCESS_MAP[e.process].short}</span>
                                    <SlaBadge sla={slaOf(e.ageDays)} age={e.ageDays} />
                                    <span className="text-muted-foreground">{userName(e.assignee)}</span>
                                    {e.status === "proposed" ? <Badge variant="warning">fix proposed</Badge> : null}
                                    <Amount value={e.amount} className="ml-auto font-medium" />
                                  </button>
                                ))}
                                <Link to={`/exceptions?gl=${g.gl}`} className="inline-block px-2 pt-1 text-xs text-primary hover:underline">
                                  Open in exception queue →
                                </Link>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </React.Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="font-semibold">
                    <td>Total</td>
                    <td className="text-right"><Amount value={total} /></td>
                    <td className="text-right num">{open.length}</td>
                    <td colSpan={3} />
                  </tr>
                </tfoot>
              </table>
            </div>
        </SectionCard>

        <div className="grid gap-6 lg:grid-cols-2">
          <SectionCard data-tour="suspense-trend" title="NEFT suspense (2190) · 30 days" description="Today's point is live: it drops as write-offs and matches are approved.">
            <div className="mb-3 flex items-baseline gap-3">
              <Amount value={suspense} short className={cn("text-metric", suspense > 100000 ? "text-danger" : "text-success")} />
              {suspDelta ? (
                <span className={cn("inline-flex items-center gap-0.5 text-caption font-medium", suspDelta < 0 ? "text-success" : "text-danger")}>
                  {suspDelta < 0 ? <ArrowDownRight className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                  <Amount value={Math.abs(suspDelta)} short /> since this morning
                </span>
              ) : <span className="text-caption text-muted-foreground">target under ₹1 L at close</span>}
            </div>
            <div className="h-[190px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend} margin={{ left: 0, right: 12 }}>
                  <defs>
                    <linearGradient id="susp" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={CHART.accent} stopOpacity={0.28} />
                      <stop offset="100%" stopColor={CHART.accent} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="date" interval={5} {...axisProps} />
                  <YAxis tickFormatter={inrTick} {...axisProps} width={56} />
                  <Tooltip {...tooltipStyle} formatter={(v: number) => [inr(v, { decimals: false }), "Suspense balance"]} />
                  <ReferenceLine y={100000} stroke={CHART.success} strokeDasharray="4 4" label={{ value: "close target ₹1 L", fontSize: 11, fill: CHART.success, position: "insideBottomRight" }} />
                  <Area type="monotone" dataKey="value" stroke={CHART.accent} strokeWidth={2} fill="url(#susp)" activeDot={{ r: 4 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>

          <SectionCard title="ROI of ReconAI" description="Calculated from today's live numbers.">
              <div className="grid grid-cols-2 gap-3">
                <RoiStat label="Analyst hours saved / day" value={`${r.hoursSaved} h`} sub={`${r.manualHours} h manual → ${r.aiHours} h`} />
                <RoiStat label="Capacity freed" value={`${r.fte} FTE`} sub="redeployed to investigations" />
                <RoiStat label="Annual saving" value={<Amount value={r.annualSaving} short />} sub="analyst time only" />
                <RoiStat label="Close duration" value={`${r.closeDaysBefore} → ${r.closeDaysAfter} days`} sub="target with ReconAI" />
              </div>
              <details className="mt-4 text-caption text-muted-foreground">
                <summary className="cursor-pointer select-none hover:text-foreground">Assumptions</summary>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
                  {r.assumptions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </details>
          </SectionCard>
        </div>
      </div>

      <SectionCard className="mt-6" title="Root cause by value" description="What finance needs to fix upstream, not just clear." bodyClassName="space-y-3">
          {Object.entries(
            open.reduce<Record<string, number>>((acc, e) => {
              acc[e.rootCause.type] = (acc[e.rootCause.type] ?? 0) + e.amount;
              return acc;
            }, {}),
          )
            .sort((a, b) => b[1] - a[1])
            .map(([t, v]) => {
              const info = BREAK_INFO[t as keyof typeof BREAK_INFO];
              return (
                <Link key={t} to={`/exceptions?type=${t}`} className="group flex items-center gap-3 text-sm">
                  <span className="w-44 shrink-0 truncate text-table group-hover:text-primary">{info.label}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(v / total) * 100}%` }} />
                  </div>
                  <Amount value={v} short className="w-24 shrink-0 text-right" />
                  <span className="hidden w-64 shrink-0 text-caption text-muted-foreground lg:block">{info.finance}</span>
                </Link>
              );
            })}
      </SectionCard>
    </div>
  );
}

function RoiStat({ label, value, sub }: { label: string; value: React.ReactNode; sub: string }) {
  return (
    <div className="rounded-lg bg-muted/50 p-4">
      <p className="text-caption font-medium text-muted-foreground">{label}</p>
      <p className="mt-1.5 text-[20px] font-semibold leading-7 tracking-tight num">{value}</p>
      <p className="mt-0.5 text-caption text-subtle">{sub}</p>
    </div>
  );
}

/** Radial close-readiness gauge (270° arc). */
function RadialGauge({ pct, tone }: { pct: number; tone: "success" | "warning" | "danger" }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const arc = c * 0.75;
  const filled = arc * Math.min(1, Math.max(0, pct / 100));
  return (
    <div className="relative h-[140px] w-[140px]" role="img" aria-label={`Close readiness ${pct}%`}>
      <svg viewBox="0 0 128 128" className="h-full w-full -rotate-[225deg]">
        <circle cx="64" cy="64" r={r} fill="none" strokeWidth="10" strokeLinecap="round" className="stroke-muted" strokeDasharray={`${arc} ${c}`} />
        <circle
          cx="64" cy="64" r={r} fill="none" strokeWidth="10" strokeLinecap="round"
          className={cn("transition-[stroke-dasharray] duration-700 motion-reduce:transition-none", tone === "success" ? "stroke-success" : tone === "warning" ? "stroke-warning" : "stroke-danger")}
          strokeDasharray={`${filled} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[28px] font-semibold leading-none tracking-tight num">{pct}%</span>
        <span className="mt-1 text-caption text-muted-foreground">ready</span>
      </div>
    </div>
  );
}

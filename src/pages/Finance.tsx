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
import { BreakBadge, Kpi, PageHeader, SlaBadge } from "@/components/shared";
import { QuickStart } from "@/components/QuickStart";
import { axisTick, gridStroke, tooltipStyle } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/misc";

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

      <Card className="mb-5 overflow-hidden" data-tour="close-meter">
        <div className="grid gap-0 lg:grid-cols-[1.1fr_1fr]">
          <div className="p-5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <CalendarCheck2 className="h-4 w-4" /> Close readiness
            </div>
            <p className="mt-1 text-xl font-semibold tracking-tight">
              Month-end close: Day {readiness.day} of {readiness.target} target,{" "}
              <span className={readiness.blockers.length ? "text-danger" : "text-success"}>
                {readiness.blockers.length} blocker{readiness.blockers.length === 1 ? "" : "s"}
              </span>
            </p>
            <div className="mt-4 flex items-center gap-3">
              <Progress value={readiness.pct} className="h-3" barClass={readiness.pct >= 85 ? "bg-success" : readiness.pct >= 60 ? "bg-warning" : "bg-danger"} />
              <span className="w-12 text-right text-lg font-semibold num">{readiness.pct}%</span>
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-muted-foreground">
              {Array.from({ length: readiness.target }, (_, i) => (
                <span key={i} className={cn(i + 1 === readiness.day && "font-semibold text-primary")}>
                  Day {i + 1}
                </span>
              ))}
            </div>
            {readiness.blockers.length ? (
              <div className="mt-4 space-y-1.5">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Blockers</p>
                {readiness.blockers.slice(0, 6).map((b) => {
                  const body = (
                    <>
                      <span className="flex-1">{b.label}</span>
                      <span className="font-medium num">{inr(b.amount, { decimals: false })}</span>
                    </>
                  );
                  const cls = "flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-sm hover:bg-secondary";
                  return b.link.startsWith("/") ? (
                    <Link key={b.id} to={b.link} className={cls}>{body}</Link>
                  ) : (
                    <button key={b.id} onClick={() => openException(b.link)} className={cls}>{body}</button>
                  );
                })}
                {readiness.blockers.length > 6 ? <p className="text-xs text-muted-foreground">+{readiness.blockers.length - 6} more</p> : null}
              </div>
            ) : null}
          </div>
          <div className="border-t bg-secondary/30 p-5 lg:border-l lg:border-t-0">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Close checklist</p>
            <ul className="space-y-2">
              {readiness.checks.map((c) => (
                <li key={c.id}>
                  <Link to={c.link} className="flex items-start gap-2 rounded-md p-1 text-sm hover:bg-background">
                    {c.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-warning" />}
                    <span className="flex-1">
                      {c.label}
                      <span className="block text-xs text-muted-foreground">{c.detail}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card data-tour="gl-table">
          <CardHeader>
            <CardTitle>Unreconciled balance by GL account</CardTitle>
            <CardDescription>Click a row to see the items behind it.</CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-4 py-2 font-medium">GL account</th>
                    <th className="px-3 py-2 text-right font-medium">Balance</th>
                    <th className="px-3 py-2 text-right font-medium">Items</th>
                    <th className="px-3 py-2 text-right font-medium">Oldest</th>
                    <th className="px-3 py-2 font-medium">Main cause</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {balances.map((g) => {
                    const isOpen = openGl === g.gl;
                    return (
                      <React.Fragment key={g.gl}>
                        <tr
                          className={cn("cursor-pointer border-b transition hover:bg-secondary/60", isOpen && "bg-secondary/60", g.gl === SUSPENSE_GL && "font-medium")}
                          onClick={() => setOpenGl(isOpen ? null : g.gl)}
                          data-tour={g.gl === SUSPENSE_GL ? "gl-2190" : undefined}
                        >
                          <td className="px-4 py-2.5">
                            <span className="flex items-center gap-1.5">
                              {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                              <span className="font-mono text-xs text-muted-foreground">{g.gl}</span> <span className="whitespace-nowrap">{GL_ACCOUNTS[g.gl] ?? g.gl}</span>
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right num">{inr(g.amount, { decimals: false })}</td>
                          <td className="px-3 py-2.5 text-right num">{g.count}</td>
                          <td className={cn("px-3 py-2.5 text-right num", g.oldest > 3 && "text-danger")}>{g.oldest}d</td>
                          <td className="px-3 py-2.5 text-xs">
                            {g.cause} <span className="text-muted-foreground">({g.causeDetail})</span>
                          </td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground">{g.status}</td>
                        </tr>
                        {isOpen ? (
                          <tr className="border-b bg-secondary/30">
                            <td colSpan={6} className="px-4 py-2">
                              <div className="space-y-1">
                                {g.items.map((e) => (
                                  <button key={e.id} onClick={() => openException(e.id)} className="flex w-full flex-wrap items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-background">
                                    <span className="font-mono">{e.id}</span>
                                    <BreakBadge type={e.rootCause.type} />
                                    <span className="text-muted-foreground">{PROCESS_MAP[e.process].short}</span>
                                    <SlaBadge sla={slaOf(e.ageDays)} age={e.ageDays} />
                                    <span className="text-muted-foreground">{userName(e.assignee)}</span>
                                    {e.status === "proposed" ? <Badge variant="warning">fix proposed</Badge> : null}
                                    <span className="ml-auto font-medium num">{inr(e.amount)}</span>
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
                    <td className="px-4 py-2.5">Total</td>
                    <td className="px-3 py-2.5 text-right num">{inr(total, { decimals: false })}</td>
                    <td className="px-3 py-2.5 text-right num">{open.length}</td>
                    <td colSpan={3} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card data-tour="suspense-trend">
            <CardHeader>
              <CardTitle>NEFT suspense (2190) · 30 days</CardTitle>
              <CardDescription>Today's point is live: it drops as write-offs and matches are approved.</CardDescription>
            </CardHeader>
            <CardContent className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend} margin={{ left: 0, right: 12 }}>
                  <defs>
                    <linearGradient id="susp" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke={gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={axisTick} interval={5} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v: number) => inrShort(v)} tick={axisTick} axisLine={false} tickLine={false} width={60} />
                  <Tooltip {...tooltipStyle} formatter={(v: number) => [inr(v, { decimals: false }), "Suspense balance"]} />
                  <ReferenceLine y={100000} stroke="hsl(var(--success))" strokeDasharray="4 4" label={{ value: "close target ₹1 L", fontSize: 10, fill: "hsl(var(--success))", position: "insideBottomRight" }} />
                  <Area type="monotone" dataKey="value" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#susp)" />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>ROI of ReconAI</CardTitle>
              <CardDescription>Calculated from today's live numbers.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3">
                <RoiStat label="Analyst hours saved / day" value={`${r.hoursSaved} h`} sub={`${r.manualHours} h manual → ${r.aiHours} h`} />
                <RoiStat label="Capacity freed" value={`${r.fte} FTE`} sub="redeployed to investigations" />
                <RoiStat label="Annual saving" value={inrShort(r.annualSaving)} sub="analyst time only" />
                <RoiStat label="Close duration" value={`${r.closeDaysBefore} → ${r.closeDaysAfter} days`} sub="target with ReconAI" />
              </div>
              <details className="mt-3 text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none hover:text-foreground">Assumptions</summary>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
                  {r.assumptions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </details>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="mt-5">
        <CardHeader>
          <CardTitle>Root cause by value</CardTitle>
          <CardDescription>What finance needs to fix upstream, not just clear.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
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
                  <span className="w-44 shrink-0 truncate group-hover:text-primary">{info.label}</span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full" style={{ width: `${(v / total) * 100}%`, background: info.color }} />
                  </div>
                  <span className="w-24 shrink-0 text-right num">{inrShort(v)}</span>
                  <span className="hidden w-64 shrink-0 text-xs text-muted-foreground lg:block">{info.finance}</span>
                </Link>
              );
            })}
        </CardContent>
      </Card>
    </div>
  );
}

function RoiStat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold num">{value}</p>
      <p className="text-[11px] text-muted-foreground">{sub}</p>
    </div>
  );
}

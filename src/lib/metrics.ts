/** Derived metrics for dashboards. Pure functions over app state. */
import type { Match, ProcessCode, Proposal, ReconException, SlaStatus, Txn } from "./types";
import { BREAK_INFO, PROCESSES, SIM_NOW_MINUTES } from "./constants";
import { isOpen } from "./assign";
import { slaOf } from "./classifier";

export function uniqueOpen(ex: ReconException[]): ReconException[] {
  const seen = new Set<string>();
  return ex.filter((e) => isOpen(e) && (seen.has(e.txnId) ? false : (seen.add(e.txnId), true)));
}

export interface Kpis {
  matchRate: number;
  autoRate: number;
  openCount: number;
  openValue: number;
  slaBreaches: number;
  slaBreachValue: number;
  pendingApprovals: number;
  suggestions: number;
}

export function kpis(txns: Txn[], matches: Match[], exceptions: ReconException[], proposals: Proposal[], matchRate: number, autoRate: number): Kpis {
  const open = uniqueOpen(exceptions);
  const red = open.filter((e) => slaOf(e.ageDays) === "red");
  void txns;
  return {
    matchRate,
    autoRate,
    openCount: open.length,
    openValue: open.reduce((a, e) => a + e.amount, 0),
    slaBreaches: red.length,
    slaBreachValue: red.reduce((a, e) => a + e.amount, 0),
    pendingApprovals: proposals.filter((p) => p.status === "pending" || p.status === "pending_finance").length,
    suggestions: matches.filter((m) => m.status === "suggested").length,
  };
}

export interface ProcessStat {
  code: ProcessCode;
  name: string;
  short: string;
  total: number;
  done: number;
  pct: number;
  openBreaks: number;
  openValue: number;
  sla: SlaStatus;
  etaMinutes: number; // minutes after midnight (T+1)
  cutoff: number;
  etaStatus: SlaStatus;
}

export function processStats(txns: Txn[], matches: Match[], exceptions: ReconException[]): ProcessStat[] {
  const done = new Set<string>();
  for (const m of matches) if (m.status === "auto" || m.status === "accepted") for (const id of [...m.aIds, ...m.bIds]) done.add(id);
  for (const e of exceptions) if (!isOpen(e)) done.add(e.txnId);
  const pendingIds = new Set<string>();
  for (const m of matches) if (m.status === "suggested" || m.status === "pending_approval") for (const id of [...m.aIds, ...m.bIds]) pendingIds.add(id);
  const open = uniqueOpen(exceptions);
  return PROCESSES.map((p) => {
    const recs = txns.filter((t) => t.process === p.code);
    const d = recs.filter((t) => done.has(t.id)).length;
    const breaks = open.filter((e) => e.process === p.code);
    const pending = recs.filter((t) => pendingIds.has(t.id) && !done.has(t.id)).length;
    const worst: SlaStatus = breaks.some((e) => slaOf(e.ageDays) === "red") ? "red" : breaks.some((e) => slaOf(e.ageDays) === "amber") ? "amber" : "green";
    // ETA: ~6 min per open break + 1.5 min per pending suggestion, worked by ~2 analysts in parallel
    const eta = SIM_NOW_MINUTES + Math.round((breaks.length * 6 + pending * 1.5) / 2);
    const etaStatus: SlaStatus = eta > p.cutoff ? "red" : eta > p.cutoff - 45 ? "amber" : "green";
    return {
      code: p.code,
      name: p.name,
      short: p.short,
      total: recs.length,
      done: d,
      pct: recs.length ? (d / recs.length) * 100 : 100,
      openBreaks: breaks.length,
      openValue: breaks.reduce((a, e) => a + e.amount, 0),
      sla: worst,
      etaMinutes: eta,
      cutoff: p.cutoff,
      etaStatus,
    };
  });
}

export const hhmm = (mins: number) => `${String(Math.floor(mins / 60) % 24).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

export interface GlBalance {
  gl: string;
  amount: number;
  count: number;
  oldest: number;
  avgAge: number;
  cause: string;
  causeDetail: string;
  status: string;
  items: ReconException[];
}

export function glBalances(exceptions: ReconException[]): GlBalance[] {
  const open = uniqueOpen(exceptions);
  const by = new Map<string, ReconException[]>();
  for (const e of open) by.set(e.glAccount, [...(by.get(e.glAccount) ?? []), e]);
  return [...by.entries()]
    .map(([gl, items]) => {
      const amount = items.reduce((a, e) => a + e.amount, 0);
      const causeVal: Record<string, number> = {};
      items.forEach((e) => (causeVal[BREAK_INFO[e.rootCause.type].finance] = (causeVal[BREAK_INFO[e.rootCause.type].finance] ?? 0) + e.amount));
      const [cause, cv] = Object.entries(causeVal).sort((a, b) => b[1] - a[1])[0];
      const proposed = items.filter((e) => e.status === "proposed").length;
      const inv = items.filter((e) => e.status === "investigating").length;
      const status = proposed ? `${proposed} fix${proposed > 1 ? "es" : ""} awaiting approval` : inv ? `Under investigation (${inv})` : items.some((e) => e.assignee) ? "Assigned" : "Not started";
      return {
        gl,
        amount,
        count: items.length,
        oldest: Math.max(...items.map((e) => e.ageDays)),
        avgAge: items.reduce((a, e) => a + e.ageDays * e.amount, 0) / amount,
        cause,
        causeDetail: `${Math.round((cv / amount) * 100)}% of value`,
        status,
        items: items.sort((a, b) => b.amount - a.amount),
      };
    })
    .sort((a, b) => b.amount - a.amount);
}

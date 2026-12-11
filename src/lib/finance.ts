/** Finance-controller metrics: close readiness and ROI. Pure functions over app state. */
import type { Match, Proposal, ReconException, RunSummary } from "./types";
import { HIGH_RISK_AMOUNT, SUSPENSE_GL } from "./constants";
import { uniqueOpen } from "./metrics";
import { slaOf } from "./classifier";
import { inrShort } from "./format";

export const CLOSE_DAY = 3;
export const CLOSE_TARGET = 5;

export interface CloseCheck {
  id: string;
  label: string;
  done: boolean;
  detail: string;
  link: string;
}

export interface Blocker {
  id: string;
  label: string;
  amount: number;
  link: string;
}

export interface CloseReadiness {
  day: number;
  target: number;
  pct: number;
  checks: CloseCheck[];
  blockers: Blocker[];
}

export function closeReadiness(exceptions: ReconException[], proposals: Proposal[], matches: Match[], summary?: RunSummary): CloseReadiness {
  const open = uniqueOpen(exceptions);
  const suspense = open.filter((e) => e.glAccount === SUSPENSE_GL).reduce((a, e) => a + e.amount, 0);
  const big = open.filter((e) => e.amount > HIGH_RISK_AMOUNT && e.status !== "proposed");
  const fin = proposals.filter((p) => p.status === "pending_finance");
  const aged = open.filter((e) => slaOf(e.ageDays) === "red");
  const sugg = matches.filter((m) => m.status === "suggested").length;
  const rate = summary?.matchRate ?? 0;

  const checks: CloseCheck[] = [
    { id: "feeds", label: "All 4 source feeds loaded and reconciled", done: !!summary, detail: summary ? `${summary.totalRecords} records` : "Not run yet", link: "/workbench" },
    { id: "review", label: "AI suggestions reviewed", done: sugg === 0, detail: sugg ? `${sugg} still in the review queue` : "Queue empty", link: "/matches" },
    { id: "big", label: `No open break above ${inrShort(HIGH_RISK_AMOUNT)} without a fix`, done: big.length === 0, detail: big.length ? `${big.length} items · ${inrShort(big.reduce((a, e) => a + e.amount, 0))}` : "All covered", link: "/exceptions" },
    { id: "suspense", label: `NEFT Suspense (${SUSPENSE_GL}) under ₹1 L`, done: suspense < HIGH_RISK_AMOUNT, detail: `Balance ${inrShort(suspense)}`, link: `/exceptions?gl=${SUSPENSE_GL}` },
    { id: "finance", label: "Finance approvals signed off", done: fin.length === 0, detail: fin.length ? `${fin.length} waiting for you` : "None pending", link: "/approvals" },
    { id: "sla", label: "No break older than the 3-day SLA", done: aged.length === 0, detail: aged.length ? `${aged.length} breached` : "All within SLA", link: "/exceptions" },
  ];

  const blockers: Blocker[] = [
    ...big.map((e) => ({ id: e.id, label: `${e.id} open break`, amount: e.amount, link: e.id })),
    ...fin.map((p) => ({ id: p.id, label: `${p.id} awaits Finance sign-off`, amount: p.amount, link: "/approvals" })),
  ];

  const done = checks.filter((c) => c.done).length;
  // partial credit for the match rate so the meter moves as work is done
  const pct = Math.round(Math.min(100, (done / checks.length) * 80 + Math.max(0, Math.min(1, (rate - 75) / 20)) * 20));
  return { day: CLOSE_DAY, target: CLOSE_TARGET, pct, checks, blockers };
}

export interface Roi {
  recordsPerDay: number;
  manualHours: number;
  aiHours: number;
  hoursSaved: number;
  fte: number;
  annualSaving: number;
  closeDaysBefore: number;
  closeDaysAfter: number;
  assumptions: string[];
}

export const ROI_ASSUMPTIONS = {
  manualMinPerRecord: 1.2,
  minPerException: 6,
  minPerSuggestion: 1,
  costPerHour: 650,
  workingDays: 250,
  hoursPerFte: 7.5,
};

export function roi(summary: RunSummary | undefined, openExceptions: number, suggestions: number): Roi {
  const a = ROI_ASSUMPTIONS;
  const recs = summary?.totalRecords ?? 0;
  // records here are 1 day of Northwind volume (sample); scale to the real daily book of ~1,700 records
  const scale = recs ? 1700 / recs : 1;
  const manualHours = (recs * scale * a.manualMinPerRecord) / 60;
  const aiHours = ((openExceptions * a.minPerException + suggestions * a.minPerSuggestion) * scale) / 60;
  const saved = Math.max(0, manualHours - aiHours);
  return {
    recordsPerDay: Math.round(recs * scale),
    manualHours: +manualHours.toFixed(1),
    aiHours: +aiHours.toFixed(1),
    hoursSaved: +saved.toFixed(1),
    fte: +(saved / a.hoursPerFte).toFixed(1),
    annualSaving: Math.round(saved * a.costPerHour * a.workingDays),
    closeDaysBefore: 8,
    closeDaysAfter: CLOSE_TARGET,
    assumptions: [
      `Manual matching: ${a.manualMinPerRecord} min per record (interview with Keshav)`,
      `With ReconAI: ${a.minPerException} min per exception, ${a.minPerSuggestion} min per AI suggestion`,
      `Fully loaded analyst cost ₹${a.costPerHour}/hour, ${a.workingDays} working days`,
      "Sample data scaled to Northwind's real volume of ~1,700 records a day",
    ],
  };
}

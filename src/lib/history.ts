/**
 * 30 days of deterministic history (11-Nov → 10-Dec-2026) used for trend charts, the ROI panel and
 * the rule backtest. Each historical day has KPI totals plus a labelled set of "residual candidate pairs":
 * record pairs the baseline engine left unmatched, with known outcomes from analyst decisions.
 */
import type { BacktestResult, ProcessCode, RuleCondition } from "./types";
import { BUSINESS_DATE } from "./constants";
import { addDays } from "./format";

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DayStat {
  date: string;
  records: number;
  matchRate: number;
  autoRate: number;
  openExceptions: number;
  openValue: number;
  suspense: number; // NEFT suspense 2190 balance
  slaBreaches: number;
  writeOffs: number;
}

export interface HistPair {
  date: string;
  process: ProcessCode;
  amountDiff: number; // ₹
  dateDiff: number; // days
  ref: "exact" | "embedded" | "partial" | "none";
  truth: boolean; // analysts later confirmed it as the right match
}

const PROCS: ProcessCode[] = ["UPI_IN", "UPI_OUT", "IMPS_IN", "IMPS_OUT", "NEFT_IN", "NEFT_OUT", "RTGS", "ATM", "POS", "NACH"];

let cache: { days: DayStat[]; pairs: HistPair[] } | undefined;

export function history(): { days: DayStat[]; pairs: HistPair[] } {
  if (cache) return cache;
  const r = rng(4242);
  const days: DayStat[] = [];
  const pairs: HistPair[] = [];
  let suspense = 610000;
  for (let i = 29; i >= 0; i--) {
    const date = addDays(BUSINESS_DATE, -i);
    const records = 1550 + Math.round(r() * 260);
    const trend = (29 - i) / 29; // ReconAI pilot improves things over the month
    const matchRate = 78.5 + trend * 4.5 + (r() - 0.5) * 2.2;
    const autoRate = matchRate - 2 - r() * 1.5;
    const openExceptions = Math.round(118 - trend * 42 + (r() - 0.5) * 14);
    suspense = Math.max(380000, suspense + (r() - 0.62) * 60000);
    if (i === 0) suspense = 420000;
    days.push({
      date,
      records,
      matchRate: +matchRate.toFixed(1),
      autoRate: +autoRate.toFixed(1),
      openExceptions,
      openValue: Math.round(openExceptions * (52000 + r() * 22000)),
      suspense: Math.round(suspense / 100) * 100,
      slaBreaches: Math.round(26 - trend * 12 + (r() - 0.5) * 6),
      writeOffs: Math.round(r() * 3),
    });
    const nTrue = 28 + Math.round(r() * 14);
    const nFalse = 95 + Math.round(r() * 40);
    for (let j = 0; j < nTrue; j++) {
      const u = r();
      pairs.push({
        date,
        process: PROCS[Math.floor(r() * PROCS.length)],
        amountDiff: u < 0.55 ? 0 : u < 0.82 ? +(r() * 5).toFixed(2) : +(10 + r() * 90).toFixed(2),
        dateDiff: (() => {
          const v = r();
          return v < 0.45 ? 0 : v < 0.75 ? 1 : v < 0.9 ? 2 : 3 + Math.floor(r() * 2);
        })(),
        ref: (() => {
          const v = r();
          return v < 0.35 ? "none" : v < 0.7 ? "embedded" : "partial";
        })(),
        truth: true,
      });
    }
    for (let j = 0; j < nFalse; j++) {
      const u = r();
      pairs.push({
        date,
        process: PROCS[Math.floor(r() * PROCS.length)],
        amountDiff: u < 0.015 ? 0 : u < 0.04 ? +(r() * 5).toFixed(2) : +(r() * 2500).toFixed(2),
        dateDiff: 1 + Math.floor(r() * 6), // wrong pairs are almost never same-day
        ref: r() < 0.94 ? "none" : "partial",
        truth: false,
      });
    }
  }
  cache = { days, pairs };
  return cache;
}

function pairPasses(p: HistPair, conds: RuleCondition[], process: ProcessCode | "ALL"): boolean {
  if (process !== "ALL" && p.process !== process) return false;
  if (!conds.length) return false;
  return conds.every((c) => {
    if (c.field === "amount") return c.operator === "equals" ? p.amountDiff === 0 : p.amountDiff <= c.tolerance;
    if (c.field === "date") return c.operator === "equals" ? p.dateDiff === 0 : p.dateDiff <= c.tolerance;
    if (c.operator === "equals") return p.ref === "exact";
    // "contains": embedded refs always share ≥6 chars, truncated ones share the tolerance length only if ≥ 8 digits
    if (p.ref === "embedded" || p.ref === "exact") return true;
    if (p.ref === "partial") return c.tolerance <= 10;
    return false;
  });
}

/** Backtest a rule against the last 30 days of labelled history. */
export function backtest(conds: RuleCondition[], process: ProcessCode | "ALL"): BacktestResult {
  const { days, pairs } = history();
  const out = days.map((d) => {
    const dayPairs = pairs.filter((p) => p.date === d.date);
    const hits = dayPairs.filter((p) => pairPasses(p, conds, process));
    const good = hits.filter((p) => p.truth).length;
    const bad = hits.length - good;
    return { date: d.date, before: d.matchRate, after: +(d.matchRate + ((good + bad) * 2 * 100) / d.records).toFixed(2), good, bad };
  });
  const extra = out.reduce((s, d) => s + d.good, 0);
  const falseM = out.reduce((s, d) => s + d.bad, 0);
  const avg = (k: "before" | "after") => +(out.reduce((s, d) => s + d[k], 0) / out.length).toFixed(1);
  return {
    extraMatches: extra,
    falseMatches: falseM,
    precision: extra + falseM ? +((extra / (extra + falseM)) * 100).toFixed(1) : 0,
    beforeRate: avg("before"),
    afterRate: avg("after"),
    days: out.map((d) => ({ date: d.date, before: d.before, after: d.after })),
    ranAt: new Date().toISOString(),
  };
}

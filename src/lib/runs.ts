/** Reconciliation run history and whole-run rollback (pure functions; the store wires them to maker-checker). */
import type { Match, ReconId, RunRecord, User } from "./types";
import { AS_OF_DATE, BUSINESS_DATE } from "./constants";
import { addDays } from "./format";

/** Match statuses a rollback undoes. Rejected suggestions are already unmatched. */
export const ROLLBACK_STATUSES: Match["status"][] = ["auto", "suggested", "pending_approval", "accepted"];

export interface RollbackPlan {
  matches: Match[];
  released: Match[];
  /** records that become unmatched, per reconciliation */
  freed: { reconId: ReconId; txnIds: string[] }[];
}

/** Return every match produced by `runId` to unmatched. Matches from other runs and manual matches are untouched. */
export function planRollback(matches: Match[], runId: string): RollbackPlan {
  const released = matches.filter((m) => m.runId === runId && ROLLBACK_STATUSES.includes(m.status));
  const ids = new Set(released.map((m) => m.id));
  const byRecon = new Map<ReconId, Set<string>>();
  for (const m of released) {
    const set = byRecon.get(m.reconId) ?? new Set<string>();
    [...m.aIds, ...m.bIds].forEach((id) => set.add(id));
    byRecon.set(m.reconId, set);
  }
  return {
    matches: matches.map((m) => (ids.has(m.id) ? { ...m, status: "rolled_back" as const } : m)),
    released,
    freed: [...byRecon.entries()].map(([reconId, s]) => ({ reconId, txnIds: [...s] })),
  };
}

/** Who may propose rolling back `run`, and why not. Analysts are makers; a checker approves. */
export function canProposeRollback(run: RunRecord, user: User | undefined): { ok: boolean; reason: string } {
  if (!user) return { ok: false, reason: "Choose a role first." };
  if (run.dayClosed) return { ok: false, reason: "This business day is closed — its runs are locked for audit." };
  if (run.status === "rolled_back") return { ok: false, reason: "Already rolled back." };
  if (run.status === "rollback_pending") return { ok: false, reason: "A rollback is already waiting for approval." };
  if (run.status === "superseded") return { ok: false, reason: "A later run replaced this one; roll back the latest run instead." };
  if (user.role !== "analyst") return { ok: false, reason: "Rollbacks are proposed by an analyst (maker) and approved by a checker." };
  return { ok: true, reason: "" };
}

/** Monday of the week containing `iso` (business weeks start Monday). */
export function weekStart(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7;
  return addDays(iso, -dow);
}

export function rolledBackThisWeek(runs: RunRecord[], today = AS_OF_DATE): RunRecord[] {
  const from = weekStart(today);
  return runs.filter((r) => r.status === "rolled_back" && (r.rollback?.approvedAt ?? r.ranAt).slice(0, 10) >= from);
}

const at = (d: string, hm: string) => new Date(`${d}T${hm}:00+05:30`).toISOString();

/** Earlier runs, so the history isn't empty on day one. One rollback this week, one last week. */
export function seedRuns(): RunRecord[] {
  const day = (offset: number) => addDays(BUSINESS_DATE, offset);
  const st = (total: number, rate: number, auto: number, exc: number, sug: number) => ({
    totalRecords: total, matched: Math.round((total * rate) / 100), autoMatched: Math.round((total * auto) / 200), suggested: sug, exceptions: exc, matchRate: rate, autoRate: auto,
  });
  return [
    { id: "RUN-0401", ranAt: at(day(-8), "09:12"), by: "robin", businessDate: day(-9), stats: st(1342, 93.8, 88.1, 61, 34), status: "superseded", dayClosed: true },
    {
      id: "RUN-0402", ranAt: at(day(-8), "11:40"), by: "robin", businessDate: day(-9), stats: st(1342, 96.9, 91.0, 44, 30), status: "rolled_back", dayClosed: true,
      rollback: { proposalId: "APR-1987", reason: "GL extract was loaded twice — every GL line matched against a duplicate.", requestedBy: "robin", requestedAt: at(day(-8), "12:05"), approvedBy: "keshav", approvedAt: at(day(-8), "12:21"), matchesReleased: 611, exceptionsRaised: 0 },
    },
    { id: "RUN-0403", ranAt: at(day(-8), "12:30"), by: "robin", businessDate: day(-9), stats: st(1342, 94.1, 88.4, 59, 33), status: "superseded", dayClosed: true, rerunOf: "RUN-0402" },
    { id: "RUN-0406", ranAt: at(day(-2), "09:05"), by: "ananya", businessDate: day(-3), stats: st(1360, 94.6, 89.2, 55, 31), status: "superseded", dayClosed: true },
    {
      id: "RUN-0407", ranAt: at(day(-1), "09:20"), by: "robin", businessDate: day(-2), stats: st(1371, 98.2, 95.6, 21, 12), status: "rolled_back", dayClosed: true,
      rollback: { proposalId: "APR-1996", reason: "Experimental IMPS rule R-103 went live by mistake — 227 false matches in the backtest.", requestedBy: "robin", requestedAt: at(day(-1), "10:02"), approvedBy: "keshav", approvedAt: at(day(-1), "10:14"), matchesReleased: 233, exceptionsRaised: 41 },
    },
    { id: "RUN-0408", ranAt: at(day(-1), "10:30"), by: "robin", businessDate: day(-2), stats: st(1371, 94.3, 88.9, 58, 32), status: "superseded", dayClosed: true, rerunOf: "RUN-0407" },
    { id: "RUN-0409", ranAt: at(day(0), "09:10"), by: "vikram", businessDate: day(-1), stats: st(1355, 94.0, 88.5, 60, 33), status: "superseded", dayClosed: true },
  ];
}

/** Escalation matrix: which level (and person) owns an exception, based on its age and amount. Pure functions. */
import type { ProcessCode, ReconException } from "./types";
import { userName } from "./constants";
import { inrShort } from "./format";

export type EscLevel = 1 | 2 | 3;

export interface EscalationRule {
  level: EscLevel;
  userId: string;
  /** escalate once the exception is at least this many days old */
  ageDays: number;
  /** …or once it is at least this amount (₹); null = no amount trigger */
  amount: number | null;
  process: ProcessCode | "ALL";
}

export const DEFAULT_MATRIX: EscalationRule[] = [
  { level: 1, userId: "robin", ageDays: 1, amount: null, process: "ALL" },
  { level: 2, userId: "keshav", ageDays: 3, amount: 100000, process: "ALL" },
  { level: 3, userId: "pabitra", ageDays: 7, amount: 1000000, process: "ALL" },
];

export const LEVEL_LABEL: Record<0 | EscLevel, string> = { 0: "Not escalated", 1: "L1", 2: "L2", 3: "L3" };

type Subject = Pick<ReconException, "ageDays" | "amount" | "process">;

const applies = (r: EscalationRule, e: Subject) => r.process === "ALL" || r.process === e.process;
const triggered = (r: EscalationRule, e: Subject) => e.ageDays >= r.ageDays || (r.amount !== null && e.amount >= r.amount);

/** The highest level whose age or amount trigger fires. A process-specific rule beats an "ALL" rule at the same level. */
export function levelFor(e: Subject, matrix: EscalationRule[]): EscalationRule | undefined {
  const hits = matrix.filter((r) => applies(r, e) && triggered(r, e));
  return hits.sort((a, b) => b.level - a.level || (a.process === "ALL" ? 1 : 0) - (b.process === "ALL" ? 1 : 0))[0];
}

/** The next level reached purely by ageing, and in how many days. Undefined when already at the top. */
export function nextEscalation(e: Subject, matrix: EscalationRule[]): { rule: EscalationRule; inDays: number } | undefined {
  const cur = levelFor(e, matrix)?.level ?? 0;
  const next = matrix
    .filter((r) => applies(r, e) && r.level > cur)
    .map((r) => ({ rule: r, inDays: Math.max(1, r.ageDays - e.ageDays) }))
    .sort((a, b) => a.inDays - b.inDays || a.rule.level - b.rule.level)[0];
  return next;
}

export interface EscalationView {
  level: 0 | EscLevel;
  owner?: string;
  label: string;
  why: string;
  next?: string;
}

export function describeEscalation(e: Subject, matrix: EscalationRule[]): EscalationView {
  const r = levelFor(e, matrix);
  const n = nextEscalation(e, matrix);
  const next = n ? `escalates to ${userName(n.rule.userId).split(" ")[0]} (L${n.rule.level}) in ${n.inDays} day${n.inDays === 1 ? "" : "s"}` : undefined;
  if (!r) return { level: 0, label: LEVEL_LABEL[0], why: "Younger than every age trigger and below every amount trigger.", next };
  const byAmount = r.amount !== null && e.amount >= r.amount && e.ageDays < r.ageDays;
  return {
    level: r.level,
    owner: r.userId,
    label: `L${r.level} · ${userName(r.userId).split(" ")[0]}`,
    why: byAmount ? `Amount ${inrShort(e.amount)} ≥ ${inrShort(r.amount!)}` : `Age ${e.ageDays} d ≥ ${r.ageDays} d`,
    next,
  };
}

/** Checks a proposed matrix; returns problems in plain words (empty = valid). */
export function validateMatrix(m: EscalationRule[]): string[] {
  const out: string[] = [];
  for (const lvl of [1, 2, 3] as EscLevel[]) if (!m.some((r) => r.level === lvl && r.process === "ALL")) out.push(`Level L${lvl} needs a rule for all processes.`);
  for (const r of m) {
    if (!(r.ageDays >= 0) || !Number.isInteger(r.ageDays)) out.push(`L${r.level}: age trigger must be a whole number of days.`);
    if (r.amount !== null && !(r.amount > 0)) out.push(`L${r.level}: amount trigger must be above zero (or empty).`);
  }
  const all = (l: EscLevel) => m.find((r) => r.level === l && r.process === "ALL");
  const [a, b, c] = [all(1), all(2), all(3)];
  if (a && b && c && !(a.ageDays < b.ageDays && b.ageDays < c.ageDays)) out.push("Age triggers must increase from L1 to L3.");
  return out;
}

export function matrixSummary(m: EscalationRule[]): string {
  return m
    .slice()
    .sort((x, y) => x.level - y.level)
    .map((r) => `L${r.level} ${userName(r.userId).split(" ")[0]}${r.process !== "ALL" ? ` [${r.process}]` : ""}: ≥${r.ageDays}d${r.amount !== null ? ` or ≥${inrShort(r.amount)}` : ""}`)
    .join("; ");
}

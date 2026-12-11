/**
 * ReconAI matching engine.
 *
 * Three reconciliations run over the normalised records:
 *   BANK_GL      bank statement  ↔ general ledger
 *   SWITCH_BANK  UPI/IMPS switch ↔ bank statement (UPI/IMPS lines)
 *   CARD_BANK    bank card credits ↔ card settlement lines (one-to-many)
 *
 * Passes, in order: exact (amount + ref) → fuzzy reference → amount + date window → live custom rules
 * → one-to-many (batch grouping, then capped subset-sum) → reversal pairing.
 * Every match carries a 0–100 confidence and a field-by-field breakdown (see scorePair / explainMatch).
 * Anything under AUTO_MATCH_THRESHOLD is only ever *suggested*.
 */
import type { BreakType, FieldScore, Match, MatchPass, ProcessCode, ReconId, RuleCondition, Txn } from "../types";
import { AUTO_MATCH_THRESHOLD } from "../constants";
import { daysBetween, inr } from "../format";
import { compareRefs, normRef, refCandidates } from "../normalize";

export const WEIGHTS = { Amount: 40, Reference: 30, Date: 20, Direction: 5, Process: 5 } as const;
export const AMOUNT_TOLERANCE_PCT = 0.5; // fees/GST band
export const SUBSET_POOL_CAP = 24;
export const SUBSET_MAX_ITEMS = 6;
export const SUBSET_MAX_STEPS = 60000;

const cents = (n: number) => Math.round(n * 100);
const RAIL = (p: ProcessCode) => p.replace(/_(IN|OUT)$/, "");

export interface LiveRule {
  id: string;
  name: string;
  process: ProcessCode | "ALL";
  conditions: RuleCondition[];
  confidence: number;
}

export interface ScoreResult {
  confidence: number;
  breakdown: FieldScore[];
}

// ------------------------------------------------------------------ scoring ------------------------------------------------------------------

function amountScore(a: number, b: number, labelA = "", labelB = ""): FieldScore {
  const diff = Math.abs(a - b);
  const base = { field: "Amount" as const, aValue: inr(a), bValue: inr(b), weight: WEIGHTS.Amount };
  if (diff < 0.005) return { ...base, result: "match", points: 40, note: `amount identical (${inr(a)})` };
  const pctDiff = (diff / Math.max(a, b)) * 100;
  if (pctDiff <= AMOUNT_TOLERANCE_PCT)
    return {
      ...base,
      result: "partial",
      points: 22,
      note: `amount differs by ${inr(diff)} (${pctDiff.toFixed(2)}%) — consistent with MDR + 18% GST deducted${labelA && labelB ? ` from ${labelA}` : ""}`,
    };
  return { ...base, result: "mismatch", points: 0, note: `amounts differ by ${inr(diff)}` };
}

function dateScore(a: string, b: string): FieldScore {
  const d = Math.abs(daysBetween(a, b));
  const base = { field: "Date" as const, aValue: a, bValue: b, weight: WEIGHTS.Date };
  if (d === 0) return { ...base, result: "match", points: 20, note: "same date" };
  if (d === 1) return { ...base, result: "partial", points: 13, note: "dates 1 day apart (within T+1 tolerance)" };
  if (d <= 3) return { ...base, result: "partial", points: 7, note: `dates ${d} days apart` };
  return { ...base, result: "mismatch", points: 0, note: `dates ${d} days apart (outside tolerance)` };
}

function directionScore(a: Txn, b: Txn, expectOpposite = false): FieldScore {
  const base = { field: "Direction" as const, aValue: a.drCr ?? "n/a", bValue: b.drCr ?? "n/a", weight: WEIGHTS.Direction };
  if (!a.drCr || !b.drCr) return { ...base, result: "na", points: 5, note: "direction not in one file" };
  const same = a.drCr === b.drCr;
  if (expectOpposite) return same ? { ...base, result: "mismatch", points: 0, note: "same direction" } : { ...base, result: "match", points: 5, note: "opposite directions (as expected for a reversal)" };
  return same ? { ...base, result: "match", points: 5, note: `both ${a.drCr}` } : { ...base, result: "mismatch", points: 0, note: "debit vs credit" };
}

function processScore(a: Txn, b: Txn): FieldScore {
  const base = { field: "Process" as const, aValue: a.process, bValue: b.process, weight: WEIGHTS.Process };
  if (a.process === b.process) return { ...base, result: "match", points: 5, note: "same process" };
  if (RAIL(a.process) === RAIL(b.process)) return { ...base, result: "partial", points: 3, note: "same payment rail" };
  return { ...base, result: "mismatch", points: 0, note: "different process" };
}

export function scorePair(a: Txn, b: Txn): ScoreResult {
  const ref = compareRefs(a, b);
  const refField: FieldScore = {
    field: "Reference",
    aValue: a.ref || "—",
    bValue: b.ref || "—",
    weight: WEIGHTS.Reference,
    result: ref.result === "exact" ? "match" : ref.result === "none" ? "mismatch" : "partial",
    points: ref.result === "exact" ? 30 : ref.result === "embedded" ? 24 : ref.result === "partial" ? 18 : 0,
    note: ref.result === "embedded" ? `RRN/UTR ${ref.note}` : ref.note,
  };
  const breakdown = [amountScore(a.amount, b.amount, a.source, b.source), refField, dateScore(a.date, b.date), directionScore(a, b), processScore(a, b)];
  return { confidence: Math.min(100, breakdown.reduce((s, f) => s + f.points, 0)), breakdown };
}

export function scoreOneToMany(one: Txn, many: Txn[], byBatch: boolean): ScoreResult {
  const sum = many.reduce((s, t) => s + t.amount, 0);
  const amount = amountScore(one.amount, sum);
  amount.bValue = `${inr(sum)} (${many.length} lines)`;
  if (amount.result === "match") amount.note = `bank credit equals the sum of ${many.length} settlements (${inr(sum)})`;
  const maxDays = Math.max(...many.map((t) => Math.abs(daysBetween(one.date, t.date))));
  const date = dateScore(one.date, many[0].date);
  if (maxDays === 0) date.note = "all settlements on the same date as the credit";
  const sameNetwork = many.every((t) => t.process === one.process);
  const ref: FieldScore = byBatch
    ? { field: "Reference", aValue: one.ref, bValue: many[0].ref, weight: 30, result: "match", points: 30, note: `batch ${one.ref} quoted on the bank credit` }
    : {
        field: "Reference",
        aValue: one.ref || "—",
        bValue: `${many.length} merchant lines`,
        weight: 30,
        result: "partial",
        points: Math.max(9, 17 - Math.max(0, many.length - 3) * 2),
        note: `no batch id on the bank credit — combination found by subset-sum over same-day ${one.process === "VISA" ? "Visa" : "RuPay"} settlements`,
      };
  const dir: FieldScore = { field: "Direction", aValue: one.drCr ?? "CR", bValue: "CR", weight: 5, result: "match", points: 5, note: "credits on both sides" };
  const proc: FieldScore = { field: "Process", aValue: one.process, bValue: many[0].process, weight: 5, result: sameNetwork ? "match" : "partial", points: sameNetwork ? 5 : 2, note: sameNetwork ? "same card network" : "mixed networks" };
  const breakdown = [amount, ref, date, dir, proc];
  return { confidence: Math.min(100, breakdown.reduce((s, f) => s + f.points, 0)), breakdown };
}

export function scoreReversal(orig: Txn, rev: Txn): ScoreResult {
  const ref = compareRefs(orig, rev);
  const refField: FieldScore = {
    field: "Reference",
    aValue: orig.ref,
    bValue: rev.ref,
    weight: 30,
    result: ref.result === "none" ? "mismatch" : ref.result === "exact" ? "match" : "partial",
    points: ref.result === "exact" ? 30 : ref.result === "none" ? 0 : 24,
    note: ref.result === "none" ? "no shared reference" : `original ${ref.note.replace("found inside", "quoted in")}`,
  };
  const breakdown = [amountScore(orig.amount, rev.amount), refField, dateScore(orig.date, rev.date), directionScore(orig, rev, true), processScore(orig, rev)];
  return { confidence: Math.min(100, breakdown.reduce((s, f) => s + f.points, 0)), breakdown };
}

/** Recompute breakdown + explanation for a stored match (matches are stored compactly). */
export function explainMatch(m: Match, txns: Record<string, Txn>): { score: ScoreResult; explanation: string; a: Txn[]; b: Txn[] } {
  const a = m.aIds.map((id) => txns[id]).filter(Boolean);
  const b = m.bIds.map((id) => txns[id]).filter(Boolean);
  let score: ScoreResult;
  if (m.pass === "reversal") score = scoreReversal(a[0], b[0]);
  else if (b.length > 1 || a.length > 1) {
    const [one, many] = a.length === 1 ? [a[0], b] : [b[0], a];
    score = scoreOneToMany(one, many, m.pass === "exact");
  } else score = scorePair(a[0], b[0]);
  const conf = m.confidence;
  const parts = score.breakdown.filter((f) => f.field !== "Direction" && f.field !== "Process").map((f) => f.note);
  const prefix = m.pass === "reversal" ? `Paired as a reversal with ${conf}% confidence` : m.pass === "manual" ? `Manually matched (system score ${conf}%)` : `Matched with ${conf}% confidence`;
  let explanation = `${prefix}: ${parts.join(", ")}.`;
  if (m.ruleId) explanation += ` Matched by live rule ${m.ruleId}.`;
  if (conf < AUTO_MATCH_THRESHOLD && m.status !== "accepted" && m.status !== "auto") explanation += ` Below the ${AUTO_MATCH_THRESHOLD}% auto-match threshold, so it needs a human decision.`;
  return { score: { ...score, confidence: conf }, explanation, a, b };
}

// ------------------------------------------------------------------ engine ------------------------------------------------------------------

export interface ReconScope {
  id: ReconId;
  a: Txn[];
  b: Txn[];
}

export function buildScopes(txns: Txn[]): ReconScope[] {
  const bank = txns.filter((t) => t.source === "bank");
  return [
    { id: "BANK_GL", a: bank, b: txns.filter((t) => t.source === "gl") },
    { id: "SWITCH_BANK", a: txns.filter((t) => t.source === "switch"), b: bank.filter((t) => /^(UPI|IMPS)_/.test(t.process)) },
    { id: "CARD_BANK", a: bank.filter((t) => (t.process === "RUPAY" || t.process === "VISA") && t.drCr === "CR"), b: txns.filter((t) => t.source === "card") },
  ];
}

export interface EngineResult {
  matches: Match[];
  unmatched: { reconId: ReconId; txnId: string; side: "a" | "b" }[];
  stats: { pass: Record<MatchPass, number>; steps: number };
}

function classifyPairBreak(s: ScoreResult): BreakType | undefined {
  const [amount, ref, date] = s.breakdown;
  if (amount.result === "partial") return "AMOUNT_DIFF";
  if (ref.result === "match" && date.result !== "match") return "TIMING";
  if (ref.result !== "match") return "REFERENCE_MISMATCH";
  if (date.result !== "match") return "TIMING";
  return undefined;
}

let matchSeq = 0;

export function runMatching(txns: Txn[], rules: LiveRule[] = []): EngineResult {
  matchSeq = 0;
  const matches: Match[] = [];
  const unmatched: EngineResult["unmatched"] = [];
  const passCount: Record<MatchPass, number> = { exact: 0, fuzzy_ref: 0, amount_date: 0, custom_rule: 0, one_to_many: 0, reversal: 0, manual: 0 };
  let steps = 0;

  for (const scope of buildScopes(txns)) {
    const usedA = new Set<string>();
    const usedB = new Set<string>();
    const push = (aIds: string[], bIds: string[], pass: MatchPass, s: ScoreResult, breakType?: BreakType, ruleId?: string) => {
      aIds.forEach((x) => usedA.add(x));
      bIds.forEach((x) => usedB.add(x));
      passCount[pass]++;
      const auto = s.confidence >= AUTO_MATCH_THRESHOLD;
      matches.push({
        id: `M-${scope.id === "BANK_GL" ? "BG" : scope.id === "SWITCH_BANK" ? "SB" : "CB"}-${String(++matchSeq).padStart(4, "0")}`,
        reconId: scope.id,
        aIds,
        bIds,
        pass,
        confidence: s.confidence,
        status: auto ? "auto" : "suggested",
        breakType: auto ? undefined : breakType,
        ruleId,
      });
    };

    // indexes over side B
    const byAmount = new Map<number, Txn[]>();
    const byRef = new Map<string, Txn[]>();
    const bySuffix = new Map<string, Txn[]>();
    const addIdx = (m: Map<string | number, Txn[]>, k: string | number, t: Txn) => {
      const l = m.get(k);
      if (l) l.push(t);
      else m.set(k, [t]);
    };
    for (const t of scope.b) {
      addIdx(byAmount as Map<string | number, Txn[]>, cents(t.amount), t);
      for (const r of refCandidates(t)) {
        addIdx(byRef as Map<string | number, Txn[]>, r, t);
        if (/^\d{12}$/.test(r)) addIdx(bySuffix as Map<string | number, Txn[]>, r.slice(2), t);
      }
      const nr = normRef(t.ref);
      if (nr) addIdx(byRef as Map<string | number, Txn[]>, nr, t);
    }
    const aSorted = [...scope.a].sort((x, y) => x.row - y.row);

    if (scope.id === "CARD_BANK") {
      // exact one-to-many by batch id quoted on the bank credit
      const byBatch = new Map<string, Txn[]>();
      for (const t of scope.b) addIdx(byBatch as Map<string | number, Txn[]>, normRef(t.ref), t);
      for (const a of aSorted) {
        const group = (byBatch.get(normRef(a.ref)) ?? []).filter((t) => !usedB.has(t.id));
        if (!group.length) continue;
        const sum = group.reduce((s, t) => s + t.amount, 0);
        if (cents(sum) !== cents(a.amount)) continue;
        push([a.id], group.map((t) => t.id), "exact", scoreOneToMany(a, group, true));
      }
    } else {
      // Pass 1 — exact: amount + primary reference
      for (const a of aSorted) {
        const ra = normRef(a.ref);
        if (!ra) continue;
        const cands = (byRef.get(ra) ?? []).filter((b) => !usedB.has(b.id) && cents(b.amount) === cents(a.amount) && normRef(b.ref) === ra && Math.abs(daysBetween(a.date, b.date)) <= 5);
        if (!cands.length) continue;
        cands.sort((x, y) => Math.abs(daysBetween(a.date, x.date)) - Math.abs(daysBetween(a.date, y.date)) || x.row - y.row);
        const s = scorePair(a, cands[0]);
        push([a.id], [cands[0].id], "exact", s, classifyPairBreak(s));
      }

      // Pass 2 — fuzzy reference: RRN/UTR extracted from narration, truncated refs, amount within fee band
      for (const a of aSorted) {
        if (usedA.has(a.id)) continue;
        const pool = new Map<string, Txn>();
        for (const r of refCandidates(a)) {
          for (const b of byRef.get(r) ?? []) pool.set(b.id, b);
          if (/^\d{10}$/.test(r)) for (const b of bySuffix.get(r) ?? []) pool.set(b.id, b);
          if (/^\d{12}$/.test(r)) for (const b of byRef.get(r.slice(2)) ?? []) pool.set(b.id, b);
        }
        let best: { b: Txn; s: ScoreResult } | undefined;
        for (const b of pool.values()) {
          steps++;
          if (usedB.has(b.id)) continue;
          const s = scorePair(a, b);
          const [amt, ref] = s.breakdown;
          if (amt.result === "mismatch" || ref.result === "mismatch") continue;
          if (s.breakdown[2].result === "mismatch") continue;
          if (!best || s.confidence > best.s.confidence) best = { b, s };
        }
        if (best) push([a.id], [best.b.id], "fuzzy_ref", best.s, classifyPairBreak(best.s));
      }

      // Pass 3 — amount + date window (±2 days), unique candidate only
      for (const a of aSorted) {
        if (usedA.has(a.id)) continue;
        const cands = (byAmount.get(cents(a.amount)) ?? []).filter(
          (b) => !usedB.has(b.id) && Math.abs(daysBetween(a.date, b.date)) <= 2 && (!a.drCr || !b.drCr || a.drCr === b.drCr) && RAIL(a.process) === RAIL(b.process),
        );
        steps += cands.length;
        if (cands.length !== 1) continue;
        const s = scorePair(a, cands[0]);
        s.confidence = Math.min(s.confidence, 78);
        push([a.id], [cands[0].id], "amount_date", s, "REFERENCE_MISMATCH");
      }

      // Pass 3b — live custom rules from the rule sandbox
      for (const rule of rules) {
        for (const a of aSorted) {
          if (usedA.has(a.id)) continue;
          if (rule.process !== "ALL" && a.process !== rule.process) continue;
          const cands = scope.b.filter((b) => !usedB.has(b.id) && ruleMatches(rule.conditions, a, b));
          steps += cands.length;
          if (cands.length !== 1) continue;
          const s = scorePair(a, cands[0]);
          s.confidence = Math.min(rule.confidence, 94);
          push([a.id], [cands[0].id], "custom_rule", s, classifyPairBreak(s) ?? "REFERENCE_MISMATCH", rule.id);
        }
      }
    }

    // Pass 4 — one-to-many via capped subset-sum (card settlements)
    if (scope.id === "CARD_BANK") {
      for (const a of aSorted) {
        if (usedA.has(a.id)) continue;
        const pool = scope.b
          .filter((b) => !usedB.has(b.id) && b.process === a.process && Math.abs(daysBetween(a.date, b.date)) <= 1 && b.amount <= a.amount)
          .sort((x, y) => y.amount - x.amount)
          .slice(0, SUBSET_POOL_CAP);
        const res = subsetSum(pool.map((t) => cents(t.amount)), cents(a.amount), SUBSET_MAX_ITEMS, SUBSET_MAX_STEPS);
        steps += res.steps;
        if (!res.indices) continue;
        const group = res.indices.map((i) => pool[i]);
        push([a.id], group.map((t) => t.id), "one_to_many", scoreOneToMany(a, group, false), "ONE_TO_MANY");
      }
    }

    // Pass 5 — reversal pairing within one side (original and reversal 1–3 days apart)
    for (const [side, used] of [[scope.a, usedA], [scope.b, usedB]] as const) {
      const open = side.filter((t) => !used.has(t.id) && t.drCr);
      for (const x of open) {
        if (used.has(x.id)) continue;
        for (const y of open) {
          if (y === x || used.has(y.id) || x.drCr === y.drCr) continue;
          if (cents(x.amount) !== cents(y.amount)) continue;
          const dd = daysBetween(x.date, y.date);
          if (Math.abs(dd) > 3) continue;
          const looksRev = /\b(RTN|REV|RETURN|REVERSAL)\b/i.test(x.text + " " + y.text);
          const ref = compareRefs(x, y);
          if (!looksRev && ref.result === "none") continue;
          const [orig, rev] = dd >= 0 ? [x, y] : [y, x];
          const s = scoreReversal(orig, rev);
          used.add(orig.id);
          used.add(rev.id);
          passCount.reversal++;
          matches.push({ id: `M-RV-${String(++matchSeq).padStart(4, "0")}`, reconId: scope.id, aIds: [orig.id], bIds: [rev.id], pass: "reversal", confidence: s.confidence, status: s.confidence >= AUTO_MATCH_THRESHOLD ? "auto" : "suggested", breakType: "REVERSAL" });
          break;
        }
      }
    }

    for (const t of scope.a) if (!usedA.has(t.id)) unmatched.push({ reconId: scope.id, txnId: t.id, side: "a" });
    for (const t of scope.b) if (!usedB.has(t.id)) unmatched.push({ reconId: scope.id, txnId: t.id, side: "b" });
  }
  return { matches, unmatched, stats: { pass: passCount, steps } };
}

export function ruleMatches(conditions: RuleCondition[], a: Txn, b: Txn): boolean {
  if (!conditions.length) return false;
  return conditions.every((c) => {
    if (c.field === "amount") return c.operator === "equals" ? cents(a.amount) === cents(b.amount) : Math.abs(a.amount - b.amount) <= c.tolerance + 0.001;
    if (c.field === "date") return c.operator === "equals" ? a.date === b.date : Math.abs(daysBetween(a.date, b.date)) <= c.tolerance;
    if (c.field === "reference") {
      const r = compareRefs(a, b);
      if (c.operator === "equals") return r.result === "exact";
      return r.result !== "none" || sharesSubstring(a.text + " " + a.ref, b.text + " " + b.ref, Math.max(4, c.tolerance));
    }
    return false;
  });
}

function sharesSubstring(x: string, y: string, n: number): boolean {
  const a = normRef(x);
  const b = normRef(y);
  for (let i = 0; i + n <= a.length; i++) {
    const sub = a.slice(i, i + n);
    if (/\d{3,}/.test(sub) && b.includes(sub)) return true;
  }
  return false;
}

/** Find indices of up to maxItems values (≥2) summing exactly to target. Values should be sorted descending. */
export function subsetSum(values: number[], target: number, maxItems: number, maxSteps: number): { indices?: number[]; steps: number } {
  let steps = 0;
  const n = values.length;
  // suffix sums for pruning
  const chosen: number[] = [];
  let found: number[] | undefined;
  const dfs = (start: number, remaining: number): boolean => {
    if (remaining === 0 && chosen.length >= 2) {
      found = [...chosen];
      return true;
    }
    if (chosen.length >= maxItems || ++steps > maxSteps) return false;
    for (let i = start; i < n; i++) {
      const v = values[i];
      if (v > remaining) continue;
      // the largest (maxItems - chosen) remaining values must be able to reach `remaining`
      let reach = 0;
      for (let j = i, c = chosen.length; j < n && c < maxItems; j++, c++) reach += values[j];
      if (reach < remaining) return false;
      chosen.push(i);
      if (dfs(i + 1, remaining - v)) return true;
      chosen.pop();
      if (steps > maxSteps) return false;
    }
    return false;
  };
  dfs(0, target);
  return { indices: found, steps };
}

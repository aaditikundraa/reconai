/**
 * Root-cause classifier: for every record left unmatched by the engine, decide which of the 8 break types
 * is most likely, with a confidence and a one-line reason, and propose a fix. Rule-based, deterministic,
 * written to read like an analyst's note.
 */
import type { BreakType, Match, ProcessCode, ReconException, ReconId, RootCause, SlaStatus, SourceKind, Txn } from "./types";
import { AS_OF_DATE, BUSINESS_DATE, GENERAL_SUSPENSE_GL, GL_ACCOUNTS, PROCESS_MAP, SLA_DAYS, SUSPENSE_GL } from "./constants";
import { daysBetween, fmtDate, inr } from "./format";
import { compareRefs, extractRefTokens, normRef } from "./normalize";
import { scorePair, type ScoreResult } from "./matching/engine";

export interface ClassifyContext {
  txns: Record<string, Txn>;
  bySource: Record<SourceKind, Txn[]>;
  matches: Match[];
  /** record id → matches it participates in (any status except rejected) */
  matchIndex: Map<string, Match[]>;
}

export function buildContext(txns: Txn[], matches: Match[]): ClassifyContext {
  const map: Record<string, Txn> = {};
  const bySource: Record<SourceKind, Txn[]> = { bank: [], switch: [], gl: [], card: [] };
  for (const t of txns) {
    map[t.id] = t;
    bySource[t.source].push(t);
  }
  const matchIndex = new Map<string, Match[]>();
  for (const m of matches) {
    if (m.status === "rejected") continue;
    for (const id of [...m.aIds, ...m.bIds]) {
      const l = matchIndex.get(id);
      if (l) l.push(m);
      else matchIndex.set(id, [m]);
    }
  }
  return { txns: map, bySource, matches, matchIndex };
}

const isMatchedIn = (ctx: ClassifyContext, id: string, recon: ReconId) => (ctx.matchIndex.get(id) ?? []).some((m) => m.reconId === recon);

function meaningfulRefs(t: Txn): string[] {
  const toks = extractRefTokens(t.text);
  return toks.filter((x) => !/^S\d{8}$/.test(x));
}

export function classifyRecord(t: Txn, recon: ReconId, ctx: ClassifyContext): RootCause {
  const text = t.text.toUpperCase();

  if (/\b(RTN|REV|RETURN|REVERSAL)\b/.test(text)) {
    return { type: "REVERSAL", confidence: 84, reason: `Narration flags a return (“${t.text.slice(0, 48)}”); the original transfer was sent 1–3 days earlier.` };
  }

  // Duplicate: same-source twin with the same amount, date and reference that is already matched
  const twins = ctx.bySource[t.source].filter((x) => x.id !== t.id && x.amount === t.amount && x.date === t.date && normRef(x.ref) === normRef(t.ref) && x.text === t.text);
  if (twins.length && twins.some((x) => isMatchedIn(ctx, x.id, recon))) {
    const tw = twins.find((x) => isMatchedIn(ctx, x.id, recon))!;
    const v = (x: Txn) => (x.source === "gl" ? `voucher ${x.altRef}` : x.id);
    return { type: "DUPLICATE", confidence: 94, reason: `Identical amount, date and description to ${v(tw)}, which is already matched — ${v(t)} looks like a second posting.` };
  }

  if (recon === "BANK_GL" && t.source === "bank") {
    if (meaningfulRefs(t).length === 0 && t.drCr === "CR") {
      const neft = /NEFT|REMITTER/.test(text);
      return {
        type: "UNKNOWN_SUSPENSE",
        confidence: 88,
        reason: `Credit has no RRN/UTR and a vague narration (“${t.text}”) — parked in ${neft ? "NEFT suspense (2190)" : "general suspense (2999)"} until the remitter is identified.`,
      };
    }
    const sw = ctx.bySource.switch.find((s) => normRef(s.ref) === normRef(t.ref) || compareRefs(s, t).result !== "none");
    if (sw) {
      return { type: "MISSING_IN_GL", confidence: 95, reason: `Switch confirms RRN ${sw.ref} as SUCCESS on ${fmtDate(sw.date)}, but no GL voucher references it — the posting was never made.` };
    }
    return { type: "MISSING_IN_GL", confidence: 78, reason: `Bank shows ${t.ref} for ${inr(t.amount)} but no GL entry quotes this reference or amount within ±3 days.` };
  }

  if (t.source === "gl") {
    const age = daysBetween(t.date, BUSINESS_DATE);
    if (/LATE/.test(text) || (age <= 0 && /^(NEFT|RTGS)/.test(PROCESS_MAP[t.process].name.toUpperCase()))) {
      return { type: "TIMING", confidence: 82, reason: `Posted in the GL on ${fmtDate(t.date)} after the last NEFT batch cut-off; the bank leg is expected in the T+1 statement.` };
    }
    if (age <= 1) return { type: "TIMING", confidence: 70, reason: `GL posting dated ${fmtDate(t.date)} with no bank leg yet — likely to arrive in the next statement.` };
  }

  if (recon === "CARD_BANK") {
    if (t.source === "bank") {
      const pool = ctx.bySource.card.filter((c) => c.process === t.process && Math.abs(daysBetween(c.date, t.date)) <= 1 && !isMatchedIn(ctx, c.id, recon));
      return { type: "ONE_TO_MANY", confidence: 80, reason: `Card credit with no batch id; ${pool.length} unmatched same-day ${t.process === "VISA" ? "Visa" : "RuPay"} settlement lines could make up ${inr(t.amount)}.` };
    }
    return { type: "ONE_TO_MANY", confidence: 72, reason: `Settlement line in batch ${t.ref} not yet tied to a bank credit — likely part of a pooled (one-to-many) credit.` };
  }

  if (recon === "SWITCH_BANK" && t.source === "switch") {
    return { type: "TIMING", confidence: 68, reason: `Switch shows the transaction as SUCCESS on ${fmtDate(t.date)}; the bank credit has not appeared yet (settlement cycle lag).` };
  }

  // Fallback: look at the best candidate on the other side
  const best = bestCandidates(t, recon, ctx, 1)[0];
  if (best) {
    const [amt, ref] = best.score.breakdown;
    if (amt.result === "partial") return { type: "AMOUNT_DIFF", confidence: 74, reason: `Closest counterpart ${best.txn.id} ${amt.note}.` };
    if (ref.result !== "match") return { type: "REFERENCE_MISMATCH", confidence: 70, reason: `Closest counterpart ${best.txn.id} has the same amount but a different reference (${ref.note}).` };
  }
  return { type: "UNKNOWN_SUSPENSE", confidence: 52, reason: "No counterpart, reference or pattern found — needs manual investigation." };
}

export function suggestedFix(t: Txn, rc: RootCause): string {
  switch (rc.type) {
    case "REFERENCE_MISMATCH":
      return "Confirm the RRN inside the narration and accept the candidate match; log a parser fix for the bank-statement reference format.";
    case "ONE_TO_MANY":
      return "Group the same-day settlement lines that sum to the credit and propose a one-to-many match.";
    case "REVERSAL":
      return "Pair the return with the original debit and close both as net-zero (no P&L impact).";
    case "TIMING":
      return "No action today — auto-recheck against the T+1 statement; escalate if still open at T+2.";
    case "MISSING_IN_GL":
      return `Raise a JV to GL ${PROCESS_MAP[t.process].gl} for ${inr(t.amount)} with the switch/bank evidence attached.`;
    case "DUPLICATE":
      return `Reverse the duplicate ${t.source === "gl" ? `voucher ${t.altRef}` : "entry"} with a contra JV; no write-off needed.`;
    case "AMOUNT_DIFF":
      return "Book the MDR + GST difference to fee expense (GL 6105) and match on the net amount.";
    case "UNKNOWN_SUSPENSE":
      return "Request remitter details from the sending bank; if unclaimed after 30 days, propose a write-off / transfer to unclaimed deposits.";
    case "FILE_NOT_RECEIVED":
      return "Ask the source team for a resend and load the file from the Workbench; escalate if it is not received by cut-off.";
  }
}

export function glAccountFor(t: Txn, type: BreakType): string {
  if (t.source === "gl" && t.glAccount) return t.glAccount;
  if (type === "UNKNOWN_SUSPENSE") return /NEFT|REMITTER/i.test(t.text) ? SUSPENSE_GL : GENERAL_SUSPENSE_GL;
  return PROCESS_MAP[t.process]?.gl ?? GENERAL_SUSPENSE_GL;
}

export function ageOf(t: Txn): number {
  const d = t.bookDate && t.bookDate < t.date ? t.bookDate : t.date;
  return Math.max(0, daysBetween(d, AS_OF_DATE));
}

export function slaOf(ageDays: number): SlaStatus {
  if (ageDays > SLA_DAYS) return "red";
  if (ageDays >= SLA_DAYS - 1) return "amber";
  return "green";
}

export function ageBucket(ageDays: number): string {
  if (ageDays <= 1) return "0–1 d";
  if (ageDays <= 3) return "2–3 d";
  if (ageDays <= 7) return "4–7 d";
  if (ageDays <= 15) return "8–15 d";
  return "15+ d";
}
export const AGE_BUCKETS = ["0–1 d", "2–3 d", "4–7 d", "8–15 d", "15+ d"];

export function complexityOf(t: Txn, type: BreakType): 1 | 2 | 3 {
  if (type === "ONE_TO_MANY" || type === "UNKNOWN_SUSPENSE" || t.amount >= 500000) return 3;
  if (type === "TIMING" || type === "AMOUNT_DIFF") return 1;
  return 2;
}

export function sideOf(recon: ReconId, source: SourceKind): "a" | "b" {
  if (recon === "BANK_GL") return source === "bank" ? "a" : "b";
  if (recon === "SWITCH_BANK") return source === "switch" ? "a" : "b";
  return source === "bank" ? "a" : "b";
}

export function oppositeSource(recon: ReconId, source: SourceKind): SourceKind {
  if (recon === "BANK_GL") return source === "bank" ? "gl" : "bank";
  if (recon === "SWITCH_BANK") return source === "switch" ? "bank" : "switch";
  return source === "bank" ? "card" : "bank";
}

/** Candidate counterparts for an unmatched record, scored with the same engine scoring. */
export function bestCandidates(t: Txn, recon: ReconId, ctx: ClassifyContext, limit = 3): { txn: Txn; score: ScoreResult }[] {
  const other = oppositeSource(recon, t.source);
  const pool = ctx.bySource[other].filter((x) => {
    if (isMatchedIn(ctx, x.id, recon)) return false;
    if (recon === "SWITCH_BANK" && other === "bank" && !/^(UPI|IMPS)_/.test(x.process)) return false;
    return true;
  });
  const scored = pool
    .map((x) => ({ txn: x, score: scorePair(t, x) }))
    .filter((c) => c.score.breakdown[0].result !== "mismatch" || c.score.breakdown[1].result !== "mismatch")
    .sort((a, b) => b.score.confidence - a.score.confidence);
  return scored.slice(0, limit);
}

let excSeq = 1000;

export function buildExceptions(unmatched: { reconId: ReconId; txnId: string }[], ctx: ClassifyContext): ReconException[] {
  excSeq = 1000;
  const out: ReconException[] = [];
  for (const u of unmatched) {
    const t = ctx.txns[u.txnId];
    if (!t) continue;
    const rc = classifyRecord(t, u.reconId, ctx);
    const age = ageOf(t);
    out.push({
      id: `EXC-${++excSeq}`,
      reconId: u.reconId,
      txnId: t.id,
      process: t.process as ProcessCode,
      amount: t.amount,
      glAccount: glAccountFor(t, rc.type),
      rootCause: rc,
      suggestedFix: suggestedFix(t, rc),
      ageDays: age,
      status: "open",
      notes: [],
      attachments: [],
      complexity: complexityOf(t, rc.type),
    });
  }
  return out;
}

export function glName(code: string) {
  return GL_ACCOUNTS[code] ? `${code} · ${GL_ACCOUNTS[code]}` : code;
}

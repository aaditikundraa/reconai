/**
 * After the first reconciliation run, layer on "yesterday's" team context so every screen has something real:
 * aged exceptions already assigned (deliberately unbalanced), a few analyst notes, and proposals other
 * analysts raised that are waiting for the checker. Deterministic.
 */
import type { AuditEntry, Match, MatchingRule, Proposal, ReconException, Txn } from "../types";
import { backtest } from "../history";

export interface DemoLayer {
  exceptions: ReconException[];
  matches: Match[];
  proposals: Proposal[];
  audit: Omit<AuditEntry, "id" | "seq">[];
}

const at = (d: string, hm: string) => new Date(`${d}T${hm}:00+05:30`).toISOString();

export function applyDemoLayer(exceptions: ReconException[], matches: Match[], txns: Record<string, Txn>): DemoLayer {
  const ex = exceptions.map((e) => ({ ...e, notes: [...e.notes] }));
  const ms = matches.map((m) => ({ ...m }));
  const proposals: Proposal[] = [];
  const audit: DemoLayer["audit"] = [];
  let pSeq = 2000;

  // ---- assignments for carried-forward (aged) items: unbalanced on purpose ----
  const aged = ex.filter((e) => e.ageDays >= 2).sort((a, b) => a.id.localeCompare(b.id));
  aged.forEach((e, i) => {
    let who: string;
    if (e.process === "RUPAY" || e.process === "VISA") who = "ananya";
    else if (e.process === "RTGS") who = "vikram";
    else if (i % 5 === 4) who = "meera";
    else if (i % 7 === 6) who = "arjun";
    else who = "robin";
    e.assignee = who;
    e.status = e.ageDays >= 4 ? "investigating" : "open";
    audit.push({ at: at("2026-12-09", "10:" + String(10 + (i % 40)).padStart(2, "0")), actor: "keshav", role: "manager", action: "Assigned exception", entityType: "assignment", entityId: e.id, before: "Unassigned", after: who, reason: "Carried forward from previous day" });
  });

  const note = (e: ReconException | undefined, author: string, day: string, hm: string, text: string) => {
    if (!e) return;
    e.notes.push({ id: `${e.id}-n${e.notes.length + 1}`, author, at: at(day, hm), text });
  };
  const find = (pred: (e: ReconException, t: Txn) => boolean) => ex.find((e) => txns[e.txnId] && pred(e, txns[e.txnId]));
  note(find((e) => e.amount === 300000), "robin", "2026-12-08", "15:42", "Emailed the remitting bank's NEFT desk for sender details. No response yet — will chase tomorrow.");
  note(find((e) => e.amount === 300000), "keshav", "2026-12-10", "09:15", "Still open on day 6. Please escalate or propose next steps — this is the biggest item in NEFT suspense.");
  note(find((e) => e.amount === 1250000), "vikram", "2026-12-09", "11:05", "RTGS credit confirmed with RBI settlement report; branch never raised the JV. Asked branch ops to post.");
  note(find((e) => e.amount === 475000), "robin", "2026-12-01", "12:30", "Clearing house return memo requested. Narration only says MISC CR.");
  note(find((e) => e.rootCause.type === "DUPLICATE" && e.amount === 560000), "robin", "2026-12-05", "16:10", "Two vouchers for the same IMPS credit — maker posted twice after a system timeout.");

  // ---- proposals raised by other analysts, waiting for the checker ----
  const proposeMatch = (m: Match | undefined, maker: string, reason: string, when: string) => {
    if (!m) return;
    m.status = "pending_approval";
    const amount = Math.max(...[...m.aIds, ...m.bIds].map((id) => txns[id]?.amount ?? 0));
    const p: Proposal = {
      id: `APR-${++pSeq}`,
      type: "match",
      maker,
      createdAt: when,
      reason,
      amount,
      confidence: m.confidence,
      matchId: m.id,
      exceptionIds: [],
      status: "pending",
      approvals: [],
      description: `Accept ${m.pass === "one_to_many" ? "one-to-many" : "suggested"} match ${m.id}`,
    };
    proposals.push(p);
    audit.push({ at: when, actor: maker, role: "analyst", action: "Proposed match", entityType: "proposal", entityId: p.id, after: m.id, reason });
  };

  const sug = ms.filter((m) => m.status === "suggested");
  const amt = (m: Match) => Math.max(...[...m.aIds, ...m.bIds].map((id) => txns[id]?.amount ?? 0));
  const smallRef = sug.filter((m) => m.reconId === "SWITCH_BANK" && m.breakType === "REFERENCE_MISMATCH" && m.confidence >= 85 && amt(m) < 60000).slice(0, 3);
  smallRef.forEach((m, i) => proposeMatch(m, "meera", "RRN in narration matches the switch record; amount and date identical.", at("2026-12-11", `09:${String(5 + i * 3).padStart(2, "0")}`)));
  proposeMatch(
    sug.find((m) => m.breakType === "AMOUNT_DIFF" && m.reconId === "SWITCH_BANK" && amt(m) < 100000 && m.confidence >= 80),
    "arjun",
    "Difference equals MDR 0.15% + 18% GST per merchant agreement.",
    at("2026-12-11", "09:21"),
  );
  proposeMatch(
    sug.find((m) => m.pass === "one_to_many" && amt(m) > 200000),
    "ananya",
    "Visa pooled credit — 5 merchant settlements of 07-Dec add up exactly; Visa portal confirms pooled payout.",
    at("2026-12-10", "17:48"),
  );
  proposeMatch(
    sug.find((m) => m.breakType === "AMOUNT_DIFF" && m.reconId === "BANK_GL" && amt(m) >= 790000),
    "vikram",
    "RTGS charges ₹1,200 + GST deducted by remitter bank; book difference to fee expense.",
    at("2026-12-10", "18:02"),
  );

  const proposeWriteOff = (e: ReconException | undefined, maker: string, reason: string, when: string) => {
    if (!e) return;
    e.status = "proposed";
    const p: Proposal = {
      id: `APR-${++pSeq}`,
      type: "write_off",
      maker,
      createdAt: when,
      reason,
      amount: e.amount,
      exceptionIds: [e.id],
      status: "pending",
      approvals: [],
      description: `Write off ${e.id} (${txns[e.txnId]?.text ?? ""})`,
    };
    proposals.push(p);
    audit.push({ at: when, actor: maker, role: maker === "keshav" ? "manager" : "analyst", action: "Proposed write-off", entityType: "proposal", entityId: p.id, after: e.id, reason });
  };
  proposeWriteOff(find((e) => e.amount === 12450), "arjun", "Cash deposit adjustment with no customer claim after branch follow-up; immaterial.", at("2026-12-11", "09:34"));
  proposeWriteOff(find((e) => e.amount === 6800), "keshav", "Sub-₹10k unidentified credit; move to sundry income per policy 4.2.", at("2026-12-11", "09:40"));

  return { exceptions: ex, matches: ms, proposals, audit };
}

export function seedRules(): MatchingRule[] {
  const neftV1 = [
    { field: "amount" as const, operator: "within" as const, tolerance: 10 },
    { field: "date" as const, operator: "within" as const, tolerance: 3 },
  ];
  const neftV2 = [
    { field: "amount" as const, operator: "within" as const, tolerance: 5 },
    { field: "date" as const, operator: "within" as const, tolerance: 2 },
  ];
  const upi = [
    { field: "amount" as const, operator: "within" as const, tolerance: 1 },
    { field: "reference" as const, operator: "contains" as const, tolerance: 6 },
  ];
  const imps = [{ field: "amount" as const, operator: "within" as const, tolerance: 50 }];
  return [
    {
      id: "R-101",
      name: "NEFT inward — small amount & date tolerance",
      state: "live",
      currentVersion: 2,
      liveVersion: 2,
      versions: [
        { version: 1, conditions: neftV1, process: "NEFT_IN", confidence: 88, createdBy: "keshav", createdAt: at("2026-11-15", "11:00"), note: "Initial rule after NEFT batch-split issue", backtest: backtest(neftV1, "NEFT_IN") },
        { version: 2, conditions: neftV2, process: "NEFT_IN", confidence: 90, createdBy: "keshav", createdAt: at("2026-12-02", "16:20"), note: "Tightened after 3 false matches in week 48", backtest: backtest(neftV2, "NEFT_IN") },
      ],
    },
    {
      id: "R-102",
      name: "UPI rounding — ±₹1 with partial RRN",
      state: "pending",
      currentVersion: 1,
      versions: [{ version: 1, conditions: upi, process: "UPI_IN", confidence: 90, createdBy: "keshav", createdAt: at("2026-12-10", "18:30"), note: "PSP rounds paise on some merchant settlements", backtest: backtest(upi, "UPI_IN") }],
    },
    {
      id: "R-103",
      name: "IMPS — wide amount band (experiment)",
      state: "draft",
      currentVersion: 1,
      versions: [{ version: 1, conditions: imps, process: "ALL", confidence: 85, createdBy: "keshav", createdAt: at("2026-12-11", "08:50"), note: "Testing whether a ±₹50 band helps IMPS breaks" }],
    },
  ];
}

export function seedRuleProposal(rules: MatchingRule[]): Proposal {
  const b = rules.find((r) => r.id === "R-102")?.versions[0].backtest;
  return {
    id: "APR-1999",
    type: "rule",
    maker: "keshav",
    createdAt: at("2026-12-10", "18:31"),
    reason: b ? `Backtest: +${b.extraMatches} matches over 30 days, ${b.falseMatches} false matches (${b.precision}% precision). Reduces UPI rounding breaks.` : "Reduces UPI rounding breaks.",
    amount: 0,
    ruleId: "R-102",
    ruleVersion: 1,
    exceptionIds: [],
    status: "pending",
    approvals: [],
    description: "Put rule R-102 v1 (UPI rounding — ±₹1 with partial RRN) live",
  };
}

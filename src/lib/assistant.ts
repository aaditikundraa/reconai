/**
 * Natural-language assistant.
 *  - Rule-based mode (default, no API key): intent detection + answers computed from live app state.
 *  - Claude mode (optional): if the user saves an Anthropic API key in Settings, the question and a compact
 *    snapshot of app state are sent to the Claude API directly from the browser.
 * Answers are lightweight markdown: lines, "- " bullets, **bold**, and references like EXC-1004 / M-BG-0012
 * which the UI turns into clickable links. {{page:/route|Label}} renders a navigation link.
 */
import type { Match, ProcessCode, Proposal, ReconException, Txn, User } from "./types";
import { BREAK_INFO, GL_ACCOUNTS, PROCESS_MAP, PROCESSES, SUSPENSE_GL, USERS, userName } from "./constants";
import { inr, inrShort, fmtDate, plural } from "./format";
import { canApprove, isHighRisk } from "./approvals";
import { isOpen, workload } from "./assign";
import { slaOf } from "./classifier";
import { DEFAULT_MATRIX, describeEscalation, type EscalationRule } from "./escalation";
import { fileChecklist, hm, type FileRow } from "./expectedFiles";
import { rolledBackThisWeek } from "./runs";
import type { RunRecord } from "./types";

export interface AssistantInput {
  txns: Record<string, Txn>;
  exceptions: ReconException[];
  matches: Match[];
  proposals: Proposal[];
  user?: User;
  hasRun: boolean;
  /** Phase 2 context (optional so older callers keep working) */
  escalation?: EscalationRule[];
  runs?: RunRecord[];
  files?: FileRow[];
}

export const SUGGESTED_QUESTIONS = [
  "Why is the NEFT suspense account off by ₹4.2 lakh?",
  "What is breaching SLA right now?",
  "Who has the most open items?",
  "What is pending for me to approve?",
  "What is the match rate for UPI inward?",
  "What is escalated to me?",
  "Which files are late today?",
  "Show runs rolled back this week",
];

const PROCESS_WORDS: [RegExp, ProcessCode[]][] = [
  [/upi\s*(inward|in\b|credit)/, ["UPI_IN"]],
  [/upi\s*(outward|out\b|debit)/, ["UPI_OUT"]],
  [/\bupi\b/, ["UPI_IN", "UPI_OUT"]],
  [/imps\s*(inward|in\b)/, ["IMPS_IN"]],
  [/imps\s*(outward|out\b)/, ["IMPS_OUT"]],
  [/\bimps\b/, ["IMPS_IN", "IMPS_OUT"]],
  [/neft\s*(inward|in\b)/, ["NEFT_IN"]],
  [/neft\s*(outward|out\b)/, ["NEFT_OUT"]],
  [/\bneft\b/, ["NEFT_IN", "NEFT_OUT"]],
  [/\brtgs\b/, ["RTGS"]],
  [/\brupay\b/, ["RUPAY"]],
  [/\bvisa\b/, ["VISA"]],
  [/\bcards?\b/, ["RUPAY", "VISA"]],
  [/\batm\b|\bnfs\b/, ["ATM"]],
  [/\bpos\b/, ["POS"]],
  [/\bnach\b/, ["NACH"]],
  [/\bcts\b|cheque|clearing/, ["CTS"]],
  [/\bbbps\b|bill/, ["BBPS"]],
  [/\baeps\b|aadhaar/, ["AEPS"]],
];

function detectProcesses(q: string): ProcessCode[] | undefined {
  for (const [re, codes] of PROCESS_WORDS) if (re.test(q)) return codes;
  return undefined;
}

function detectGl(q: string): string | undefined {
  const code = q.match(/\b(2\d{3})\b/);
  if (code && GL_ACCOUNTS[code[1]]) return code[1];
  if (/neft\s*suspense|suspense.*neft/.test(q)) return SUSPENSE_GL;
  if (/general suspense|suspense/.test(q)) return /neft/.test(q) ? SUSPENSE_GL : undefined;
  return undefined;
}

const open = (ex: ReconException[]) => ex.filter(isOpen);

/** Dedupe: one record can be open in two reconciliations; count its value once. */
function uniqueByTxn(ex: ReconException[]) {
  const seen = new Set<string>();
  return ex.filter((e) => (seen.has(e.txnId) ? false : (seen.add(e.txnId), true)));
}

function excLine(e: ReconException, txns: Record<string, Txn>) {
  const t = txns[e.txnId];
  return `- ${e.id} · **${inr(e.amount)}** · ${BREAK_INFO[e.rootCause.type].short} · ${e.ageDays}d old — ${t ? t.text.slice(0, 42) : ""}`;
}

export function answerRuleBased(question: string, s: AssistantInput): string {
  const q = question.toLowerCase();
  if (!s.hasRun) {
    return "I don't have today's results yet. Load the sample files and run reconciliation from the {{page:/workbench|Workbench}} (or use the one-click button on any dashboard), then ask me again.";
  }
  const ex = open(s.exceptions);

  // P2-a. escalations for the current user
  if (/escalat/.test(q)) {
    if (!s.user) return "Choose a role first — escalations are routed to a person.";
    const matrix = s.escalation ?? DEFAULT_MATRIX;
    const withEsc = uniqueByTxn(ex).map((e) => ({ e, v: describeEscalation(e, matrix) }));
    const mine = withEsc.filter((x) => x.v.owner === s.user!.id).sort((a, b) => b.e.amount - a.e.amount);
    const byLevel = [1, 2, 3].map((l) => withEsc.filter((x) => x.v.level === l).length);
    if (!mine.length) return `Nothing is escalated to **${s.user.name}** right now. Across the team: ${byLevel.map((n, i) => `L${i + 1} ${n}`).join(" · ")}. See the {{page:/settings/escalation|escalation matrix}}.`;
    return [
      `**${mine.length}** open exception${mine.length > 1 ? "s" : ""} worth **${inrShort(mine.reduce((a, x) => a + x.e.amount, 0))}** are escalated to you (${mine[0].v.label.split(" ·")[0]}${mine.some((x) => x.v.level !== mine[0].v.level) ? " and others" : ""}).`,
      ...mine.slice(0, 6).map(({ e, v }) => `- ${e.id} · **${inr(e.amount)}** · L${v.level} because ${v.why.charAt(0).toLowerCase() + v.why.slice(1)}${v.next ? ` · ${v.next}` : ""}`),
      mine.length > 6 ? `
…and ${mine.length - 6} more: {{page:/exceptions?level=mine|open them all}}.` : `
Filter the {{page:/exceptions?level=mine|exceptions list}} by “Escalated to me” to work them.`,
    ].join("\n");
  }

  // P2-b. late or missing source files
  if (/\bfiles?\b/.test(q) && /late|missing|arriv|received|today|status/.test(q)) {
    const rows = s.files ?? fileChecklist({});
    const bad = rows.filter((r) => r.status === "Late" || r.status === "Missing");
    const changed = rows.filter((r) => r.status === "Format changed");
    const head = bad.length ? `**${bad.length}** of ${rows.length} expected files are late or missing today:` : `All ${rows.length} expected files have arrived today.`;
    const fileExc = (id: string) => s.exceptions.find((e) => e.txnId === id && isOpen(e))?.id;
    return [
      head,
      ...bad.map((r) => `- **${r.name}** (${r.processLabel}) · ${r.status} — expected ${hm(r.expected)}, ${r.note}${fileExc(r.id) ? ` · ${fileExc(r.id)}` : ""}`),
      changed.length ? `
Format changed but auto-mapped: ${changed.map((r) => r.name).join(", ")}.` : "",
      `
The {{page:/workbench|Workbench}} shows today's checklist with arrival times and row counts.`,
    ].join("\n");
  }

  // P2-c. runs rolled back this week
  if (/roll(ed)?[\s-]*back|rollback/.test(q)) {
    const list = rolledBackThisWeek(s.runs ?? []);
    if (!list.length) return "No reconciliation runs have been rolled back this week. See {{page:/runs|Run history}}.";
    return [
      `**${list.length}** run${list.length > 1 ? "s were" : " was"} rolled back this week:`,
      ...list.map((r) => `- **${r.id}** (business date ${fmtDate(r.businessDate)}) — rolled back ${r.rollback?.approvedAt ? fmtDate(r.rollback.approvedAt.slice(0, 10)) : ""} · proposed by ${userName(r.rollback?.requestedBy)}, approved by ${userName(r.rollback?.approvedBy)} · “${r.rollback?.reason ?? ""}”`),
      `
Details and re-runs are in {{page:/runs|Run history}}.`,
    ].join("\n");
  }

  // 1. pending approvals for the current user
  if (/pending|approv|inbox|sign.?off/.test(q)) {
    const mine = s.proposals.filter((p) => canApprove(p, s.user).ok);
    const own = s.proposals.filter((p) => (p.status === "pending" || p.status === "pending_finance") && p.maker === s.user?.id);
    if (!s.user) return "Choose a role first — approvals depend on who you are.";
    if (!mine.length) {
      let txt = `Nothing is waiting for **${s.user.name}** to approve right now.`;
      if (own.length) txt += `\n\nYou have ${own.length} proposal${own.length > 1 ? "s" : ""} of your own awaiting a checker (maker-checker: you can't approve your own):\n${own.map((p) => `- ${p.id} · ${p.description} · ${inr(p.amount)}`).join("\n")}`;
      return txt;
    }
    const high = mine.filter(isHighRisk);
    const total = mine.reduce((a, p) => a + p.amount, 0);
    return [
      `**${mine.length}** item${mine.length > 1 ? "s" : ""} worth **${inrShort(total)}** are waiting for you; **${high.length}** are high-risk and must be approved one by one.`,
      ...mine.slice(0, 8).map((p) => `- ${p.id} · ${p.type === "write_off" ? "Write-off" : p.type === "rule" ? "Rule go-live" : "Match"} · ${inr(p.amount)}${p.confidence !== undefined ? ` · AI ${p.confidence}%` : ""} · by ${userName(p.maker)}${isHighRisk(p) ? " · ⚠ high risk" : ""}`),
      `\nOpen the {{page:/approvals|Approvals inbox}} to act on them.`,
    ].join("\n");
  }

  // 2. SLA breaches
  if (/sla|breach|overdue|aged|ageing|aging|late/.test(q)) {
    const red = uniqueByTxn(ex.filter((e) => slaOf(e.ageDays) === "red")).sort((a, b) => b.amount - a.amount);
    const amber = ex.filter((e) => slaOf(e.ageDays) === "amber");
    if (!red.length) return `No exceptions are past the 3-day SLA. ${amber.length} are approaching it (2–3 days old).`;
    const byProc: Record<string, number> = {};
    red.forEach((e) => (byProc[e.process] = (byProc[e.process] ?? 0) + e.amount));
    const top = Object.entries(byProc).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return [
      `**${red.length}** exceptions worth **${inrShort(red.reduce((a, e) => a + e.amount, 0))}** are past the 3-day SLA; another ${amber.length} turn red within a day.`,
      `Most exposed: ${top.map(([p, v]) => `${PROCESS_MAP[p as ProcessCode].short} (${inrShort(v)})`).join(", ")}.`,
      `Largest breaches:`,
      ...red.slice(0, 6).map((e) => excLine(e, s.txns) + ` · ${userName(e.assignee)}`),
    ].join("\n");
  }

  // 3. workload
  if (/who|workload|most open|busiest|team|analyst/.test(q)) {
    const load = workload(s.exceptions);
    const rows = Object.entries(load).sort((a, b) => b[1] - a[1]);
    const unassigned = ex.filter((e) => !e.assignee).length;
    const [topId, topN] = rows[0];
    const avg = rows.reduce((a, r) => a + r[1], 0) / rows.length;
    return [
      `**${userName(topId)}** has the most open items (**${topN}**), ${avg ? (topN / avg).toFixed(1) : "—"}× the team average of ${avg.toFixed(1)}.`,
      ...rows.map(([id, n]) => `- ${userName(id)}: ${n} open`),
      unassigned ? `\n${unassigned} exceptions are unassigned — **Auto-assign** on the {{page:/operations|Operations dashboard}} balances them by skill and load.` : "",
    ].join("\n");
  }

  // 4. match rate for a process
  if (/match\s*rate|matched|how (much|many).*match|progress|complete/.test(q)) {
    const procs = detectProcesses(q);
    const set = procs ?? PROCESSES.map((p) => p.code);
    const recs = Object.values(s.txns).filter((t) => t.row > 0 && set.includes(t.process));
    const ids = new Set(recs.map((r) => r.id));
    const doneIds = new Set<string>();
    for (const m of s.matches) if (m.status === "auto" || m.status === "accepted") for (const id of [...m.aIds, ...m.bIds]) if (ids.has(id)) doneIds.add(id);
    for (const e of s.exceptions) if (!isOpen(e) && ids.has(e.txnId)) doneIds.add(e.txnId);
    const rate = recs.length ? (doneIds.size / recs.length) * 100 : 0;
    const pend = s.matches.filter((m) => m.status === "suggested" && [...m.aIds, ...m.bIds].some((id) => ids.has(id))).length;
    const brk = uniqueByTxn(ex.filter((e) => set.includes(e.process)));
    const label = procs ? procs.map((p) => PROCESS_MAP[p].name).join(" + ") : "all processes";
    return [
      `Match rate for **${label}** is **${rate.toFixed(1)}%** (${doneIds.size} of ${recs.length} records).`,
      `- ${pend} AI suggestions are waiting for a decision`,
      `- ${plural(brk.length, "open exception")} worth ${inrShort(brk.reduce((a, e) => a + e.amount, 0))}`,
      brk.length ? `\nBiggest open items:\n${brk.sort((a, b) => b.amount - a.amount).slice(0, 3).map((e) => excLine(e, s.txns)).join("\n")}` : "",
    ].join("\n");
  }

  // 5. why is an account / process off
  const gl = detectGl(q);
  const procs = detectProcesses(q);
  if (gl || procs || /why|off|differ|balance|unreconciled|explain/.test(q)) {
    const subset = uniqueByTxn(ex.filter((e) => (gl ? e.glAccount === gl : procs ? procs.includes(e.process) : true)));
    const label = gl ? `GL ${gl} · ${GL_ACCOUNTS[gl]}` : procs ? procs.map((p) => PROCESS_MAP[p].name).join(" + ") : "the bank";
    if (!subset.length) return `${label} has no open unreconciled items right now. 🎉`;
    const total = subset.reduce((a, e) => a + e.amount, 0);
    const byCause: Record<string, { n: number; v: number }> = {};
    subset.forEach((e) => {
      const c = (byCause[e.rootCause.type] ??= { n: 0, v: 0 });
      c.n++;
      c.v += e.amount;
    });
    const causes = Object.entries(byCause).sort((a, b) => b[1].v - a[1].v);
    const big = [...subset].sort((a, b) => b.amount - a.amount);
    const lead = big[0];
    const leadTxn = s.txns[lead.txnId];
    const lines = [
      `**${label}** is off by **${inr(total, { decimals: false })} (${inrShort(total)})** across ${subset.length} open item${subset.length > 1 ? "s" : ""}.`,
      `Breakdown by likely cause:`,
      ...causes.map(([t, c]) => `- ${BREAK_INFO[t as keyof typeof BREAK_INFO].label}: ${c.n} item${c.n > 1 ? "s" : ""}, ${inrShort(c.v)}`),
      `\nThe largest is ${lead.id}: ${inr(lead.amount)} received on ${fmtDate(leadTxn?.bookDate ?? leadTxn?.date)} (${lead.ageDays} days old) — ${lead.rootCause.reason}`,
      `Suggested next step: ${lead.suggestedFix}`,
    ];
    if (big.length > 1) lines.push(`\nOther items:\n${big.slice(1, 5).map((e) => excLine(e, s.txns)).join("\n")}`);
    return lines.join("\n");
  }

  return [
    "I can answer questions about today's reconciliation from live data. Try:",
    ...SUGGESTED_QUESTIONS.map((x) => `- ${x}`),
  ].join("\n");
}

/** Compact JSON context for the Claude API mode. */
export function snapshotForLLM(s: AssistantInput) {
  const ex = uniqueByTxn(open(s.exceptions));
  const byGl: Record<string, number> = {};
  ex.forEach((e) => (byGl[e.glAccount] = (byGl[e.glAccount] ?? 0) + e.amount));
  return {
    currentUser: s.user ? { name: s.user.name, role: s.user.title } : null,
    businessDate: "10-Dec-2026",
    openExceptions: ex.length,
    unreconciledByGl: Object.entries(byGl).map(([gl, v]) => ({ gl, name: GL_ACCOUNTS[gl], amount: Math.round(v) })),
    pendingSuggestions: s.matches.filter((m) => m.status === "suggested").length,
    workload: Object.fromEntries(Object.entries(workload(s.exceptions)).map(([k, v]) => [userName(k), v])),
    approvalsForMe: s.proposals.filter((p) => canApprove(p, s.user).ok).map((p) => ({ id: p.id, type: p.type, amount: p.amount, maker: userName(p.maker), highRisk: isHighRisk(p) })),
    topExceptions: [...ex]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 40)
      .map((e) => ({
        id: e.id,
        amount: e.amount,
        process: e.process,
        gl: e.glAccount,
        ageDays: e.ageDays,
        sla: slaOf(e.ageDays),
        cause: e.rootCause.type,
        reason: e.rootCause.reason,
        assignee: userName(e.assignee),
        narration: s.txns[e.txnId]?.text,
      })),
    team: USERS.filter((u) => u.role === "analyst").map((u) => u.name),
    escalatedToMe: s.user ? uniqueByTxn(open(s.exceptions)).map((e) => ({ id: e.id, amount: e.amount, esc: describeEscalation(e, s.escalation ?? DEFAULT_MATRIX) })).filter((x) => x.esc.owner === s.user!.id).slice(0, 30).map((x) => ({ id: x.id, amount: x.amount, level: x.esc.level, why: x.esc.why, next: x.esc.next })) : [],
    filesToday: (s.files ?? []).map((r) => ({ file: r.name, process: r.processLabel, expected: hm(r.expected), arrived: r.arrival === null ? null : hm(r.arrival), status: r.status, rows: r.rows })),
    runsRolledBackThisWeek: rolledBackThisWeek(s.runs ?? []).map((r) => ({ id: r.id, businessDate: r.businessDate, reason: r.rollback?.reason, proposedBy: userName(r.rollback?.requestedBy), approvedBy: userName(r.rollback?.approvedBy) })),
  };
}

export async function answerWithClaude(question: string, s: AssistantInput, apiKey: string, history: { role: "user" | "assistant"; content: string }[]): Promise<string> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  const system = `You are ReconAI's reconciliation assistant for Northwind Bank (India). Answer questions about today's reconciliation using ONLY the JSON snapshot below. Be concise (under 150 words), use ₹ with Indian lakh/crore formatting, and cite exception IDs exactly as written (e.g. EXC-1004) so the app can link them. Use "- " bullets and **bold** sparingly. If the data does not answer the question, say so.\n\nSNAPSHOT:\n${JSON.stringify(snapshotForLLM(s))}`;
  // Server-side fallback: if the model declines on a policy classifier, the API retries on a fallback model in the same call.
  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 2000,
    system,
    output_config: { effort: "low" },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [...history.slice(-6), { role: "user", content: question }],
  });
  if (response.stop_reason === "refusal") return "Claude declined to answer that. The rule-based assistant can still help — switch it off in Settings or rephrase the question.";
  return response.content
    .filter((b): b is Extract<typeof b, { type: "text" }> => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

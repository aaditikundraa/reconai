/**
 * Global app state (zustand), persisted to localStorage. Every user action goes through an action here and
 * appends to the immutable audit log. Business logic lives in src/lib; this file only wires it together.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type {
  AuditEntry, BacktestResult, Match, MatchingRule, Proposal, ReconException, RuleCondition, RunRecord, RunSummary, SourceKind, Txn, UploadedFile, ProcessCode,
} from "@/lib/types";
import { canProposeRollback, planRollback, seedRuns } from "@/lib/runs";
import { DEFAULT_MATRIX, describeEscalation, matrixSummary, validateMatrix, type EscalationRule } from "@/lib/escalation";
import { EXC_HEAD, emailFor, excLink, exceptionRows, type AppNotification, type OutboxEmail } from "@/lib/notify";
import { uniqueOpen } from "@/lib/metrics";
import { PREBUILT_PROCESSES, validateProcess, type ProcessDef } from "@/lib/processes";
import { BREAK_INFO, BUSINESS_DATE, GL_ACCOUNTS, PROCESS_MAP, USERS, USER_MAP, userName } from "@/lib/constants";
import { reconcile, summarize } from "@/lib/recon";
import type { MappingTemplate } from "@/lib/fieldMapper";
import { buildContext, classifyRecord, glAccountFor, suggestedFix, ageOf, complexityOf, sideOf } from "@/lib/classifier";
import { scorePair, type LiveRule } from "@/lib/matching/engine";
import { applyDemoLayer, seedRuleProposal, seedRules } from "@/lib/seed/demoState";
import { canApprove, isHighRisk, needsFinance } from "@/lib/approvals";
import { backtest as runBacktest } from "@/lib/history";
import type { AssignmentPlanItem } from "@/lib/assign";
import { inr } from "@/lib/format";
import { fileChecklist, fileExceptions, hm } from "@/lib/expectedFiles";

export interface Result {
  ok: boolean;
  message: string;
}

interface Persisted {
  currentUser: string | null;
  theme: "light" | "dark";
  files: Partial<Record<SourceKind, UploadedFile>>;
  txns: Txn[];
  matches: Match[];
  exceptions: ReconException[];
  proposals: Proposal[];
  audit: AuditEntry[];
  rules: MatchingRule[];
  templates: Partial<Record<SourceKind, MappingTemplate>>;
  summary?: RunSummary;
  hasRun: boolean;
  apiKey: string;
  useClaude: boolean;
  seq: { exc: number; prop: number; audit: number; match: number; run: number; note: number };
  runs: RunRecord[];
  escalation: EscalationRule[];
  notifications: AppNotification[];
  outbox: OutboxEmail[];
  /** last notified escalation level per exception, and suspense items already announced */
  escSnapshot: Record<string, number>;
  suspenseSeen: string[];
  /** late/missing source files already announced */
  fileAlerts: string[];
  processes: ProcessDef[];
  tour: { active: boolean; step: number };
  baseline?: { matchRate: number; openValue: number; suspense: number };
}

interface Ui {
  drawer: { type: "exception" | "match" | "threeway"; id: string } | null;
  assistantOpen: boolean;
}

interface Actions {
  setUser: (id: string | null) => void;
  setTheme: (t: "light" | "dark") => void;
  ingestFile: (file: UploadedFile, txns: Txn[]) => void;
  saveTemplate: (source: SourceKind, tpl: MappingTemplate) => void;
  runReconciliation: (opts?: { rerunOf?: string }) => RunSummary;
  proposeRunRollback: (runId: string, reason: string) => Result;
  proposeEscalationMatrix: (matrix: EscalationRule[], reason: string) => Result;
  markRead: (ids: string[] | "all") => void;
  submitProcess: (def: Omit<ProcessDef, "id" | "status" | "createdBy" | "createdAt" | "proposalId">, reason: string) => Result;
  acceptSuggestion: (matchId: string, reason: string) => Result;
  rejectSuggestion: (matchId: string, reason: string) => Result;
  editSuggestion: (matchId: string, newCounterpartId: string, reason: string) => Result;
  proposeManualMatch: (excId: string, counterpartId: string, reason: string) => Result;
  proposeWriteOff: (excId: string, reason: string) => Result;
  reassign: (excIds: string[], userId: string, reason: string) => Result;
  addNote: (excId: string, text: string) => Result;
  addAttachment: (excId: string, name: string) => Result;
  approve: (proposalId: string, comment?: string) => Result;
  reject: (proposalId: string, reason: string) => Result;
  bulkApprove: (ids: string[]) => Result;
  applyAssignment: (plan: AssignmentPlanItem[]) => Result;
  createRule: (name: string, process: ProcessCode | "ALL", conditions: RuleCondition[], note: string) => string;
  updateRuleDraft: (ruleId: string, process: ProcessCode | "ALL", conditions: RuleCondition[], note: string) => Result;
  backtestRule: (ruleId: string) => BacktestResult | undefined;
  submitRule: (ruleId: string, reason: string) => Result;
  rollbackRule: (ruleId: string, reason: string) => Result;
  setApiKey: (key: string, use: boolean) => void;
  openException: (id: string) => void;
  openMatch: (id: string) => void;
  openThreeWay: (id: string) => void;
  closeDrawer: () => void;
  setAssistant: (open: boolean) => void;
  setTour: (t: Partial<Persisted["tour"]>) => void;
  resetDemo: () => void;
}

export type AppState = Persisted & Ui & Actions;

const initial = (): Persisted => {
  const rules = seedRules();
  return {
    currentUser: null,
    theme: (typeof window !== "undefined" && JSON.parse(localStorage.getItem("reconai-theme") || '"light"')) || "light",
    files: {},
    txns: [],
    matches: [],
    exceptions: [],
    proposals: [],
    audit: [
      { id: "AUD-00001", seq: 1, at: new Date("2026-12-11T08:00:00+05:30").toISOString(), actor: "system", role: "system", action: "Demo environment initialised", entityType: "system", entityId: "Northwind Bank" },
    ],
    rules,
    templates: {},
    hasRun: false,
    apiKey: "",
    useClaude: false,
    seq: { exc: 5000, prop: 3000, audit: 1, match: 9000, run: 409, note: 0 },
    runs: seedRuns(),
    escalation: DEFAULT_MATRIX,
    notifications: [],
    outbox: [],
    escSnapshot: {},
    suspenseSeen: [],
    fileAlerts: [],
    processes: PREBUILT_PROCESSES,
    tour: { active: false, step: 0 },
  };
};

const now = () => new Date().toISOString();

export const useApp = create<AppState>()(
  persist(
    (set, get) => {
      /** append to the immutable audit log */
      const log = (e: Omit<AuditEntry, "id" | "seq" | "at" | "actor" | "role"> & { at?: string; actor?: string; role?: string }) => {
        const s = get();
        const actor = e.actor ?? s.currentUser ?? "system";
        const seq = s.seq.audit + 1;
        const entry: AuditEntry = { id: `AUD-${String(seq).padStart(5, "0")}`, seq, at: e.at ?? now(), actor, role: e.role ?? USER_MAP[actor]?.role ?? "system", ...e } as AuditEntry;
        set({ audit: [...get().audit, entry], seq: { ...get().seq, audit: seq } });
      };
      const me = () => USER_MAP[get().currentUser ?? ""];
      const txMap = () => Object.fromEntries(get().txns.map((t) => [t.id, t]));
      const recompute = () => {
        const s = get();
        const sum = summarize(s.txns, s.matches, s.exceptions);
        set({ summary: { ...sum, durationMs: s.summary?.durationMs ?? 0, byPass: s.summary?.byPass ?? {}, ranAt: s.summary?.ranAt ?? sum.ranAt } });
      };
      const newProposal = (p: Omit<Proposal, "id" | "createdAt" | "status" | "approvals" | "maker">): Proposal => {
        const seq = get().seq.prop + 1;
        set({ seq: { ...get().seq, prop: seq } });
        const out: Proposal = { ...p, id: `APR-${seq}`, createdAt: now(), status: "pending", approvals: [], maker: get().currentUser! };
        announceProposal(out);
        return out;
      };
      /** raise an in-app notification for each recipient, plus the e-mail the system would send */
      const notify = (to: string[], n: Omit<AppNotification, "id" | "read" | "emailId" | "to" | "at">, table: OutboxEmail["table"] = { head: [], rows: [] }) => {
        let seq = get().seq.note;
        const at = now();
        const notes: AppNotification[] = [];
        const mails: OutboxEmail[] = [];
        for (const userId of [...new Set(to)]) {
          seq++;
          const id = `NTF-${String(seq).padStart(4, "0")}`;
          const emailId = `MAIL-${String(seq).padStart(4, "0")}`;
          notes.push({ ...n, id, to: userId, at, read: false, emailId });
          mails.push(emailFor({ ...n, to: userId, at }, table, emailId));
        }
        set({ notifications: [...get().notifications, ...notes], outbox: [...get().outbox, ...mails], seq: { ...get().seq, note: seq } });
      };
      const approversOf = (p: Proposal) => USERS.filter((u) => u.canLogin && canApprove(p, u).ok).map((u) => u.id);
      const announceProposal = (p: Proposal) => {
        const to = approversOf(p);
        if (!to.length) return;
        notify(to, {
          kind: "approval",
          title: `${p.id} is waiting for your approval`,
          body: `${userName(p.maker)} proposed: ${p.description}${p.amount ? ` (${inr(p.amount)})` : ""}. Reason given: “${p.reason}”.`,
          link: "/approvals",
          excId: p.exceptionIds[0],
        }, { head: ["Proposal", "Type", "Maker", "Amount", "Risk"], rows: [[p.id, p.type.replace("_", " "), userName(p.maker), p.amount ? inr(p.amount) : "—", isHighRisk(p) ? "High" : "Low"]] });
      };
      /** after a run or a matrix change: tell owners about exceptions whose escalation level went up */
      const escalationSweep = (cause: string) => {
        const s = get();
        const open = uniqueOpen(s.exceptions).filter((e) => e.status === "open" || e.status === "investigating" || e.status === "proposed");
        const snap = { ...s.escSnapshot };
        const byOwner = new Map<string, { e: ReconException; level: number }[]>();
        for (const e of open) {
          const d = describeEscalation(e, s.escalation);
          if (d.level > (snap[e.id] ?? 0) && d.owner) {
            const l = byOwner.get(d.owner) ?? [];
            l.push({ e, level: d.level });
            byOwner.set(d.owner, l);
          }
          snap[e.id] = d.level;
        }
        set({ escSnapshot: snap });
        for (const [owner, items] of byOwner) {
          const sorted = items.sort((a, b) => b.e.amount - a.e.amount);
          const lvl = Math.max(...items.map((x) => x.level));
          const total = items.reduce((a, x) => a + x.e.amount, 0);
          notify([owner], {
            kind: "escalation",
            title: `${items.length} exception${items.length === 1 ? "" : "s"} escalated to you (L${lvl})`,
            body: `${cause}: ${items.length} open exception${items.length === 1 ? " has" : "s have"} reached your level in the escalation matrix, worth ${inr(total, { decimals: false })} in total. The largest are listed below.`,
            link: "/exceptions?level=mine",
          }, { head: EXC_HEAD, rows: exceptionRows(sorted.slice(0, 8).map((x) => x.e)) });
          for (const { e, level } of sorted.filter((x) => x.level >= 2 && x.e.amount >= 100000).slice(0, 3))
            notify([owner], {
              kind: "escalation",
              title: `${e.id} (${inr(e.amount, { decimals: false })}) escalated to you — L${level}`,
              body: `${describeEscalation(e, s.escalation).why}. ${BREAK_INFO[e.rootCause.type].label} on ${PROCESS_MAP[e.process].name}, ${e.ageDays} day${e.ageDays === 1 ? "" : "s"} old, ${e.assignee ? `assigned to ${userName(e.assignee)}` : "not yet assigned"}.`,
              link: excLink(e.id),
              excId: e.id,
            }, { head: EXC_HEAD, rows: exceptionRows([e]) });
        }
      };
      /** new items above ₹1 L parked in a suspense GL */
      const suspenseSweep = () => {
        const s = get();
        const fresh = uniqueOpen(s.exceptions).filter((e) => (e.glAccount === "2190" || e.glAccount === "2999") && e.amount > 100000 && !s.suspenseSeen.includes(e.txnId));
        set({ suspenseSeen: [...s.suspenseSeen, ...fresh.map((e) => e.txnId)] });
        for (const e of fresh.sort((a, b) => b.amount - a.amount).slice(0, 5))
          notify(["keshav", "pabitra"], {
            kind: "suspense",
            title: `${inr(e.amount, { decimals: false })} landed in suspense (GL ${e.glAccount})`,
            body: `${e.id} on ${PROCESS_MAP[e.process].name} was parked in ${GL_ACCOUNTS[e.glAccount]}. AI root cause: ${BREAK_INFO[e.rootCause.type].label} — ${e.rootCause.reason}`,
            link: excLink(e.id),
            excId: e.id,
          }, { head: EXC_HEAD, rows: exceptionRows([e]) });
      };

      /** create exceptions for records that are no longer covered by any active match */
      const exceptionsFor = (txnIds: string[], recon: Match["reconId"], matches: Match[]): ReconException[] => {
        const s = get();
        const ctx = buildContext(s.txns, matches);
        const out: ReconException[] = [];
        let seq = s.seq.exc;
        for (const id of txnIds) {
          const t = ctx.txns[id];
          if (!t) continue;
          if (s.exceptions.some((e) => e.txnId === id && e.reconId === recon && e.status !== "resolved" && e.status !== "written_off")) continue;
          const rc = classifyRecord(t, recon, ctx);
          out.push({
            id: `EXC-${++seq}`, reconId: recon, txnId: id, process: t.process, amount: t.amount, glAccount: glAccountFor(t, rc.type), rootCause: rc,
            suggestedFix: suggestedFix(t, rc), ageDays: ageOf(t), status: "open", notes: [], attachments: [], complexity: complexityOf(t, rc.type),
            assignee: get().currentUser && USER_MAP[get().currentUser!]?.role === "analyst" ? get().currentUser! : undefined,
          });
        }
        set({ seq: { ...get().seq, exc: seq } });
        return out;
      };

      /** Announce late/missing files once each (Ops Manager + Analyst). */
      const fileSweep = (fileExc: ReconException[]) => {
        const rows = fileChecklist(get().files).filter((r) => (r.status === "Late" || r.status === "Missing") && !get().fileAlerts.includes(`${r.id}:${r.status}`));
        if (!rows.length) return;
        for (const r of rows) {
          const e = fileExc.find((x) => x.txnId === r.id);
          notify(["robin", "keshav"], {
            kind: "file",
            title: `${r.status === "Missing" ? "Missing" : "Late"} file: ${r.name}`,
            body: `${r.name} (${r.processLabel}) was expected at ${hm(r.expected)} and has not arrived — ${r.note}.${e ? ` Raised ${e.id} (source file not received), about ${inr(e.amount)} waiting on it.` : ""}`,
            link: e ? excLink(e.id) : "/workbench",
          }, { head: ["File", "Process", "Expected", "Status"], rows: [[r.name, r.processLabel, hm(r.expected), `${r.status} (${r.note})`]] });
        }
        set({ fileAlerts: [...get().fileAlerts, ...rows.map((r) => `${r.id}:${r.status}`)] });
      };

      return {
        ...initial(),
        drawer: null,
        assistantOpen: false,

        setUser: (id) => {
          const prev = get().currentUser;
          set({ currentUser: id });
          if (id && id !== prev) log({ actor: id, action: "Switched role", entityType: "system", entityId: USER_MAP[id].title, before: prev ? USER_MAP[prev]?.name : "—", after: USER_MAP[id].name });
        },
        setTheme: (t) => {
          localStorage.setItem("reconai-theme", JSON.stringify(t));
          document.documentElement.classList.toggle("dark", t === "dark");
          set({ theme: t });
        },

        ingestFile: (file, txns) => {
          const others = get().txns.filter((t) => t.source !== file.source);
          set({ files: { ...get().files, [file.source]: file }, txns: [...others, ...txns] });
          log({
            action: "Uploaded file",
            entityType: "file",
            entityId: file.name,
            after: `${file.rows} rows → ${txns.length} records (${file.source})`,
            reason: file.renamedColumns.length ? `Format changed: ${file.renamedColumns.join(", ")} remapped by AI` : undefined,
          });
        },
        saveTemplate: (source, tpl) => {
          set({ templates: { ...get().templates, [source]: tpl } });
          log({ action: "Saved mapping template", entityType: "file", entityId: source, after: Object.entries(tpl).map(([k, v]) => `${k}→${v}`).join(", ") });
        },

        runReconciliation: (opts) => {
          const s = get();
          const runSeq = s.seq.run + 1;
          const runId = `RUN-${String(runSeq).padStart(4, "0")}`;
          const live: LiveRule[] = s.rules
            .filter((r) => r.state === "live" && r.liveVersion)
            .map((r) => {
              const v = r.versions.find((x) => x.version === r.liveVersion)!;
              return { id: r.id, name: r.name, process: v.process, conditions: v.conditions, confidence: v.confidence };
            });
          const out = reconcile(s.txns, live);
          const layer = applyDemoLayer(out.exceptions, out.matches.map((m) => ({ ...m, runId })), Object.fromEntries(s.txns.map((t) => [t.id, t])));
          const firstRun = !s.hasRun;
          const proposals = [...layer.proposals, seedRuleProposal(s.rules)].filter((p) => p.type !== "rule" || s.rules.find((r) => r.id === p.ruleId)?.state === "pending");
          // late or missing source files become exceptions too (root cause: source file not received)
          let excSeq = s.seq.exc;
          const fileExc = fileExceptions(fileChecklist(s.files), () => `EXC-${++excSeq}`).map((e) => ({ ...e, assignee: "robin" }));
          layer.exceptions = [...layer.exceptions, ...fileExc];
          const summary = { ...summarize(s.txns, layer.matches, layer.exceptions), durationMs: out.summary.durationMs, byPass: out.summary.byPass };
          const suspense = layer.exceptions.filter((e) => e.glAccount === "2190").reduce((a, e) => a + e.amount, 0);
          const matchedRecords = Object.values(summary.byRecon).reduce((a, r) => a + r.matched, 0);
          const run: RunRecord = {
            id: runId,
            ranAt: now(),
            by: s.currentUser ?? "system",
            businessDate: BUSINESS_DATE,
            stats: { totalRecords: summary.totalRecords, matched: matchedRecords, autoMatched: summary.autoMatched, suggested: summary.suggested, exceptions: summary.exceptions, matchRate: summary.matchRate, autoRate: summary.autoRate },
            status: "active",
            rerunOf: opts?.rerunOf,
          };
          // pending rollbacks of the run being replaced can no longer apply
          const stale = s.proposals.filter((p) => p.type === "run_rollback" && (p.status === "pending" || p.status === "pending_finance")).map((p) => p.id);
          set({
            runs: [...s.runs.map((r) => (r.status === "active" || r.status === "rollback_pending" ? { ...r, status: "superseded" as const } : r)), run],
            seq: { ...get().seq, run: runSeq, exc: excSeq },
            matches: layer.matches.map((m) => ({ ...m, runId: m.runId ?? runId })),
            exceptions: layer.exceptions,
            // today's match/write-off decisions reset; run rollbacks, matrix changes and processes are not tied to one run's results
            proposals: [
              ...proposals,
              ...s.proposals
                .filter((p) => p.type === "run_rollback" || p.type === "escalation_matrix" || p.type === "process")
                .map((p) => (stale.includes(p.id) ? { ...p, status: "rejected" as const, rejection: { by: "system", at: now(), reason: `Superseded by ${runId}` } } : p)),
            ],
            summary,
            hasRun: true,
            baseline: firstRun || !s.baseline ? { matchRate: summary.matchRate, openValue: layer.exceptions.reduce((a, e) => a + e.amount, 0), suspense } : s.baseline,
          });
          if (firstRun) for (const a of layer.audit) log({ ...a });
          log({
            action: opts?.rerunOf ? `Re-ran reconciliation after rollback of ${opts.rerunOf}` : firstRun ? "Ran reconciliation" : "Re-ran reconciliation (today's decisions reset)",
            entityType: "run",
            entityId: runId,
            after: `${summary.autoMatched} auto-matched · ${summary.suggested} suggested · ${summary.exceptions} exceptions · ${summary.matchRate.toFixed(1)}% match rate`,
          });
          if (firstRun) {
            const waiting = get().proposals.filter((p) => p.status === "pending" && canApprove(p, USER_MAP.keshav).ok);
            if (waiting.length)
              notify(["keshav"], {
                kind: "approval",
                title: `${waiting.length} proposals are waiting for your approval`,
                body: `Your team proposed ${waiting.length} matches, write-offs and rule changes overnight. ${waiting.filter(isHighRisk).length} are high-risk and must be reviewed one by one.`,
                link: "/approvals",
              }, { head: ["Proposal", "What", "Maker", "Amount"], rows: waiting.map((p) => [p.id, p.description, userName(p.maker), p.amount ? inr(p.amount) : "—"]) });
          }
          escalationSweep(`Run ${runId}`);
          suspenseSweep();
          fileSweep(fileExc);
          return summary;
        },

        proposeRunRollback: (runId, reason) => {
          const run = get().runs.find((r) => r.id === runId);
          if (!run) return { ok: false, message: "Run not found." };
          const chk = canProposeRollback(run, me());
          if (!chk.ok) return { ok: false, message: chk.reason };
          if (!reason.trim()) return { ok: false, message: "A reason is required to roll back a run." };
          const live = get().matches.filter((m) => m.runId === runId && m.status !== "rejected" && m.status !== "rolled_back").length;
          const p = newProposal({ type: "run_rollback", reason, amount: 0, runId, exceptionIds: [], description: `Roll back ${runId} — return ${live} matches to unmatched` });
          set({
            proposals: [...get().proposals, p],
            runs: get().runs.map((r) => (r.id === runId ? { ...r, status: "rollback_pending" as const, rollback: { proposalId: p.id, reason, requestedBy: p.maker, requestedAt: p.createdAt } } : r)),
          });
          log({ action: "Proposed run rollback", entityType: "run", entityId: runId, before: "active", after: `rollback pending (${p.id})`, reason });
          return { ok: true, message: `Rollback of ${runId} sent to the checker as ${p.id}. Nothing changes until it is approved.` };
        },

        proposeEscalationMatrix: (matrix, reason) => {
          const u = me();
          if (!u || u.role === "analyst") return { ok: false, message: "The escalation matrix is owned by the Recon Manager and the Finance Controller." };
          const problems = validateMatrix(matrix);
          if (problems.length) return { ok: false, message: problems[0] };
          if (!reason.trim()) return { ok: false, message: "A reason is required." };
          if (get().proposals.some((p) => p.type === "escalation_matrix" && (p.status === "pending" || p.status === "pending_finance")))
            return { ok: false, message: "A matrix change is already waiting for approval." };
          if (matrixSummary(matrix) === matrixSummary(get().escalation)) return { ok: false, message: "Nothing changed." };
          const p = newProposal({ type: "escalation_matrix", reason, amount: 0, exceptionIds: [], payload: JSON.stringify(matrix), description: `Change escalation matrix — ${matrixSummary(matrix)}` });
          set({ proposals: [...get().proposals, p] });
          log({ action: "Proposed escalation-matrix change", entityType: "system", entityId: "Escalation matrix", before: matrixSummary(get().escalation), after: `${matrixSummary(matrix)} (pending ${p.id})`, reason });
          return { ok: true, message: `Sent for approval as ${p.id}. The current matrix stays in force until a different approver signs it off.` };
        },

        submitProcess: (def, reason) => {
          const u = me();
          if (!u || u.role === "controller") return { ok: false, message: "Processes are configured by analysts and managers; Finance approves." };
          const problems = validateProcess(def, get().processes);
          if (problems.length) return { ok: false, message: problems[0] };
          if (!def.test) return { ok: false, message: "Test the process on the sample files before saving." };
          if (!reason.trim()) return { ok: false, message: "A reason is required." };
          const id = `PRC-${String(get().processes.length + 1).padStart(3, "0")}`;
          const p = newProposal({ type: "process", reason, amount: 0, exceptionIds: [], payload: id, description: `Go live with process “${def.name}” (${def.type === "three_way" ? "three-way" : "two-way"}, test match rate ${def.test.matchRate.toFixed(1)}%)` });
          const proc: ProcessDef = { ...def, id, status: "pending", createdBy: u.id, createdAt: now(), proposalId: p.id };
          set({ processes: [...get().processes, proc], proposals: [...get().proposals, p] });
          log({ action: "Saved process draft (sent for approval)", entityType: "system", entityId: id, after: `${def.name} · ${def.sources.map((x) => x.source).join(" ↔ ")} · ±₹${def.keys.amountTol} ±${def.keys.dateTol}d ref ${def.keys.refMode} · SLA ${def.slaDays}d cut-off ${def.cutoff} · test ${def.test.matchRate.toFixed(1)}%`, reason });
          return { ok: true, message: `“${def.name}” saved as draft ${id} and sent for approval as ${p.id}.` };
        },

        acceptSuggestion: (matchId, reason) => {
          const m = get().matches.find((x) => x.id === matchId);
          if (!m || m.status !== "suggested") return { ok: false, message: "That suggestion is no longer open." };
          if (!reason.trim()) return { ok: false, message: "A reason is required." };
          const tm = txMap();
          const amount = Math.max(...[...m.aIds, ...m.bIds].map((id) => tm[id]?.amount ?? 0));
          const p = newProposal({ type: "match", reason, amount, confidence: m.confidence, matchId: m.id, exceptionIds: [], description: `Accept suggested match ${m.id}` });
          set({ matches: get().matches.map((x) => (x.id === matchId ? { ...x, status: "pending_approval" } : x)), proposals: [...get().proposals, p] });
          log({ action: "Accepted AI suggestion (sent for approval)", entityType: "match", entityId: m.id, before: "suggested", after: `pending approval (${p.id})`, reason });
          return { ok: true, message: `${m.id} sent to the checker as ${p.id}${isHighRisk(p) ? " — flagged high-risk" : ""}.` };
        },

        rejectSuggestion: (matchId, reason) => {
          const m = get().matches.find((x) => x.id === matchId);
          if (!m || m.status !== "suggested") return { ok: false, message: "That suggestion is no longer open." };
          if (!reason.trim()) return { ok: false, message: "A reason is required." };
          const matches = get().matches.map((x) => (x.id === matchId ? { ...x, status: "rejected" as const } : x));
          set({ matches });
          const exc = exceptionsFor([...m.aIds, ...m.bIds], m.reconId, matches);
          set({ exceptions: [...get().exceptions, ...exc] });
          log({ action: "Rejected AI suggestion", entityType: "match", entityId: m.id, before: "suggested", after: `rejected → ${exc.map((e) => e.id).join(", ") || "no new exceptions"}`, reason });
          recompute();
          return { ok: true, message: `Suggestion rejected; ${exc.length} record${exc.length === 1 ? "" : "s"} moved to exceptions.` };
        },

        editSuggestion: (matchId, newCounterpartId, reason) => {
          const s = get();
          const m = s.matches.find((x) => x.id === matchId);
          if (!m || m.status !== "suggested") return { ok: false, message: "That suggestion is no longer open." };
          if (!reason.trim()) return { ok: false, message: "A reason is required." };
          const tm = txMap();
          const anchor = tm[m.aIds[0]];
          const other = tm[newCounterpartId];
          if (!anchor || !other) return { ok: false, message: "Counterpart not found." };
          const score = scorePair(anchor, other);
          const seq = s.seq.match + 1;
          const edited: Match = { id: `M-MN-${seq}`, reconId: m.reconId, aIds: [anchor.id], bIds: [other.id], pass: "manual", confidence: score.confidence, status: "pending_approval" };
          let matches = s.matches.map((x) => (x.id === matchId ? { ...x, status: "rejected" as const } : x));
          matches = [...matches, edited];
          set({ matches, seq: { ...get().seq, match: seq } });
          const dropped = m.bIds.filter((id) => id !== other.id);
          const exc = exceptionsFor(dropped, m.reconId, matches);
          const p = newProposal({ type: "match", reason, amount: Math.max(anchor.amount, other.amount), confidence: score.confidence, matchId: edited.id, exceptionIds: [], description: `Edited match ${anchor.id} ↔ ${other.id} (was ${m.id})` });
          set({ exceptions: [...get().exceptions, ...exc], proposals: [...get().proposals, p] });
          log({ action: "Edited AI suggestion", entityType: "match", entityId: m.id, before: `${m.aIds.join("+")} ↔ ${m.bIds.join("+")}`, after: `${anchor.id} ↔ ${other.id} (${edited.id}, ${p.id})`, reason });
          recompute();
          return { ok: true, message: `Edited match sent for approval as ${p.id}.` };
        },

        proposeManualMatch: (excId, counterpartId, reason) => {
          const s = get();
          const e = s.exceptions.find((x) => x.id === excId);
          if (!e) return { ok: false, message: "Exception not found." };
          if (!reason.trim()) return { ok: false, message: "A reason is required for every manual match." };
          const tm = txMap();
          const t = tm[e.txnId];
          const other = tm[counterpartId];
          if (!t || !other) return { ok: false, message: "Counterpart not found." };
          const score = scorePair(t, other);
          const seq = s.seq.match + 1;
          const aSide = sideOf(e.reconId, t.source) === "a";
          const m: Match = { id: `M-MN-${seq}`, reconId: e.reconId, aIds: [aSide ? t.id : other.id], bIds: [aSide ? other.id : t.id], pass: "manual", confidence: score.confidence, status: "pending_approval" };
          const otherExc = s.exceptions.find((x) => x.txnId === other.id && x.reconId === e.reconId && x.status !== "resolved" && x.status !== "written_off");
          const ids = [e.id, ...(otherExc ? [otherExc.id] : [])];
          const p = newProposal({ type: "match", reason, amount: Math.max(t.amount, other.amount), confidence: score.confidence, matchId: m.id, exceptionIds: ids, description: `Manual match ${t.id} ↔ ${other.id}` });
          set({
            matches: [...get().matches, m],
            proposals: [...get().proposals, p],
            exceptions: get().exceptions.map((x) => (ids.includes(x.id) ? { ...x, status: "proposed" } : x)),
            seq: { ...get().seq, match: seq },
          });
          log({ action: "Proposed manual match", entityType: "exception", entityId: e.id, before: e.status, after: `proposed ${m.id} with ${other.id} (${p.id})`, reason });
          return { ok: true, message: `Manual match sent for approval as ${p.id} (system score ${score.confidence}%).` };
        },

        proposeWriteOff: (excId, reason) => {
          const e = get().exceptions.find((x) => x.id === excId);
          if (!e) return { ok: false, message: "Exception not found." };
          if (!reason.trim()) return { ok: false, message: "A reason is required for a write-off." };
          if (e.status === "proposed") return { ok: false, message: "This exception already has a pending proposal." };
          const t = txMap()[e.txnId];
          const p = newProposal({ type: "write_off", reason, amount: e.amount, exceptionIds: [e.id], description: `Write off ${e.id} (${t?.text ?? ""})` });
          set({ proposals: [...get().proposals, p], exceptions: get().exceptions.map((x) => (x.id === excId ? { ...x, status: "proposed" } : x)) });
          log({ action: "Proposed write-off", entityType: "exception", entityId: e.id, before: e.status, after: `write-off ${inr(e.amount)} pending (${p.id})`, reason });
          return { ok: true, message: `Write-off ${p.id} sent to the checker${needsFinance(p) ? " — needs Finance Controller sign-off too (above ₹1 L)" : ""}.` };
        },

        reassign: (excIds, userId, reason) => {
          if (!reason.trim()) return { ok: false, message: "A reason is required." };
          const before = Object.fromEntries(get().exceptions.filter((e) => excIds.includes(e.id)).map((e) => [e.id, e.assignee]));
          set({ exceptions: get().exceptions.map((e) => (excIds.includes(e.id) ? { ...e, assignee: userId } : e)) });
          for (const id of excIds) log({ action: "Reassigned exception", entityType: "assignment", entityId: id, before: USER_MAP[before[id] ?? ""]?.name ?? "Unassigned", after: USER_MAP[userId]?.name, reason });
          return { ok: true, message: `${excIds.length} exception${excIds.length > 1 ? "s" : ""} assigned to ${USER_MAP[userId]?.name}.` };
        },

        addNote: (excId, text) => {
          if (!text.trim()) return { ok: false, message: "Note is empty." };
          const author = get().currentUser ?? "system";
          set({
            exceptions: get().exceptions.map((e) =>
              e.id === excId ? { ...e, status: e.status === "open" ? "investigating" : e.status, notes: [...e.notes, { id: `${e.id}-n${e.notes.length + 1}`, author, at: now(), text }] } : e,
            ),
          });
          log({ action: "Added note", entityType: "exception", entityId: excId, after: text.slice(0, 120) });
          return { ok: true, message: "Note added." };
        },

        addAttachment: (excId, name) => {
          set({ exceptions: get().exceptions.map((e) => (e.id === excId ? { ...e, attachments: [...e.attachments, name] } : e)) });
          log({ action: "Attached evidence", entityType: "exception", entityId: excId, after: name });
          return { ok: true, message: `${name} attached.` };
        },

        approve: (proposalId, comment) => {
          const s = get();
          const p = s.proposals.find((x) => x.id === proposalId);
          const user = me();
          if (!p) return { ok: false, message: "Proposal not found." };
          const check = canApprove(p, user);
          if (!check.ok) return { ok: false, message: check.reason };
          const stage = p.status === "pending_finance" ? "finance" : "checker";
          const approvals = [...p.approvals, { by: user.id, at: now(), stage: stage as "checker" | "finance" }];
          if (stage === "checker" && needsFinance(p)) {
            set({ proposals: s.proposals.map((x) => (x.id === p.id ? { ...x, approvals, status: "pending_finance" } : x)) });
            log({ action: "Approved (stage 1 of 2)", entityType: "proposal", entityId: p.id, before: "pending", after: "pending Finance Controller", reason: comment });
            announceProposal({ ...p, approvals, status: "pending_finance" });
            notify([p.maker], { kind: "decision", title: `${p.id} approved by ${user.name.split(" ")[0]} — now with Finance`, body: `Stage 1 of 2 is done. Write-offs above ₹1 L also need the Finance Controller.`, link: "/approvals", excId: p.exceptionIds[0] });
            return { ok: true, message: `${p.id} approved — routed to the Finance Controller for second approval (write-off above ₹1 L).` };
          }
          set({ proposals: get().proposals.map((x) => (x.id === p.id ? { ...x, approvals, status: "approved" } : x)) });
          if (p.type === "match" && p.matchId) {
            const m = get().matches.find((x) => x.id === p.matchId);
            const recIds = m ? [...m.aIds, ...m.bIds] : [];
            set({
              matches: get().matches.map((x) => (x.id === p.matchId ? { ...x, status: "accepted" } : x)),
              exceptions: get().exceptions.map((e) => (p.exceptionIds.includes(e.id) || (m && e.reconId === m.reconId && recIds.includes(e.txnId) && e.status !== "written_off") ? { ...e, status: "resolved" } : e)),
            });
          } else if (p.type === "write_off") {
            set({ exceptions: get().exceptions.map((e) => (p.exceptionIds.includes(e.id) ? { ...e, status: "written_off" } : e)) });
          } else if (p.type === "run_rollback" && p.runId) {
            const plan = planRollback(get().matches, p.runId);
            const releasedIds = new Set(plan.released.map((m) => m.id));
            // proposals that depended on a released match can no longer be decided
            set({
              matches: plan.matches,
              proposals: get().proposals.map((x) =>
                x.matchId && releasedIds.has(x.matchId) && (x.status === "pending" || x.status === "pending_finance") ? { ...x, status: "rejected" as const, rejection: { by: user.id, at: now(), reason: `Run ${p.runId} rolled back` } } : x,
              ),
            });
            const raised: ReconException[] = [];
            for (const f of plan.freed) {
              const exc = exceptionsFor(f.txnIds, f.reconId, get().matches);
              raised.push(...exc);
              set({ exceptions: [...get().exceptions, ...exc] });
            }
            set({
              runs: get().runs.map((r) =>
                r.id === p.runId && r.rollback ? { ...r, status: "rolled_back" as const, rollback: { ...r.rollback, approvedBy: user.id, approvedAt: now(), matchesReleased: plan.released.length, exceptionsRaised: raised.length } } : r,
              ),
            });
            log({
              action: "Rolled back reconciliation run",
              entityType: "run",
              entityId: p.runId,
              before: `${plan.released.length} matches active (${plan.released.filter((m) => m.status === "auto").length} auto, ${plan.released.filter((m) => m.status === "accepted").length} accepted, ${plan.released.filter((m) => m.status === "suggested" || m.status === "pending_approval").length} suggested/pending)`,
              after: `${plan.released.length} matches returned to unmatched · ${raised.length} exceptions raised · proposal ${p.id}`,
              reason: p.reason,
            });
          } else if (p.type === "process" && p.payload) {
            set({ processes: get().processes.map((x) => (x.id === p.payload ? { ...x, status: "live" as const } : x)) });
            log({ action: "Process went live", entityType: "system", entityId: p.payload, after: "live — added to the Operations process grid" });
          } else if (p.type === "escalation_matrix" && p.payload) {
            const before = matrixSummary(get().escalation);
            const matrix = JSON.parse(p.payload) as EscalationRule[];
            set({ escalation: matrix });
            log({ action: "Escalation matrix changed", entityType: "system", entityId: "Escalation matrix", before, after: matrixSummary(matrix), reason: p.reason });
          } else if (p.type === "rule" && p.ruleId) {
            set({ rules: get().rules.map((r) => (r.id === p.ruleId ? { ...r, state: "live", liveVersion: p.ruleVersion } : r)) });
            log({ action: "Rule went live", entityType: "rule", entityId: p.ruleId, after: `v${p.ruleVersion}` });
          }
          log({ action: stage === "finance" ? "Approved (Finance sign-off)" : "Approved", entityType: "proposal", entityId: p.id, before: p.status, after: "approved", reason: comment });
          notify([p.maker], {
            kind: "decision",
            title: `${p.id} approved by ${user.name.split(" ")[0]}`,
            body: `Your proposal “${p.description}” was approved${comment ? ` with the comment “${comment}”` : ""}. It is now final and in the audit trail.`,
            link: p.exceptionIds[0] ? excLink(p.exceptionIds[0]) : "/approvals",
            excId: p.exceptionIds[0],
          }, { head: ["Proposal", "Decision", "By"], rows: [[p.id, "Approved", user.name]] });
          if (p.type === "escalation_matrix") escalationSweep("Escalation matrix changed");
          recompute();
          return { ok: true, message: `${p.id} approved.` };
        },

        reject: (proposalId, reason) => {
          const s = get();
          const p = s.proposals.find((x) => x.id === proposalId);
          const user = me();
          if (!p) return { ok: false, message: "Proposal not found." };
          if (!reason.trim()) return { ok: false, message: "A reason is required to reject." };
          const check = canApprove(p, user);
          if (!check.ok) return { ok: false, message: check.reason };
          set({ proposals: s.proposals.map((x) => (x.id === p.id ? { ...x, status: "rejected", rejection: { by: user.id, at: now(), reason } } : x)) });
          if (p.type === "match" && p.matchId) {
            const m = s.matches.find((x) => x.id === p.matchId);
            set({ matches: get().matches.map((x) => (x.id === p.matchId ? { ...x, status: m?.pass === "manual" ? "rejected" : "suggested" } : x)) });
          }
          if (p.exceptionIds.length) set({ exceptions: get().exceptions.map((e) => (p.exceptionIds.includes(e.id) ? { ...e, status: "investigating" } : e)) });
          if (p.type === "rule" && p.ruleId) set({ rules: get().rules.map((r) => (r.id === p.ruleId ? { ...r, state: r.liveVersion ? "live" : "draft" } : r)) });
          if (p.type === "process" && p.payload) set({ processes: get().processes.map((x) => (x.id === p.payload ? { ...x, status: "rejected" as const } : x)) });
          if (p.type === "run_rollback" && p.runId) set({ runs: get().runs.map((r) => (r.id === p.runId && r.status === "rollback_pending" ? { ...r, status: "active" as const, rollback: undefined } : r)) });
          log({ action: "Rejected", entityType: "proposal", entityId: p.id, before: p.status, after: "rejected", reason });
          notify([p.maker], {
            kind: "decision",
            title: `${p.id} rejected by ${user.name.split(" ")[0]}`,
            body: `Your proposal “${p.description}” was returned with the reason “${reason}”. Review it and propose again if needed.`,
            link: p.exceptionIds[0] ? excLink(p.exceptionIds[0]) : "/approvals",
            excId: p.exceptionIds[0],
          }, { head: ["Proposal", "Decision", "By", "Reason"], rows: [[p.id, "Rejected", user.name, reason]] });
          recompute();
          return { ok: true, message: `${p.id} rejected and returned to ${USER_MAP[p.maker]?.name ?? p.maker}.` };
        },

        bulkApprove: (ids) => {
          const s = get();
          const ps = s.proposals.filter((p) => ids.includes(p.id));
          const blocked = ps.filter(isHighRisk);
          if (blocked.length) return { ok: false, message: `Bulk approve blocked: ${blocked.length} high-risk item${blocked.length > 1 ? "s" : ""} (${blocked.map((b) => b.id).join(", ")}) must be reviewed one at a time.` };
          let n = 0;
          for (const p of ps) if (get().approve(p.id, "Bulk approval (low risk)").ok) n++;
          return { ok: true, message: `${n} low-risk item${n === 1 ? "" : "s"} approved.` };
        },

        applyAssignment: (plan) => {
          const map = Object.fromEntries(plan.map((p) => [p.exceptionId, p]));
          set({ exceptions: get().exceptions.map((e) => (map[e.id] ? { ...e, assignee: map[e.id].analystId } : e)) });
          for (const p of plan) log({ action: "Auto-assigned exception", entityType: "assignment", entityId: p.exceptionId, before: "Unassigned", after: USER_MAP[p.analystId].name, reason: p.reason });
          return { ok: true, message: `${plan.length} exceptions assigned by skill, load and complexity.` };
        },

        createRule: (name, process, conditions, note) => {
          const id = `R-${Math.max(100, ...get().rules.map((r) => Number(r.id.slice(2)) || 0)) + 1}`;
          const rule: MatchingRule = {
            id,
            name,
            state: "draft",
            currentVersion: 1,
            versions: [{ version: 1, conditions, process, confidence: 90, createdBy: get().currentUser ?? "system", createdAt: now(), note }],
          };
          set({ rules: [...get().rules, rule] });
          log({ action: "Created rule (draft)", entityType: "rule", entityId: rule.id, after: `${name} v1`, reason: note });
          return rule.id;
        },

        updateRuleDraft: (ruleId, process, conditions, note) => {
          const r = get().rules.find((x) => x.id === ruleId);
          if (!r) return { ok: false, message: "Rule not found." };
          if (r.state === "pending") return { ok: false, message: "This version is waiting for approval and can't be edited." };
          const cur = r.versions.find((v) => v.version === r.currentVersion)!;
          let rules: MatchingRule[];
          let msg: string;
          if (r.state === "draft") {
            rules = get().rules.map((x) => (x.id === ruleId ? { ...x, versions: x.versions.map((v) => (v.version === x.currentVersion ? { ...v, process, conditions, note, backtest: undefined } : v)) } : x));
            msg = `Draft v${r.currentVersion} updated.`;
          } else {
            const nv = Math.max(...r.versions.map((v) => v.version)) + 1;
            rules = get().rules.map((x) =>
              x.id === ruleId ? { ...x, state: "draft", currentVersion: nv, versions: [...x.versions, { version: nv, conditions, process, confidence: cur.confidence, createdBy: get().currentUser ?? "system", createdAt: now(), note }] } : x,
            );
            msg = `Draft v${nv} created — v${r.liveVersion} stays live until v${nv} is approved.`;
          }
          set({ rules });
          log({ action: "Edited rule draft", entityType: "rule", entityId: ruleId, before: JSON.stringify(cur.conditions), after: JSON.stringify(conditions), reason: note });
          return { ok: true, message: msg };
        },

        backtestRule: (ruleId) => {
          const r = get().rules.find((x) => x.id === ruleId);
          if (!r) return undefined;
          const v = r.versions.find((x) => x.version === r.currentVersion)!;
          const res = runBacktest(v.conditions, v.process);
          set({ rules: get().rules.map((x) => (x.id === ruleId ? { ...x, versions: x.versions.map((y) => (y.version === x.currentVersion ? { ...y, backtest: res } : y)) } : x)) });
          log({ action: "Backtested rule on last 30 days", entityType: "rule", entityId: `${ruleId} v${v.version}`, after: `+${res.extraMatches} matches, ${res.falseMatches} false, ${res.beforeRate}% → ${res.afterRate}%` });
          return res;
        },

        submitRule: (ruleId, reason) => {
          const r = get().rules.find((x) => x.id === ruleId);
          if (!r) return { ok: false, message: "Rule not found." };
          const v = r.versions.find((x) => x.version === r.currentVersion)!;
          if (!v.backtest) return { ok: false, message: "Run the backtest first — rules can't go for approval untested." };
          if (!reason.trim()) return { ok: false, message: "A reason is required." };
          const p = newProposal({ type: "rule", reason, amount: 0, ruleId, ruleVersion: v.version, exceptionIds: [], description: `Put rule ${ruleId} v${v.version} (${r.name}) live` });
          set({ rules: get().rules.map((x) => (x.id === ruleId ? { ...x, state: "pending" } : x)), proposals: [...get().proposals, p] });
          log({ action: "Submitted rule for approval", entityType: "rule", entityId: ruleId, before: "draft", after: `pending (${p.id})`, reason });
          return { ok: true, message: `${ruleId} v${v.version} submitted as ${p.id}. A different approver must sign it off.` };
        },

        rollbackRule: (ruleId, reason) => {
          const r = get().rules.find((x) => x.id === ruleId);
          if (!r || !r.liveVersion) return { ok: false, message: "Rule is not live." };
          const prev = [...r.versions].filter((v) => v.version < r.liveVersion!).sort((a, b) => b.version - a.version)[0];
          if (!prev) return { ok: false, message: "There is no earlier version to roll back to." };
          set({ rules: get().rules.map((x) => (x.id === ruleId ? { ...x, state: "live", liveVersion: prev.version, currentVersion: prev.version } : x)) });
          log({ action: "Rolled back rule", entityType: "rule", entityId: ruleId, before: `v${r.liveVersion} live`, after: `v${prev.version} live`, reason: reason || "One-click rollback" });
          return { ok: true, message: `${ruleId} rolled back to v${prev.version}. Takes effect on the next run.` };
        },

        setApiKey: (key, use) => {
          set({ apiKey: key.trim(), useClaude: use && !!key.trim() });
          log({ action: use && key ? "Enabled Claude API mode" : "Using rule-based assistant", entityType: "system", entityId: "assistant" });
        },
        markRead: (ids) => {
          const me_ = get().currentUser;
          set({ notifications: get().notifications.map((n) => (n.to === me_ && (ids === "all" || ids.includes(n.id)) ? { ...n, read: true } : n)) });
        },
        openException: (id) => set({ drawer: { type: "exception", id } }),
        openMatch: (id) => set({ drawer: { type: "match", id } }),
        openThreeWay: (id) => set({ drawer: { type: "threeway", id } }),
        closeDrawer: () => set({ drawer: null }),
        setAssistant: (open) => set({ assistantOpen: open }),
        setTour: (t) => set({ tour: { ...get().tour, ...t } }),
        resetDemo: () => {
          const theme = get().theme;
          set({ ...initial(), theme, drawer: null, assistantOpen: false });
        },
      };
    },
    {
      name: "reconai-state-v1",
      version: 3,
      // Phase 2 added new state; older saved demos start fresh (keeping the theme).
      migrate: () => ({ ...initial() }) as unknown as AppState,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => {
        const { drawer, assistantOpen, ...rest } = s;
        void drawer;
        void assistantOpen;
        return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== "function")) as unknown as AppState;
      },
    },
  ),
);

export const currentUserObj = () => USER_MAP[useApp.getState().currentUser ?? ""];

/** Maker-checker rules, risk flags and approval routing. */
import type { Proposal, User } from "./types";
import { FINANCE_WRITE_OFF_LIMIT, HIGH_RISK_AMOUNT, LOW_CONFIDENCE } from "./constants";
import { inrShort } from "./format";

export function riskReasons(p: Proposal): string[] {
  const r: string[] = [];
  if (p.type === "rule") return ["Matching-rule change affects all future runs"];
  if (p.type === "run_rollback") return ["Rolling back a run un-matches every record it matched"];
  if (p.type === "escalation_matrix") return ["Changes who is accountable for every open exception"];
  if (p.type === "process") return ["A new process changes what is reconciled every day"];
  if (p.amount > HIGH_RISK_AMOUNT) r.push(`Amount ${inrShort(p.amount)} is above ₹1 L`);
  if (p.confidence !== undefined && p.confidence < LOW_CONFIDENCE) r.push(`AI confidence ${p.confidence}% is under ${LOW_CONFIDENCE}%`);
  if (p.type === "write_off") r.push("Write-offs always carry P&L risk");
  return r;
}

export const isHighRisk = (p: Proposal) => riskReasons(p).length > 0;

export function needsFinance(p: Proposal) {
  return p.type === "write_off" && p.amount > FINANCE_WRITE_OFF_LIMIT;
}

/** Can `user` approve `p` right now? Returns a human explanation when not. */
export function canApprove(p: Proposal, user: User | undefined): { ok: boolean; reason: string } {
  if (!user) return { ok: false, reason: "Choose a role first." };
  if (p.status !== "pending" && p.status !== "pending_finance") return { ok: false, reason: "This proposal is already decided." };
  if (p.maker === user.id)
    return { ok: false, reason: "Maker-checker control: you created this proposal, so a different person must approve it." };
  if (p.approvals.some((a) => a.by === user.id)) return { ok: false, reason: "You already approved the first stage; a different approver must give the second." };
  if (p.status === "pending_finance") {
    return user.role === "controller"
      ? { ok: true, reason: "" }
      : { ok: false, reason: `Write-offs above ₹1 L need a second approval from the Finance Controller.` };
  }
  if (p.type === "rule" || p.type === "escalation_matrix" || p.type === "process") {
    return user.role === "controller" || user.role === "manager"
      ? { ok: true, reason: "" }
      : { ok: false, reason: p.type === "rule" ? "Rule go-live needs a manager or the Finance Controller." : p.type === "process" ? "New processes are approved by a manager or the Finance Controller." : "Escalation-matrix changes are approved by a manager or the Finance Controller." };
  }
  if (p.type === "run_rollback") {
    return user.role === "manager" ? { ok: true, reason: "" } : { ok: false, reason: "Run rollbacks are approved by the Recon Manager (checker)." };
  }
  if (user.role === "manager") return { ok: true, reason: "" };
  if (user.role === "controller") return { ok: false, reason: "First-level approval is done by the Recon Manager (checker). Finance sees write-offs above ₹1 L after that." };
  return { ok: false, reason: "Analysts are makers — approvals are done by a checker." };
}

export function pendingFor(proposals: Proposal[], user: User | undefined): Proposal[] {
  return proposals.filter((p) => canApprove(p, user).ok);
}

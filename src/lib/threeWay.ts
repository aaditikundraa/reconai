/**
 * Three-way reconciliation: Bank statement ↔ Switch file ↔ General ledger, for the switch rails (UPI / IMPS).
 *
 * Keys, in order (reuses the two-way engine's reference logic in normalize.ts):
 *   1. RRN / UTR — any shared reference token (primary ref, alt ref or a token inside the narration)
 *   2. amount + date tolerance — identical amount, same direction, dates within `dateTolerance` days
 * A record that shares reference and amount with a record of the same source that is already placed is a Duplicate.
 */
import type { Txn } from "./types";
import { daysBetween } from "./format";
import { compareRefs, refCandidates } from "./normalize";

export type ThreeWayStatus =
  | "ALL_THREE"
  | "BANK_SWITCH_NO_GL"
  | "SWITCH_GL_NO_BANK"
  | "BANK_GL_NO_SWITCH"
  | "BANK_ONLY"
  | "SWITCH_ONLY"
  | "GL_ONLY"
  | "DUPLICATE";

export const THREE_WAY_INFO: Record<ThreeWayStatus, { label: string; short: string; color: string; meaning: string }> = {
  ALL_THREE: { label: "In all 3", short: "All 3", color: "#10b981", meaning: "Switch, bank and GL all agree — nothing to do." },
  BANK_SWITCH_NO_GL: { label: "Bank + Switch, missing in GL", short: "No GL", color: "#f59e0b", meaning: "Money moved but the ledger was not posted — pass the missing GL entry." },
  SWITCH_GL_NO_BANK: { label: "Switch + GL, missing in Bank", short: "No Bank", color: "#ef4444", meaning: "Switch says success and GL is posted, but no money on the bank statement — chase settlement." },
  BANK_GL_NO_SWITCH: { label: "Bank + GL, missing in Switch", short: "No Switch", color: "#8b5cf6", meaning: "Posted and settled, but absent from the switch file — usually a late switch extract." },
  BANK_ONLY: { label: "Bank only", short: "Bank only", color: "#3b82f6", meaning: "Only the bank shows it — unknown credit, needs investigation." },
  SWITCH_ONLY: { label: "Switch only", short: "Switch only", color: "#06b6d4", meaning: "Only the switch shows it — likely failed / not settled." },
  GL_ONLY: { label: "GL only", short: "GL only", color: "#64748b", meaning: "A ledger entry with no money and no switch record — possible wrong posting." },
  DUPLICATE: { label: "Duplicate", short: "Duplicate", color: "#ec4899", meaning: "Same reference and amount appears twice in one source — reverse the extra entry." },
};

/** Required statuses first (as in the brief), then the rarer combinations. */
export const THREE_WAY_ORDER: ThreeWayStatus[] = ["ALL_THREE", "BANK_SWITCH_NO_GL", "SWITCH_GL_NO_BANK", "BANK_ONLY", "DUPLICATE", "BANK_GL_NO_SWITCH", "SWITCH_ONLY", "GL_ONLY"];

export interface ThreeWayRow {
  id: string;
  status: ThreeWayStatus;
  bank?: Txn;
  switch?: Txn;
  gl?: Txn;
  /** how the records were tied together */
  keyedBy: "reference" | "amount_date" | "none";
  ref: string;
  amount: number;
  date: string;
  process: Txn["process"];
  note: string;
  duplicateOf?: string;
}

export interface ThreeWayOptions {
  dateTolerance?: number;
}

const SWITCH_RAIL = /^(UPI|IMPS)_/;

export function threeWayScope(txns: Txn[]) {
  return {
    bank: txns.filter((t) => t.source === "bank" && SWITCH_RAIL.test(t.process)),
    switch: txns.filter((t) => t.source === "switch"),
    gl: txns.filter((t) => t.source === "gl" && SWITCH_RAIL.test(t.process)),
  };
}

type Side = "bank" | "switch" | "gl";

function sharesRef(a: Txn, b: Txn) {
  const r = compareRefs(a, b);
  return r.result === "exact" || r.result === "embedded";
}

function sameDir(a: Txn, b: Txn) {
  return !a.drCr || !b.drCr || a.drCr === b.drCr;
}

/** Find the best unused partner for `t` in `pool`: reference first, then amount + date tolerance. */
function findPartner(t: Txn, pool: Txn[], used: Set<string>, tol: number): { txn: Txn; by: "reference" | "amount_date" } | undefined {
  const free = pool.filter((p) => !used.has(p.id));
  // 1. reference: prefer equal amount, then any amount within 0.5% (fees)
  const byRef = free.filter((p) => sharesRef(t, p));
  const refHit = byRef.find((p) => Math.abs(p.amount - t.amount) < 0.005) ?? byRef.find((p) => Math.abs(p.amount - t.amount) / Math.max(p.amount, t.amount) <= 0.005);
  if (refHit) return { txn: refHit, by: "reference" };
  // 2. amount + date tolerance (same direction; only when the reference is missing / unusable on one side)
  const cands = free
    .filter((p) => Math.abs(p.amount - t.amount) < 0.005 && sameDir(t, p) && Math.abs(daysBetween(t.date, p.date)) <= tol)
    // never tie two records whose references actively disagree
    .filter((p) => !(refCandidates(t).length && refCandidates(p).length) || compareRefs(t, p).result !== "none")
    .sort((a, b) => Math.abs(daysBetween(t.date, a.date)) - Math.abs(daysBetween(t.date, b.date)));
  if (cands[0]) return { txn: cands[0], by: "amount_date" };
  return undefined;
}

export function statusOf(r: { bank?: Txn; switch?: Txn; gl?: Txn }): ThreeWayStatus {
  const k = `${r.bank ? "B" : ""}${r.switch ? "S" : ""}${r.gl ? "G" : ""}`;
  switch (k) {
    case "BSG":
      return "ALL_THREE";
    case "BS":
      return "BANK_SWITCH_NO_GL";
    case "SG":
      return "SWITCH_GL_NO_BANK";
    case "BG":
      return "BANK_GL_NO_SWITCH";
    case "B":
      return "BANK_ONLY";
    case "S":
      return "SWITCH_ONLY";
    default:
      return "GL_ONLY";
  }
}

export function threeWay(txns: Txn[], opts: ThreeWayOptions = {}): ThreeWayRow[] {
  const tol = opts.dateTolerance ?? 1;
  const scope = threeWayScope(txns);
  const used: Record<Side, Set<string>> = { bank: new Set(), switch: new Set(), gl: new Set() };
  const rows: ThreeWayRow[] = [];
  let n = 0;
  const push = (r: Omit<ThreeWayRow, "id" | "status" | "ref" | "amount" | "date" | "process"> & { status?: ThreeWayStatus }) => {
    const lead = r.switch ?? r.bank ?? r.gl!;
    const status = r.status ?? statusOf(r);
    rows.push({ id: `3W-${String(++n).padStart(4, "0")}`, status, ref: lead.ref || lead.altRef || "—", amount: lead.amount, date: lead.date, process: lead.process, ...r });
  };
  const describe = (r: { bank?: Txn; switch?: Txn; gl?: Txn }, by: ThreeWayRow["keyedBy"]) => {
    const st = statusOf(r);
    if (st === "ALL_THREE") return by === "reference" ? "RRN/UTR found in all three sources" : "tied on amount + date (reference missing on one side)";
    return THREE_WAY_INFO[st].meaning;
  };

  // Pass A — anchor on the switch file (it carries RRN + UTR)
  for (const s of scope.switch) {
    used.switch.add(s.id);
    const b = findPartner(s, scope.bank, used.bank, tol);
    if (b) used.bank.add(b.txn.id);
    // GL: try against the switch record, then against the bank record (bank narration often carries the UTR)
    const g = findPartner(s, scope.gl, used.gl, tol) ?? (b ? findPartner(b.txn, scope.gl, used.gl, tol) : undefined);
    if (g) used.gl.add(g.txn.id);
    const by = [b?.by, g?.by].includes("amount_date") ? "amount_date" : b || g ? "reference" : "none";
    const r = { switch: s, bank: b?.txn, gl: g?.txn };
    push({ ...r, keyedBy: by, note: describe(r, by) });
  }
  // Pass B — bank lines with no switch record: tie to GL
  for (const b of scope.bank) {
    if (used.bank.has(b.id)) continue;
    if (isDuplicate(b, scope.bank, used.bank, "bank")) continue;
    used.bank.add(b.id);
    const g = findPartner(b, scope.gl, used.gl, tol);
    if (g) used.gl.add(g.txn.id);
    const r = { bank: b, gl: g?.txn };
    push({ ...r, keyedBy: g ? g.by : "none", note: describe(r, g?.by ?? "none") });
  }
  // Pass C — leftover GL lines
  for (const g of scope.gl) {
    if (used.gl.has(g.id)) continue;
    if (isDuplicate(g, scope.gl, used.gl, "gl")) continue;
    used.gl.add(g.id);
    push({ gl: g, keyedBy: "none", note: describe({ gl: g }, "none") });
  }
  return rows;

  function isDuplicate(t: Txn, pool: Txn[], usedSet: Set<string>, side: Side) {
    const twin = pool.find((p) => p.id !== t.id && usedSet.has(p.id) && Math.abs(p.amount - t.amount) < 0.005 && sharesRef(t, p));
    if (!twin) return false;
    usedSet.add(t.id);
    push({ [side]: t, keyedBy: "reference", status: "DUPLICATE", duplicateOf: twin.id, note: `Same reference and amount as ${twin.id} in the ${side === "gl" ? "GL" : "bank statement"} — reverse the extra entry.` });
    return true;
  }
}

export interface ThreeWaySummaryItem {
  status: ThreeWayStatus;
  count: number;
  value: number;
}

export function summarizeThreeWay(rows: ThreeWayRow[]): ThreeWaySummaryItem[] {
  return THREE_WAY_ORDER.map((status) => {
    const rs = rows.filter((r) => r.status === status);
    return { status, count: rs.length, value: rs.reduce((a, r) => a + r.amount, 0) };
  });
}

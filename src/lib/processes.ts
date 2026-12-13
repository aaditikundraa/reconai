/** Reconciliation process definitions (process builder) and a dry-run matcher to test them on sample files. */
import type { ProcessCode, SourceKind, Txn } from "./types";
import { daysBetween } from "./format";
import { normRef, refCandidates } from "./normalize";
import { threeWay } from "./threeWay";

export type ProcessType = "two_way" | "three_way";
export type ProcessStatus = "draft" | "pending" | "live" | "rejected";

export interface ProcessKeys {
  /** ± ₹ allowed between the two amounts */
  amountTol: number;
  /** ± days allowed between the two dates */
  dateTol: number;
  /** exact = same reference; contains = one side's reference appears inside the other's text */
  refMode: "exact" | "contains";
}

export interface ProcessDef {
  id: string;
  name: string;
  type: ProcessType;
  rails: ProcessCode[];
  sources: { source: SourceKind; template: string }[];
  keys: ProcessKeys;
  slaDays: number;
  cutoff: string; // "HH:MM"
  owner: string;
  status: ProcessStatus;
  createdBy: string;
  createdAt: string;
  proposalId?: string;
  test?: ProcessTest;
  prebuilt?: boolean;
}

export interface ProcessTest {
  ranAt: string;
  total: number;
  matched: number;
  matchRate: number;
  unmatched: number;
  byRef: number;
  byAmountDate: number;
}

export const TEMPLATES: Record<SourceKind, string[]> = {
  bank: ["Northwind CBS statement (v3)", "Northwind CBS statement — MT940"],
  switch: ["NPCI switch file (v1)", "NPCI switch file v2 (renamed columns)"],
  gl: ["Finacle GL extract", "Finacle GL extract — sub-ledger"],
  card: ["Visa/RuPay settlement report", "Acquirer settlement (Worldline)"],
};

export const SOURCE_NAME: Record<SourceKind, string> = { bank: "Bank statement", switch: "Switch file", gl: "General ledger", card: "Card settlement" };

const at = "2026-11-02T10:00:00+05:30";
export const PREBUILT_PROCESSES: ProcessDef[] = [
  {
    id: "PRC-001", name: "UPI Inward", type: "three_way", rails: ["UPI_IN"],
    sources: [{ source: "switch", template: TEMPLATES.switch[0] }, { source: "bank", template: TEMPLATES.bank[0] }, { source: "gl", template: TEMPLATES.gl[0] }],
    keys: { amountTol: 0, dateTol: 1, refMode: "exact" }, slaDays: 1, cutoff: "17:00", owner: "keshav", status: "live", createdBy: "keshav", createdAt: at, prebuilt: true,
  },
  {
    id: "PRC-002", name: "IMPS", type: "three_way", rails: ["IMPS_IN", "IMPS_OUT"],
    sources: [{ source: "switch", template: TEMPLATES.switch[0] }, { source: "bank", template: TEMPLATES.bank[0] }, { source: "gl", template: TEMPLATES.gl[0] }],
    keys: { amountTol: 0, dateTol: 1, refMode: "exact" }, slaDays: 1, cutoff: "16:00", owner: "keshav", status: "live", createdBy: "keshav", createdAt: at, prebuilt: true,
  },
  {
    id: "PRC-003", name: "Card Settlement", type: "two_way", rails: ["VISA", "RUPAY"],
    sources: [{ source: "bank", template: TEMPLATES.bank[0] }, { source: "card", template: TEMPLATES.card[0] }],
    keys: { amountTol: 2500, dateTol: 2, refMode: "contains" }, slaDays: 2, cutoff: "18:00", owner: "keshav", status: "live", createdBy: "keshav", createdAt: at, prebuilt: true,
  },
];

function refsAgree(a: Txn, b: Txn, mode: ProcessKeys["refMode"]): "yes" | "no" | "unknown" {
  const ca = refCandidates(a);
  const cb = refCandidates(b);
  if (!ca.length || !cb.length) return "unknown";
  if (mode === "exact") return normRef(a.ref) && normRef(a.ref) === normRef(b.ref) ? "yes" : ca.some((x) => cb.includes(x)) ? "yes" : "no";
  const ta = normRef(a.text);
  const tb = normRef(b.text);
  return ca.some((x) => tb.includes(x) || cb.includes(x)) || cb.some((y) => ta.includes(y)) ? "yes" : "no";
}

/** Records of `source` in scope for the process (card lines carry no rail, so they are all in scope). */
export function scopeOf(def: Pick<ProcessDef, "rails">, txns: Txn[], source: SourceKind): Txn[] {
  return txns.filter((t) => t.source === source && (source === "card" || def.rails.includes(t.process)));
}

/** Dry-run the process on `txns` with its keys and tolerances. Pure; nothing is stored. */
export function testProcess(def: Pick<ProcessDef, "type" | "rails" | "sources" | "keys">, txns: Txn[]): ProcessTest {
  const ranAt = new Date().toISOString();
  if (def.type === "three_way") {
    const inScope = txns.filter((t) => (t.source === "bank" || t.source === "switch" || t.source === "gl") && def.rails.includes(t.process));
    const rows = threeWay(inScope, { dateTolerance: def.keys.dateTol });
    const all3 = rows.filter((r) => r.status === "ALL_THREE");
    return {
      ranAt,
      total: rows.length,
      matched: all3.length,
      matchRate: rows.length ? (all3.length / rows.length) * 100 : 0,
      unmatched: rows.length - all3.length,
      byRef: all3.filter((r) => r.keyedBy === "reference").length,
      byAmountDate: all3.filter((r) => r.keyedBy === "amount_date").length,
    };
  }
  const [sa, sb] = def.sources.map((s) => s.source);
  // card settlement lines settle as one bank credit per batch: compare against batch totals
  const side = (src: SourceKind): { t: Txn; weight: number }[] => {
    const recs = scopeOf(def, txns, src);
    if (src !== "card") return recs.map((t) => ({ t, weight: 1 }));
    const groups = new Map<string, Txn[]>();
    for (const t of recs) groups.set(t.ref, [...(groups.get(t.ref) ?? []), t]);
    return [...groups.entries()].map(([ref, g]) => ({ t: { ...g[0], id: `BATCH-${ref}`, amount: Math.round(g.reduce((a, x) => a + x.amount, 0) * 100) / 100 }, weight: g.length }));
  };
  const A = side(sa);
  const B = side(sb);
  const used = new Set<string>();
  let byRef = 0;
  let byAmountDate = 0;
  let matched = 0;
  for (const { t: a, weight: wa } of A) {
    let best: { b: Txn; w: number; ref: boolean; score: number } | undefined;
    for (const { t: b, weight: wb } of B) {
      if (used.has(b.id)) continue;
      const amt = Math.abs(b.amount - a.amount);
      if (amt > def.keys.amountTol + 0.005) continue;
      if (Math.abs(daysBetween(a.date, b.date)) > def.keys.dateTol) continue;
      const r = refsAgree(a, b, def.keys.refMode);
      // exact mode refuses records whose references disagree; contains mode treats that as "no evidence"
      if (r === "no" && def.keys.refMode === "exact") continue;
      const score = (r === "yes" ? 100 : 0) - amt / 100 - Math.abs(daysBetween(a.date, b.date));
      if (!best || score > best.score) best = { b, w: wb, ref: r === "yes", score };
    }
    if (best) {
      used.add(best.b.id);
      matched += wa + best.w;
      if (best.ref) byRef++;
      else byAmountDate++;
    }
  }
  const total = A.reduce((x, r) => x + r.weight, 0) + B.reduce((x, r) => x + r.weight, 0);
  return { ranAt, total, matched, matchRate: total ? (matched / total) * 100 : 0, unmatched: total - matched, byRef, byAmountDate };
}

export function validateProcess(d: Pick<ProcessDef, "name" | "type" | "sources" | "rails" | "keys" | "slaDays" | "cutoff" | "owner">, existing: ProcessDef[] = []): string[] {
  const out: string[] = [];
  if (d.name.trim().length < 3) out.push("Give the process a name of at least 3 characters.");
  if (existing.some((p) => p.name.trim().toLowerCase() === d.name.trim().toLowerCase() && p.status !== "rejected")) out.push("A process with this name already exists.");
  const need = d.type === "three_way" ? 3 : 2;
  if (d.sources.length !== need) out.push(`A ${d.type === "three_way" ? "three" : "two"}-way process needs exactly ${need} sources.`);
  if (new Set(d.sources.map((s) => s.source)).size !== d.sources.length) out.push("Pick different sources.");
  if (!d.rails.length) out.push("Pick at least one payment rail.");
  if (d.keys.amountTol < 0 || d.keys.dateTol < 0) out.push("Tolerances can't be negative.");
  if (d.keys.dateTol > 7) out.push("A date tolerance above 7 days would create false matches.");
  if (!(d.slaDays >= 1)) out.push("SLA must be at least 1 day.");
  if (!/^\d{2}:\d{2}$/.test(d.cutoff)) out.push("Cut-off must look like 17:00.");
  if (!d.owner) out.push("Choose an owner.");
  return out;
}

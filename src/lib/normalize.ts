/** Normalisation: mapped rows → canonical Txn records, plus reference extraction helpers used by the matcher. */
import type { DrCr, ProcessCode, SourceKind, Txn } from "./types";
import { parseAmount, parseDateLoose } from "./format";
import { PROCESSES } from "./constants";

const PREFIX: Record<SourceKind, string> = { bank: "BNK", switch: "SWT", gl: "GL", card: "CRD" };

export function txnId(source: SourceKind, row: number) {
  return `${PREFIX[source]}-${String(row).padStart(4, "0")}`;
}

function drcr(v: string | undefined): DrCr | undefined {
  if (!v) return undefined;
  const s = v.trim().toUpperCase();
  if (s.startsWith("D")) return "DR";
  if (s.startsWith("C")) return "CR";
  return undefined;
}

export function processFromNarration(text: string, dr?: DrCr): ProcessCode | undefined {
  const t = text.toUpperCase();
  const inward = dr !== "DR";
  if (/^UPI/.test(t)) return inward ? "UPI_IN" : "UPI_OUT";
  if (/^IMPS/.test(t)) return inward ? "IMPS_IN" : "IMPS_OUT";
  if (/^RTGS/.test(t)) return "RTGS";
  if (/^NEFT/.test(t)) return inward ? "NEFT_IN" : "NEFT_OUT";
  if (/RUPAY/.test(t)) return "RUPAY";
  if (/VISA/.test(t)) return "VISA";
  if (/^ATM|NFS/.test(t)) return "ATM";
  if (/^POS/.test(t)) return "POS";
  if (/NACH|ACH/.test(t)) return "NACH";
  if (/CTS|CLG/.test(t)) return "CTS";
  if (/BBPS/.test(t)) return "BBPS";
  if (/AEPS/.test(t)) return "AEPS";
  return undefined;
}

const GL_TO_PROCESS: Record<string, ProcessCode> = Object.fromEntries(PROCESSES.map((p) => [p.gl, p.code]));

export function toTxns(source: SourceKind, rows: Record<string, string>[]): { txns: Txn[]; excluded: number } {
  const txns: Txn[] = [];
  let excluded = 0;
  rows.forEach((r, i) => {
    const row = i + 1;
    const id = txnId(source, row);
    if (source === "bank") {
      const dr = drcr(r.dr_cr);
      const date = parseDateLoose(r.value_date) || parseDateLoose(r.txn_date);
      const bookDate = parseDateLoose(r.txn_date) || date;
      const text = r.narration ?? "";
      txns.push({
        id, source, row, date, bookDate, amount: parseAmount(r.amount), drCr: dr, ref: (r.bank_ref ?? "").trim(), text,
        process: processFromNarration(text, dr) ?? (/NEFT|REMITTER|TRANSFER/i.test(text) ? "NEFT_IN" : "CTS"),
      });
    } else if (source === "switch") {
      const status = (r.status ?? "").toUpperCase();
      const mid = r.merchant_id ?? "";
      // merchant_id convention: M… = inward collection (bank credit), P… = outward payment; UPI/IMP = rail
      const rail = /IMP/.test(mid) ? "IMPS" : "UPI";
      const inward = !mid.startsWith("P");
      const process = `${rail}_${inward ? "IN" : "OUT"}` as ProcessCode;
      if (status && status !== "SUCCESS") {
        excluded++;
        return;
      }
      txns.push({
        id, source, row, date: parseDateLoose(r.txn_datetime), amount: parseAmount(r.amount), drCr: inward ? "CR" : "DR",
        ref: (r.rrn ?? "").trim(), altRef: r.utr, text: `${rail} ${mid} RRN ${r.rrn}`, process, merchantId: mid, status,
      });
    } else if (source === "gl") {
      const dr = drcr(r.dr_cr);
      const text = r.description ?? "";
      const tokens = extractRefTokens(text);
      txns.push({
        id, source, row, date: parseDateLoose(r.posting_date), amount: parseAmount(r.amount), drCr: dr,
        ref: tokens[0] ?? r.voucher_no ?? "", altRef: r.voucher_no, text, glAccount: r.gl_account,
        process: GL_TO_PROCESS[r.gl_account] ?? processFromNarration(text, dr) ?? "NEFT_IN",
      });
    } else {
      const batch = r.batch_id ?? "";
      txns.push({
        id, source, row, date: parseDateLoose(r.settlement_date), amount: parseAmount(r.net), drCr: "CR",
        ref: batch, text: `${batch.startsWith("VS") ? "VISA" : "RUPAY"} settlement ${r.merchant_id} batch ${batch}`,
        process: batch.startsWith("VS") ? "VISA" : "RUPAY", merchantId: r.merchant_id, gross: parseAmount(r.gross), fees: parseAmount(r.fees),
      });
    }
  });
  return { txns: txns.filter((t) => t.date && Number.isFinite(t.amount)), excluded };
}

/** Pull reference-like tokens out of free text: 12-digit RRNs, NEFT/RTGS UTRs, card batch ids, bank refs. */
export function extractRefTokens(text: string): string[] {
  const out: string[] = [];
  const t = (text || "").toUpperCase();
  const add = (s: string) => {
    if (!out.includes(s)) out.push(s);
  };
  for (const m of t.matchAll(/[A-Z]{4}[NR]\d{11,20}/g)) add(m[0]);
  for (const m of t.matchAll(/\b[A-Z]{2}\d{4}-\d{2,3}\b/g)) add(m[0]);
  for (const m of t.matchAll(/\b(?:NFS|POS|ACH|CTS|BBPS|AEPS)\d{8,}\b/g)) add(m[0]);
  for (const m of t.matchAll(/(?<![0-9A-Z])\d{10,12}(?![0-9])/g)) add(m[0]);
  for (const m of t.matchAll(/\bS\d{8}\b/g)) add(m[0]);
  return out;
}

export function normRef(s: string | undefined): string {
  return (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** All reference candidates of a record (primary ref, alt ref, tokens in text). */
export function refCandidates(t: Txn): string[] {
  const set = new Set<string>();
  if (t.ref) set.add(normRef(t.ref));
  if (t.altRef && t.source !== "gl") set.add(normRef(t.altRef));
  for (const tok of extractRefTokens(t.text)) set.add(tok);
  return [...set].filter((x) => x.length >= 6);
}

export interface RefCompare {
  result: "exact" | "embedded" | "partial" | "none";
  score: number; // 0..1
  token?: string;
  note: string;
}

/** Compare references of two records. exact = primary refs equal; embedded = ref found inside the other's text; partial = truncated / similar. */
export function compareRefs(a: Txn, b: Txn): RefCompare {
  const ra = normRef(a.ref);
  const rb = normRef(b.ref);
  if (ra && rb && ra === rb) return { result: "exact", score: 1, token: ra, note: `reference ${ra} identical` };
  const ca = refCandidates(a);
  const cb = refCandidates(b);
  for (const x of ca)
    for (const y of cb)
      if (x === y) {
        const where = x === ra ? `${labelOf(b)} text` : `${labelOf(a)} narration`;
        return { result: "embedded", score: 0.8, token: x, note: `${x} found inside ${where}` };
      }
  // truncated / reformatted: one token is a suffix of the other (min 8 chars)
  for (const x of ca)
    for (const y of cb) {
      const [s, l] = x.length <= y.length ? [x, y] : [y, x];
      if (s.length >= 8 && l.endsWith(s)) return { result: "partial", score: 0.6, token: l, note: `truncated ref ${s} matches the last ${s.length} digits of ${l}` };
    }
  return { result: "none", score: 0, note: ra || rb ? "references differ" : "no reference available" };
}

function labelOf(t: Txn) {
  return t.source === "bank" ? "bank" : t.source === "gl" ? "GL" : t.source === "switch" ? "switch" : "card";
}

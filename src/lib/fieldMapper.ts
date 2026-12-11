/**
 * AI field mapping: recognises which source a file is and maps its columns to standard fields,
 * using header-name similarity (synonyms, abbreviations, edit distance) and value patterns
 * (dates, 12-digit RRNs, amounts, DR/CR flags, GL codes …). Pure functions, no UI.
 */
import type { ColumnMapping, MappingResult, SourceKind } from "./types";
import { parseDateLoose } from "./format";
import { SOURCE_LABEL } from "./constants";

type Pattern = "date" | "datetime" | "amount" | "drcr" | "rrn12" | "status" | "merchant" | "glaccount" | "voucher" | "batch" | "ref" | "text";

interface FieldDef {
  key: string;
  label: string;
  synonyms: string[];
  pattern: Pattern;
  required: boolean;
}

export const SCHEMAS: Record<SourceKind, FieldDef[]> = {
  bank: [
    { key: "txn_date", label: "Transaction date", synonyms: ["transaction date", "tran date", "txn dt", "booking date", "date"], pattern: "date", required: true },
    { key: "value_date", label: "Value date", synonyms: ["value dt", "val date", "settlement date"], pattern: "date", required: true },
    { key: "amount", label: "Amount", synonyms: ["amt", "transaction amount", "txn amount", "amount inr"], pattern: "amount", required: true },
    { key: "dr_cr", label: "Debit / Credit", synonyms: ["drcr", "dr cr", "debit credit", "cr dr", "type", "txn type"], pattern: "drcr", required: true },
    { key: "narration", label: "Narration", synonyms: ["description", "particulars", "remarks", "details"], pattern: "text", required: true },
    { key: "bank_ref", label: "Bank reference", synonyms: ["reference", "ref no", "cheque ref", "chq ref no", "utr"], pattern: "ref", required: true },
  ],
  switch: [
    { key: "txn_datetime", label: "Transaction date-time", synonyms: ["transaction datetime", "transaction date time", "txn timestamp", "transaction timestamp", "timestamp", "txn time"], pattern: "datetime", required: true },
    { key: "amount", label: "Amount", synonyms: ["amt", "transaction amount", "txn amount", "amount inr"], pattern: "amount", required: true },
    { key: "rrn", label: "RRN (retrieval reference)", synonyms: ["retrieval reference number", "rrn no", "rrn number"], pattern: "rrn12", required: true },
    { key: "utr", label: "UTR", synonyms: ["utr no", "utr number", "unique transaction reference"], pattern: "rrn12", required: false },
    { key: "status", label: "Status", synonyms: ["txn status", "response", "result"], pattern: "status", required: true },
    { key: "merchant_id", label: "Merchant ID", synonyms: ["mid", "merchant", "merchant code"], pattern: "merchant", required: false },
  ],
  gl: [
    { key: "posting_date", label: "Posting date", synonyms: ["post date", "gl date", "entry date", "date"], pattern: "date", required: true },
    { key: "gl_account", label: "GL account", synonyms: ["account", "gl code", "ledger", "gl acct"], pattern: "glaccount", required: true },
    { key: "amount", label: "Amount", synonyms: ["amt", "posting amount", "amount inr"], pattern: "amount", required: true },
    { key: "dr_cr", label: "Debit / Credit", synonyms: ["drcr", "dr cr", "debit credit", "type"], pattern: "drcr", required: true },
    { key: "voucher_no", label: "Voucher no.", synonyms: ["voucher", "journal no", "jv no", "voucher number"], pattern: "voucher", required: true },
    { key: "description", label: "Description", synonyms: ["narration", "remarks", "particulars"], pattern: "text", required: true },
  ],
  card: [
    { key: "settlement_date", label: "Settlement date", synonyms: ["settle date", "stl date", "date"], pattern: "date", required: true },
    { key: "merchant_id", label: "Merchant ID", synonyms: ["mid", "merchant", "merchant code"], pattern: "merchant", required: true },
    { key: "gross", label: "Gross amount", synonyms: ["gross amount", "txn amount", "sale amount"], pattern: "amount", required: true },
    { key: "fees", label: "Fees (MDR + GST)", synonyms: ["fee", "mdr", "charges", "commission"], pattern: "amount", required: true },
    { key: "net", label: "Net settlement", synonyms: ["net amount", "settled amount", "payout"], pattern: "amount", required: true },
    { key: "batch_id", label: "Batch ID", synonyms: ["batch", "batch no", "settlement batch"], pattern: "batch", required: true },
  ],
};

const ABBREV: Record<string, string> = {
  no: "number", num: "number", nbr: "number", amt: "amount", txn: "transaction", tran: "transaction", trxn: "transaction",
  dt: "date", ref: "reference", refno: "reference", desc: "description", acct: "account", ac: "account", stl: "settlement",
  settl: "settlement", val: "value", ts: "timestamp", inr: "", rs: "", id: "id",
};

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[_\-/().]/g, " ")
    .replace(/[^a-z0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => (t in ABBREV ? ABBREV[t] : t))
    .filter(Boolean);
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

function tokenMatch(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) return true;
  return a.length > 4 && b.length > 4 && levenshtein(a, b) <= 1;
}

/** 0..1 similarity between a column header and a standard field (key + synonyms). */
export function headerSimilarity(header: string, field: FieldDef): number {
  const h = tokens(header);
  const hJoined = h.join("");
  let best = 0;
  if (header.trim().toLowerCase() === field.key) return 1;
  for (const cand of [field.key, ...field.synonyms]) {
    const c = tokens(cand);
    const cJoined = c.join("");
    if (hJoined === cJoined) best = Math.max(best, cand === field.key ? 0.95 : 0.86);
    const matched = c.filter((t) => h.some((x) => tokenMatch(x, t))).length;
    const jacc = matched / Math.max(c.length, h.length);
    const lev = 1 - levenshtein(hJoined, cJoined) / Math.max(hJoined.length, cJoined.length);
    best = Math.max(best, jacc * 0.9, lev * 0.8);
  }
  return Math.min(best, 0.95);
}

const PATTERN_TEST: Record<Pattern, (v: string) => boolean> = {
  date: (v) => !!parseDateLoose(v) && !/\d{1,2}:\d{2}/.test(v),
  datetime: (v) => !!parseDateLoose(v) && /\d{1,2}:\d{2}/.test(v),
  amount: (v) => /^-?[₹]?\s?[\d,]+(\.\d{1,2})?$/.test(v.trim()) && !/^\d{9,}$/.test(v.trim()),
  drcr: (v) => /^(dr|cr|d|c|debit|credit)$/i.test(v.trim()),
  rrn12: (v) => /^\d{12}$/.test(v.trim()),
  status: (v) => /^(success|failed|declined|timeout|pending|deemed|reversed|s|f)$/i.test(v.trim()),
  merchant: (v) => /^[A-Z]{2,6}\d{5,}$/.test(v.trim()),
  glaccount: (v) => /^\d{4,6}$/.test(v.trim()),
  voucher: (v) => /^[A-Z]{1,4}\d{6,}$/i.test(v.trim()),
  batch: (v) => /^[A-Z]{2}\d{4}-\d{2,3}$/.test(v.trim()),
  ref: (v) => /^[A-Z0-9]{8,24}$/i.test(v.trim()) && /\d/.test(v),
  text: (v) => v.trim().length >= 8 && /[A-Za-z]/.test(v) && /[\s/\-]/.test(v),
};

const PATTERN_LABEL: Record<Pattern, string> = {
  date: "values look like dates",
  datetime: "values look like date-times",
  amount: "values are money amounts",
  drcr: "values are DR/CR flags",
  rrn12: "values are 12-digit references",
  status: "values are status codes",
  merchant: "values look like merchant IDs",
  glaccount: "values are 4-digit GL codes",
  voucher: "values look like voucher numbers",
  batch: "values look like batch IDs",
  ref: "values look like references",
  text: "values are free text",
};

function patternShare(values: string[], p: Pattern): number {
  const vals = values.filter((v) => v !== undefined && v !== null && String(v).trim() !== "");
  if (!vals.length) return 0;
  return vals.filter((v) => PATTERN_TEST[p](String(v))).length / vals.length;
}

export type MappingTemplate = Record<string, string>; // header → field

interface Assign {
  column: string;
  field: string;
  score: number;
  header: number;
  pattern: number;
}

function assignColumns(headers: string[], sample: Record<string, string>[], schema: FieldDef[], template?: MappingTemplate): Assign[] {
  const pairs: Assign[] = [];
  for (const col of headers) {
    const values = sample.map((r) => r[col]);
    for (const f of schema) {
      if (template && template[col] === f.key) {
        pairs.push({ column: col, field: f.key, score: 1.5, header: 1, pattern: 1 });
        continue;
      }
      const hs = headerSimilarity(col, f);
      const ps = patternShare(values, f.pattern);
      pairs.push({ column: col, field: f.key, score: hs * 0.62 + ps * 0.38, header: hs, pattern: ps });
    }
  }
  pairs.sort((a, b) => b.score - a.score);
  const usedCol = new Set<string>();
  const usedField = new Set<string>();
  const out: Assign[] = [];
  for (const p of pairs) {
    if (usedCol.has(p.column) || usedField.has(p.field)) continue;
    if (p.score < 0.3) continue;
    usedCol.add(p.column);
    usedField.add(p.field);
    out.push(p);
  }
  return out;
}

/** Detect the source type of a file and propose a column mapping. */
export function detectAndMap(
  headers: string[],
  rows: Record<string, string>[],
  templates: Partial<Record<SourceKind, MappingTemplate>> = {},
  forceSource?: SourceKind,
): MappingResult {
  const sample = rows.slice(0, 60);
  let best: { source: SourceKind; score: number; assigns: Assign[] } | undefined;
  for (const source of Object.keys(SCHEMAS) as SourceKind[]) {
    if (forceSource && source !== forceSource) continue;
    const schema = SCHEMAS[source];
    const assigns = assignColumns(headers, sample, schema, templates[source]);
    const reqMissing = schema.filter((f) => f.required && !assigns.some((a) => a.field === f.key)).length;
    const extraCols = headers.length - assigns.length;
    const mean = assigns.reduce((s, a) => s + Math.min(a.score, 1), 0) / schema.length;
    const score = mean - reqMissing * 0.12 - extraCols * 0.05;
    if (!best || score > best.score) best = { source, score, assigns };
  }
  const { source, assigns } = best!;
  const schema = SCHEMAS[source];
  const tpl = templates[source];
  const mappings: ColumnMapping[] = headers.map((col) => {
    const a = assigns.find((x) => x.column === col);
    if (!a) return { column: col, field: "ignore", confidence: 0, reason: "No standard field fits this column" };
    const f = schema.find((x) => x.key === a.field)!;
    if (tpl && tpl[col] === a.field) return { column: col, field: a.field, confidence: 100, reason: "Saved mapping template" };
    const conf = Math.round(Math.min(99, 38 + a.header * 40 + a.pattern * 21));
    const reasons: string[] = [];
    if (a.header >= 0.99) reasons.push("header is an exact match");
    else if (a.header >= 0.8) reasons.push(`header “${col}” is a known alias of “${f.label}”`);
    else if (a.header >= 0.6) reasons.push(`header resembles “${f.label}”`);
    else if (a.header >= 0.3) reasons.push(`header partly resembles “${f.label}”`);
    if (a.pattern >= 0.9) reasons.push(PATTERN_LABEL[f.pattern]);
    else if (a.pattern >= 0.5) reasons.push(`most ${PATTERN_LABEL[f.pattern]}`);
    return { column: col, field: a.field, confidence: conf, reason: reasons.join("; ") || "best available fit" };
  });

  const canonical = schema.map((f) => f.key);
  const renamedColumns = mappings.filter((m) => m.field !== "ignore" && m.column !== m.field).map((m) => m.column);
  const mappedOrder = mappings.filter((m) => m.field !== "ignore").map((m) => canonical.indexOf(m.field));
  const reordered = mappedOrder.some((v, i) => i > 0 && v < mappedOrder[i - 1]);
  const mapped = mappings.filter((m) => m.field !== "ignore");
  const sourceConfidence = Math.round(mapped.reduce((s, m) => s + m.confidence, 0) / Math.max(1, schema.length));
  return {
    source,
    sourceConfidence,
    label: SOURCE_LABEL[source],
    mappings,
    renamedColumns,
    reordered,
    usedTemplate: !!tpl && mappings.some((m) => m.reason === "Saved mapping template"),
  };
}

export function fieldOptions(source: SourceKind) {
  return SCHEMAS[source].map((f) => ({ key: f.key, label: f.label }));
}

/** Apply a mapping to raw rows → rows keyed by standard field names. */
export function applyMapping(rows: Record<string, string>[], mappings: ColumnMapping[]): Record<string, string>[] {
  const active = mappings.filter((m) => m.field !== "ignore");
  return rows.map((r) => {
    const o: Record<string, string> = {};
    for (const m of active) o[m.field] = String(r[m.column] ?? "").trim();
    return o;
  });
}

export function missingRequired(source: SourceKind, mappings: ColumnMapping[]): string[] {
  return SCHEMAS[source].filter((f) => f.required && !mappings.some((m) => m.field === f.key)).map((f) => f.label);
}

export function mappingSummary(r: MappingResult): string {
  if (r.renamedColumns.length === 0) return `Recognised as ${r.label}`;
  return `Recognised as ${r.label} (format changed: ${r.renamedColumns.length} column${r.renamedColumns.length === 1 ? "" : "s"} renamed)`;
}

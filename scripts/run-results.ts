/**
 * Runs the real ReconAI engine (src/lib) on the files in test-data/, checks the results against
 * answer_key.csv, simulates a 10-day pilot and writes docs/results/.
 *
 *   npx tsx --tsconfig tsconfig.node.json scripts/run-results.ts [test-data-folder]   (or: npm run results)
 *
 * No UI: the field mapper, matching engine, classifier, three-way view, similarity index and
 * rule-based assistant are called directly. The assistant gets its context from the app's own
 * store (zustand), driven headlessly, so its answers are what a user of the app would see.
 */
import fs from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import * as XLSX from "xlsx";

// in-memory localStorage so the persisted store can run in Node (same shim as the tests)
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => void mem.set(k, String(v)),
  removeItem: (k) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
};

const { mapFile, parseCsvText, reconcile, recordsFromFile } = await import("../src/lib/recon");
type ParsedFile = import("../src/lib/recon").ParsedFile;
const { missingRequired } = await import("../src/lib/fieldMapper");
const { txnId } = await import("../src/lib/normalize");
const { threeWay, summarizeThreeWay, THREE_WAY_INFO } = await import("../src/lib/threeWay");
const { buildIndex, topSimilar } = await import("../src/lib/similarity");
const { PAST_CASES } = await import("../src/lib/seed/pastCases");
const { seedRules } = await import("../src/lib/seed/demoState");
const { generateSeed } = await import("../src/lib/seed/generator");
const { answerRuleBased } = await import("../src/lib/assistant");
const { fileChecklist } = await import("../src/lib/expectedFiles");
const { USER_MAP, BREAK_INFO } = await import("../src/lib/constants");
const { useApp } = await import("../src/store/useApp");
type Txn = import("../src/lib/types").Txn;
type Match = import("../src/lib/types").Match;
type ReconException = import("../src/lib/types").ReconException;
type BreakType = import("../src/lib/types").BreakType;
type SourceKind = import("../src/lib/types").SourceKind;
type UploadedFile = import("../src/lib/types").UploadedFile;
type LiveRule = import("../src/lib/matching/engine").LiveRule;

const DATA = path.resolve(process.argv[2] ?? "test-data");
const OUT = path.resolve("docs/results");
fs.mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------- helpers
const inr = (n: number) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const pct = (n: number, d = 1) => `${n.toFixed(d)}%`;
const mdTable = (head: string[], rows: (string | number)[][]) =>
  [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.map((c) => String(c).replace(/\|/g, "\\|").replace(/\n/g, " ")).join(" | ")} |`)].join("\n");
const csv = (rows: object[]) => Papa.unparse(rows) + "\n";
const label = (t: string) => (BREAK_INFO as Record<string, { label: string }>)[t]?.label ?? (t === "NOT_FLAGGED_AUTO_MATCHED" ? "Auto-matched (missed)" : t === "NOT_FLAGGED" ? "Not flagged" : t);
const issues: string[] = [];

/** exactly what the Workbench upload does (src/store/hooks.ts → readUpload) */
function readFile(file: string): ParsedFile {
  const name = path.basename(file);
  if (/\.xlsx?$/i.test(name)) {
    const wb = XLSX.read(fs.readFileSync(file), { type: "buffer", cellDates: false });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { raw: false, defval: "" });
    const headers = rows.length ? Object.keys(rows[0]) : [];
    return { name, headers, rows: rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "")]))) };
  }
  return parseCsvText(name, fs.readFileSync(file, "utf8"));
}

const liveRules: LiveRule[] = seedRules()
  .filter((r) => r.state === "live" && r.liveVersion)
  .map((r) => {
    const v = r.versions.find((x) => x.version === r.liveVersion)!;
    return { id: r.id, name: r.name, process: v.process, conditions: v.conditions, confidence: v.confidence };
  });

// ------------------------------------------------ ground truth helpers (union-find over "same transaction")
interface KeyRow { break_id: string; file: string; source: SourceKind; row: string; reference: string; amount: string; break_type: string }
class UF {
  p = new Map<string, string>();
  find(x: string): string {
    if (!this.p.has(x)) this.p.set(x, x);
    const r = this.p.get(x)!;
    if (r === x) return x;
    const root = this.find(r);
    this.p.set(x, root);
    return root;
  }
  union(a: string, b: string) {
    this.p.set(this.find(a), this.find(b));
  }
}

interface Truth {
  /** record id → break id */
  breakOf: Map<string, string>;
  /** break id → { type, record ids } */
  breaks: Map<string, { type: string; ids: string[] }>;
  sameTxn: (ids: string[]) => boolean | undefined;
}
function buildTruth(key: { break_id: string; source: SourceKind; row: number; break_type: string }[], links?: { source: SourceKind; row: number; txn_key: string }[]): Truth {
  const breakOf = new Map<string, string>();
  const breaks = new Map<string, { type: string; ids: string[] }>();
  const uf = new UF();
  for (const k of key) {
    const id = txnId(k.source, k.row);
    breakOf.set(id, k.break_id);
    const b = breaks.get(k.break_id) ?? { type: k.break_type, ids: [] };
    b.ids.push(id);
    breaks.set(k.break_id, b);
    uf.union(`r:${id}`, `b:${k.break_id}`);
  }
  for (const l of links ?? []) uf.union(`r:${txnId(l.source, l.row)}`, `k:${l.txn_key}`);
  return {
    breakOf,
    breaks,
    sameTxn: links ? (ids) => new Set(ids.map((id) => uf.find(`r:${id}`))).size === 1 : () => undefined,
  };
}

const RECORD_TYPES: BreakType[] = ["REFERENCE_MISMATCH", "ONE_TO_MANY", "REVERSAL", "TIMING", "MISSING_IN_GL", "DUPLICATE", "AMOUNT_DIFF", "UNKNOWN_SUSPENSE"];

interface Flag { kind: "exception" | "suggestion"; type: BreakType; ids: string[]; ref: string }
function flagsOf(matches: Match[], exceptions: ReconException[]): Flag[] {
  return [
    ...exceptions.map((e) => ({ kind: "exception" as const, type: e.rootCause.type, ids: [e.txnId], ref: e.id })),
    ...matches.filter((m) => m.status !== "auto" && m.breakType).map((m) => ({ kind: "suggestion" as const, type: m.breakType!, ids: [...m.aIds, ...m.bIds], ref: m.id })),
  ];
}

/** per planted break: what the app said about it */
function evaluate(truth: Truth, matches: Match[], exceptions: ReconException[]) {
  const flags = flagsOf(matches, exceptions);
  const autoIds = new Set(matches.filter((m) => m.status === "auto").flatMap((m) => [...m.aIds, ...m.bIds]));
  const perBreak = [...truth.breaks.entries()]
    .filter(([, b]) => RECORD_TYPES.includes(b.type as BreakType))
    .map(([id, b]) => {
      const fs_ = flags.filter((f) => f.ids.some((x) => b.ids.includes(x)));
      const types = [...new Set(fs_.map((f) => f.type))];
      const predicted = types.includes(b.type as BreakType) ? b.type : types[0] ?? (b.ids.some((x) => autoIds.has(x)) ? "NOT_FLAGGED_AUTO_MATCHED" : "NOT_FLAGGED");
      return { break_id: id, expected: b.type, predicted, all_predicted: types.join(" "), how: fs_.map((f) => `${f.kind}:${f.ref}`).join(" "), correct: predicted === b.type };
    });
  // precision: flags (exceptions + suggestions) with type T that touch a planted break of type T
  const precision = RECORD_TYPES.map((t) => {
    const fl = flags.filter((f) => f.type === t);
    const ok = fl.filter((f) => f.ids.some((x) => truth.breaks.get(truth.breakOf.get(x) ?? "")?.type === t)).length;
    const planted = perBreak.filter((p) => p.expected === t);
    const found = planted.filter((p) => p.correct).length;
    return { type: t, flagged: fl.length, flaggedCorrect: ok, precision: fl.length ? (ok / fl.length) * 100 : NaN, planted: planted.length, found, recall: planted.length ? (found / planted.length) * 100 : NaN };
  });
  // unplanted flags: exceptions/suggestions on records that are not part of any planted break
  const typeOfRec = (x: string) => truth.breaks.get(truth.breakOf.get(x) ?? "")?.type;
  const unplanted = flags.filter((f) => !f.ids.some((x) => RECORD_TYPES.includes(typeOfRec(x) as BreakType)));
  const outside = (group: (t: string | undefined) => boolean) => unplanted.filter((f) => f.ids.some((x) => group(typeOfRec(x))) || (group(undefined) && f.ids.every((x) => !typeOfRec(x))));
  // false matches: matched records that belong to different underlying transactions
  const falseMatches = matches
    .filter((m) => m.status === "auto" || m.status === "suggested")
    .map((m) => ({ m, same: truth.sameTxn([...m.aIds, ...m.bIds]) }))
    .filter((x) => x.same === false)
    .map((x) => x.m);
  return { perBreak, precision, unplanted, outside, falseMatches, flags };
}

// =============================================================== 1. FIELD MAPPING
const files = fs.readdirSync(DATA).filter((f) => /\.(csv|xlsx?)$/i.test(f) && !/^(answer_key|row_links)\.csv$/i.test(f)).sort();
const parsed: Record<string, ParsedFile> = {};
const mappingRows: (string | number)[][] = [];
const mappingSummaryRows: (string | number)[][] = [];
const mappings: Record<string, ReturnType<typeof mapFile>> = {};
for (const f of files) {
  const p = readFile(path.join(DATA, f));
  parsed[f] = p;
  const m = mapFile(p);
  mappings[f] = m;
  const missing = missingRequired(m.source, m.mappings);
  mappingSummaryRows.push([f, p.rows.length, m.label, `${m.sourceConfidence}%`, m.renamedColumns.length ? m.renamedColumns.join(", ") : "—", missing.length ? `**missing: ${missing.join(", ")}**` : "all required fields mapped"]);
  for (const c of m.mappings) mappingRows.push([f, c.column, c.field === "ignore" ? "(ignored)" : c.field, `${c.confidence}%`, c.reason]);
}
const v2 = Object.keys(mappings).find((f) => /changed_format/i.test(f));
const xl = Object.keys(mappings).find((f) => /\.xlsx?$/i.test(f));
const v2ok = v2 ? mappings[v2].source === "switch" && missingRequired("switch", mappings[v2].mappings).length === 0 : undefined;
const xlMissing = xl ? missingRequired(mappings[xl].source, mappings[xl].mappings) : [];
const xlok = xl ? mappings[xl].source === "bank" && xlMissing.length === 0 : undefined;
if (xl && !xlok)
  issues.push(
    `**XLSX bank export is not read correctly.** \`${xl}\` has a title row and a blank row above the headers. The upload code (\`src/store/hooks.ts\`, \`readUpload\`) takes the first row as the header row, so the columns come through as “${parsed[xl].headers.slice(0, 3).join("”, “")}”… and the mapper detects **${mappings[xl].label}** at ${mappings[xl].sourceConfidence}% with ${xlMissing.length ? `required fields missing (${xlMissing.join(", ")})` : "the wrong layout"}. It also has separate Debit / Credit columns, which the bank schema cannot express (it expects one amount column plus a DR/CR flag). Fix: skip leading title/blank rows before taking headers, and add a Debit/Credit → amount + direction transform.`,
  );

// =============================================================== 2. MATCHING
const MAIN: Record<SourceKind, string> = { bank: "bank_statement.csv", switch: "switch_file.csv", gl: "general_ledger.csv", card: "card_settlement.csv" };
const t0 = performance.now();
const loaded: Record<string, { txns: Txn[]; excluded: number; file: UploadedFile }> = {};
for (const [src, f] of Object.entries(MAIN) as [SourceKind, string][]) {
  if (!parsed[f]) continue;
  const m = mapFile(parsed[f], {}, src);
  const r = recordsFromFile(parsed[f], m);
  loaded[src] = {
    txns: r.txns,
    excluded: Array.isArray(r.excluded) ? r.excluded.length : Number(r.excluded ?? 0),
    file: { name: f, source: src, rows: parsed[f].rows.length, mapping: m.mappings, renamedColumns: m.renamedColumns, reordered: m.reordered, loadedAt: new Date().toISOString() },
  };
}
const tParse = performance.now() - t0;
const txns = Object.values(loaded).flatMap((l) => l.txns);
const txnMap = Object.fromEntries(txns.map((t) => [t.id, t]));
const result = reconcile(txns, liveRules);
const tTotal = performance.now() - t0;
const S = result.summary;
const recordsAuto = result.matches.filter((m) => m.status === "auto").reduce((a, m) => a + m.aIds.length + m.bIds.length, 0);
const suggestions = result.matches.filter((m) => m.status === "suggested");
const autoBelow95 = result.matches.filter((m) => m.status === "auto" && m.confidence < 95).length;
const PASS_LABEL: Record<string, string> = { exact: "Exact (reference + amount)", fuzzy_ref: "Fuzzy reference", amount_date: "Amount + date", custom_rule: "Rules", one_to_many: "One-to-many", reversal: "Reversal" };
const passRows = Object.keys(PASS_LABEL).map((p) => {
  const ms = result.matches.filter((m) => m.pass === p);
  return [PASS_LABEL[p], ms.length, ms.filter((m) => m.status === "auto").length, ms.filter((m) => m.status === "suggested").length];
});
const excByType = RECORD_TYPES.concat(["FILE_NOT_RECEIVED" as BreakType]).map((t) => {
  const es = result.exceptions.filter((e) => e.rootCause.type === t);
  return [label(t), es.length, inr(es.reduce((a, e) => a + e.amount, 0))];
}).filter((r) => r[1] !== 0);
if (autoBelow95) issues.push(`${autoBelow95} matches are marked auto-accepted with confidence under 95%.`);

// =============================================================== 3. THREE-WAY
const tw = threeWay(txns);
const twSum = summarizeThreeWay(tw);

// =============================================================== 4. ACCURACY
const keyFile = path.join(DATA, "answer_key.csv");
const linkFile = path.join(DATA, "row_links.csv");
const keyRows = fs.existsSync(keyFile) ? Papa.parse<KeyRow>(fs.readFileSync(keyFile, "utf8").trim(), { header: true, skipEmptyLines: true }).data : [];
const linkRows = fs.existsSync(linkFile)
  ? Papa.parse<{ source: SourceKind; row: string; txn_key: string }>(fs.readFileSync(linkFile, "utf8").trim(), { header: true, skipEmptyLines: true }).data.map((r) => ({ ...r, row: Number(r.row) }))
  : undefined;
const truth = buildTruth(keyRows.map((k) => ({ ...k, row: Number(k.row) })), linkRows);
const ev = evaluate(truth, result.matches, result.exceptions);
const predCols = [...RECORD_TYPES, "NOT_FLAGGED_AUTO_MATCHED", "NOT_FLAGGED"];
const confusion = RECORD_TYPES.map((t) => [label(t), ...predCols.map((p) => ev.perBreak.filter((b) => b.expected === t && b.predicted === p).length || "·")]);
const OUTSIDE: [string, (t: string | undefined) => boolean][] = [
  ["(three-way break: switch + GL, no bank)", (t) => t === "THREE_WAY_MISSING_IN_BANK"],
  ["(three-way break: bank only)", (t) => t === "THREE_WAY_BANK_ONLY"],
  ["(not in the answer key)", (t) => t === undefined],
];
for (const [name, g] of OUTSIDE) {
  const fl = ev.outside(g);
  if (fl.length || name.startsWith("(not")) confusion.push([name, ...RECORD_TYPES.map((t) => fl.filter((f) => f.type === t).length || "·"), "·", "·"]);
}
const recallAll = ev.perBreak.filter((b) => b.correct).length / Math.max(1, ev.perBreak.length);
const detectedAny = ev.perBreak.filter((b) => !b.predicted.startsWith("NOT_FLAGGED")).length / Math.max(1, ev.perBreak.length);
for (const b of ev.perBreak.filter((x) => !x.correct)) {
  if (b.predicted.startsWith("NOT_FLAGGED")) issues.push(`Planted ${label(b.expected)} break ${b.break_id} was not flagged (${b.predicted === "NOT_FLAGGED_AUTO_MATCHED" ? "its records were auto-matched" : "no exception or suggestion"}).`);
}
const misByPair = new Map<string, number>();
for (const b of ev.perBreak.filter((x) => !x.correct && !x.predicted.startsWith("NOT_FLAGGED"))) misByPair.set(`${b.expected}→${b.predicted}`, (misByPair.get(`${b.expected}→${b.predicted}`) ?? 0) + 1);
for (const [k, n] of misByPair) {
  const [a, b] = k.split("→");
  issues.push(`${n} planted ${label(a)} break${n > 1 ? "s were" : " was"} labelled **${label(b)}** instead.`);
}
if (ev.falseMatches.length)
  issues.push(
    `${ev.falseMatches.length} false match${ev.falseMatches.length > 1 ? "es" : ""} (records from different transactions paired): ${ev.falseMatches
      .slice(0, 6)
      .map((m) => `${m.id} ${m.status} ${m.pass} [${[...m.aIds, ...m.bIds].join(", ")}] ${m.confidence}%`)
      .join("; ")}${ev.falseMatches.length > 6 ? "; …" : ""}.`,
  );
const notInKey = ev.outside((t) => t === undefined);
const twFlags = ev.unplanted.length - notInKey.length;
if (twFlags) issues.push(`The planted three-way breaks are not one of the 8 record-level break types, so the classifier gives them the nearest label: ${[...new Set(ev.unplanted.filter((f) => !notInKey.includes(f)).map((f) => label(f.type)))].join(", ")} (${twFlags} flags). This is why precision for those types is below 100%. Arguably right for "switch + GL, no bank" (the bank credit may still arrive), but the three-way view is the better place to read them.`);
// three-way planted breaks
const twChecks = [...truth.breaks.entries()].filter(([, b]) => b.type.startsWith("THREE_WAY")).map(([id, b]) => {
  const want = b.type === "THREE_WAY_BANK_ONLY" ? "BANK_ONLY" : "SWITCH_GL_NO_BANK";
  const row = tw.find((r) => [r.bank?.id, r.switch?.id, r.gl?.id].some((x) => x && b.ids.includes(x)));
  return { id, want, got: row?.status ?? "—", ok: row?.status === want };
});

fs.writeFileSync(path.join(OUT, "accuracy.csv"), csv(ev.perBreak.map((b) => ({ break_id: b.break_id, expected_type: b.expected, predicted_type: b.predicted, correct: b.correct ? "yes" : "no", all_predicted: b.all_predicted, flagged_by: b.how }))));

// =============================================================== 5. SIMILAR PAST CASES
const PAST = buildIndex(PAST_CASES);
const top10 = [...result.exceptions].filter((e) => e.status !== "resolved" && e.status !== "written_off" && txnMap[e.txnId]).sort((a, b) => b.amount - a.amount).slice(0, 10);
const simRows = top10.map((e) => {
  const t = txnMap[e.txnId];
  const sim = topSimilar({ narration: t.text, breakType: e.rootCause.type, amount: e.amount, process: e.process }, PAST, 3);
  return { e, t, sim, same: sim[0]?.item.breakType === e.rootCause.type };
});
const simSame = simRows.filter((r) => r.same).length;

// =============================================================== 6. ASSISTANT (through the app's store)
const store = useApp.getState();
store.resetDemo();
useApp.getState().setUser("robin");
for (const l of Object.values(loaded)) useApp.getState().ingestFile(l.file, l.txns);
useApp.getState().runReconciliation();
const QUESTIONS: [string, string][] = [
  ["Why is the NEFT suspense account off?", "robin"],
  ["What is breaching SLA?", "robin"],
  ["Who has the most open items?", "keshav"],
  ["What is the match rate for UPI?", "robin"],
  ["What is escalated to me?", "keshav"],
  ["Which files are late today?", "robin"],
];
const qa = QUESTIONS.map(([q, who]) => {
  const s = useApp.getState();
  const input = {
    txns: Object.fromEntries(s.txns.map((t) => [t.id, t])),
    exceptions: s.exceptions,
    matches: s.matches,
    proposals: s.proposals,
    user: USER_MAP[who],
    hasRun: s.hasRun,
    escalation: s.escalation,
    runs: s.runs,
    files: fileChecklist(s.files),
  };
  const a0 = performance.now();
  const answer = answerRuleBased(q, input);
  return { q, who, answer, ms: performance.now() - a0 };
});

// =============================================================== 1b. TEN-DAY PILOT
const DAYS = ["2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"];
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const AUTO_SEC = 30;
const SUGGEST_SEC = 180;
const pilot = DAYS.map((day, i) => {
  const seed = 26121100 + i * 7919;
  const r = rng(seed);
  const volume = 0.85 + r() * 0.3;
  const breakMix = Object.fromEntries(RECORD_TYPES.map((t) => [t, 0.75 + r() * 0.5])) as Partial<Record<BreakType, number>>;
  const g = generateSeed(seed, { volume, breakMix });
  const files: [SourceKind, object[]][] = [["bank", g.bank], ["switch", g.switchRows], ["gl", g.gl], ["card", g.card]];
  const a0 = performance.now();
  const tx = files.flatMap(([src, rows]) => {
    const f = parseCsvText(`${src}.csv`, Papa.unparse(rows));
    return recordsFromFile(f, mapFile(f, {}, src)).txns;
  });
  const res = reconcile(tx, liveRules);
  const ms = performance.now() - a0;
  const tr = buildTruth(
    g.truth.map((t) => ({ break_id: t.group, source: t.source, row: t.row, break_type: t.type })),
    (["bank", "switch", "gl", "card"] as const).flatMap((src) => ({ bank: g.keys.bank, switch: g.keys.switchRows, gl: g.keys.gl, card: g.keys.card })[src].map((k, j) => ({ source: src as SourceKind, row: j + 1, txn_key: k }))),
  );
  const e = evaluate(tr, res.matches, res.exceptions);
  // a suggestion is "accepted" when it pairs records of the same transaction and (if labelled) carries the planted break type;
  // an exception's root-cause label is "accepted" when the record belongs to a planted break of that type
  const sugg = res.matches.filter((m) => m.status === "suggested");
  const okSugg = sugg.filter((m) => {
    const ids = [...m.aIds, ...m.bIds];
    if (tr.sameTxn(ids) === false) return false;
    if (!m.breakType) return true;
    return ids.some((x) => tr.breaks.get(tr.breakOf.get(x) ?? "")?.type === m.breakType);
  }).length;
  const okExc = res.exceptions.filter((x) => tr.breaks.get(tr.breakOf.get(x.txnId) ?? "")?.type === x.rootCause.type).length;
  const items = sugg.length + res.exceptions.length;
  // unique rows: a bank row matched in both bank↔GL and switch↔bank counts once
  const autoRows = new Set(res.matches.filter((m) => m.status === "auto").flatMap((m) => [...m.aIds, ...m.bIds])).size;
  const hrs = (autoRows * AUTO_SEC + (okSugg + okExc) * SUGGEST_SEC) / 3600;
  const notes: string[] = [];
  const missed = e.perBreak.filter((b) => b.predicted.startsWith("NOT_FLAGGED"));
  const wrong = e.perBreak.filter((b) => !b.correct && !b.predicted.startsWith("NOT_FLAGGED"));
  if (missed.length) notes.push(`${missed.length} planted break${missed.length > 1 ? "s" : ""} not flagged (${[...new Set(missed.map((b) => label(b.expected)))].join(", ")})`);
  if (wrong.length) notes.push(`${wrong.length} mis-classified (${[...new Set(wrong.map((b) => `${label(b.expected)} → ${label(b.predicted)}`))].join("; ")})`);
  if (e.falseMatches.length) notes.push(`${e.falseMatches.length} false match${e.falseMatches.length > 1 ? "es" : ""}`);
  if (ms > 1500) notes.push(`slow run (${Math.round(ms)} ms)`);
  const heavy = RECORD_TYPES.filter((t) => (breakMix[t] ?? 1) >= 1.15).map(label);
  if (heavy.length) notes.push(`more ${heavy.join(", ").toLowerCase()} than usual`);
  return {
    day,
    seed,
    volume,
    rows: g.bank.length,
    records: tx.length,
    matchRate: res.summary.matchRate,
    suggestionsAccepted: items ? ((okSugg + okExc) / items) * 100 : 0,
    autoRows,
    correctItems: okSugg + okExc,
    items,
    hrs,
    ms,
    planted: e.perBreak.length,
    recall: (e.perBreak.filter((b) => b.correct).length / e.perBreak.length) * 100,
    falseMatches: e.falseMatches.length,
    notes: notes.join("; ") || "all planted breaks found, no false matches",
  };
});
fs.writeFileSync(
  path.join(OUT, "pilot-10-days.csv"),
  csv(pilot.map((p) => ({ day: p.day, rows: p.rows, match_rate_pct: p.matchRate.toFixed(1), suggestions_accepted_pct: p.suggestionsAccepted.toFixed(1), analyst_hrs_saved: p.hrs.toFixed(2), notes: p.notes, seed: p.seed, total_records: p.records, auto_matched_records: p.autoRows, correct_suggestions: p.correctItems, suggestions_total: p.items, break_recall_pct: p.recall.toFixed(1), false_matches: p.falseMatches, runtime_ms: Math.round(p.ms) }))),
);
const avg = (f: (p: (typeof pilot)[number]) => number) => pilot.reduce((a, p) => a + f(p), 0) / pilot.length;

// =============================================================== WRITE THE LOG
const fmtDay = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).replace(/ /g, "-");
const generated = fs.existsSync(path.join(DATA, "README.md")) && /Generated by/.test(fs.readFileSync(path.join(DATA, "README.md"), "utf8"));
const md: string[] = [];
md.push(`*These results come from running ReconAI on synthetic test data with a known answer key. "Suggestions accepted" and "Analyst hours saved" are simulated estimates, not measurements from a real client pilot.*`);
md.push(`# ReconAI — results log`);
md.push(
  `Produced by \`npx tsx scripts/run-results.ts\` on ${new Date().toISOString().slice(0, 10)}, which calls the engine in \`src/lib/\` directly (no UI). Test folder: \`${path.relative(process.cwd(), DATA)}/\` (${files.length} data files, ${keyRows.length} answer-key rows).${generated ? ` **The test files were generated** by \`scripts/make-test-data.ts\` from the app's seed generator with a non-demo seed, because \`recon_test_files.zip\` was not available when this log was produced; the answer key comes from the generator's own record of every break it planted. Rerun the script on the real files to replace these numbers.` : ""} All data is fictional (Northwind Bank).`,
);
md.push(`## Summary`);
md.push(
  [
    `- **Match rate ${pct(S.matchRate)}** across the three reconciliations (bank↔GL, switch↔bank, card↔bank: ${S.totalRecords.toLocaleString("en-IN")} record-sides, since a bank row takes part in more than one) built from ${txns.length.toLocaleString("en-IN")} usable file rows (bank ${loaded.bank?.txns.length ?? 0}, switch ${loaded.switch?.txns.length ?? 0}, GL ${loaded.gl?.txns.length ?? 0}, card ${loaded.card?.txns.length ?? 0}); ${S.autoMatched} auto-accepted matches, ${S.suggested} suggestions for review, ${S.exceptions} exceptions.`,
    `- **Break detection: ${pct(recallAll * 100)} recall with the right root cause** (${ev.perBreak.filter((b) => b.correct).length} of ${ev.perBreak.length} planted breaks); ${pct(detectedAny * 100)} were flagged in some way.${generated ? " The engine was tuned on data from the same generator, so treat this as a regression check, not an independent accuracy figure (section 4)." : ""}`,
    `- **${ev.falseMatches.length} false matches** (${ev.falseMatches.filter((m) => m.status === "auto").length} auto-accepted, ${ev.falseMatches.filter((m) => m.status === "suggested").length} suggested) out of ${result.matches.length} matches.`,
    `- **Runtime ${S.durationMs} ms** for matching + classification (${Math.round(tTotal)} ms including parsing and mapping).`,
    `- **10-day simulated pilot:** average match rate ${pct(avg((p) => p.matchRate))}, ${pct(avg((p) => p.suggestionsAccepted))} of suggestions agree with ground truth, an estimated **${avg((p) => p.hrs).toFixed(1)} analyst hours saved per day** at this sample's volume (simulated, see formula).`,
  ].join("\n"),
);
md.push(`## 1. Field mapping`);
md.push(
  `The AI field mapper was run on every file with no saved templates. ${v2 ? `\`${v2}\` ${v2ok ? `**was recognised** as the switch file (${mappings[v2].sourceConfidence}% confidence) with ${mappings[v2].renamedColumns.length} renamed columns auto-mapped.` : "**was not recognised correctly.**"}` : ""} ${xl ? `\`${xl}\` ${xlok ? "**was recognised** as a bank statement." : `**was not recognised correctly** (see Known issues).`}` : ""}`,
);
md.push(mdTable(["File", "Rows read", "Detected as", "Confidence", "Renamed columns", "Required fields"], mappingSummaryRows));
md.push(`<details><summary>Every column mapping</summary>\n\n${mdTable(["File", "Column", "Mapped to", "Confidence", "Why"], mappingRows)}\n\n</details>`);
md.push(`## 2. Matching`);
md.push(mdTable(["Source", "Rows in file", "Records used", "Excluded"], (Object.entries(loaded) as [string, (typeof loaded)[string]][]).map(([s, l]) => [s, l.file.rows, l.txns.length, l.excluded])));
md.push(mdTable(["Pass", "Matches", "Auto-accepted (≥ 95%)", "Suggested (< 95%)"], passRows));
md.push(
  mdTable(
    ["Measure", "Value"],
    [
      ["Overall match rate", pct(S.matchRate)],
      ["Auto-match rate (records)", pct(S.autoRate)],
      ["Auto-accepted matches", `${S.autoMatched} (${recordsAuto} record-sides; ${new Set(result.matches.filter((m) => m.status === "auto").flatMap((m) => [...m.aIds, ...m.bIds])).size} unique rows)`],
      ["Suggested matches (< 95%)", suggestions.length],
      ["Exceptions", S.exceptions],
      ["Runtime: matching + classification", `${S.durationMs} ms`],
      ["Runtime: parse + map + match", `${Math.round(tTotal)} ms (parse/map ${Math.round(tParse)} ms)`],
    ],
  ),
);
md.push(`Match rate by reconciliation: ${Object.entries(S.byRecon).map(([k, v]) => `${k} ${v.matched}/${v.total} (${pct((v.matched / Math.max(1, v.total)) * 100)})`).join(" · ")}.`);
md.push(`**Exceptions by root cause**`);
md.push(mdTable(["Root cause", "Exceptions", "Value"], excByType));
md.push(`## 3. Three-way reconciliation (bank ↔ switch ↔ GL)`);
md.push(mdTable(["Status", "Count", "Value"], twSum.filter((x) => x.count).map((x) => [THREE_WAY_INFO[x.status].label, x.count, inr(x.value)])));
if (twChecks.length) md.push(`Planted three-way breaks: ${twChecks.filter((c) => c.ok).length} of ${twChecks.length} landed in the expected status (${twChecks.map((c) => `${c.id} → ${c.got}${c.ok ? " ✓" : ` ✗ expected ${c.want}`}`).join(", ")}).`);
md.push(`## 4. Accuracy against the answer key`);
md.push(
  `Each planted break (one \`break_id\` in the answer key, which can span several records) counts as **found** when any of its records gets an exception or a suggestion with the planted break type. Precision counts every exception and labelled suggestion the app raised with a given type and checks whether it touches a planted break of that type. A **false match** is a match whose records belong to different underlying transactions according to \`row_links.csv\`. Per-break detail: \`accuracy.csv\`.`,
);
md.push(`**Confusion table** (rows = planted type, columns = what the app predicted)`);
md.push(mdTable(["Planted ↓ / Predicted →", ...RECORD_TYPES.map(label), "Auto-matched (missed)", "Not flagged"], confusion));
md.push(
  mdTable(
    ["Break type", "Planted", "Found", "Recall", "Flagged by app", "Correct flags", "Precision"],
    ev.precision.map((p) => [label(p.type), p.planted, p.found, Number.isNaN(p.recall) ? "—" : pct(p.recall), p.flagged, p.flaggedCorrect, Number.isNaN(p.precision) ? "—" : pct(p.precision)]),
  ),
);
md.push(
  `Overall: ${ev.perBreak.filter((b) => b.correct).length}/${ev.perBreak.length} planted breaks found with the right type (**${pct(recallAll * 100)} recall**). ${notInKey.length} exceptions or suggestions were raised on records that are not in the answer key at all; ${twFlags} were raised on the planted three-way breaks (rows above). **False matches: ${ev.falseMatches.length}.**`,
  `**Read this with care.** The engine was built and tuned against data from this same generator, and the answer key is the generator's own list of what it planted. A perfect score here shows the engine does what it was designed to do on these eight break patterns; it is not evidence of accuracy on real bank files, whose breaks will not follow the generator's patterns. The real \`recon_test_files.zip\` (or any independently made file set) is the better test.`,
);
md.push(`## 5. Similar past cases`);
md.push(`For the 10 highest-value open exceptions, the three most similar of the ${PAST_CASES.length} resolved historical cases (TF-IDF cosine over narration + break type + amount band). The top case has the same break type in **${simSame} of ${simRows.length}**.`);
md.push(
  mdTable(
    ["Exception", "Amount", "Root cause", "Narration", "#1 (similarity)", "#2", "#3", "Top case same type?"],
    simRows.map((r) => [r.e.id, inr(r.e.amount), label(r.e.rootCause.type), r.t.text, ...[0, 1, 2].map((i) => (r.sim[i] ? `${r.sim[i].item.id} ${label(r.sim[i].item.breakType)} (${Math.round(r.sim[i].score * 100)}%)` : "—")), r.same ? "yes" : "**no**"]),
  ),
);
md.push(`## 6. Assistant (rule-based mode)`);
md.push(`Asked through the app's own state after loading the test files and running reconciliation (the demo layer adds the seeded assignments and pending approvals). Response time is the time to compute the answer in Node; no API key, so no network call.`);
const plain = (a: string) => a.replace(/\{\{page:[^|}]*\|([^}]*)\}\}/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
for (const x of qa) md.push(`**Q (${USER_MAP[x.who].name}): ${x.q}** — ${x.ms.toFixed(1)} ms\n\n> ${plain(x.answer).replace(/\n/g, "\n> ")}`);
if (qa.some((x) => /₹[\d.]+ l\b/.test(x.answer))) issues.push("Display bug in the escalation reason text: lakh amounts are printed lower-case (e.g. “amount ₹5.7 l ≥ ₹1 l” instead of “₹5.7 L ≥ ₹1 L”) in the assistant's “What is escalated to me?” answer, because \`src/lib/assistant.ts\` lower-cases the whole escalation reason. The Exceptions page shows the reason correctly.");
md.push(`## 7. Ten-day simulated pilot`);
md.push(
  `Ten business days, ${fmtDay(DAYS[0])} to ${fmtDay(DAYS[DAYS.length - 1])} (weekdays only). Each day is a fresh run of the seed generator with its own seed, volume varied by up to ±15% and each break type's frequency varied by ±25%. The engine's dates stay on the demo business date (10-Dec-2026) because the classifier's ageing is anchored to it; the day label only identifies the run.`,
);
md.push(
  `- **Suggestions accepted** = share of the day's suggested matches and exception root-cause labels that agree with that day's ground truth (a stand-in for "an analyst would have accepted it").\n- **Analyst hrs saved** = \`(auto-matched rows × 30 s + correctly suggested items × 3 min) ÷ 3600\`, counting each auto-matched file row once. Baseline assumptions from the interviews: ~40,000 transactions a day and ~60% of an analyst's day spent investigating. These sample days carry ~${Math.round(avg((p) => p.records)).toLocaleString("en-IN")} records, so at 40,000 a day the same rates would scale by roughly ×${(40000 / avg((p) => p.records)).toFixed(0)}; that scaling is not applied in the table.`,
);
md.push(mdTable(["Day", "Rows", "Match rate", "Suggestions accepted", "Analyst hrs saved", "Notes"], pilot.map((p) => [fmtDay(p.day), p.rows, pct(p.matchRate), pct(p.suggestionsAccepted), p.hrs.toFixed(1), p.notes])));
md.push(`Averages: ${pct(avg((p) => p.matchRate))} match rate, ${pct(avg((p) => p.suggestionsAccepted))} suggestions accepted, ${avg((p) => p.hrs).toFixed(1)} h saved per day, ${pct(avg((p) => p.recall))} break recall, ${avg((p) => p.falseMatches).toFixed(1)} false matches and ${Math.round(avg((p) => p.ms))} ms runtime per day.`);
md.push(`## Known issues`);
md.push(issues.length ? issues.map((x) => `- ${x}`).join("\n") : "- None found.");
fs.writeFileSync(path.join(OUT, "results-log.md"), md.join("\n\n") + "\n");

console.log(`match rate ${pct(S.matchRate)} · recall ${pct(recallAll * 100)} · false matches ${ev.falseMatches.length} · runtime ${S.durationMs} ms · pilot avg ${avg((p) => p.hrs).toFixed(1)} h/day`);
console.log(`issues: ${issues.length}`);
issues.forEach((i) => console.log(" -", i.slice(0, 200)));

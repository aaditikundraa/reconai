/** Orchestration: CSV text → mapped rows → records → matching → exceptions → summary. */
import Papa from "papaparse";
import type { Match, MappingResult, ReconException, ReconId, RunSummary, SourceKind, Txn } from "./types";
import { applyMapping, detectAndMap, type MappingTemplate } from "./fieldMapper";
import { toTxns } from "./normalize";
import { runMatching, buildScopes, type LiveRule } from "./matching/engine";
import { buildContext, buildExceptions } from "./classifier";

export interface ParsedFile {
  name: string;
  headers: string[];
  rows: Record<string, string>[];
}

export function parseCsvText(name: string, text: string): ParsedFile {
  const res = Papa.parse<Record<string, string>>(text.trim(), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim() });
  return { name, headers: res.meta.fields ?? [], rows: res.data };
}

export function mapFile(file: ParsedFile, templates: Partial<Record<SourceKind, MappingTemplate>> = {}, force?: SourceKind): MappingResult {
  return detectAndMap(file.headers, file.rows, templates, force);
}

export function recordsFromFile(file: ParsedFile, mapping: MappingResult) {
  return toTxns(mapping.source, applyMapping(file.rows, mapping.mappings));
}

export interface ReconOutput {
  matches: Match[];
  exceptions: ReconException[];
  summary: RunSummary;
}

export function reconcile(txns: Txn[], rules: LiveRule[] = []): ReconOutput {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const res = runMatching(txns, rules);
  const ctx = buildContext(txns, res.matches);
  const exceptions = buildExceptions(res.unmatched, ctx);
  const summary = summarize(txns, res.matches, exceptions);
  summary.durationMs = Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0);
  summary.byPass = { ...res.stats.pass };
  return { matches: res.matches, exceptions, summary };
}

export function summarize(txns: Txn[], matches: Match[], exceptions: ReconException[]): RunSummary {
  const scopes = buildScopes(txns);
  const byRecon = {} as RunSummary["byRecon"];
  let total = 0;
  let matched = 0;
  let auto = 0;
  for (const s of scopes) {
    const n = s.a.length + s.b.length;
    const ms = matches.filter((m) => m.reconId === s.id);
    const done = new Set<string>();
    for (const m of ms) if (m.status === "auto" || m.status === "accepted") for (const id of [...m.aIds, ...m.bIds]) done.add(id);
    for (const e of exceptions) if (e.reconId === s.id && (e.status === "resolved" || e.status === "written_off")) done.add(e.txnId);
    byRecon[s.id as ReconId] = { matched: done.size, total: n };
    total += n;
    matched += done.size;
    auto += ms.filter((m) => m.status === "auto").reduce((acc, m) => acc + m.aIds.length + m.bIds.length, 0);
  }
  return {
    ranAt: new Date().toISOString(),
    durationMs: 0,
    totalRecords: total,
    autoMatched: matches.filter((m) => m.status === "auto").length,
    suggested: matches.filter((m) => m.status === "suggested").length,
    exceptions: exceptions.length,
    matchRate: total ? (matched / total) * 100 : 0,
    autoRate: total ? (auto / total) * 100 : 0,
    byPass: {},
    byRecon,
  };
}

import { FILE_TXNS } from "@/lib/expectedFiles";
import { useMemo } from "react";
import { useApp } from "./useApp";
import { USER_MAP } from "@/lib/constants";
import type { MappingResult, SourceKind, Txn, UploadedFile } from "@/lib/types";
import { kpis } from "@/lib/metrics";
import { mapFile, parseCsvText, recordsFromFile, type ParsedFile } from "@/lib/recon";
import { SAMPLE_FILES } from "@/lib/seed/generator";
import { threeWay } from "@/lib/threeWay";

export const useMe = () => {
  const id = useApp((s) => s.currentUser);
  return id ? USER_MAP[id] : undefined;
};

export const useTxnMap = () => {
  const txns = useApp((s) => s.txns);
  return useMemo(() => ({ ...FILE_TXNS, ...Object.fromEntries(txns.map((t) => [t.id, t])) }) as Record<string, Txn>, [txns]);
};

export const useThreeWay = () => {
  const txns = useApp((s) => s.txns);
  return useMemo(() => threeWay(txns), [txns]);
};

export const useKpis = () => {
  const { txns, matches, exceptions, proposals, summary } = useApp();
  return useMemo(() => kpis(txns, matches, exceptions, proposals, summary?.matchRate ?? 0, summary?.autoRate ?? 0), [txns, matches, exceptions, proposals, summary]);
};

export async function readUpload(file: File): Promise<ParsedFile> {
  if (/\.xlsx?$/i.test(file.name)) {
    const XLSX = await import("xlsx");
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { raw: false, defval: "" });
    const headers = rows.length ? Object.keys(rows[0]) : [];
    return { name: file.name, headers, rows: rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "")]))) };
  }
  return parseCsvText(file.name, await file.text());
}

export async function fetchSample(name: string): Promise<ParsedFile> {
  const res = await fetch(`/sample-data/${name}`);
  if (!res.ok) throw new Error(`Could not load ${name} (${res.status})`);
  return parseCsvText(name, await res.text());
}

export function commitFile(parsed: ParsedFile, mapping: MappingResult) {
  const { txns, excluded } = recordsFromFile(parsed, mapping);
  const uploaded: UploadedFile = {
    name: parsed.name,
    source: mapping.source,
    rows: parsed.rows.length,
    mapping: mapping.mappings,
    renamedColumns: mapping.renamedColumns,
    reordered: mapping.reordered,
    loadedAt: new Date().toISOString(),
  };
  useApp.getState().ingestFile(uploaded, txns);
  return { records: txns.length, excluded };
}

/** Fetch the four bundled sample files, auto-map and ingest them. */
export async function loadSampleFiles(): Promise<{ name: string; mapping: MappingResult; records: number; excluded: number }[]> {
  const templates = useApp.getState().templates;
  const out = [];
  for (const f of SAMPLE_FILES) {
    const parsed = await fetchSample(f.file);
    const mapping = mapFile(parsed, templates);
    const r = commitFile(parsed, mapping);
    out.push({ name: f.file, mapping, ...r });
  }
  return out;
}

/** One click: load samples (if needed) and run reconciliation. Used by empty dashboards. */
export async function quickStart() {
  const s = useApp.getState();
  const have = (["bank", "switch", "gl", "card"] as SourceKind[]).every((k) => s.files[k]);
  if (!have) await loadSampleFiles();
  return useApp.getState().runReconciliation();
}

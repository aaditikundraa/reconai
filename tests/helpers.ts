import Papa from "papaparse";
import { generateSeed } from "../src/lib/seed/generator";
import { mapFile, parseCsvText, reconcile, recordsFromFile } from "../src/lib/recon";
import { txnId } from "../src/lib/normalize";
import type { BreakType, Txn } from "../src/lib/types";

export const seed = generateSeed();

export function loadAll(): Txn[] {
  const files: [string, object[]][] = [
    ["bank_statement.csv", seed.bank],
    ["switch_file.csv", seed.switchRows],
    ["general_ledger.csv", seed.gl],
    ["card_settlement.csv", seed.card],
  ];
  return files.flatMap(([name, rows]) => {
    const f = parseCsvText(name, Papa.unparse(rows));
    return recordsFromFile(f, mapFile(f)).txns;
  });
}

export const txns = loadAll();
export const result = reconcile(txns);

export function plantedGroups(type: BreakType) {
  const groups = new Map<string, string[]>();
  for (const t of seed.truth.filter((x) => x.type === type)) {
    const l = groups.get(t.group) ?? [];
    l.push(txnId(t.source, t.row));
    groups.set(t.group, l);
  }
  return [...groups.values()];
}

/** true when any record of the group is flagged with `type`, as a suggestion or as an exception root cause */
export function detected(ids: string[], type: BreakType) {
  return ids.some(
    (id) =>
      result.matches.some((m) => m.status !== "auto" && m.breakType === type && [...m.aIds, ...m.bIds].includes(id)) ||
      result.exceptions.some((e) => e.txnId === id && e.rootCause.type === type),
  );
}

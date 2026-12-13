// Writes the deterministic Northwind Bank sample files into public/sample-data/.
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import { generateSeed } from "../src/lib/seed/generator";

const out = path.resolve(__dirname, "../public/sample-data");
mkdirSync(out, { recursive: true });
const s = generateSeed();
const write = (name: string, rows: object[]) => {
  writeFileSync(path.join(out, name), Papa.unparse(rows) + "\n");
  console.log(`${name.padEnd(24)} ${rows.length} rows`);
};
write("bank_statement.csv", s.bank);
write("switch_file.csv", s.switchRows);
write("general_ledger.csv", s.gl);
write("card_settlement.csv", s.card);
write("switch_file_v2_changed_format.csv", s.switchV2);
const byType: Record<string, number> = {};
s.truth.forEach((t) => (byType[t.type] = (byType[t.type] ?? 0) + 1));
console.log("planted break rows:", byType);

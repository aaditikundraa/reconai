import { describe, expect, it } from "vitest";
import Papa from "papaparse";
import { seed } from "./helpers";
import { detectAndMap, headerSimilarity, levenshtein, mappingSummary, SCHEMAS } from "../src/lib/fieldMapper";
import { parseCsvText, recordsFromFile, mapFile } from "../src/lib/recon";

const parsed = (rows: object[]) => parseCsvText("f.csv", Papa.unparse(rows));

describe("AI field mapper", () => {
  it.each([
    ["bank", seed.bank],
    ["switch", seed.switchRows],
    ["gl", seed.gl],
    ["card", seed.card],
  ] as const)("recognises the %s file and maps every column with high confidence", (source, rows) => {
    const f = parsed(rows);
    const r = mapFile(f);
    expect(r.source).toBe(source);
    expect(r.renamedColumns).toEqual([]);
    for (const m of r.mappings) {
      expect(m.field).toBe(m.column);
      expect(m.confidence).toBeGreaterThanOrEqual(90);
    }
  });

  it("remaps the changed-format switch file (3 renamed, reordered, DD/MM dates)", () => {
    const f = parsed(seed.switchV2);
    const r = mapFile(f);
    expect(r.source).toBe("switch");
    expect(r.reordered).toBe(true);
    expect(r.renamedColumns.sort()).toEqual(["Retrieval Ref No", "Transaction Timestamp", "Txn Amount (INR)"]);
    const by = Object.fromEntries(r.mappings.map((m) => [m.column, m.field]));
    expect(by).toMatchObject({ "Retrieval Ref No": "rrn", "Txn Amount (INR)": "amount", "Transaction Timestamp": "txn_datetime", utr: "utr" });
    expect(mappingSummary(r)).toBe("Recognised as Switch File (format changed: 3 columns renamed)");
  });

  it("produces identical records from v1 and v2 switch files", () => {
    const v1 = parsed(seed.switchRows);
    const v2 = parsed(seed.switchV2);
    const a = recordsFromFile(v1, mapFile(v1)).txns;
    const b = recordsFromFile(v2, mapFile(v2)).txns;
    expect(b.map((t) => [t.date, t.amount, t.ref])).toEqual(a.map((t) => [t.date, t.amount, t.ref]));
  });

  it("uses value patterns when headers are meaningless", () => {
    const rows = seed.gl.slice(0, 40).map((r) => ({ c1: r.posting_date, c2: r.gl_account, c3: r.amount, c4: r.dr_cr, c5: r.voucher_no, c6: r.description }));
    const r = detectAndMap(Object.keys(rows[0]), rows);
    expect(r.source).toBe("gl");
    const by = Object.fromEntries(r.mappings.map((m) => [m.column, m.field]));
    expect(by).toMatchObject({ c2: "gl_account", c3: "amount", c4: "dr_cr", c5: "voucher_no", c6: "description" });
  });

  it("applies a saved template at 100% confidence", () => {
    const f = parsed(seed.switchV2);
    const r = detectAndMap(f.headers, f.rows, { switch: { "Retrieval Ref No": "rrn" } });
    expect(r.mappings.find((m) => m.column === "Retrieval Ref No")).toMatchObject({ confidence: 100, reason: "Saved mapping template" });
    expect(r.usedTemplate).toBe(true);
  });

  it("scores header similarity with abbreviations and typos", () => {
    const rrn = SCHEMAS.switch.find((f) => f.key === "rrn")!;
    expect(headerSimilarity("Retrieval Ref No", rrn)).toBeGreaterThan(0.8);
    expect(headerSimilarity("merchant_id", rrn)).toBeLessThan(0.4);
    expect(levenshtein("narration", "narraton")).toBe(1);
  });
});

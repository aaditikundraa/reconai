import { describe, expect, it } from "vitest";
import { detected, plantedGroups, result, seed, txns } from "./helpers";
import { RECORD_BREAK_TYPES as BREAK_TYPES, AUTO_MATCH_THRESHOLD } from "../src/lib/constants";
import { explainMatch, ruleMatches, scorePair, subsetSum, runMatching } from "../src/lib/matching/engine";
import { extractRefTokens, txnId } from "../src/lib/normalize";
import type { Txn } from "../src/lib/types";

const byId = Object.fromEntries(txns.map((t) => [t.id, t]));
const mk = (o: Partial<Txn>): Txn => ({ id: "X", source: "bank", row: 1, date: "2026-12-10", amount: 100, ref: "", text: "", process: "UPI_IN", drCr: "CR", ...o });

describe("matching engine on the Northwind sample data", () => {
  it("lands near the 82% clean / 18% break mix", () => {
    expect(result.summary.matchRate).toBeGreaterThan(78);
    expect(result.summary.matchRate).toBeLessThan(90);
    expect(result.summary.suggested + result.summary.exceptions).toBeGreaterThan(100);
  });

  it("runs well under the 3-second budget", () => {
    expect(result.summary.durationMs).toBeLessThan(1500);
  });

  it("never auto-accepts a match below the threshold", () => {
    for (const m of result.matches) {
      if (m.confidence < AUTO_MATCH_THRESHOLD) expect(m.status).not.toBe("auto");
      if (m.status === "auto") expect(m.confidence).toBeGreaterThanOrEqual(AUTO_MATCH_THRESHOLD);
    }
  });

  it("does not raise suggestions on clean transactions", () => {
    const planted = new Set(seed.truth.map((t) => txnId(t.source, t.row)));
    const stray = result.matches.filter((m) => m.status === "suggested" && ![...m.aIds, ...m.bIds].some((id) => planted.has(id)));
    expect(stray).toEqual([]);
  });

  it("uses each record at most once per reconciliation", () => {
    const seen = new Set<string>();
    for (const m of result.matches) for (const id of [...m.aIds, ...m.bIds]) {
      const k = `${m.reconId}:${id}`;
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
  });

  it("stores a 0–100 confidence and a 5-field breakdown for every match", () => {
    for (const m of result.matches.slice(0, 200)) {
      const { score, explanation } = explainMatch(m, byId);
      expect(m.confidence).toBeGreaterThanOrEqual(0);
      expect(m.confidence).toBeLessThanOrEqual(100);
      expect(score.breakdown.map((f) => f.field)).toEqual(["Amount", "Reference", "Date", "Direction", "Process"]);
      expect(explanation).toMatch(/confidence|score/);
    }
  });

  describe.each(BREAK_TYPES)("planted break type %s", (type) => {
    const groups = plantedGroups(type);
    it("is planted in the sample data", () => expect(groups.length).toBeGreaterThan(0));
    it("is detected and classified for every planted occurrence", () => {
      const missed = groups.filter((g) => !detected(g, type));
      expect(missed).toEqual([]);
    });
  });
});

describe("individual break types (unit level)", () => {
  it("1 · reference mismatch: finds the RRN inside the bank narration", () => {
    const bank = mk({ id: "B", ref: "S81234567", text: "UPI/412345678901/PAYTM/SWIGGY", amount: 25400 });
    const gl = mk({ id: "G", source: "gl", ref: "412345678901", text: "UPI CR SETTL RRN 412345678901 SWIGGY", amount: 25400 });
    const s = scorePair(bank, gl);
    expect(s.breakdown[1].result).toBe("partial");
    expect(s.breakdown[1].note).toContain("412345678901");
    expect(s.confidence).toBeLessThan(AUTO_MATCH_THRESHOLD);
    const r = runMatching([bank, gl]);
    expect(r.matches[0]).toMatchObject({ pass: "fuzzy_ref", status: "suggested", breakType: "REFERENCE_MISMATCH" });
  });

  it("1b · truncated RRN (last 10 digits) still matches", () => {
    const bank = mk({ id: "B", ref: "S81234567", text: "UPI/2345678901/GPAY/DMART", amount: 999 });
    const gl = mk({ id: "G", source: "gl", ref: "412345678901", text: "UPI CR SETTL RRN 412345678901", amount: 999 });
    expect(runMatching([bank, gl]).matches[0]?.breakType).toBe("REFERENCE_MISMATCH");
  });

  it("2 · one-to-many: subset-sum finds the settlements that make up a credit", () => {
    const values = [5000_00, 4200_50, 3100_25, 2999_99, 1500_00, 800_10];
    const res = subsetSum(values, 4200_50 + 2999_99 + 800_10, 6, 10000);
    expect(res.indices?.map((i) => values[i]).sort()).toEqual([4200_50, 2999_99, 800_10].sort());
  });

  it("3 · reversal: pairs a return with the original debit 2 days earlier", () => {
    const orig = mk({ id: "B1", ref: "NWBKN26342123456", text: "NEFT/NWBKN26342123456/ACME", drCr: "DR", process: "NEFT_OUT", date: "2026-12-08", amount: 50000 });
    const rev = mk({ id: "B2", row: 2, ref: "RTN42123456", text: "NEFT RTN/NWBKN26342123456/A/C CLOSED", drCr: "CR", process: "NEFT_IN", amount: 50000 });
    const r = runMatching([orig, rev]);
    expect(r.matches[0]).toMatchObject({ pass: "reversal", breakType: "REVERSAL", aIds: ["B1"], bIds: ["B2"] });
  });

  it("4 · timing difference: value date T+1 vs posting T is suggested, not auto-matched", () => {
    const bank = mk({ id: "B", ref: "NWBKN26344000001", date: "2026-12-11", process: "NEFT_IN", amount: 120000 });
    const gl = mk({ id: "G", source: "gl", ref: "NWBKN26344000001", process: "NEFT_IN", amount: 120000 });
    const m = runMatching([bank, gl]).matches[0];
    expect(m).toMatchObject({ status: "suggested", breakType: "TIMING" });
    expect(m.confidence).toBe(93);
  });

  it("5 · missing in GL: bank + switch present, no GL → exception", () => {
    const g = plantedGroups("MISSING_IN_GL")[0];
    const e = result.exceptions.find((x) => g.includes(x.txnId));
    expect(e?.rootCause.type).toBe("MISSING_IN_GL");
    expect(e?.rootCause.confidence).toBeGreaterThanOrEqual(78);
  });

  it("6 · duplicate: second GL posting is flagged with the twin's voucher", () => {
    const e = result.exceptions.find((x) => x.rootCause.type === "DUPLICATE");
    expect(e?.rootCause.reason).toMatch(/voucher JV/);
  });

  it("7 · amount difference: ₹10,000 vs ₹9,982.30 is read as MDR + GST", () => {
    const bank = mk({ id: "B", ref: "412345678902", amount: 9982.3 });
    const gl = mk({ id: "G", source: "gl", ref: "412345678902", amount: 10000 });
    const s = scorePair(bank, gl);
    expect(s.breakdown[0].result).toBe("partial");
    expect(s.breakdown[0].note).toMatch(/₹17\.70.*GST/);
    expect(runMatching([bank, gl]).matches[0].breakType).toBe("AMOUNT_DIFF");
  });

  it("8 · unknown / suspense: NEFT suspense holds ₹4.2 L of unidentified credits", () => {
    const sus = result.exceptions.filter((e) => e.glAccount === "2190");
    expect(sus.every((e) => e.rootCause.type === "UNKNOWN_SUSPENSE")).toBe(true);
    expect(sus.reduce((s, e) => s + e.amount, 0)).toBe(420000);
  });

  it("extracts RRN, UTR and batch references from free text", () => {
    expect(extractRefTokens("UPI/412345678901/PAYTM")).toContain("412345678901");
    expect(extractRefTokens("NEFT CR UTR NWBKN26344123456 ACME")).toEqual(["NWBKN26344123456"]);
    expect(extractRefTokens("RUPAY SETTL CR BATCH RP1210-07")).toContain("RP1210-07");
  });

  it("custom rules respect tolerances", () => {
    const a = mk({ amount: 1000, date: "2026-12-10" });
    const b = mk({ id: "Y", amount: 1004, date: "2026-12-12" });
    expect(ruleMatches([{ field: "amount", operator: "within", tolerance: 5 }, { field: "date", operator: "within", tolerance: 2 }], a, b)).toBe(true);
    expect(ruleMatches([{ field: "amount", operator: "within", tolerance: 2 }], a, b)).toBe(false);
  });
});

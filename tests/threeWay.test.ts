import { describe, expect, it } from "vitest";
import type { Txn } from "../src/lib/types";
import { statusOf, summarizeThreeWay, threeWay } from "../src/lib/threeWay";
import { txns } from "./helpers";

const t = (p: Partial<Txn> & Pick<Txn, "id" | "source">): Txn => ({ row: 1, date: "2026-12-10", amount: 1000, drCr: "CR", ref: "", text: "", process: "UPI_IN", ...p });

describe("three-way reconciliation", () => {
  it("ties switch, bank and GL on the RRN first", () => {
    const rows = threeWay([
      t({ id: "S1", source: "switch", ref: "634410550101", text: "UPI RRN 634410550101" }),
      t({ id: "B1", source: "bank", ref: "634410550101", text: "UPI/634410550101/GPAY", date: "2026-12-11" }),
      t({ id: "G1", source: "gl", ref: "634410550101", text: "UPI CR RRN 634410550101" }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("ALL_THREE");
    expect(rows[0].keyedBy).toBe("reference");
  });

  it("falls back to amount + date within tolerance when a reference is missing", () => {
    const rows = threeWay([
      t({ id: "S1", source: "switch", ref: "634410550101", text: "UPI RRN 634410550101", amount: 4321 }),
      t({ id: "B1", source: "bank", ref: "", text: "UPI CREDIT", amount: 4321, date: "2026-12-11" }),
      t({ id: "G1", source: "gl", ref: "", text: "UPI CR", amount: 4321, date: "2026-12-14" }), // 4 days: outside ±1
    ]);
    expect(rows.find((r) => r.switch?.id === "S1")?.status).toBe("BANK_SWITCH_NO_GL");
    expect(rows.find((r) => r.switch?.id === "S1")?.keyedBy).toBe("amount_date");
    expect(rows.find((r) => r.gl?.id === "G1")?.status).toBe("GL_ONLY");
    expect(threeWay([rows[0].switch!, rows[0].bank!, t({ id: "G1", source: "gl", ref: "", amount: 4321, date: "2026-12-14" })], { dateTolerance: 5 })[0].status).toBe("ALL_THREE");
  });

  it("never ties records whose references disagree, even with equal amounts", () => {
    const rows = threeWay([
      t({ id: "S1", source: "switch", ref: "634410550101", text: "RRN 634410550101" }),
      t({ id: "B1", source: "bank", ref: "634410559999", text: "UPI/634410559999/X" }),
    ]);
    expect(rows.map((r) => r.status).sort()).toEqual(["BANK_ONLY", "SWITCH_ONLY"]);
  });

  it("flags a second same-ref same-amount entry in one source as a duplicate", () => {
    const rows = threeWay([
      t({ id: "S1", source: "switch", ref: "634410550101" }),
      t({ id: "B1", source: "bank", ref: "634410550101" }),
      t({ id: "G1", source: "gl", ref: "634410550101" }),
      t({ id: "G2", source: "gl", ref: "634410550101" }),
    ]);
    const dup = rows.find((r) => r.status === "DUPLICATE");
    expect(dup?.gl?.id).toBe("G2");
    expect(dup?.duplicateOf).toBe("G1");
  });

  it("maps presence to the right status", () => {
    const x = t({ id: "X", source: "bank" });
    expect(statusOf({ bank: x, switch: x, gl: x })).toBe("ALL_THREE");
    expect(statusOf({ switch: x, gl: x })).toBe("SWITCH_GL_NO_BANK");
    expect(statusOf({ bank: x })).toBe("BANK_ONLY");
  });

  it("places every in-scope sample record exactly once and finds every status in the brief", () => {
    const rows = threeWay(txns);
    const ids = rows.flatMap((r) => [r.bank?.id, r.switch?.id, r.gl?.id].filter(Boolean));
    expect(new Set(ids).size).toBe(ids.length);
    const s = Object.fromEntries(summarizeThreeWay(rows).map((x) => [x.status, x.count]));
    for (const k of ["ALL_THREE", "BANK_SWITCH_NO_GL", "SWITCH_GL_NO_BANK", "BANK_ONLY", "DUPLICATE"]) expect(s[k]).toBeGreaterThan(0);
    expect(s.SWITCH_GL_NO_BANK).toBe(3);
  });
});

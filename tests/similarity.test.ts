import { describe, expect, it } from "vitest";
import { amountBand, buildIndex, cosine, features, tokenize, topSimilar } from "../src/lib/similarity";
import { PAST_CASES } from "../src/lib/seed/pastCases";

const index = buildIndex(PAST_CASES);

describe("similarity scoring", () => {
  it("drops reference numbers and stop words from narrations", () => {
    expect(tokenize("NEFT CR UTR NWBKN26344123456 ACME & Co")).toEqual(["neft", "cr", "utr", "acme", "co"]);
  });

  it("bands amounts at ₹10 K, ₹1 L and ₹10 L", () => {
    expect([9999, 10000, 100000, 1000000].map(amountBand)).toEqual(["lt10k", "10k-1l", "1l-10l", "gt10l"]);
  });

  it("weights the break type above any single word", () => {
    const f = features({ narration: "neft cr", breakType: "TIMING", amount: 5, process: "NEFT_IN" });
    expect(f.filter((x) => x === "bt:TIMING")).toHaveLength(3);
  });

  it("scores a case against itself as ~100% and is symmetric", () => {
    const top = topSimilar(PAST_CASES[0], index, 1)[0];
    expect(top.item.id).toBe(PAST_CASES[0].id);
    expect(top.score).toBeGreaterThan(0.99);
    const a = index.vectors[3];
    const b = index.vectors[7];
    expect(cosine(a, b)).toBeCloseTo(cosine(b, a), 10);
  });

  it("returns the 3 most similar resolved cases, best first, all of the same break type for a clear query", () => {
    const res = topSimilar({ narration: "NEFT CR - REMITTER DETAILS NOT AVAILABLE", breakType: "UNKNOWN_SUSPENSE", amount: 300000, process: "NEFT_IN" }, index, 3);
    expect(res).toHaveLength(3);
    expect(res[0].score).toBeGreaterThanOrEqual(res[1].score);
    expect(res[1].score).toBeGreaterThanOrEqual(res[2].score);
    expect(res.every((r) => r.item.breakType === "UNKNOWN_SUSPENSE")).toBe(true);
    expect(res[0].item.id).toBe("HX-001");
    expect(res[0].shared).toContain("same break type");
  });

  it("ranks an unrelated break type lower than a related one", () => {
    const q = { narration: "IMPS CR RRN 633370127296 NEHA KAPOOR", breakType: "DUPLICATE" as const, amount: 560000, process: "IMPS_IN" as const };
    const res = topSimilar(q, index, PAST_CASES.length);
    const dup = res.find((r) => r.item.breakType === "DUPLICATE")!;
    const timing = res.find((r) => r.item.breakType === "TIMING")!;
    expect(dup.score).toBeGreaterThan(timing.score);
    expect(res[0].item.id).toBe("HX-028");
  });

  it("ships about 40 seeded cases with a note and resolver", () => {
    expect(PAST_CASES.length).toBeGreaterThanOrEqual(40);
    expect(PAST_CASES.every((c) => c.note.length > 20 && c.resolvedBy)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { DEFAULT_MATRIX, describeEscalation, levelFor, nextEscalation, validateMatrix, type EscalationRule } from "../src/lib/escalation";
import { useApp } from "../src/store/useApp";

const e = (ageDays: number, amount: number, process: "UPI_IN" | "NEFT_IN" = "NEFT_IN") => ({ ageDays, amount, process });

describe("escalation levels (default matrix)", () => {
  it("is not escalated on day 0 below ₹1 L, then L1 → L2 → L3 by age", () => {
    expect(levelFor(e(0, 5000), DEFAULT_MATRIX)).toBeUndefined();
    expect(levelFor(e(1, 5000), DEFAULT_MATRIX)?.userId).toBe("robin");
    expect(levelFor(e(3, 5000), DEFAULT_MATRIX)?.level).toBe(2);
    expect(levelFor(e(7, 5000), DEFAULT_MATRIX)?.userId).toBe("pabitra");
  });

  it("escalates by amount regardless of age", () => {
    expect(levelFor(e(0, 100000), DEFAULT_MATRIX)?.level).toBe(2);
    expect(levelFor(e(0, 99999), DEFAULT_MATRIX)).toBeUndefined();
    expect(levelFor(e(0, 1000000), DEFAULT_MATRIX)?.userId).toBe("pabitra");
  });

  it("says who it escalates to next and in how many days", () => {
    expect(nextEscalation(e(1, 5000), DEFAULT_MATRIX)).toMatchObject({ rule: { userId: "keshav" }, inDays: 2 });
    expect(nextEscalation(e(0, 300000), DEFAULT_MATRIX)).toMatchObject({ rule: { level: 3 }, inDays: 7 });
    expect(nextEscalation(e(9, 5000), DEFAULT_MATRIX)).toBeUndefined();
    expect(describeEscalation(e(2, 300000), DEFAULT_MATRIX)).toMatchObject({ level: 2, why: "Amount ₹3 L ≥ ₹1 L", next: "escalates to Pabitra (L3) in 5 days" });
  });

  it("lets a process-specific row override the all-process row", () => {
    const m: EscalationRule[] = [...DEFAULT_MATRIX, { level: 2, userId: "ananya", ageDays: 2, amount: null, process: "UPI_IN" }];
    expect(levelFor(e(2, 5000, "UPI_IN"), m)?.userId).toBe("ananya");
    expect(levelFor(e(2, 5000, "NEFT_IN"), m)?.userId).toBe("robin");
  });

  it("rejects matrices whose age triggers don't increase", () => {
    expect(validateMatrix(DEFAULT_MATRIX)).toEqual([]);
    expect(validateMatrix(DEFAULT_MATRIX.map((r) => (r.level === 3 ? { ...r, ageDays: 2 } : r)))).toContain("Age triggers must increase from L1 to L3.");
  });
});

describe("escalation-matrix changes go through maker-checker", () => {
  it("needs a second person and is audit-logged", () => {
    const s = useApp.getState();
    s.resetDemo();
    s.setUser("robin");
    const changed = DEFAULT_MATRIX.map((r) => (r.level === 2 ? { ...r, ageDays: 2 } : r));
    expect(useApp.getState().proposeEscalationMatrix(changed, "Analysts cannot change it").ok).toBe(false);
    useApp.getState().setUser("keshav");
    expect(useApp.getState().proposeEscalationMatrix(changed, "Escalate UPI breaks a day earlier this season.").ok).toBe(true);
    const p = useApp.getState().proposals.find((x) => x.type === "escalation_matrix")!;
    expect(useApp.getState().approve(p.id).ok).toBe(false);
    expect(useApp.getState().escalation[1].ageDays).toBe(3);
    useApp.getState().setUser("pabitra");
    expect(useApp.getState().approve(p.id).ok).toBe(true);
    expect(useApp.getState().escalation[1].ageDays).toBe(2);
    expect(useApp.getState().audit.some((a) => a.action === "Escalation matrix changed" && a.actor === "pabitra")).toBe(true);
  });
});

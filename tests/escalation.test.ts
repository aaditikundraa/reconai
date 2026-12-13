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

describe("notifications", () => {
  it("raises escalation, suspense, approval and decision notifications with matching outbox e-mails", async () => {
    const { txns } = await import("./helpers");
    const s = useApp.getState();
    s.resetDemo();
    s.setUser("robin");
    s.ingestFile({ name: "all.csv", source: "bank", rows: 1, mapping: [], renamedColumns: [], reordered: false, loadedAt: "" }, txns);
    useApp.getState().runReconciliation();
    const n = useApp.getState().notifications;
    expect(n.some((x) => x.to === "robin" && x.kind === "escalation")).toBe(true);
    expect(n.some((x) => x.to === "keshav" && x.kind === "suspense" && x.title.includes("3,00,000"))).toBe(true);
    expect(n.some((x) => x.to === "keshav" && x.kind === "approval")).toBe(true);
    expect(useApp.getState().outbox).toHaveLength(n.length);
    // a re-run does not repeat escalations that were already announced
    const before = n.filter((x) => x.kind === "escalation").length;
    const exc = useApp.getState().exceptions.find((e) => e.status === "open" && e.amount < 100000)!;
    expect(useApp.getState().proposeWriteOff(exc.id, "Immaterial difference; cost of investigation exceeds amount.").ok).toBe(true);
    expect(useApp.getState().notifications.some((x) => x.to === "keshav" && x.kind === "approval" && x.title.startsWith("APR-3"))).toBe(true);
    useApp.getState().setUser("keshav");
    const p = useApp.getState().proposals.find((x) => x.maker === "robin")!;
    useApp.getState().reject(p.id, "Attach the remitter confirmation first.");
    const decision = useApp.getState().notifications.find((x) => x.to === "robin" && x.kind === "decision");
    expect(decision?.title).toContain("rejected");
    expect(useApp.getState().notifications.filter((x) => x.kind === "escalation")).toHaveLength(before);
  });
});

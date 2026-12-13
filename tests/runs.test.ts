import { describe, expect, it } from "vitest";
import type { Match } from "../src/lib/types";
import { canProposeRollback, planRollback, rolledBackThisWeek, seedRuns, weekStart } from "../src/lib/runs";
import { USER_MAP } from "../src/lib/constants";
import { useApp } from "../src/store/useApp";
import { txns } from "./helpers";

const m = (id: string, status: Match["status"], runId?: string, ids = [`A${id}`, `B${id}`]): Match => ({ id, reconId: "BANK_GL", aIds: [ids[0]], bIds: [ids[1]], pass: "exact", confidence: 99, status, runId });

describe("run rollback (pure)", () => {
  it("returns only the run's live matches to unmatched and lists the freed records", () => {
    const plan = planRollback([m("1", "auto", "R1"), m("2", "accepted", "R1"), m("3", "rejected", "R1"), m("4", "auto", "R2"), m("5", "accepted")], "R1");
    expect(plan.released.map((x) => x.id)).toEqual(["1", "2"]);
    expect(plan.matches.find((x) => x.id === "1")?.status).toBe("rolled_back");
    expect(plan.matches.find((x) => x.id === "3")?.status).toBe("rejected");
    expect(plan.matches.find((x) => x.id === "4")?.status).toBe("auto");
    expect(plan.freed).toEqual([{ reconId: "BANK_GL", txnIds: ["A1", "B1", "A2", "B2"] }]);
  });

  it("lets only a maker propose, and never on a closed day", () => {
    const run = { ...seedRuns()[0], status: "active" as const, dayClosed: false };
    expect(canProposeRollback(run, USER_MAP.robin).ok).toBe(true);
    expect(canProposeRollback(run, USER_MAP.keshav).ok).toBe(false);
    expect(canProposeRollback({ ...run, dayClosed: true }, USER_MAP.robin).ok).toBe(false);
  });

  it("counts rollbacks in the current business week only", () => {
    expect(weekStart("2026-12-11")).toBe("2026-12-07");
    expect(rolledBackThisWeek(seedRuns()).map((r) => r.id)).toEqual(["RUN-0407"]);
  });
});

describe("run rollback (maker-checker, end to end)", () => {
  it("rolls back a whole run only after a checker approves, with an audit entry", () => {
    const s = useApp.getState();
    s.resetDemo();
    s.setUser("robin");
    s.ingestFile({ name: "all.csv", source: "bank", rows: txns.length, mapping: [], renamedColumns: [], reordered: false, loadedAt: new Date().toISOString() }, txns);
    const sum = useApp.getState().runReconciliation();
    const run = useApp.getState().runs.find((r) => r.status === "active")!;
    expect(run.stats.matchRate).toBeCloseTo(sum.matchRate);
    const before = useApp.getState().matches.filter((x) => x.runId === run.id && x.status !== "rejected").length;
    expect(before).toBeGreaterThan(100);

    expect(useApp.getState().proposeRunRollback(run.id, "").ok).toBe(false); // reason is mandatory
    const r = useApp.getState().proposeRunRollback(run.id, "Wrong GL extract was loaded for this run.");
    expect(r.ok).toBe(true);
    const p = useApp.getState().proposals.find((x) => x.type === "run_rollback")!;
    expect(useApp.getState().approve(p.id).ok).toBe(false); // the maker cannot approve
    expect(useApp.getState().matches.some((x) => x.runId === run.id && x.status === "auto")).toBe(true); // nothing changed yet

    useApp.getState().setUser("keshav");
    expect(useApp.getState().approve(p.id).ok).toBe(true);
    const after = useApp.getState();
    expect(after.matches.filter((x) => x.runId === run.id && ["auto", "accepted", "suggested", "pending_approval"].includes(x.status))).toHaveLength(0);
    expect(after.runs.find((x) => x.id === run.id)?.status).toBe("rolled_back");
    expect(after.summary!.matchRate).toBeLessThan(sum.matchRate);
    const entry = after.audit.find((a) => a.action === "Rolled back reconciliation run");
    expect(entry?.reason).toBe("Wrong GL extract was loaded for this run.");
    expect(entry?.actor).toBe("keshav");

    // a re-run restores the match rate and keeps the rolled-back run visible
    after.runReconciliation({ rerunOf: run.id });
    expect(useApp.getState().summary!.matchRate).toBeCloseTo(sum.matchRate, 0);
    expect(useApp.getState().runs.find((x) => x.id === run.id)?.status).toBe("rolled_back");
  });
});

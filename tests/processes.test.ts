import { describe, expect, it } from "vitest";
import { PREBUILT_PROCESSES, testProcess, validateProcess } from "../src/lib/processes";
import { useApp } from "../src/store/useApp";
import { txns } from "./helpers";

describe("process builder", () => {
  it("ships UPI Inward, IMPS and Card Settlement as live pre-built processes", () => {
    expect(PREBUILT_PROCESSES.map((p) => p.name)).toEqual(["UPI Inward", "IMPS", "Card Settlement"]);
    expect(PREBUILT_PROCESSES.every((p) => p.status === "live")).toBe(true);
  });

  it("tests a process on the sample files and widening the date tolerance never lowers the match rate", () => {
    const base = { ...PREBUILT_PROCESSES[0], type: "two_way" as const, rails: ["NEFT_IN" as const], sources: [{ source: "bank" as const, template: "" }, { source: "gl" as const, template: "" }] };
    const tight = testProcess({ ...base, keys: { amountTol: 0, dateTol: 0, refMode: "exact" } }, txns);
    const loose = testProcess({ ...base, keys: { amountTol: 0, dateTol: 2, refMode: "exact" } }, txns);
    expect(tight.total).toBeGreaterThan(0);
    expect(loose.matchRate).toBeGreaterThanOrEqual(tight.matchRate);
    expect(testProcess(PREBUILT_PROCESSES[2], txns).matchRate).toBeGreaterThan(90); // card batches tie out net of fees
  });

  it("validates the definition", () => {
    const d = { ...PREBUILT_PROCESSES[0], name: "UPI Inward" };
    expect(validateProcess(d, PREBUILT_PROCESSES)).toContain("A process with this name already exists.");
    expect(validateProcess({ ...d, name: "X", sources: d.sources.slice(0, 2) })).toEqual(expect.arrayContaining(["Give the process a name of at least 3 characters.", "A three-way process needs exactly 3 sources."]));
  });

  it("saves a draft that only goes live after a checker approves", () => {
    const s = useApp.getState();
    s.resetDemo();
    s.setUser("robin");
    const def = { ...PREBUILT_PROCESSES[2], name: "Corporate NEFT collections", type: "two_way" as const, rails: ["NEFT_IN" as const], sources: [{ source: "bank" as const, template: "t" }, { source: "gl" as const, template: "t" }], prebuilt: undefined };
    expect(useApp.getState().submitProcess(def, "New product next week").ok).toBe(false); // untested
    const r = useApp.getState().submitProcess({ ...def, test: testProcess(def, txns) }, "New product goes live next week.");
    expect(r.ok).toBe(true);
    const proc = useApp.getState().processes.find((p) => p.name === def.name)!;
    expect(proc.status).toBe("pending");
    useApp.getState().setUser("keshav");
    expect(useApp.getState().approve(proc.proposalId!).ok).toBe(true);
    expect(useApp.getState().processes.find((p) => p.id === proc.id)?.status).toBe("live");
  });
});

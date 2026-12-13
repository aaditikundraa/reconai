import { describe, expect, it } from "vitest";
import type { UploadedFile } from "../src/lib/types";
import { fileChecklist, fileExceptions, FILE_TXNS } from "../src/lib/expectedFiles";
import { useApp } from "../src/store/useApp";
import { txns } from "./helpers";

const up = (name: string, source: UploadedFile["source"], renamed: string[] = []): UploadedFile => ({ name, source, rows: 100, mapping: [], renamedColumns: renamed, reordered: renamed.length > 0, loadedAt: "2026-12-11T06:45:00Z" });

describe("expected-files checklist", () => {
  it("classifies received, late and missing files by the simulated clock", () => {
    const rows = fileChecklist({}, 11 * 60 + 30);
    const by = Object.fromEntries(rows.map((r) => [r.id, r.status]));
    expect(by["FILE-BANK"]).toBe("Received"); // 06:52 vs 07:00
    expect(by["FILE-SWITCH"]).toBe("Received"); // 11 min late is inside the 15-min grace
    expect(by["FILE-RUPAY"]).toBe("Missing"); // due 10:00, 90 min overdue
    expect(by["FILE-IMPS-NTSL"]).toBe("Late"); // due 11:00, 30 min overdue
  });

  it("marks the changed-format switch file as Format changed and uses its row count", () => {
    const rows = fileChecklist({ switch: up("switch_file_v2_changed_format.csv", "switch", ["rrn_no", "txn_amt", "txn_dt"]) });
    const sw = rows.find((r) => r.id === "FILE-SWITCH")!;
    expect(sw.status).toBe("Format changed");
    expect(sw.rows).toBe(100);
    expect(fileChecklist({ switch: up("switch_file.csv", "switch") }).find((r) => r.id === "FILE-SWITCH")!.status).toBe("Received");
  });

  it("raises one 'Source file not received' exception per late or missing file", () => {
    let n = 0;
    const ex = fileExceptions(fileChecklist({}), () => `EXC-${++n}`);
    expect(ex.map((e) => e.txnId).sort()).toEqual(["FILE-IMPS-NTSL", "FILE-RUPAY"]);
    expect(ex.every((e) => e.rootCause.type === "FILE_NOT_RECEIVED")).toBe(true);
    expect(ex.every((e) => FILE_TXNS[e.txnId])).toBe(true);
  });

  it("adds file exceptions and a notification on a reconciliation run", () => {
    const s = useApp.getState();
    s.resetDemo();
    s.setUser("robin");
    s.ingestFile({ ...up("all.csv", "bank"), rows: txns.length }, txns);
    useApp.getState().runReconciliation();
    const st = useApp.getState();
    expect(st.exceptions.filter((e) => e.rootCause.type === "FILE_NOT_RECEIVED")).toHaveLength(2);
    const fileNotes = st.notifications.filter((x) => x.kind === "file");
    expect(fileNotes.some((x) => x.to === "keshav" && /Missing file: RuPay/.test(x.title))).toBe(true);
    // a second run does not announce the same file twice
    useApp.getState().runReconciliation();
    expect(useApp.getState().notifications.filter((x) => x.kind === "file")).toHaveLength(fileNotes.length);
  });
});

describe("reset demo data", () => {
  it("clears all Phase 2 state", () => {
    const s = useApp.getState();
    s.setUser("robin");
    s.ingestFile({ ...up("all.csv", "bank"), rows: txns.length }, txns);
    useApp.getState().runReconciliation();
    useApp.getState().resetDemo();
    const st = useApp.getState();
    expect(st.notifications).toEqual([]);
    expect(st.outbox).toEqual([]);
    expect(st.fileAlerts).toEqual([]);
    expect(st.escSnapshot).toEqual({});
    expect(st.runs.every((r) => r.id <= "RUN-0409")).toBe(true);
    expect(st.processes.every((p) => p.prebuilt)).toBe(true);
    expect(st.exceptions).toEqual([]);
  });
});

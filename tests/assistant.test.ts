import { describe, expect, it } from "vitest";
import { answerRuleBased } from "../src/lib/assistant";
import { fileChecklist } from "../src/lib/expectedFiles";
import { USER_MAP } from "../src/lib/constants";
import { useApp } from "../src/store/useApp";
import { txns } from "./helpers";

describe("assistant — Phase 2 questions", () => {
  const setup = () => {
    const s = useApp.getState();
    s.resetDemo();
    s.setUser("robin");
    s.ingestFile({ name: "all.csv", source: "bank", rows: txns.length, mapping: [], renamedColumns: [], reordered: false, loadedAt: "2026-12-11T06:50:00Z" }, txns);
    useApp.getState().runReconciliation();
    const st = useApp.getState();
    return (q: string, user = "keshav") =>
      answerRuleBased(q, {
        txns: Object.fromEntries(st.txns.map((t) => [t.id, t])),
        exceptions: st.exceptions,
        matches: st.matches,
        proposals: st.proposals,
        user: USER_MAP[user],
        hasRun: true,
        escalation: st.escalation,
        runs: st.runs,
        files: fileChecklist(st.files),
      });
  };

  it("answers what is escalated to me", () => {
    const ask = setup();
    const a = ask("What is escalated to me?");
    expect(a).toMatch(/escalated to you/);
    expect(a).toMatch(/EXC-\d+/);
    // lakh/crore suffixes keep their capital letter ("₹5.7 L", never "₹5.7 l")
    expect(a).not.toMatch(/₹[\d.,]+ [lc]\b/);
  });

  it("answers which files are late today", () => {
    const a = setup()("Which files are late today?");
    expect(a).toMatch(/late or missing/);
    expect(a).toMatch(/RuPay settlement report/);
    expect(a).toMatch(/NTSL/);
  });

  it("lists runs rolled back this week", () => {
    const a = setup()("Show runs rolled back this week");
    expect(a).toMatch(/RUN-0407/);
    expect(a).not.toMatch(/RUN-0402/);
  });
});

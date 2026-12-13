# ReconAI

**AI-powered transaction reconciliation for banks and fintechs.** A demo-ready web app for the *Managing Digital Products* group project.

ReconAI matches a bank's statement, payment-switch file, general ledger and card-network settlement. It explains every match, gives every break an AI root cause and a suggested fix, and enforces maker-checker approvals with a complete audit trail. The demo bank is the fictional **Northwind Bank** (India): ₹ in lakh/crore, DD-MMM-YYYY dates, UPI / IMPS / NEFT / RTGS / RuPay / Visa.

Everything runs in the browser. There is no backend and no API key is needed. State persists in `localStorage`, and **Reset demo data** (footer or Settings) restores the seed state.

---

## Run it

```bash
npm install && npm run dev
```

Open http://localhost:5173 and click **Start guided demo**, or pick a role.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Type-check (`tsc -b`, strict) and production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Vitest: matching engine, AI field mapper (all 8 break types), three-way matching, run rollback, escalation, similarity scoring, process builder, expected files, assistant |
| `npm run seed` | Regenerate the CSVs in `public/sample-data/` (deterministic) |

Requires Node 18+.

## Deploy (static)

**Vercel:** import the repository; Vercel detects Vite (build `npm run build`, output `dist`). `vercel.json` already rewrites every route to `index.html`, so deep links like `/finance` work. From the CLI:

```bash
npx vercel --prod
```

**Netlify:** `netlify.toml` and `public/_redirects` are included (build `npm run build`, publish `dist`).

---

## Personas and what each one sees

| Persona | Role | Home page | Can do |
| --- | --- | --- | --- |
| **Robin Malik** | Reconciliation Analyst (maker) | Workbench | Upload, run, accept/reject AI suggestions, propose matches and write-offs |
| **Keshav Sharma** | Recon / Ops Manager (checker) | Operations | Approve/reject (including run rollbacks and new processes), reassign, auto-assign, own matching rules and the escalation matrix |
| **Pabitra Sen** | Finance Controller | Finance | Final approval of write-offs above ₹1 L, close pack export |

Switch roles any time from the avatar menu (top right). **Maker-checker:** nobody can approve their own proposal, and the UI says why.

## Features

| | Feature | Where |
| --- | --- | --- |
| A | Upload CSV/XLSX, AI field mapping with confidence, editable, saved templates; detects a *changed* switch file (“format changed: 3 columns renamed”) | Workbench → *Load switch_file_v2_changed_format.csv* |
| B | Multi-pass matching engine with animated stepper: exact → fuzzy reference → amount + date → live rules → one-to-many → reversal | Workbench → *Run reconciliation* |
| C | Explainable matches: green/amber/red fields, plain-English explanation, contribution chart; under 95% is never auto-accepted | Suggested matches |
| D | Exception queue: filters, search, sort, bulk actions, AI root cause, suggested fix, ageing, SLA, assignee; detail drawer with candidates, notes, attachments, history; mandatory reasons | Exceptions |
| E | Approvals inbox with risk flags; bulk approve blocked for high risk; write-offs > ₹1 L route to Finance | Approvals |
| F | Ops dashboard: KPIs, 15-process grid (% done, breaks, SLA light, ETA vs cut-off), ageing by value, workload with imbalance warning, smart auto-assign with preview | Operations |
| G | Rule sandbox: builder, 30-day backtest (extra / false matches, before → after), Draft → Pending → Live, versions, one-click rollback | Rule sandbox |
| H | Finance dashboard: balance by GL with drill-down, 30-day suspense trend, close-readiness meter, ROI, PDF/CSV close pack | Finance |
| I | Natural-language assistant on every page with suggested questions; answers from live state with clickable IDs | *Ask ReconAI* (header) |
| J | Immutable audit log: filter, search, CSV export; per-record history in every drawer | Audit trail |

### Phase 2 features

| | Feature | Where |
| --- | --- | --- |
| K | **Three-way reconciliation:** switch ↔ bank ↔ GL keyed on RRN/UTR, then amount + date (±1 day). Each item is *In all 3*, *Bank + Switch, missing in GL*, *Switch + GL, missing in Bank*, *Bank only* or *Duplicate*; summary strip with counts and ₹, stacked bar, ✓/✗ columns, side-by-side drawer | Three-way recon |
| L | **Run history and rollback:** every run has an ID, time, owner and stats. A maker proposes rolling back a whole run (reason required), a checker approves; matches return to unmatched, dashboards recalculate, the audit log records it, and the run can be re-run | Run history |
| M | **Escalation matrix:** editable L1/L2/L3 by age and amount, per process; changes go through maker-checker. Every exception shows its level and “escalates to X in N days”; the exceptions list filters by level | Settings → Escalation matrix |
| N | **Notification centre and email outbox:** bell with unread count per persona for escalations, new suspense items ≥ ₹1 L, approvals waiting, decisions on your proposals and late files; each produces the email the bank would send. *Simulated — no emails are sent* | Bell (header), Email outbox |
| O | **Similar past cases:** 42 resolved historical exceptions; TF-IDF cosine similarity over narration + break type + amount band shows the top 3 with % and resolution note. *Apply same fix* pre-fills the proposal, which still needs a checker | Any open exception |
| P | **Process builder:** 4-step wizard (name and type, sources and templates, keys and tolerances, SLA / cut-off / owner) plus a *Test with sample files* step showing the match rate. Saved as a draft that needs checker approval, then appears on the Ops dashboard. UPI Inward, IMPS and Card Settlement are pre-built | Processes → New process |
| Q | **Expected-files checklist:** today's files per process with expected and arrival time, rows and status (Received / Late / Missing / Format changed). Late or missing files raise a *Source file not received* exception and a notification; `switch_file_v2_changed_format.csv` shows as *Format changed — auto-mapped* | Workbench, Operations |

### The AI, without an API key

All AI features are deterministic and rule-based, so the demo behaves the same every time:

- **Field mapping:** header similarity (synonyms, abbreviations, edit distance) plus value-pattern tests per column → confidence score.
- **Matching:** weighted score (amount 40, reference 30, date 20, direction 5, process 5) with exact / embedded / partial reference comparison, UTR/RRN extraction from narrations, subset-sum for one-to-many card settlements, and reversal pairing.
- **Root cause:** a classifier over the unmatched record and its best candidates assigns one of 8 break types, with confidence, reason and suggested fix.
- **Assistant:** intent detection (suspense/GL, SLA, workload, approvals, match rate, escalations, late files, rolled-back runs) answered from live state.
- **Similar past cases:** TF-IDF weighted token vectors (break type and amount band weighted up), cosine similarity, top 3 (`src/lib/similarity.ts`).

**Optional Claude mode:** paste an Anthropic API key in **Settings** and switch on *Use Claude*. The assistant then sends your question and a compact JSON snapshot of the live state to the Claude API (`claude-opus-5-5`) directly from the browser. Server-side refusal fallback is enabled (`fallbacks: "default"`). If the call fails, the rule-based answer is shown. The key stays in this browser's `localStorage`.

### Seed data

`public/sample-data/` holds Northwind's T+1 files for business date **10-Dec-2026**: `bank_statement.csv`, `switch_file.csv`, `general_ledger.csv` and `card_settlement.csv`, plus `switch_file_v2_changed_format.csv` (same data, renamed and reordered columns). About 82% matches cleanly. A few UPI items exist in only one or two of switch / bank / GL, for the three-way view. Two files (the RuPay settlement report and the NPCI IMPS settlement summary) never arrive, so they show as Missing and Late at the simulated time of 11:30. The rest are planted breaks of all 8 types:

1. Reference mismatch (truncated / embedded RRN)
2. One-to-many (a Visa pooled credit of ~₹2.4 L = several merchant settlements)
3. Reversal (NEFT returns)
4. Timing (GL posts T+1)
5. Missing in GL (including RTGS ₹12.5 L, 8 days old)
6. Duplicate (including an IMPS ₹5.6 L double posting)
7. Amount difference (fees, MDR + GST, a ₹8 L RTGS short credit)
8. Unknown / suspense (NEFT suspense GL 2190 holds **₹4.2 L**, including the **₹3,00,000** remitter-unknown credit)

---

## Professor test script (16 steps, ~15 minutes)

The fastest path is the **Start guided demo** button on the landing page (22 steps, Phase 2 included). It does all of this with *Do it for me* buttons and a “Why this exists” interview quote on every step. To test by hand:

1. **Open the app → choose Robin Malik.** You land on the Workbench.
2. **Click *Load sample files*.** Four files are recognised and auto-mapped (≈99% confidence). Click *Load switch_file_v2_changed_format.csv* (the vendor changed their layout): the banner reads *“Recognised as Switch File (format changed: 3 columns renamed)”*, and every mapping can be edited.
3. **Click *Run reconciliation*.** The stepper finishes in under 3 seconds: ~83% match rate, ~100 AI suggestions, ~50 exceptions.
4. **Click *Review suggestions*, then open any match.** Check the field-by-field colours, the plain-English explanation and the contribution chart. Accept, edit or reject it: each needs a reason.
5. **Go to Exceptions and open EXC-1005 (₹3,00,000, NEFT suspense).** Read the AI root cause and suggested fix, then click *Propose write-off* and enter a reason.
6. **Switch to Keshav (avatar menu).** The Operations dashboard shows red SLA tiles, ETA vs cut-off, and a workload imbalance warning. Try *Auto-assign* and look at the preview before confirming.
7. **Approvals:** tick everything and try *Bulk approve*. It is **blocked** for high-risk items, with the reasons. Approve Robin's ₹3 L write-off individually. Then, in the *All pending* tab, hover *Approve* on Keshav's own ₹6,800 write-off: it is disabled, with a maker-checker explanation.
8. **Rule sandbox → R-103 → *Run backtest*.** It shows +extra matches, false matches and before → after match rate, with a warning that the rule is risky. Try *New rule*, backtest it, and submit it for approval.
9. **Switch to Pabitra.** On Approvals, give the final sign-off for the ₹3 L write-off. On Finance, NEFT suspense drops from ₹4.2 L to ₹1.2 L and the close meter moves. Drill into a GL row and export the close pack (PDF and CSV).
10. **Click *Ask ReconAI*** and try *“Why is the NEFT suspense account off by ₹4.2 lakh?”*. Click an EXC-ID in the answer. Finally, open **Audit trail**: every action above is there with who, when, before → after and the reason. Export it as CSV.

**Phase 2:**

11. **As Robin, open *Three-way recon*.** The strip shows how many items are in all 3 sources, missing in GL, missing in Bank, bank only and duplicates, with ₹ values. Filter by status and click a row: the drawer shows the switch, bank and GL records side by side.
12. **Exceptions → open EXC-1005 (₹3 L).** Under *AI suggestion based on past resolutions* you see 3 similar cases with % similarity (hover ⓘ for how it's computed). Click *Apply same fix*: the write-off reason is pre-filled, and the proposal still goes to the checker.
13. **On the Workbench, look at *Today's files*.** The RuPay report is *Missing* and the NTSL summary is *Late*, each with an exception (*Source file not received*). Click *Load switch_file_v2_changed_format.csv*: the switch file now shows *Format changed — auto-mapped*.
14. **Switch to Keshav and open the bell.** Escalations (e.g. a ₹3.42 L item at L2), late files, suspense items ≥ ₹1 L and approvals are listed. Then open **Email outbox** (labelled *Simulated — no emails are sent*) and read one email with its summary table and *Open in ReconAI* link. In **Settings → Escalation matrix**, change L2's age to 2 days and submit: it waits for approval by someone else.
15. **Run history:** as Robin, click *Roll back* on the active run and give a reason. Switch to Keshav, approve it in Approvals: the run shows *Rolled back*, the matches are released and the audit trail has the entry. As Robin, click *Re-run* on it.
16. **Processes → New process:** name it, pick two-way bank ↔ GL, set tolerances and SLA, click *Run test* (≈87% on the sample files) and save. As Keshav, approve it: it appears as a new tile on the Operations dashboard. Finally ask the assistant *“What is escalated to me?”*, *“Which files are late today?”* and *“Show runs rolled back this week”*.

Use **Reset demo data** (footer) to start again.

## Screenshot list (for the report)

1. Landing page: “Choose your role”, with the guided demo button
2. Workbench: four files auto-mapped with confidence
3. Mapping dialog: changed switch file (“format changed: 3 columns renamed”)
4. Run stepper with the result tiles
5. Explainable match drawer: field table, explanation, contribution chart
6. Exceptions queue with filters, and the EXC-1005 drawer (root cause + suggested fix)
7. Approvals: “Bulk approve is blocked” banner and maker-checker tooltip
8. Operations: process grid, ageing chart, workload imbalance
9. Auto-assign preview dialog
10. Rule sandbox: backtest result with before/after chart and version history
11. Finance: close-readiness meter, GL drill-down, suspense trend, ROI
12. Close pack PDF (page 1)
13. Assistant answering the suspense question with linked IDs
14. Audit trail with filters
15. Dark mode (any dashboard)
16. About page: feature → finding mapping
17. Three-way recon: summary strip, stacked bar and the side-by-side drawer
18. Run history with a *Rolled back* run, and the rollback approval
19. Escalation matrix, and the escalation line in an exception drawer
20. Notification bell, and an email in the Email outbox
21. Similar past cases with *Apply same fix*
22. Process builder test step, and Today's files with Missing / Late / Format changed

## Project structure

```
src/
  lib/                 all business logic, framework-free and unit-tested
    seed/              deterministic data generator + demo layer (proposals, notes, rules)
    fieldMapper.ts     AI column mapping
    normalize.ts       records → transactions, reference extraction
    matching/engine.ts multi-pass matcher + explanations
    classifier.ts      root cause, suggested fix, ageing, SLA
    approvals.ts       risk flags, maker-checker routing
    assign.ts          smart auto-assign, workload
    history.ts         30-day history + rule backtest
    finance.ts         close readiness, ROI
    closePack.ts       PDF/CSV export
    assistant.ts       rule-based + Claude assistant
    threeWay.ts        switch ↔ bank ↔ GL three-way matching
    runs.ts            run records and whole-run rollback
    escalation.ts      escalation matrix and level calculation
    notify.ts          notifications and simulated emails
    similarity.ts      TF-IDF similar past cases
    processes.ts       process definitions and sample-file test
    expectedFiles.ts   today's expected files and late/missing checks
  store/               zustand store (persisted), every action writes an audit entry
  components/          UI kit, drawers, assistant panel, guided tour
  pages/               one file per screen
tests/                 vitest: engine, field mapper and every Phase 2 module
scripts/               sample-data generator
public/sample-data/    the CSVs
```

## Team

Aditi Kundra · Aashna Jajodia · Teejisha Mittal

*Northwind Bank and all data are fictional and synthetic.*

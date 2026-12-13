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
| `npm test` | Vitest: matching engine and AI field mapper (all 8 break types) |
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
| **Keshav Sharma** | Recon / Ops Manager (checker) | Operations | Approve/reject, reassign, auto-assign, own matching rules, roll back |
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

### The AI, without an API key

All AI features are deterministic and rule-based, so the demo behaves the same every time:

- **Field mapping:** header similarity (synonyms, abbreviations, edit distance) plus value-pattern tests per column → confidence score.
- **Matching:** weighted score (amount 40, reference 30, date 20, direction 5, process 5) with exact / embedded / partial reference comparison, UTR/RRN extraction from narrations, subset-sum for one-to-many card settlements, and reversal pairing.
- **Root cause:** a classifier over the unmatched record and its best candidates assigns one of 8 break types, with confidence, reason and suggested fix.
- **Assistant:** intent detection (suspense/GL, SLA, workload, approvals, match rate) answered from live state.

**Optional Claude mode:** paste an Anthropic API key in **Settings** and switch on *Use Claude*. The assistant then sends your question and a compact JSON snapshot of the live state to the Claude API (`claude-opus-5-5`) directly from the browser. Server-side refusal fallback is enabled (`fallbacks: "default"`). If the call fails, the rule-based answer is shown. The key stays in this browser's `localStorage`.

### Seed data

`public/sample-data/` holds Northwind's T+1 files for business date **10-Dec-2026**: `bank_statement.csv`, `switch_file.csv`, `general_ledger.csv` and `card_settlement.csv`, plus `switch_file_v2_changed_format.csv` (same data, renamed and reordered columns). About 82% matches cleanly. The rest are planted breaks of all 8 types:

1. Reference mismatch (truncated / embedded RRN)
2. One-to-many (a Visa pooled credit of ~₹2.4 L = several merchant settlements)
3. Reversal (NEFT returns)
4. Timing (GL posts T+1)
5. Missing in GL (including RTGS ₹12.5 L, 8 days old)
6. Duplicate (including an IMPS ₹5.6 L double posting)
7. Amount difference (fees, MDR + GST, a ₹8 L RTGS short credit)
8. Unknown / suspense (NEFT suspense GL 2190 holds **₹4.2 L**, including the **₹3,00,000** remitter-unknown credit)

---

## Professor test script (10 steps, ~10 minutes)

The fastest path is the **Start guided demo** button on the landing page. It does all of this with *Do it for me* buttons and a “Why this exists” interview quote on every step. To test by hand:

1. **Open the app → choose Robin Malik.** You land on the Workbench.
2. **Click *Load sample files*.** Four files are recognised and auto-mapped (≈99% confidence). Click *Load switch_file_v2_changed_format.csv* (the vendor changed their layout): the banner reads *“Recognised as Switch File (format changed: 3 columns renamed)”*, and every mapping can be edited.
3. **Click *Run reconciliation*.** The stepper finishes in under 3 seconds: ~84% match rate, ~100 AI suggestions, 38 exceptions.
4. **Click *Review suggestions*, then open any match.** Check the field-by-field colours, the plain-English explanation and the contribution chart. Accept, edit or reject it: each needs a reason.
5. **Go to Exceptions and open EXC-1005 (₹3,00,000, NEFT suspense).** Read the AI root cause and suggested fix, then click *Propose write-off* and enter a reason.
6. **Switch to Keshav (avatar menu).** The Operations dashboard shows red SLA tiles, ETA vs cut-off, and a workload imbalance warning. Try *Auto-assign* and look at the preview before confirming.
7. **Approvals:** tick everything and try *Bulk approve*. It is **blocked** for high-risk items, with the reasons. Approve Robin's ₹3 L write-off individually. Then, in the *All pending* tab, hover *Approve* on Keshav's own ₹6,800 write-off: it is disabled, with a maker-checker explanation.
8. **Rule sandbox → R-103 → *Run backtest*.** It shows +extra matches, false matches and before → after match rate, with a warning that the rule is risky. Try *New rule*, backtest it, and submit it for approval.
9. **Switch to Pabitra.** On Approvals, give the final sign-off for the ₹3 L write-off. On Finance, NEFT suspense drops from ₹4.2 L to ₹1.2 L and the close meter moves. Drill into a GL row and export the close pack (PDF and CSV).
10. **Click *Ask ReconAI*** and try *“Why is the NEFT suspense account off by ₹4.2 lakh?”*. Click an EXC-ID in the answer. Finally, open **Audit trail**: every action above is there with who, when, before → after and the reason. Export it as CSV.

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
  store/               zustand store (persisted), every action writes an audit entry
  components/          UI kit, drawers, assistant panel, guided tour
  pages/               one file per screen
tests/                 vitest: engine + field mapper
scripts/               sample-data generator
public/sample-data/    the CSVs
```

## Team

Aditi Kundra · Aashna Jajodia · Teejisha Mittal

*Northwind Bank and all data are fictional and synthetic.*

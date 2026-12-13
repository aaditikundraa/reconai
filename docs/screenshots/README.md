# ReconAI screenshots

Captured by `npm run screenshots` (`scripts/screenshots.ts`): production build, 1440 × 900, light mode, 2× scale, starting from **Reset demo data**. All data is fictional (Northwind Bank). Captions, ready to paste:

- `01-landing-roles.png`: The landing page, where the user signs in as one of three personas: Robin (analyst), Keshav (ops manager) or Pabitra (finance controller).
- `02-upload-mapping-changed-format.png`: The AI field mapper on a switch file whose vendor renamed and reordered columns, with a confidence score for every column and no manual fix needed.
- `03-run-stepper-result.png`: The reconciliation run finishing step by step and summarising auto-matches, suggestions and exceptions.
- `04-explainable-match.png`: An explainable match: each field is scored green, amber or red, with a plain-English reason and each field's contribution to the confidence.
- `05-exceptions-root-cause.png`: The exceptions queue, where each break carries an AI root cause, its age and its SLA status.
- `06-exception-drawer-root-cause.png`: Exception EXC-1005, a ₹3,00,000 NEFT credit in suspense, with the AI root cause and the suggested fix.
- `07-similar-past-cases.png`: The three most similar resolved cases for EXC-1005, each with a similarity score, the resolution note and an "Apply same fix" button that still goes through maker-checker.
- `08-assistant-suspense.png`: The Ask ReconAI assistant explaining why the NEFT suspense account is off by ₹4.2 L, item by item.
- `09-three-way.png`: Three-way reconciliation of bank statement, switch file and general ledger, with counts and value per status.
- `10-ops-dashboard.png`: The operations dashboard for Keshav: KPIs, the process grid coloured by SLA, exception ageing and team workload.
- `11-auto-assign-preview.png`: The smart auto-assign preview, which balances unassigned exceptions by analyst skill and current load before anything is applied.
- `12-approvals-bulk-blocked.png`: The approvals inbox, where bulk approval is blocked because the selection includes high-risk items that must be approved one by one.
- `13-rule-backtest.png`: The rule sandbox backtesting a proposed matching rule on 30 days of history, showing the match rate before and after and the false matches it would create.
- `14-escalation-matrix.png`: The escalation matrix, which sets when an exception moves from analyst to manager to finance controller by age and amount.
- `15-notifications-outbox.png`: The notification panel open over the simulated email outbox, where escalations and approvals become emails (none are actually sent).
- `16-expected-files.png`: Today's expected files with their arrival status: received, late, missing, or format changed and auto-mapped.
- `17-finance-dashboard.png`: The finance dashboard for Pabitra: balances by GL account, the suspense trend and the close-readiness meter.
- `18-run-history-rollback.png`: Run history, with a whole reconciliation run rolled back under maker-checker and then re-run.
- `19-audit-trail.png`: The audit trail after the guided demo: every upload, match, proposal, approval and rollback with who, when and why.
- `20-guided-tour-step.png`: A step of the guided demo, with the user-interview quote that explains why the feature exists.
- `21-dark-mode-workbench.png`: The analyst workbench in dark mode.

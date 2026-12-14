# Before / after: ReconAI UI redesign

Same app, same data, same 22-step tour: only the presentation changed. Both sets were captured by `npm run screenshots` (production build, 1440 × 900, light mode, 2× scale, from **Reset demo data**). "Before" is the UI as it was on `main` at `4d93c07`; "after" is the redesign. The design rules are in [design-system.md](design-system.md) and the problems it set out to fix are in [ui-audit.md](ui-audit.md).

| Page | What changed | Before | After |
| --- | --- | --- | --- |
| Landing | A hero line ("Reconciliation your auditors can trust"), a prominent Start guided demo button, three persona cards each with an "Enter as …" action, and the project credit in the footer. | [before](../screenshots/before/01-landing-roles.png) | [after](../screenshots/01-landing-roles.png) |
| Field mapping | A source → target table with a confidence pill per column, and a clear "Format changed — auto-mapped" banner. | [before](../screenshots/before/02-upload-mapping-changed-format.png) | [after](../screenshots/02-upload-mapping-changed-format.png) |
| Workbench run | A 3-step flow strip (Load → Run → Work), a vertical stepper with animated ticks, and a result card of large numbers. | [before](../screenshots/before/03-run-stepper-result.png) | [after](../screenshots/03-run-stepper-result.png) |
| Explainable match | Confidence ring at the top, the reason in a highlighted callout, a matched / partial / mismatch icon per field, and accent bars for each field's contribution. | [before](../screenshots/before/04-explainable-match.png) | [after](../screenshots/04-explainable-match.png) |
| Exceptions | Saved views (All, Mine, Breaching SLA, High value), pill filters, a sticky header and first column, ageing as a small bar with the SLA badge, and the AI root cause marked with a sparkle. | [before](../screenshots/before/05-exceptions-root-cause.png) | [after](../screenshots/05-exceptions-root-cause.png) |
| Exception drawer | Header, then the AI hint card first; record, candidates, similar cases and notes under "Investigation", and history on its own tab. | [before](../screenshots/before/06-exception-drawer-root-cause.png) | [after](../screenshots/06-exception-drawer-root-cause.png) |
| Similar past cases | Cleaner cards with similarity %, the resolution note and "Apply same fix", in the shared type scale. | [before](../screenshots/before/07-similar-past-cases.png) | [after](../screenshots/07-similar-past-cases.png) |
| Ask ReconAI | Answer cards with clickable ID chips, tabular ₹ amounts, a Rule-based / Claude tag on every answer, and suggested-question chips. Lakh amounts keep their capital L. | [before](../screenshots/before/08-assistant-suspense.png) | [after](../screenshots/08-assistant-suspense.png) |
| Three-way recon | Status strip with count and ₹, one stacked value bar in semantic colours (not a rainbow), and narrow centred ✓ / ✗ columns. | [before](../screenshots/before/09-three-way.png) | [after](../screenshots/09-three-way.png) |
| Operations | Five KPI cards with deltas vs yesterday and sparklines, compact process tiles sorted by risk, ageing as a stacked bar by value, and workload bars with a dashed team average. | [before](../screenshots/before/10-ops-dashboard.png) | [after](../screenshots/10-ops-dashboard.png) |
| Auto-assign | Restyled dialog and table in the shared system. | [before](../screenshots/before/11-auto-assign-preview.png) | [after](../screenshots/11-auto-assign-preview.png) |
| Approvals | Split view (list left, detail right) with risk, maker and reason on each item, and an inline banner explaining why bulk approve is blocked. | [before](../screenshots/before/12-approvals-bulk-blocked.png) | [after](../screenshots/12-approvals-bulk-blocked.png) |
| Rule sandbox | The rule as a plain-English sentence, backtest before → after with the delta in points, and versions as a timeline. | [before](../screenshots/before/13-rule-backtest.png) | [after](../screenshots/13-rule-backtest.png) |
| Escalation matrix | Full-width editable table (no clipped column) and neutral level tiles. | [before](../screenshots/before/14-escalation-matrix.png) | [after](../screenshots/14-escalation-matrix.png) |
| Notifications + outbox | Quieter bell panel; the outbox reads like an email client, list on the left and the rendered email on the right. | [before](../screenshots/before/15-notifications-outbox.png) | [after](../screenshots/15-notifications-outbox.png) |
| Today's files | Shared table and status badges for Received / Late / Missing / Format changed. | [before](../screenshots/before/16-expected-files.png) | [after](../screenshots/16-expected-files.png) |
| Finance | Radial close-readiness gauge ("Day X of 5") beside the blocker list and checklist, the ₹4.2 L suspense headline over an area chart, a full-width GL drill-down table and four ROI tiles. | [before](../screenshots/before/17-finance-dashboard.png) | [after](../screenshots/17-finance-dashboard.png) |
| Run history | Shared table, status badges and the rollback note in the system's colours. | [before](../screenshots/before/18-run-history-rollback.png) | [after](../screenshots/18-run-history-rollback.png) |
| Audit trail | A timeline grouped by day: actor avatar, action, record chip, before → after diff and the reason. | [before](../screenshots/before/19-audit-trail.png) | [after](../screenshots/19-audit-trail.png) |
| Guided tour | Same text and steps; the highlighted targets sit in the new layout. | [before](../screenshots/before/20-guided-tour-step.png) | [after](../screenshots/20-guided-tour-step.png) |
| Dark mode | Dark tokens designed alongside light ones: layered surfaces, softer borders and semantic colours that keep AA contrast. | [before](../screenshots/before/21-dark-mode-workbench.png) | [after](../screenshots/21-dark-mode-workbench.png) |

## Across every page

- **Shell:** collapsible sidebar (240 px, or a 64 px icon rail; it collapses by default below 1280 px), an original logo, pending counts on Exceptions, Suggested matches and Approvals, breadcrumbs, a ⌘K / Ctrl K command palette, the simulated clock, and a persona-coloured role chip (Robin indigo, Keshav teal, Pabitra amber).
- **One system:** Inter with tabular numbers, a fixed type scale, one indigo accent, semantic colours only for meaning, borders instead of shadows (shadows only on floating layers), and an `<Amount>` component for every ₹ figure.
- **Charts:** one shared Recharts theme (accent plus greys, light gridlines, ₹ axes, readable tooltips) that works in dark mode.

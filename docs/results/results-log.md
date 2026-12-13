*These results come from running ReconAI on synthetic test data with a known answer key. "Suggestions accepted" and "Analyst hours saved" are simulated estimates, not measurements from a real client pilot.*

# ReconAI — results log

Produced by `npx tsx scripts/run-results.ts` on 2026-12-13, which calls the engine in `src/lib/` directly (no UI). Test folder: `test-data/` (6 data files, 171 answer-key rows). **The test files were generated** by `scripts/make-test-data.ts` from the app's seed generator with a non-demo seed, because `recon_test_files.zip` was not available when this log was produced; the answer key comes from the generator's own record of every break it planted. Rerun the script on the real files to replace these numbers. All data is fictional (Northwind Bank).

## Summary

- **Match rate 83.5%** across the three reconciliations (bank↔GL, switch↔bank, card↔bank: 1,730 record-sides, since a bank row takes part in more than one) built from 1,384 usable file rows (bank 453, switch 312, GL 438, card 181); 661 auto-accepted matches, 107 suggestions for review, 48 exceptions.
- **Break detection: 100.0% recall with the right root cause** (104 of 104 planted breaks); 100.0% were flagged in some way. The engine was tuned on data from the same generator, so treat this as a regression check, not an independent accuracy figure (section 4).
- **0 false matches** (0 auto-accepted, 0 suggested) out of 768 matches.
- **Runtime 34 ms** for matching + classification (46 ms including parsing and mapping).
- **10-day simulated pilot:** average match rate 83.5%, 93.5% of suggestions agree with ground truth, an estimated **16.8 analyst hours saved per day** at this sample's volume (simulated, see formula).

## 1. Field mapping

The AI field mapper was run on every file with no saved templates. `switch_file_v2_changed_format.csv` **was recognised** as the switch file (97% confidence) with 3 renamed columns auto-mapped. `bank_statement_bank_format.xlsx` **was not recognised correctly** (see Known issues).

| File | Rows read | Detected as | Confidence | Renamed columns | Required fields |
| --- | --- | --- | --- | --- | --- |
| bank_statement.csv | 453 | Bank Statement | 99% | — | all required fields mapped |
| bank_statement_bank_format.xlsx | 454 | Bank Statement | 54% | Northwind Bank — Statement of Account 0012-NOSTRO-SETTL — 01-Dec-2026 to 10-Dec-2026, __EMPTY, __EMPTY_2, __EMPTY_4, __EMPTY_5 | **missing: Debit / Credit** |
| card_settlement.csv | 181 | Card Settlement | 99% | — | all required fields mapped |
| general_ledger.csv | 438 | General Ledger | 99% | — | all required fields mapped |
| switch_file.csv | 330 | Switch File | 99% | — | all required fields mapped |
| switch_file_v2_changed_format.csv | 330 | Switch File | 97% | Retrieval Ref No, Txn Amount (INR), Transaction Timestamp | all required fields mapped |

<details><summary>Every column mapping</summary>

| File | Column | Mapped to | Confidence | Why |
| --- | --- | --- | --- | --- |
| bank_statement.csv | txn_date | txn_date | 99% | header is an exact match; values look like dates |
| bank_statement.csv | value_date | value_date | 99% | header is an exact match; values look like dates |
| bank_statement.csv | amount | amount | 99% | header is an exact match; values are money amounts |
| bank_statement.csv | dr_cr | dr_cr | 99% | header is an exact match; values are DR/CR flags |
| bank_statement.csv | narration | narration | 99% | header is an exact match; values are free text |
| bank_statement.csv | bank_ref | bank_ref | 98% | header is an exact match; values look like references |
| bank_statement_bank_format.xlsx | Northwind Bank — Statement of Account 0012-NOSTRO-SETTL — 01-Dec-2026 to 10-Dec-2026 | txn_date | 64% | values look like dates |
| bank_statement_bank_format.xlsx | __EMPTY | narration | 68% | values are free text |
| bank_statement_bank_format.xlsx | __EMPTY_1 | (ignored) | 0% | No standard field fits this column |
| bank_statement_bank_format.xlsx | __EMPTY_2 | bank_ref | 63% | values look like references |
| bank_statement_bank_format.xlsx | __EMPTY_3 | (ignored) | 0% | No standard field fits this column |
| bank_statement_bank_format.xlsx | __EMPTY_4 | amount | 64% | values are money amounts |
| bank_statement_bank_format.xlsx | __EMPTY_5 | value_date | 66% | values look like dates |
| card_settlement.csv | settlement_date | settlement_date | 99% | header is an exact match; values look like dates |
| card_settlement.csv | merchant_id | merchant_id | 99% | header is an exact match; values look like merchant IDs |
| card_settlement.csv | gross | gross | 99% | header is an exact match; values are money amounts |
| card_settlement.csv | fees | fees | 99% | header is an exact match; values are money amounts |
| card_settlement.csv | net | net | 99% | header is an exact match; values are money amounts |
| card_settlement.csv | batch_id | batch_id | 99% | header is an exact match; values look like batch IDs |
| general_ledger.csv | posting_date | posting_date | 99% | header is an exact match; values look like dates |
| general_ledger.csv | gl_account | gl_account | 99% | header is an exact match; values are 4-digit GL codes |
| general_ledger.csv | amount | amount | 99% | header is an exact match; values are money amounts |
| general_ledger.csv | dr_cr | dr_cr | 99% | header is an exact match; values are DR/CR flags |
| general_ledger.csv | voucher_no | voucher_no | 99% | header is an exact match; values look like voucher numbers |
| general_ledger.csv | description | description | 99% | header is an exact match; values are free text |
| switch_file.csv | txn_datetime | txn_datetime | 99% | header is an exact match; values look like date-times |
| switch_file.csv | amount | amount | 99% | header is an exact match; values are money amounts |
| switch_file.csv | rrn | rrn | 99% | header is an exact match; values are 12-digit references |
| switch_file.csv | utr | utr | 99% | header is an exact match; values are 12-digit references |
| switch_file.csv | status | status | 99% | header is an exact match; values are status codes |
| switch_file.csv | merchant_id | merchant_id | 99% | header is an exact match; values look like merchant IDs |
| switch_file_v2_changed_format.csv | Retrieval Ref No | rrn | 95% | header “Retrieval Ref No” is a known alias of “RRN (retrieval reference)”; values are 12-digit references |
| switch_file_v2_changed_format.csv | Txn Amount (INR) | amount | 95% | header “Txn Amount (INR)” is a known alias of “Amount”; values are money amounts |
| switch_file_v2_changed_format.csv | status | status | 99% | header is an exact match; values are status codes |
| switch_file_v2_changed_format.csv | Transaction Timestamp | txn_datetime | 95% | header “Transaction Timestamp” is a known alias of “Transaction date-time”; values look like date-times |
| switch_file_v2_changed_format.csv | merchant_id | merchant_id | 99% | header is an exact match; values look like merchant IDs |
| switch_file_v2_changed_format.csv | utr | utr | 99% | header is an exact match; values are 12-digit references |

</details>

## 2. Matching

| Source | Rows in file | Records used | Excluded |
| --- | --- | --- | --- |
| bank | 453 | 453 | 0 |
| switch | 330 | 312 | 18 |
| gl | 438 | 438 | 0 |
| card | 181 | 181 | 0 |

| Pass | Matches | Auto-accepted (≥ 95%) | Suggested (< 95%) |
| --- | --- | --- | --- |
| Exact (reference + amount) | 673 | 661 | 12 |
| Fuzzy reference | 83 | 0 | 83 |
| Amount + date | 0 | 0 | 0 |
| Rules | 0 | 0 | 0 |
| One-to-many | 7 | 0 | 7 |
| Reversal | 5 | 0 | 5 |

| Measure | Value |
| --- | --- |
| Overall match rate | 83.5% |
| Auto-match rate (records) | 83.5% |
| Auto-accepted matches | 661 (1445 record-sides; 1164 unique rows) |
| Suggested matches (< 95%) | 107 |
| Exceptions | 48 |
| Runtime: matching + classification | 34 ms |
| Runtime: parse + map + match | 46 ms (parse/map 8 ms) |

Match rate by reconciliation: BANK_GL 730/891 (81.9%) · SWITCH_BANK 536/623 (86.0%) · CARD_BANK 179/216 (82.9%).

**Exceptions by root cause**

| Root cause | Exceptions | Value |
| --- | --- | --- |
| Timing difference | 10 | ₹20,47,535.41 |
| Missing in GL | 18 | ₹18,24,702.11 |
| Duplicate posting | 12 | ₹12,79,855.9 |
| Unknown / suspense | 8 | ₹10,87,050 |

## 3. Three-way reconciliation (bank ↔ switch ↔ GL)

| Status | Count | Value |
| --- | --- | --- |
| In all 3 | 294 | ₹66,44,787.13 |
| Bank + Switch, missing in GL | 15 | ₹4,01,902.11 |
| Switch + GL, missing in Bank | 3 | ₹5,58,750 |
| Bank only | 2 | ₹1,72,800 |
| Duplicate | 11 | ₹7,91,998.76 |

Planted three-way breaks: 5 of 5 landed in the expected status (TW-NB1 → SWITCH_GL_NO_BANK ✓, TW-NB2 → SWITCH_GL_NO_BANK ✓, TW-NB3 → SWITCH_GL_NO_BANK ✓, TW-BO1 → BANK_ONLY ✓, TW-BO2 → BANK_ONLY ✓).

## 4. Accuracy against the answer key

Each planted break (one `break_id` in the answer key, which can span several records) counts as **found** when any of its records gets an exception or a suggestion with the planted break type. Precision counts every exception and labelled suggestion the app raised with a given type and checks whether it touches a planted break of that type. A **false match** is a match whose records belong to different underlying transactions according to `row_links.csv`. Per-break detail: `accuracy.csv`.

**Confusion table** (rows = planted type, columns = what the app predicted)

| Planted ↓ / Predicted → | Reference mismatch | One-to-many settlement | Reversal on different date | Timing difference | Missing in GL | Duplicate posting | Amount difference (fees/GST) | Unknown / suspense | Auto-matched (missed) | Not flagged |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Reference mismatch | 26 | · | · | · | · | · | · | · | · | · |
| One-to-many settlement | · | 7 | · | · | · | · | · | · | · | · |
| Reversal on different date | · | · | 5 | · | · | · | · | · | · | · |
| Timing difference | · | · | · | 16 | · | · | · | · | · | · |
| Missing in GL | · | · | · | · | 16 | · | · | · | · | · |
| Duplicate posting | · | · | · | · | · | 12 | · | · | · | · |
| Amount difference (fees/GST) | · | · | · | · | · | · | 16 | · | · | · |
| Unknown / suspense | · | · | · | · | · | · | · | 6 | · | · |
| (three-way break: switch + GL, no bank) | · | · | · | 6 | · | · | · | · | · | · |
| (three-way break: bank only) | · | · | · | · | 2 | · | · | 2 | · | · |
| (not in the answer key) | · | · | · | · | · | · | · | · | · | · |

| Break type | Planted | Found | Recall | Flagged by app | Correct flags | Precision |
| --- | --- | --- | --- | --- | --- | --- |
| Reference mismatch | 26 | 26 | 100.0% | 52 | 52 | 100.0% |
| One-to-many settlement | 7 | 7 | 100.0% | 7 | 7 | 100.0% |
| Reversal on different date | 5 | 5 | 100.0% | 5 | 5 | 100.0% |
| Timing difference | 16 | 16 | 100.0% | 22 | 16 | 72.7% |
| Missing in GL | 16 | 16 | 100.0% | 18 | 16 | 88.9% |
| Duplicate posting | 12 | 12 | 100.0% | 12 | 12 | 100.0% |
| Amount difference (fees/GST) | 16 | 16 | 100.0% | 31 | 31 | 100.0% |
| Unknown / suspense | 6 | 6 | 100.0% | 8 | 6 | 75.0% |

Overall: 104/104 planted breaks found with the right type (**100.0% recall**). 0 exceptions or suggestions were raised on records that are not in the answer key at all; 10 were raised on the planted three-way breaks (rows above). **False matches: 0.**

**Read this with care.** The engine was built and tuned against data from this same generator, and the answer key is the generator's own list of what it planted. A perfect score here shows the engine does what it was designed to do on these eight break patterns; it is not evidence of accuracy on real bank files, whose breaks will not follow the generator's patterns. The real `recon_test_files.zip` (or any independently made file set) is the better test.

## 5. Similar past cases

For the 10 highest-value open exceptions, the three most similar of the 42 resolved historical cases (TF-IDF cosine over narration + break type + amount band). The top case has the same break type in **10 of 10**.

| Exception | Amount | Root cause | Narration | #1 (similarity) | #2 | #3 | Top case same type? |
| --- | --- | --- | --- | --- | --- | --- | --- |
| EXC-1003 | ₹12,50,000 | Missing in GL | RTGS/NWBKR52026120290849309/LOTUS PHARMA LTD | HX-007 Missing in GL (63%) | HX-009 Missing in GL (35%) | HX-040 Unknown / suspense (35%) | yes |
| EXC-1035 | ₹5,69,906.17 | Timing difference | NEFT DR UTR NWBKN26344920293 BHARAT STEEL WORKS LATE BATCH N24 | HX-015 Timing difference (58%) | HX-016 Timing difference (42%) | HX-013 Timing difference (36%) | yes |
| EXC-1025 | ₹5,60,000 | Duplicate posting | IMPS CR RRN 633334991139 DIVYA PILLAI | HX-028 Duplicate posting (67%) | HX-029 Duplicate posting (44%) | HX-030 Duplicate posting (44%) | yes |
| EXC-1027 | ₹4,87,857.14 | Duplicate posting | ATM SETTL REF NFS26120586968 | HX-029 Duplicate posting (87%) | HX-028 Duplicate posting (52%) | HX-030 Duplicate posting (49%) | yes |
| EXC-1001 | ₹4,75,000 | Unknown / suspense | BY CLG MISC CR | HX-003 Unknown / suspense (100%) | HX-004 Unknown / suspense (50%) | HX-005 Unknown / suspense (50%) | yes |
| EXC-1032 | ₹3,17,178.1 | Timing difference | NEFT DR UTR NWBKN26344263576 OM SAI CONSTRUCTIONS LATE BATCH N24 | HX-015 Timing difference (58%) | HX-016 Timing difference (42%) | HX-013 Timing difference (36%) | yes |
| EXC-1043 | ₹3,12,000 | Timing difference | IMPS CR RRN 634410550243 KAVYA TRADERS | HX-014 Timing difference (66%) | HX-013 Timing difference (58%) | HX-015 Timing difference (41%) | yes |
| EXC-1046 | ₹3,12,000 | Timing difference | IMPS MIMP551902 RRN 634410550243 | HX-014 Timing difference (81%) | HX-013 Timing difference (70%) | HX-015 Timing difference (53%) | yes |
| EXC-1004 | ₹3,00,000 | Unknown / suspense | NEFT CR - REMITTER DETAILS NOT AVAILABLE | HX-001 Unknown / suspense (89%) | HX-002 Unknown / suspense (61%) | HX-003 Unknown / suspense (47%) | yes |
| EXC-1002 | ₹2,15,000 | Missing in GL | UPI/633065659959/PAYTM/URBAN COMPANY | HX-008 Missing in GL (61%) | HX-009 Missing in GL (48%) | HX-011 Missing in GL (42%) | yes |

## 6. Assistant (rule-based mode)

Asked through the app's own state after loading the test files and running reconciliation (the demo layer adds the seeded assignments and pending approvals). Response time is the time to compute the answer in Node; no API key, so no network call.

**Q (Robin Malik): Why is the NEFT suspense account off?** — 1.0 ms

> **GL 2190 · NEFT Suspense** is off by **₹4,20,000 (₹4.2 L)** across 3 open items.
> Breakdown by likely cause:
> - Unknown / suspense: 3 items, ₹4.2 L
> 
> The largest is EXC-1004: ₹3,00,000.00 received on 05-Dec-2026 (6 days old) — Credit has no RRN/UTR and a vague narration (“NEFT CR - REMITTER DETAILS NOT AVAILABLE”) — parked in NEFT suspense (2190) until the remitter is identified.
> Suggested next step: Request remitter details from the sending bank; if unclaimed after 30 days, propose a write-off / transfer to unclaimed deposits.
> 
> Other items:
> - EXC-1008 · **₹85,000.00** · Unknown · 3d old — NEFT/CR/UNKNOWN REMITTER
> - EXC-1015 · **₹35,000.00** · Unknown · 1d old — NEFT INWARD MISC CREDIT

**Q (Robin Malik): What is breaching SLA?** — 0.3 ms

> **11** exceptions worth **₹33.3 L** are past the 3-day SLA; another 5 turn red within a day.
> Most exposed: RTGS (₹12.5 L), IMPS In (₹5.6 L), ATM (₹4.88 L).
> Largest breaches:
> - EXC-1003 · **₹12,50,000.00** · Missing in GL · 9d old — RTGS/NWBKR52026120290849309/LOTUS PHARMA L · Vikram Iyer
> - EXC-1025 · **₹5,60,000.00** · Duplicate · 12d old — IMPS CR RRN 633334991139 DIVYA PILLAI · Robin Malik
> - EXC-1027 · **₹4,87,857.14** · Duplicate · 6d old — ATM SETTL REF NFS26120586968 · Robin Malik
> - EXC-1001 · **₹4,75,000.00** · Unknown · 20d old — BY CLG MISC CR · Robin Malik
> - EXC-1004 · **₹3,00,000.00** · Unknown · 6d old — NEFT CR - REMITTER DETAILS NOT AVAILABLE · Robin Malik
> - EXC-1002 · **₹2,15,000.00** · Missing in GL · 15d old — UPI/633065659959/PAYTM/URBAN COMPANY · Robin Malik

**Q (Keshav Sharma): Who has the most open items?** — 0.2 ms

> **Robin Malik** has the most open items (**12**), 3.3× the team average of 3.6.
> - Robin Malik: 12 open
> - Meera Nair: 3 open
> - Arjun Mehta: 2 open
> - Vikram Iyer: 1 open
> - Ananya Rao: 0 open
> 
> 32 exceptions are unassigned — **Auto-assign** on the Operations dashboard balances them by skill and load.

**Q (Robin Malik): What is the match rate for UPI?** — 1.1 ms

> Match rate for **UPI Inward + UPI Outward** is **83.1%** (569 of 685 records).
> - 66 AI suggestions are waiting for a decision
> - 21 open exceptions worth ₹10.3 L
> 
> Biggest open items:
> - EXC-1002 · **₹2,15,000.00** · Missing in GL · 15d old — UPI/633065659959/PAYTM/URBAN COMPANY
> - EXC-1041 · **₹1,82,500.00** · Timing · 1d old — UPI CR RRN 634410550101 SWIGGY
> - EXC-1044 · **₹1,82,500.00** · Timing · 1d old — UPI MUPI771204 RRN 634410550101

**Q (Keshav Sharma): What is escalated to me?** — 0.3 ms

> **17** open exceptions worth **₹34.4 L** are escalated to you (L2).
> - EXC-1035 · **₹5,69,906.17** · L2 because amount ₹5.7 l ≥ ₹1 l · escalates to Pabitra (L3) in 6 days
> - EXC-1027 · **₹4,87,857.14** · L2 because age 6 d ≥ 3 d · escalates to Pabitra (L3) in 1 day
> - EXC-5001 · **₹3,42,500.00** · L2 because amount ₹3.42 l ≥ ₹1 l · escalates to Pabitra (L3) in 7 days
> - EXC-1032 · **₹3,17,178.10** · L2 because amount ₹3.17 l ≥ ₹1 l · escalates to Pabitra (L3) in 6 days
> - EXC-1043 · **₹3,12,000.00** · L2 because amount ₹3.12 l ≥ ₹1 l · escalates to Pabitra (L3) in 6 days
> - EXC-1046 · **₹3,12,000.00** · L2 because amount ₹3.12 l ≥ ₹1 l · escalates to Pabitra (L3) in 6 days
> 
> …and 11 more: open them all.

**Q (Robin Malik): Which files are late today?** — 0.2 ms

> **2** of 7 expected files are late or missing today:
> - **RuPay settlement report (NPCI RGCS)** (Card Settlement) · Missing — expected 10:00, 90 min overdue · EXC-5001
> - **NPCI IMPS settlement summary (NTSL)** (IMPS) · Late — expected 11:00, 30 min overdue · EXC-5002
> 
> The Workbench shows today's checklist with arrival times and row counts.

## 7. Ten-day simulated pilot

Ten business days, 11-Dec-2026 to 24-Dec-2026 (weekdays only). Each day is a fresh run of the seed generator with its own seed, volume varied by up to ±15% and each break type's frequency varied by ±25%. The engine's dates stay on the demo business date (10-Dec-2026) because the classifier's ageing is anchored to it; the day label only identifies the run.

- **Suggestions accepted** = share of the day's suggested matches and exception root-cause labels that agree with that day's ground truth (a stand-in for "an analyst would have accepted it").
- **Analyst hrs saved** = `(auto-matched rows × 30 s + correctly suggested items × 3 min) ÷ 3600`, counting each auto-matched file row once. Baseline assumptions from the interviews: ~40,000 transactions a day and ~60% of an analyst's day spent investigating. These sample days carry ~1,371 records, so at 40,000 a day the same rates would scale by roughly ×29; that scaling is not applied in the table.

| Day | Rows | Match rate | Suggestions accepted | Analyst hrs saved | Notes |
| --- | --- | --- | --- | --- | --- |
| 11-Dec-2026 | 473 | 84.7% | 93.3% | 17.1 | more timing difference, duplicate posting than usual |
| 14-Dec-2026 | 480 | 84.0% | 93.6% | 17.4 | more reversal on different date, timing difference than usual |
| 15-Dec-2026 | 429 | 83.8% | 93.0% | 15.6 | more one-to-many settlement than usual |
| 16-Dec-2026 | 401 | 81.1% | 93.4% | 15.2 | all planted breaks found, no false matches |
| 17-Dec-2026 | 421 | 81.3% | 93.7% | 16.1 | more unknown / suspense than usual |
| 18-Dec-2026 | 444 | 84.0% | 93.2% | 16.3 | all planted breaks found, no false matches |
| 21-Dec-2026 | 479 | 83.6% | 93.9% | 17.8 | more reference mismatch than usual |
| 22-Dec-2026 | 489 | 84.9% | 93.2% | 17.2 | more reversal on different date, unknown / suspense than usual |
| 23-Dec-2026 | 463 | 82.9% | 93.9% | 17.4 | more reference mismatch, unknown / suspense than usual |
| 24-Dec-2026 | 492 | 84.4% | 93.6% | 17.7 | all planted breaks found, no false matches |

Averages: 83.5% match rate, 93.5% suggestions accepted, 16.8 h saved per day, 100.0% break recall, 0.0 false matches and 31 ms runtime per day.

## Known issues

- **XLSX bank export is not read correctly.** `bank_statement_bank_format.xlsx` has a title row and a blank row above the headers. The upload code (`src/store/hooks.ts`, `readUpload`) takes the first row as the header row, so the columns come through as “Northwind Bank — Statement of Account 0012-NOSTRO-SETTL — 01-Dec-2026 to 10-Dec-2026”, “__EMPTY”, “__EMPTY_1”… and the mapper detects **Bank Statement** at 54% with required fields missing (Debit / Credit). It also has separate Debit / Credit columns, which the bank schema cannot express (it expects one amount column plus a DR/CR flag). Fix: skip leading title/blank rows before taking headers, and add a Debit/Credit → amount + direction transform.
- The planted three-way breaks are not one of the 8 record-level break types, so the classifier gives them the nearest label: Missing in GL, Timing difference, Unknown / suspense (10 flags). This is why precision for those types is below 100%. Arguably right for "switch + GL, no bank" (the bank credit may still arrive), but the three-way view is the better place to read them.
- Display bug in the escalation reason text: lakh amounts are printed lower-case (e.g. “amount ₹5.7 l ≥ ₹1 l” instead of “₹5.7 L ≥ ₹1 L”) in the assistant's “What is escalated to me?” answer, because `src/lib/assistant.ts` lower-cases the whole escalation reason. The Exceptions page shows the reason correctly.

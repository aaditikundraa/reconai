/** 42 resolved historical exceptions (fictional, Northwind Bank, Sep–Nov 2026) used for "similar past cases". */
import type { BreakType, ProcessCode } from "../types";

export interface PastCase {
  id: string;
  breakType: BreakType;
  process: ProcessCode;
  narration: string;
  amount: number;
  /** which proposal type re-applies this fix */
  action: "match" | "write_off";
  resolution: string;
  resolvedBy: string;
  approvedBy: string;
  resolvedOn: string;
  note: string;
}

type Row = [BreakType, ProcessCode, string, number, PastCase["action"], string, string, string, string];

const ROWS: Row[] = [
  // ---- unknown / suspense
  ["UNKNOWN_SUSPENSE", "NEFT_IN", "NEFT CR - REMITTER DETAILS NOT AVAILABLE - ICICI BANK", 250000, "match", "Matched after remitter confirmation", "robin", "2026-11-18", "Sending bank (ICICI) confirmed remitter Shree Balaji Traders via SFMS query; credited to current account and matched to the suspense entry."],
  ["UNKNOWN_SUSPENSE", "NEFT_IN", "NEFT/CR/UNKNOWN REMITTER", 92000, "match", "Matched after remitter confirmation", "ananya", "2026-11-05", "Raised SFMS query to remitting bank; beneficiary account number was mistyped by one digit. Re-credited and matched."],
  ["UNKNOWN_SUSPENSE", "CTS", "BY CLG MISC CR", 410000, "write_off", "Transferred to unclaimed deposits", "vikram", "2026-10-28", "No claimant after three follow-ups and 30 days in suspense. Moved to unclaimed deposits as per policy; Finance approved."],
  ["UNKNOWN_SUSPENSE", "NEFT_IN", "NEFT INWARD MISC CREDIT", 38000, "match", "Matched after remitter confirmation", "robin", "2026-10-14", "Remitter called the branch with the UTR; KYC verified and amount credited to the correct account."],
  ["UNKNOWN_SUSPENSE", "CTS", "CASH DEP ADJ CR", 11800, "write_off", "Written off — immaterial", "meera", "2026-09-30", "Branch cash adjustment with no documentation; under ₹25 K materiality. Written off with branch manager sign-off."],
  ["UNKNOWN_SUSPENSE", "NEFT_IN", "BY TRANSFER - DETAILS AWAITED", 7400, "write_off", "Written off — immaterial", "arjun", "2026-09-22", "Details never received; cost of investigation exceeded the amount. Written off after 45 days."],
  // ---- missing in GL
  ["MISSING_IN_GL", "RTGS", "RTGS/NWBKR52026 CR ACME INDUSTRIES", 1500000, "match", "GL entry passed, then matched", "robin", "2026-11-20", "Treasury ops forgot the GL posting for an RTGS inward. Passed JV with treasury approval and matched the bank line."],
  ["MISSING_IN_GL", "UPI_IN", "UPI/634 PAYTM MERCHANT COLLECTION", 46000, "match", "GL entry passed, then matched", "ananya", "2026-11-12", "UPI collection batch failed to post at the CBS end of day. Re-posted the batch; auto-matched on rerun."],
  ["MISSING_IN_GL", "IMPS_IN", "IMPS/P2A CREDIT", 120000, "match", "GL entry passed, then matched", "vikram", "2026-11-02", "IMPS inward GL interface dropped 14 records during a CBS patch. IT replayed the interface file; matched."],
  ["MISSING_IN_GL", "NEFT_OUT", "NEFT DR VENDOR PAYMENT", 315000, "match", "GL entry passed, then matched", "robin", "2026-10-19", "Vendor payment was sent from the treasury terminal without a GL voucher. Voucher raised retrospectively and matched."],
  ["MISSING_IN_GL", "ATM", "ATM SETTL NFS SETTLEMENT", 820000, "match", "GL entry passed, then matched", "meera", "2026-10-07", "NFS settlement GL posting was scheduled for T+1. Confirmed with the ATM team; matched next morning."],
  // ---- timing
  ["TIMING", "NEFT_IN", "NEFT CR UTR POSTED AFTER CUT-OFF", 64000, "match", "Matched with next-day statement", "robin", "2026-11-25", "Bank credited after the 19:00 statement cut-off; the line appeared on the T+1 statement and was matched with its GL entry."],
  ["TIMING", "UPI_IN", "UPI CR RRN SETTLEMENT T+1", 182000, "match", "Matched with next-day statement", "ananya", "2026-11-21", "NPCI settlement for the last UPI cycle reached the account at 00:20 on T+1. Matched with the T+1 statement; no action needed."],
  ["TIMING", "IMPS_IN", "IMPS CR RRN NEXT DAY", 310000, "match", "Matched with next-day statement", "vikram", "2026-11-09", "IMPS settlement for cycle 4 credited next morning. Matched on T+1; added note for NPCI cycle timings."],
  ["TIMING", "NEFT_OUT", "NEFT DR UTR GL POSTED T+1", 470000, "match", "Matched with next-day statement", "robin", "2026-10-30", "GL voucher dated next day due to the treasury batch job. Matched with one-day date tolerance after confirming the UTR."],
  ["TIMING", "VISA", "VISA SETTLEMENT BATCH DELAYED", 248000, "match", "Matched with next-day statement", "meera", "2026-10-16", "Visa batch credited a day late (bank holiday in the settlement bank's region). Matched on arrival."],
  ["TIMING", "CTS", "CTS RETURN CLEARING", 56000, "match", "Matched with next-day statement", "arjun", "2026-09-26", "Return clearing posted after the presentation session closed. Matched next day against the return memo."],
  // ---- reference mismatch
  ["REFERENCE_MISMATCH", "NEFT_IN", "NEFT CR UTR TRUNCATED IN NARRATION", 78000, "match", "Manual match — reference format", "robin", "2026-11-26", "Bank narration truncated the UTR to 16 characters; last 12 digits matched the GL voucher. Matched manually with evidence."],
  ["REFERENCE_MISMATCH", "UPI_OUT", "UPI DR RRN DIFFERENT FORMAT", 23500, "match", "Manual match — reference format", "ananya", "2026-11-15", "Switch carries the 12-digit RRN, bank narration the UPI txn id. Same customer, amount and minute — matched manually."],
  ["REFERENCE_MISMATCH", "IMPS_OUT", "IMPS DR REF MISSING", 99000, "match", "Manual match — reference format", "vikram", "2026-11-03", "Reference dropped by the payment gateway. Matched using beneficiary name, amount and timestamp; screenshot attached."],
  ["REFERENCE_MISMATCH", "NEFT_OUT", "NEFT DR REF CHANGED ON RETRY", 210000, "match", "Manual match — reference format", "robin", "2026-10-22", "Payment retried after a timeout and received a new UTR. Matched the retry UTR to the original GL voucher."],
  ["REFERENCE_MISMATCH", "RTGS", "RTGS CR UTR TYPO IN GL", 2400000, "match", "Manual match — reference format", "meera", "2026-10-09", "GL voucher had one transposed digit in the UTR. Corrected the voucher narration and matched; Finance informed."],
  // ---- amount difference
  ["AMOUNT_DIFF", "VISA", "VISA SETTLEMENT NET OF MDR", 142000, "match", "Matched with fee booking", "robin", "2026-11-24", "Difference equals MDR + 18% GST per the merchant fee schedule. Booked fee to 4105 and matched gross to net."],
  ["AMOUNT_DIFF", "RUPAY", "RUPAY SETTL FEES DEDUCTED", 58000, "match", "Matched with fee booking", "ananya", "2026-11-11", "RuPay interchange deducted at source. Fee booked to MDR income and matched."],
  ["AMOUNT_DIFF", "POS", "POS SETTLEMENT SHORT", 33000, "write_off", "Written off — rounding difference", "arjun", "2026-10-25", "₹3.40 rounding difference between acquirer file and GL. Written off as immaterial."],
  ["AMOUNT_DIFF", "NEFT_IN", "NEFT CR LESS BANK CHARGES", 49500, "match", "Matched with fee booking", "vikram", "2026-10-12", "Remitting bank deducted ₹500 correspondent charges. Charges booked and matched."],
  ["AMOUNT_DIFF", "BBPS", "BBPS SETTLEMENT COMMISSION", 76000, "match", "Matched with fee booking", "meera", "2026-09-29", "Biller commission netted off the BBPS settlement. Commission booked to 4110 and matched."],
  // ---- duplicate
  ["DUPLICATE", "IMPS_IN", "IMPS CR RRN DUPLICATE GL POSTING", 560000, "write_off", "Duplicate JV reversed", "robin", "2026-11-27", "Interface posted the same IMPS credit twice. Reversal JV of the duplicate approved; original kept matched."],
  ["DUPLICATE", "ATM", "ATM SETTL REF POSTED TWICE", 540000, "write_off", "Duplicate JV reversed", "vikram", "2026-11-13", "NFS settlement uploaded twice by the ATM team. Second voucher reversed with ATM head approval."],
  ["DUPLICATE", "NEFT_IN", "NEFT CR DUPLICATE CREDIT", 88000, "write_off", "Duplicate JV reversed", "ananya", "2026-10-31", "Duplicate GL credit after a manual re-key. Reversed and the maker retrained on the interface checks."],
  ["DUPLICATE", "UPI_IN", "UPI CR DUPLICATE SWITCH RECORD", 12000, "write_off", "Duplicate JV reversed", "arjun", "2026-10-03", "Switch sent the same RRN twice after a timeout. Duplicate GL entry reversed; NPCI confirmed single settlement."],
  // ---- one-to-many
  ["ONE_TO_MANY", "VISA", "VISA SETTLEMENT BATCH MULTIPLE MERCHANTS", 615000, "match", "Grouped batch match", "robin", "2026-11-19", "One bank credit covered 9 merchant lines from batch VS1118. Grouped by batch id; amounts net of fees tied out."],
  ["ONE_TO_MANY", "RUPAY", "RUPAY SETTL BATCH", 290000, "match", "Grouped batch match", "meera", "2026-11-06", "RuPay batch split across 5 settlement lines. Subset of lines identified and matched as one group."],
  ["ONE_TO_MANY", "NACH", "NACH DEBIT BULK FILE", 1250000, "match", "Grouped batch match", "vikram", "2026-10-18", "One NACH debit for 230 mandates. Matched to the bulk file total; per-mandate detail attached."],
  // ---- reversal
  ["REVERSAL", "UPI_OUT", "UPI DR REVERSAL", 15500, "match", "Paired original with reversal", "ananya", "2026-11-23", "Failed UPI debit auto-reversed by the switch within 2 hours. Paired the debit and the reversal credit; net nil."],
  ["REVERSAL", "IMPS_OUT", "IMPS DR RETURN BENEFICIARY ACCOUNT CLOSED", 67000, "match", "Paired original with reversal", "robin", "2026-11-08", "Beneficiary account closed; IMPS returned. Paired outward debit and return credit and informed the customer."],
  ["REVERSAL", "NEFT_OUT", "NEFT RETURN INVALID ACCOUNT", 145000, "match", "Paired original with reversal", "vikram", "2026-10-21", "NEFT returned for invalid account number on T+1. Paired and closed; customer re-initiated."],
  ["REVERSAL", "ATM", "ATM REVERSAL CASH NOT DISPENSED", 10000, "match", "Paired original with reversal", "arjun", "2026-10-05", "Cash not dispensed; NFS chargeback auto-credited. Paired debit and reversal."],
  ["REVERSAL", "AEPS", "AEPS TXN REVERSED", 4500, "write_off", "Written off — immaterial", "meera", "2026-09-24", "Reversal never received from the AePS switch; amount below threshold. Written off after the 30-day dispute window."],
  ["UNKNOWN_SUSPENSE", "RTGS", "RTGS CR REMITTER NAME MISSING", 3000000, "match", "Matched after remitter confirmation", "robin", "2026-09-19", "Large RTGS without remitter details. Treasury confirmed it was an inter-bank placement maturity; matched to the deal ticket."],
  // ---- source file not received
  ["FILE_NOT_RECEIVED", "RUPAY", "RuPay settlement report (NPCI RGCS) not received - expected 10:00", 318000, "match", "File resent by NPCI, then matched", "robin", "2026-11-12", "RGCS drop failed on NPCI's side. Raised a ticket on the NPCI portal at 11:05; file resent at 12:40, loaded and all settlement lines matched before cut-off."],
  ["FILE_NOT_RECEIVED", "IMPS_IN", "NPCI IMPS settlement summary (NTSL) not received - expected 11:00", 1720000, "match", "File received late, then matched", "ananya", "2026-10-21", "NTSL delayed by NPCI cycle overrun. Waited for the 13:00 cycle as advised by the switch team; loaded the file and matched. No write-off needed."],
];

export const PAST_CASES: PastCase[] = ROWS.map(([breakType, process, narration, amount, action, resolution, resolvedBy, resolvedOn, note], i) => ({
  id: `HX-${String(i + 1).padStart(3, "0")}`,
  breakType,
  process,
  narration,
  amount,
  action,
  resolution,
  resolvedBy,
  approvedBy: amount > 100000 && action === "write_off" ? "pabitra" : "keshav",
  resolvedOn,
  note,
}));

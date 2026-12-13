/** "Today's files": which source files each process expects, when, and whether they arrived. Pure functions. */
import type { ProcessCode, ReconException, ReconId, SourceKind, Txn, UploadedFile } from "./types";
import { BUSINESS_DATE, SIM_NOW_MINUTES } from "./constants";

export type FileStatus = "Received" | "Late" | "Missing" | "Format changed";

export interface ExpectedFile {
  id: string;
  name: string;
  processLabel: string;
  process: ProcessCode;
  reconId: ReconId;
  /** loaded through the Workbench; otherwise it is a report that only arrives on the SFTP drop */
  source?: SourceKind;
  expected: number; // minutes after midnight, T+1
  /** simulated SFTP arrival (minutes), null = not arrived */
  arrival: number | null;
  rows: number | null;
  /** typical value carried by the file, used for the exception when it does not arrive */
  typicalValue: number;
}

/** A file not received within this many minutes of its expected time is Missing; before that it is Late. */
export const MISSING_AFTER_MIN = 60;
/** A file arriving more than this many minutes after its expected time counts as Late. */
export const LATE_GRACE_MIN = 15;

export const EXPECTED_FILES: ExpectedFile[] = [
  { id: "FILE-BANK", name: "Bank statement (CBS end-of-day)", processLabel: "All processes", process: "NEFT_IN", reconId: "BANK_GL", source: "bank", expected: 7 * 60, arrival: 6 * 60 + 52, rows: null, typicalValue: 0 },
  { id: "FILE-SWITCH", name: "NPCI switch file (UPI + IMPS)", processLabel: "UPI Inward · IMPS", process: "UPI_IN", reconId: "SWITCH_BANK", source: "switch", expected: 6 * 60 + 30, arrival: 6 * 60 + 41, rows: null, typicalValue: 0 },
  { id: "FILE-GL", name: "Finacle GL extract", processLabel: "All processes", process: "NEFT_IN", reconId: "BANK_GL", source: "gl", expected: 8 * 60, arrival: 7 * 60 + 55, rows: null, typicalValue: 0 },
  { id: "FILE-VISA", name: "Visa settlement report", processLabel: "Card Settlement", process: "VISA", reconId: "CARD_BANK", source: "card", expected: 9 * 60, arrival: 9 * 60 + 4, rows: null, typicalValue: 0 },
  { id: "FILE-RUPAY", name: "RuPay settlement report (NPCI RGCS)", processLabel: "Card Settlement", process: "RUPAY", reconId: "CARD_BANK", expected: 10 * 60, arrival: null, rows: null, typicalValue: 342500 },
  { id: "FILE-IMPS-NTSL", name: "NPCI IMPS settlement summary (NTSL)", processLabel: "IMPS", process: "IMPS_IN", reconId: "SWITCH_BANK", expected: 11 * 60, arrival: null, rows: null, typicalValue: 1864000 },
  { id: "FILE-NACH", name: "NACH debit response file", processLabel: "NACH Debits", process: "NACH", reconId: "BANK_GL", expected: 8 * 60 + 30, arrival: 8 * 60 + 26, rows: 231, typicalValue: 0 },
];

export interface FileRow extends ExpectedFile {
  status: FileStatus;
  loaded?: UploadedFile;
  note: string;
}

/** A switch file whose columns had to be remapped (e.g. switch_file_v2_changed_format.csv). */
export const isFormatChanged = (f?: UploadedFile) => !!f && (f.renamedColumns.length > 0 || /changed_format/i.test(f.name));

export function fileChecklist(files: Partial<Record<SourceKind, UploadedFile>>, now = SIM_NOW_MINUTES): FileRow[] {
  return EXPECTED_FILES.map((f) => {
    const loaded = f.source ? files[f.source] : undefined;
    const rows = loaded?.rows ?? f.rows;
    if (f.arrival === null) {
      const overdue = now - f.expected;
      const status: FileStatus = overdue > MISSING_AFTER_MIN ? "Missing" : "Late";
      return { ...f, rows, loaded, status, note: overdue > 0 ? `${overdue} min overdue` : "not due yet" };
    }
    if (isFormatChanged(loaded)) return { ...f, rows, loaded, status: "Format changed", note: `${loaded!.renamedColumns.length} columns renamed — auto-mapped` };
    const late = f.arrival - f.expected;
    if (late > LATE_GRACE_MIN) return { ...f, rows, loaded, status: "Late", note: `arrived ${late} min late` };
    return { ...f, rows, loaded, status: "Received", note: loaded ? "loaded and mapped" : f.source ? "on SFTP — not loaded yet" : "received" };
  });
}

/** Exceptions raised for files that are late or missing (root cause: source file not received). */
export function fileExceptions(rows: FileRow[], nextId: () => string): ReconException[] {
  return rows
    .filter((r) => r.arrival === null && (r.status === "Missing" || r.status === "Late"))
    .map((r) => ({
      id: nextId(),
      reconId: r.reconId,
      txnId: r.id,
      process: r.process,
      amount: r.typicalValue,
      glAccount: r.process === "RUPAY" ? "2201" : r.process === "IMPS_IN" ? "2103" : "2999",
      rootCause: {
        type: "FILE_NOT_RECEIVED" as const,
        confidence: 99,
        reason: `${r.name} was expected by ${hm(r.expected)} on ${BUSINESS_DATE === "2026-12-10" ? "T+1" : "today"} and has not arrived (${r.note}). Everything it settles stays unmatched until it does — value shown is the 30-day average.`,
      },
      suggestedFix: r.status === "Missing" ? "Call the NPCI/scheme desk for a resend, then load the file from the Workbench; escalate to the Ops Manager if not received by cut-off." : "Wait for the file until the missing threshold; re-check the SFTP drop and ask the switch team for an ETA.",
      ageDays: 0,
      status: "open" as const,
      notes: [],
      attachments: [],
      complexity: 1 as const,
    }));
}

export const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Placeholder records so a file-level exception can be shown like any other (narration, reference, date). */
export const FILE_TXNS: Record<string, Txn> = Object.fromEntries(
  EXPECTED_FILES.filter((f) => f.arrival === null).map((f) => [
    f.id,
    {
      id: f.id,
      source: f.process === "RUPAY" ? "card" : "switch",
      row: 0,
      date: BUSINESS_DATE,
      amount: f.typicalValue,
      ref: f.id,
      text: `${f.name} not received — expected ${hm(f.expected)}`,
      process: f.process,
    } satisfies Txn,
  ]),
);

export const isFileException = (txnId: string) => txnId in FILE_TXNS;

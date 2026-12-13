import type { BreakType, ProcessCode, ReconId, SourceKind, User } from "./types";

/** The business day being reconciled (T) and the day the demo is "today" (T+1). Fixed so the demo is deterministic. */
export const BUSINESS_DATE = "2026-12-10";
export const AS_OF_DATE = "2026-12-11";
/** Simulated wall-clock time on AS_OF_DATE used for ETA-to-cut-off calculations. */
export const SIM_NOW_MINUTES = 11 * 60 + 30; // 11:30 IST

export const SLA_DAYS = 3;
export const AUTO_MATCH_THRESHOLD = 95;
export const HIGH_RISK_AMOUNT = 100000; // ₹1 L
export const LOW_CONFIDENCE = 80;
export const FINANCE_WRITE_OFF_LIMIT = 100000; // write-offs above ₹1 L need Finance Controller

export const BANK_NAME = "Northwind Bank";

export interface ProcessInfo {
  code: ProcessCode;
  name: string;
  short: string;
  gl: string;
  cutoff: number; // minutes after midnight on T+1 by which recon must be complete
}

export const PROCESSES: ProcessInfo[] = [
  { code: "UPI_IN", name: "UPI Inward", short: "UPI In", gl: "2101", cutoff: 17 * 60 },
  { code: "UPI_OUT", name: "UPI Outward", short: "UPI Out", gl: "2102", cutoff: 17 * 60 },
  { code: "IMPS_IN", name: "IMPS Inward", short: "IMPS In", gl: "2103", cutoff: 16 * 60 },
  { code: "IMPS_OUT", name: "IMPS Outward", short: "IMPS Out", gl: "2104", cutoff: 16 * 60 },
  { code: "NEFT_IN", name: "NEFT Inward", short: "NEFT In", gl: "2105", cutoff: 15 * 60 },
  { code: "NEFT_OUT", name: "NEFT Outward", short: "NEFT Out", gl: "2106", cutoff: 15 * 60 },
  { code: "RTGS", name: "RTGS", short: "RTGS", gl: "2107", cutoff: 13 * 60 },
  { code: "RUPAY", name: "RuPay Card Settlement", short: "RuPay", gl: "2201", cutoff: 18 * 60 },
  { code: "VISA", name: "Visa Card Settlement", short: "Visa", gl: "2202", cutoff: 18 * 60 },
  { code: "ATM", name: "ATM Network (NFS)", short: "ATM", gl: "2301", cutoff: 14 * 60 },
  { code: "POS", name: "POS Acquiring", short: "POS", gl: "2302", cutoff: 18 * 60 },
  { code: "NACH", name: "NACH Debits", short: "NACH", gl: "2401", cutoff: 14 * 60 },
  { code: "CTS", name: "Cheque Clearing (CTS)", short: "CTS", gl: "2402", cutoff: 12 * 60 + 30 },
  { code: "BBPS", name: "Bill Payments (BBPS)", short: "BBPS", gl: "2501", cutoff: 17 * 60 },
  { code: "AEPS", name: "Aadhaar Pay (AePS)", short: "AePS", gl: "2502", cutoff: 16 * 60 },
];

export const PROCESS_MAP: Record<ProcessCode, ProcessInfo> = Object.fromEntries(PROCESSES.map((p) => [p.code, p])) as Record<
  ProcessCode,
  ProcessInfo
>;

export const SUSPENSE_GL = "2190";
export const GENERAL_SUSPENSE_GL = "2999";

export const GL_ACCOUNTS: Record<string, string> = {
  "2101": "UPI Inward Settlement",
  "2102": "UPI Outward Settlement",
  "2103": "IMPS Inward Settlement",
  "2104": "IMPS Outward Settlement",
  "2105": "NEFT Inward Settlement",
  "2106": "NEFT Outward Settlement",
  "2107": "RTGS Settlement",
  "2190": "NEFT Suspense",
  "2201": "RuPay Settlement Receivable",
  "2202": "Visa Settlement Receivable",
  "2301": "ATM Network Settlement",
  "2302": "POS Acquiring Settlement",
  "2401": "NACH Clearing",
  "2402": "CTS Clearing",
  "2501": "BBPS Settlement",
  "2502": "AePS Settlement",
  "2999": "General Suspense",
};

export const SOURCE_LABEL: Record<SourceKind, string> = {
  bank: "Bank Statement",
  switch: "Switch File",
  gl: "General Ledger",
  card: "Card Settlement",
};

export const RECON_LABEL: Record<ReconId, string> = {
  BANK_GL: "Bank ↔ General Ledger",
  SWITCH_BANK: "Switch ↔ Bank",
  CARD_BANK: "Bank ↔ Card Settlement",
};

export const BREAK_INFO: Record<BreakType, { label: string; short: string; color: string; finance: string }> = {
  REFERENCE_MISMATCH: { label: "Reference mismatch", short: "Ref mismatch", color: "#6366f1", finance: "Wrong posting" },
  ONE_TO_MANY: { label: "One-to-many settlement", short: "One-to-many", color: "#0ea5e9", finance: "Missing settlement" },
  REVERSAL: { label: "Reversal on different date", short: "Reversal", color: "#a855f7", finance: "Timing" },
  TIMING: { label: "Timing difference", short: "Timing", color: "#14b8a6", finance: "Timing" },
  MISSING_IN_GL: { label: "Missing in GL", short: "Missing in GL", color: "#f97316", finance: "Missing settlement" },
  DUPLICATE: { label: "Duplicate posting", short: "Duplicate", color: "#ef4444", finance: "Wrong posting" },
  AMOUNT_DIFF: { label: "Amount difference (fees/GST)", short: "Amount diff", color: "#eab308", finance: "Wrong posting" },
  UNKNOWN_SUSPENSE: { label: "Unknown / suspense", short: "Unknown", color: "#64748b", finance: "Unknown" },
  FILE_NOT_RECEIVED: { label: "Source file not received", short: "File missing", color: "#be185d", finance: "Missing settlement" },
};

/** Break types found on individual records (FILE_NOT_RECEIVED is raised per file, not per record). */
export const RECORD_BREAK_TYPES = (Object.keys(BREAK_INFO) as BreakType[]).filter((t) => t !== "FILE_NOT_RECEIVED");

export const BREAK_TYPES = Object.keys(BREAK_INFO) as BreakType[];

export const USERS: User[] = [
  {
    id: "robin",
    name: "Robin Malik",
    initials: "RM",
    role: "analyst",
    title: "Reconciliation Analyst",
    color: "from-indigo-500 to-violet-500",
    canLogin: true,
    skills: { UPI_IN: 0.9, UPI_OUT: 0.9, IMPS_IN: 0.8, IMPS_OUT: 0.8, NEFT_IN: 0.7, NEFT_OUT: 0.7, RTGS: 0.6, RUPAY: 0.5, VISA: 0.5, ATM: 0.6, POS: 0.5, NACH: 0.4, CTS: 0.4, BBPS: 0.6, AEPS: 0.5 },
    capacity: 18,
  },
  {
    id: "keshav",
    name: "Keshav Sharma",
    initials: "KS",
    role: "manager",
    title: "Recon / Ops Manager",
    color: "from-teal-500 to-emerald-500",
    canLogin: true,
  },
  {
    id: "pabitra",
    name: "Pabitra Sen",
    initials: "PS",
    role: "controller",
    title: "Finance Controller",
    color: "from-amber-500 to-orange-500",
    canLogin: true,
  },
  {
    id: "ananya",
    name: "Ananya Rao",
    initials: "AR",
    role: "analyst",
    title: "Senior Analyst · Cards",
    color: "from-sky-500 to-cyan-500",
    canLogin: false,
    skills: { RUPAY: 0.95, VISA: 0.95, POS: 0.9, ATM: 0.8, UPI_IN: 0.6, UPI_OUT: 0.6, IMPS_IN: 0.5, IMPS_OUT: 0.5, NEFT_IN: 0.4, NEFT_OUT: 0.4, RTGS: 0.4, NACH: 0.5, CTS: 0.3, BBPS: 0.5, AEPS: 0.6 },
    capacity: 16,
  },
  {
    id: "vikram",
    name: "Vikram Iyer",
    initials: "VI",
    role: "analyst",
    title: "Senior Analyst · Payments",
    color: "from-rose-500 to-pink-500",
    canLogin: false,
    skills: { NEFT_IN: 0.95, NEFT_OUT: 0.95, RTGS: 0.95, NACH: 0.85, CTS: 0.85, UPI_IN: 0.6, UPI_OUT: 0.6, IMPS_IN: 0.7, IMPS_OUT: 0.7, RUPAY: 0.3, VISA: 0.3, ATM: 0.4, POS: 0.3, BBPS: 0.6, AEPS: 0.5 },
    capacity: 16,
  },
  {
    id: "meera",
    name: "Meera Nair",
    initials: "MN",
    role: "analyst",
    title: "Analyst · Digital",
    color: "from-lime-500 to-green-500",
    canLogin: false,
    skills: { UPI_IN: 0.85, UPI_OUT: 0.85, IMPS_IN: 0.85, IMPS_OUT: 0.85, BBPS: 0.9, AEPS: 0.85, NEFT_IN: 0.5, NEFT_OUT: 0.5, RTGS: 0.3, RUPAY: 0.4, VISA: 0.4, ATM: 0.5, POS: 0.4, NACH: 0.4, CTS: 0.3 },
    capacity: 14,
  },
  {
    id: "arjun",
    name: "Arjun Mehta",
    initials: "AM",
    role: "analyst",
    title: "Junior Analyst",
    color: "from-fuchsia-500 to-purple-500",
    canLogin: false,
    skills: { UPI_IN: 0.6, UPI_OUT: 0.6, IMPS_IN: 0.6, IMPS_OUT: 0.6, ATM: 0.6, POS: 0.5, BBPS: 0.6, AEPS: 0.5, NEFT_IN: 0.4, NEFT_OUT: 0.4, RTGS: 0.2, RUPAY: 0.4, VISA: 0.4, NACH: 0.4, CTS: 0.3 },
    capacity: 12,
  },
];

export const USER_MAP: Record<string, User> = Object.fromEntries(USERS.map((u) => [u.id, u]));
export const ANALYSTS = USERS.filter((u) => u.role === "analyst");

export function userName(id: string | undefined): string {
  if (!id) return "Unassigned";
  if (id === "system") return "ReconAI (system)";
  return USER_MAP[id]?.name ?? id;
}

export const ROLE_LABEL: Record<string, string> = {
  analyst: "Analyst (maker)",
  manager: "Manager (checker)",
  controller: "Finance Controller",
  system: "System",
};

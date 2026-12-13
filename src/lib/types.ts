// Core data model for ReconAI. All business logic in src/lib works on these types.

export type SourceKind = "bank" | "switch" | "gl" | "card";
export type DrCr = "DR" | "CR";

export type ProcessCode =
  | "UPI_IN"
  | "UPI_OUT"
  | "IMPS_IN"
  | "IMPS_OUT"
  | "NEFT_IN"
  | "NEFT_OUT"
  | "RTGS"
  | "RUPAY"
  | "VISA"
  | "ATM"
  | "POS"
  | "NACH"
  | "CTS"
  | "BBPS"
  | "AEPS";

/** A normalised transaction record from any source file. */
export interface Txn {
  id: string; // e.g. BNK-0001
  source: SourceKind;
  row: number; // 1-based row in source file
  date: string; // ISO yyyy-mm-dd used for matching (bank: value date, gl: posting, switch: txn date, card: settlement)
  bookDate?: string; // bank txn_date when different from value date
  amount: number; // positive rupees (net for card)
  drCr?: DrCr; // undefined for sources without direction (switch/card)
  ref: string; // primary reference (bank_ref / rrn / voucher-ref / batch_id)
  altRef?: string; // UTR for switch, voucher_no for GL
  text: string; // narration / description
  process: ProcessCode;
  glAccount?: string;
  merchantId?: string;
  status?: string; // switch status
  gross?: number;
  fees?: number;
}

export type ReconId = "BANK_GL" | "SWITCH_BANK" | "CARD_BANK";

export type MatchPass = "exact" | "fuzzy_ref" | "amount_date" | "custom_rule" | "one_to_many" | "reversal" | "manual";

export type BreakType =
  | "REFERENCE_MISMATCH"
  | "ONE_TO_MANY"
  | "REVERSAL"
  | "TIMING"
  | "MISSING_IN_GL"
  | "DUPLICATE"
  | "AMOUNT_DIFF"
  | "UNKNOWN_SUSPENSE"
  | "FILE_NOT_RECEIVED";

export type MatchStatus = "auto" | "suggested" | "pending_approval" | "accepted" | "rejected" | "rolled_back";

export interface Match {
  id: string;
  reconId: ReconId;
  aIds: string[];
  bIds: string[];
  pass: MatchPass;
  confidence: number; // 0..100
  status: MatchStatus;
  breakType?: BreakType;
  ruleId?: string;
  /** the reconciliation run that produced it (manual matches have none) */
  runId?: string;
}

export type FieldResult = "match" | "partial" | "mismatch" | "na";

export interface FieldScore {
  field: "Amount" | "Reference" | "Date" | "Direction" | "Process";
  aValue: string;
  bValue: string;
  result: FieldResult;
  weight: number;
  points: number;
  note: string;
}

export type SlaStatus = "green" | "amber" | "red";

export type ExceptionStatus = "open" | "investigating" | "proposed" | "resolved" | "written_off";

export interface Note {
  id: string;
  author: string;
  at: string; // ISO datetime
  text: string;
}

export interface RootCause {
  type: BreakType;
  confidence: number;
  reason: string;
}

export interface ReconException {
  id: string; // EXC-1001
  reconId: ReconId;
  txnId: string; // the unmatched record
  process: ProcessCode;
  amount: number;
  glAccount: string;
  rootCause: RootCause;
  suggestedFix: string;
  ageDays: number;
  assignee?: string; // user id
  status: ExceptionStatus;
  notes: Note[];
  attachments: string[];
  complexity: 1 | 2 | 3;
}

export type ProposalType = "match" | "write_off" | "rule" | "run_rollback" | "escalation_matrix" | "process";
export type ProposalStatus = "pending" | "pending_finance" | "approved" | "rejected";

export interface Proposal {
  id: string; // APR-2001
  type: ProposalType;
  maker: string; // user id
  createdAt: string;
  reason: string;
  amount: number;
  confidence?: number; // AI confidence for match proposals
  matchId?: string;
  exceptionIds: string[];
  ruleId?: string;
  ruleVersion?: number;
  runId?: string;
  /** JSON payload for configuration proposals (escalation matrix, process definitions) */
  payload?: string;
  status: ProposalStatus;
  approvals: { by: string; at: string; stage: "checker" | "finance" }[];
  rejection?: { by: string; at: string; reason: string };
  description: string;
}

export type Role = "analyst" | "manager" | "controller";

export interface User {
  id: string;
  name: string;
  initials: string;
  role: Role;
  title: string;
  color: string; // tailwind gradient classes
  canLogin: boolean;
  skills?: Partial<Record<ProcessCode, number>>; // 0..1
  capacity?: number;
}

export interface AuditEntry {
  id: string;
  seq: number;
  at: string;
  actor: string; // user id or 'system'
  role: string;
  action: string;
  entityType: "exception" | "match" | "proposal" | "rule" | "file" | "run" | "system" | "assignment";
  entityId: string;
  before?: string;
  after?: string;
  reason?: string;
}

export type RuleField = "amount" | "date" | "reference";
export type RuleOperator = "within" | "equals" | "contains";

export interface RuleCondition {
  field: RuleField;
  operator: RuleOperator;
  tolerance: number; // ₹ for amount, days for date, min chars for contains
}

export interface RuleVersion {
  version: number;
  conditions: RuleCondition[];
  process: ProcessCode | "ALL";
  confidence: number;
  createdBy: string;
  createdAt: string;
  note: string;
  backtest?: BacktestResult;
}

export type RuleState = "draft" | "pending" | "live" | "retired";

export interface MatchingRule {
  id: string;
  name: string;
  state: RuleState;
  currentVersion: number; // version being edited / proposed
  liveVersion?: number; // version that is live
  versions: RuleVersion[];
}

export interface BacktestResult {
  extraMatches: number;
  falseMatches: number;
  precision: number;
  beforeRate: number;
  afterRate: number;
  days: { date: string; before: number; after: number }[];
  ranAt: string;
}

export interface StandardField {
  key: string;
  label: string;
}

export interface ColumnMapping {
  column: string;
  field: string; // standard field key or "ignore"
  confidence: number;
  reason: string;
}

export interface MappingResult {
  source: SourceKind;
  sourceConfidence: number;
  label: string;
  mappings: ColumnMapping[];
  renamedColumns: string[];
  reordered: boolean;
  usedTemplate: boolean;
}

export interface UploadedFile {
  name: string;
  source: SourceKind;
  rows: number;
  mapping: ColumnMapping[];
  renamedColumns: string[];
  reordered: boolean;
  loadedAt: string;
}

export interface RunSummary {
  ranAt: string;
  durationMs: number;
  totalRecords: number;
  autoMatched: number;
  suggested: number;
  exceptions: number;
  matchRate: number;
  autoRate: number;
  byPass: Record<string, number>;
  byRecon: Record<ReconId, { matched: number; total: number }>;
}

export type RunStatus = "active" | "superseded" | "rollback_pending" | "rolled_back";

export interface RunRecord {
  id: string; // RUN-0412
  ranAt: string;
  by: string; // user id or "system"
  businessDate: string;
  stats: { totalRecords: number; matched: number; autoMatched: number; suggested: number; exceptions: number; matchRate: number; autoRate: number };
  status: RunStatus;
  /** runs of closed business days are read-only */
  dayClosed?: boolean;
  rerunOf?: string;
  rollback?: { proposalId: string; reason: string; requestedBy: string; requestedAt: string; approvedBy?: string; approvedAt?: string; matchesReleased?: number; exceptionsRaised?: number };
}

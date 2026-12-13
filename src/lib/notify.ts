/** Notification + simulated e-mail builders (pure). The store decides when to raise them. */
import type { ReconException } from "./types";
import { BREAK_INFO, GL_ACCOUNTS, PROCESS_MAP, USER_MAP, userName } from "./constants";
import { inr } from "./format";

export type NotificationKind = "escalation" | "suspense" | "approval" | "decision" | "file";

export interface AppNotification {
  id: string;
  to: string;
  at: string;
  kind: NotificationKind;
  title: string;
  body: string;
  /** in-app route, e.g. /exceptions?open=EXC-1004 */
  link?: string;
  excId?: string;
  read: boolean;
  emailId?: string;
}

export interface OutboxEmail {
  id: string;
  to: string;
  toAddress: string;
  at: string;
  kind: NotificationKind;
  subject: string;
  greeting: string;
  intro: string;
  table: { head: string[]; rows: string[][] };
  cta?: { label: string; link: string };
  footer: string;
}

export const KIND_LABEL: Record<NotificationKind, string> = {
  escalation: "Escalation",
  suspense: "Suspense ≥ ₹1 L",
  approval: "Approval waiting",
  decision: "Decision on your proposal",
  file: "Source file",
};

/** Fictional mailbox on a reserved example domain. */
export const mailbox = (userId: string) => `${userId}@northwind-bank.example`;

export const excLink = (id: string) => `/exceptions?open=${id}`;

export function exceptionRows(list: ReconException[]): string[][] {
  return list.map((e) => [e.id, PROCESS_MAP[e.process]?.short ?? e.process, inr(e.amount), BREAK_INFO[e.rootCause.type]?.label ?? e.rootCause.type, `${e.ageDays} d`, `${e.glAccount} ${GL_ACCOUNTS[e.glAccount] ?? ""}`.trim()]);
}
export const EXC_HEAD = ["Exception", "Process", "Amount", "Root cause", "Age", "GL"];

export function emailFor(n: Omit<AppNotification, "id" | "read" | "emailId">, table: OutboxEmail["table"], id: string): OutboxEmail {
  const first = USER_MAP[n.to]?.name.split(" ")[0] ?? userName(n.to);
  return {
    id,
    to: n.to,
    toAddress: mailbox(n.to),
    at: n.at,
    kind: n.kind,
    subject: `[ReconAI] ${n.title}`,
    greeting: `Hi ${first},`,
    intro: n.body,
    table,
    cta: n.link ? { label: n.excId ? `View exception ${n.excId}` : "Open in ReconAI", link: n.link } : undefined,
    footer: "Sent by ReconAI for Northwind Bank reconciliation operations. You get this because of the escalation matrix and your approval role. Simulated — no e-mail is actually sent.",
  };
}

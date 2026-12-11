/** Month-end close pack: CSV and PDF exports for the Finance Controller. */
import type { AuditEntry, Proposal, ReconException, RunSummary } from "./types";
import { BANK_NAME, BREAK_INFO, GL_ACCOUNTS, PROCESS_MAP, userName } from "./constants";
import { glBalances } from "./metrics";
import { fmtDate, fmtDateTime } from "./format";
import type { CloseReadiness } from "./finance";

const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** Standard PDF fonts only cover Latin-1: swap the few symbols we use. */
const a = (v: unknown) => String(v ?? "").replace(/₹/g, "Rs ").replace(/→/g, "->").replace(/≥/g, ">=").replace(/±/g, "+/-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/·/g, "|").replace(/−/g, "-");
const rowsA = (rows: unknown[][]) => rows.map((r) => r.map(a));

export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n");

/** Plain ASCII amounts for the PDF (standard PDF fonts have no ₹ glyph). */
function rs(n: number) {
  const neg = n < 0;
  const [i, d] = Math.abs(n).toFixed(2).split(".");
  const last3 = i.slice(-3);
  const rest = i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}Rs ${rest ? rest + "," : ""}${last3}.${d}`;
}

export function closePackCsv(exceptions: ReconException[]): string {
  const rows: unknown[][] = [["GL account", "GL name", "Exception", "Process", "Amount (INR)", "Age (days)", "Root cause", "Status", "Assignee", "Suggested fix"]];
  for (const g of glBalances(exceptions)) {
    for (const e of g.items) rows.push([g.gl, GL_ACCOUNTS[g.gl] ?? g.gl, e.id, PROCESS_MAP[e.process].name, e.amount.toFixed(2), e.ageDays, BREAK_INFO[e.rootCause.type].label, e.status, userName(e.assignee), e.suggestedFix]);
  }
  return toCsv(rows);
}

export async function closePackPdf(opts: { exceptions: ReconException[]; proposals: Proposal[]; audit: AuditEntry[]; summary?: RunSummary; readiness: CloseReadiness; preparedBy: string }) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const indigo: [number, number, number] = [79, 70, 229];

  doc.setFillColor(...indigo);
  doc.rect(0, 0, W, 70, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text("ReconAI - Month-end close pack", 40, 32);
  doc.setFontSize(10);
  doc.text(a(`${BANK_NAME} · Business date ${fmtDate("2026-12-10")} · Generated ${fmtDateTime(new Date().toISOString())} by ${opts.preparedBy}`), 40, 52);

  doc.setTextColor(20, 20, 30);
  doc.setFontSize(12);
  const r = opts.readiness;
  doc.text(`Close readiness: ${r.pct}%  |  Day ${r.day} of ${r.target} target  |  ${r.blockers.length} blockers`, 40, 98);
  if (opts.summary) {
    doc.setFontSize(10);
    doc.text(
      `Records ${opts.summary.totalRecords}  |  Match rate ${opts.summary.matchRate.toFixed(1)}%  |  Auto-matched ${opts.summary.autoMatched}  |  Open exceptions ${opts.summary.exceptions}`,
      40,
      116,
    );
  }

  autoTable(doc, {
    startY: 132,
    head: [["Close check", "Status", "Detail"]],
    body: rowsA(r.checks.map((c) => [c.label, c.done ? "Done" : "Open", c.detail])),
    headStyles: { fillColor: indigo },
    styles: { fontSize: 9 },
  });

  const balances = glBalances(opts.exceptions);
  autoTable(doc, {
    head: [["GL", "Account", "Unreconciled", "Items", "Oldest (d)", "Main cause", "Status"]],
    body: rowsA(balances.map((g) => [g.gl, GL_ACCOUNTS[g.gl] ?? g.gl, rs(g.amount), g.count, g.oldest, g.cause, g.status])),
    foot: [["", "Total", rs(balances.reduce((a, g) => a + g.amount, 0)), balances.reduce((a, g) => a + g.count, 0), "", "", ""]],
    headStyles: { fillColor: indigo },
    footStyles: { fillColor: [238, 238, 245], textColor: 20 },
    styles: { fontSize: 9 },
    columnStyles: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } },
  });

  const decided = opts.proposals.filter((p) => p.type === "write_off");
  if (decided.length) {
    autoTable(doc, {
      head: [["Write-off", "Amount", "Maker", "Status", "Approvals", "Reason"]],
      body: rowsA(decided.map((p) => [p.id, rs(p.amount), userName(p.maker), p.status.replace("_", " "), p.approvals.map((x) => `${userName(x.by)} (${x.stage})`).join(", ") || "-", p.reason])),
      headStyles: { fillColor: indigo },
      styles: { fontSize: 8 },
      columnStyles: { 5: { cellWidth: 180 } },
    });
  }

  const items = balances.flatMap((g) => g.items);
  autoTable(doc, {
    head: [["Exception", "GL", "Process", "Amount", "Age", "Root cause", "Owner"]],
    body: rowsA(items.map((e) => [e.id, e.glAccount, PROCESS_MAP[e.process].short, rs(e.amount), `${e.ageDays}d`, BREAK_INFO[e.rootCause.type].short, userName(e.assignee)])),
    headStyles: { fillColor: indigo },
    styles: { fontSize: 8 },
    columnStyles: { 3: { halign: "right" } },
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`Audit trail: ${opts.audit.length} immutable entries  |  Page ${i} of ${pages}`, 40, doc.internal.pageSize.getHeight() - 20);
  }
  doc.save(`ReconAI_close_pack_${fmtDate("2026-12-10")}.pdf`);
}

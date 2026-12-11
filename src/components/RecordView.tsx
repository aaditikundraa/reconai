import type { FieldScore, Txn } from "@/lib/types";
import { SOURCE_LABEL, PROCESS_MAP, GL_ACCOUNTS } from "@/lib/constants";
import { fmtDate, inr } from "@/lib/format";
import { cn } from "@/lib/utils";

export const RESULT_STYLE: Record<FieldScore["result"], string> = {
  match: "bg-success/10 border-success/30 text-success",
  partial: "bg-warning/12 border-warning/40 text-warning",
  mismatch: "bg-danger/10 border-danger/30 text-danger",
  na: "bg-secondary border-border text-muted-foreground",
};
export const RESULT_LABEL: Record<FieldScore["result"], string> = { match: "Match", partial: "Partial", mismatch: "Mismatch", na: "n/a" };

/** Compact description of one record with its source-specific fields. */
export function RecordCard({ t, highlight }: { t: Txn; highlight?: boolean }) {
  const rows: [string, string][] = [
    ["Amount", inr(t.amount)],
    ["Date", fmtDate(t.date) + (t.bookDate && t.bookDate !== t.date ? ` (booked ${fmtDate(t.bookDate)})` : "")],
    ["Reference", t.ref || "—"],
  ];
  if (t.drCr) rows.push(["Dr / Cr", t.drCr]);
  if (t.altRef) rows.push([t.source === "gl" ? "Voucher" : "UTR", t.altRef]);
  if (t.glAccount) rows.push(["GL account", `${t.glAccount} · ${GL_ACCOUNTS[t.glAccount] ?? ""}`]);
  if (t.merchantId) rows.push(["Merchant", t.merchantId]);
  if (t.gross !== undefined) rows.push(["Gross / fees", `${inr(t.gross)} / ${inr(t.fees ?? 0)}`]);
  rows.push(["Process", PROCESS_MAP[t.process]?.name ?? t.process]);
  return (
    <div className={cn("rounded-lg border bg-card p-3 text-sm", highlight && "ring-2 ring-primary/40")}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{SOURCE_LABEL[t.source]}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {t.id} · row {t.row}
        </span>
      </div>
      <p className="mb-2 break-all font-mono text-[12px] leading-snug">{t.text}</p>
      <dl className="grid grid-cols-[96px_1fr] gap-x-2 gap-y-1 text-[12.5px]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="break-all font-medium num">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

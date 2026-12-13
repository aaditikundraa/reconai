import * as React from "react";
import { useNavigate } from "react-router-dom";
import { ExternalLink, Mail, MailX, Search } from "lucide-react";
import { KIND_LABEL, type NotificationKind } from "@/lib/notify";
import { BANK_NAME, USERS, userName } from "@/lib/constants";
import { fmtDateTime } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { useMe } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/shared";
import { KIND_ICON, KIND_TONE } from "@/components/NotificationBell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";

export default function Outbox() {
  const me = useMe();
  const { outbox, openException } = useApp();
  const nav = useNavigate();
  const [to, setTo] = React.useState<string>("");
  const [kind, setKind] = React.useState<NotificationKind | "">("");
  const [q, setQ] = React.useState("");
  const list = React.useMemo(
    () =>
      outbox
        .filter((m) => (!to || m.to === to) && (!kind || m.kind === kind) && (!q || (m.subject + m.intro).toLowerCase().includes(q.toLowerCase())))
        .slice()
        .reverse(),
    [outbox, to, kind, q],
  );
  const [sel, setSel] = React.useState<string>();
  const mail = list.find((m) => m.id === sel) ?? list[0];

  return (
    <div>
      <PageHeader title="Email outbox" description="Every e-mail ReconAI would send for escalations, approvals, decisions, suspense items and late files." why={"Pabitra: “I'm not in the tool all day — tell me in my inbox when something needs me.”"} />
      <div className="mb-4 flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2.5 text-sm font-medium text-warning" data-tour="outbox-banner">
        <MailX className="h-4 w-4" /> Simulated — no emails are sent. Addresses use a reserved example domain.
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <NativeSelect value={to} onChange={(e) => setTo(e.target.value)} aria-label="Recipient">
          <option value="">All recipients</option>
          {USERS.map((u) => (
            <option key={u.id} value={u.id}>{u.name}{u.id === me?.id ? " (you)" : ""}</option>
          ))}
        </NativeSelect>
        <NativeSelect value={kind} onChange={(e) => setKind(e.target.value as NotificationKind | "")} aria-label="Type">
          <option value="">All types</option>
          {(Object.keys(KIND_LABEL) as NotificationKind[]).map((k) => (
            <option key={k} value={k}>{KIND_LABEL[k]}</option>
          ))}
        </NativeSelect>
        <div className="relative ml-auto">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search subject or text" className="w-64 pl-8" />
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState icon={Mail} title="The outbox is empty">
          Run today's reconciliation from the Workbench: escalations, large suspense items and approvals waiting will generate e-mails here.
        </EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
          <Card className="max-h-[640px] overflow-y-auto scroll-thin p-1">
            {list.map((m) => {
              const Icon = KIND_ICON[m.kind];
              return (
                <button
                  key={m.id}
                  onClick={() => setSel(m.id)}
                  className={cn("flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition hover:bg-secondary", mail?.id === m.id && "bg-secondary")}
                >
                  <span className={cn("mt-0.5 rounded-md p-1.5", KIND_TONE[m.kind])}>
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate">To: {userName(m.to)}</span>
                      <span className="shrink-0">{fmtDateTime(m.at).slice(-5)}</span>
                    </span>
                    <span className="block truncate text-[13px] font-medium">{m.subject.replace("[ReconAI] ", "")}</span>
                  </span>
                </button>
              );
            })}
          </Card>

          {mail ? (
            <Card className="overflow-hidden" data-tour="outbox-email">
              <div className="space-y-1 border-b bg-secondary/40 px-5 py-3 text-sm">
                <p className="text-base font-semibold">{mail.subject}</p>
                <p><span className="inline-block w-16 text-muted-foreground">From</span> ReconAI &lt;reconai@northwind-bank.example&gt;</p>
                <p><span className="inline-block w-16 text-muted-foreground">To</span> {userName(mail.to)} &lt;{mail.toAddress}&gt;</p>
                <p><span className="inline-block w-16 text-muted-foreground">Date</span> {fmtDateTime(mail.at)}</p>
              </div>
              <div className="space-y-4 px-5 py-5 text-[14px] leading-relaxed">
                <p>{mail.greeting}</p>
                <p>{mail.intro}</p>
                {mail.table.rows.length ? (
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-[13px]">
                      <thead className="bg-secondary/60 text-left text-xs text-muted-foreground">
                        <tr>{mail.table.head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
                      </thead>
                      <tbody>
                        {mail.table.rows.map((r, i) => (
                          <tr key={i} className="border-t">
                            {r.map((c, j) => <td key={j} className={cn("px-3 py-1.5", j === 0 && "font-mono text-xs", /^₹/.test(c) && "text-right num")}>{c}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {mail.cta ? (
                  <Button
                    onClick={() => {
                      const id = mail.cta!.link.match(/open=(EXC-\d+)/)?.[1];
                      if (id) openException(id);
                      else nav(mail.cta!.link);
                    }}
                  >
                    <ExternalLink /> {mail.cta.label}
                  </Button>
                ) : null}
                <p>— ReconAI, {BANK_NAME} Reconciliation Operations</p>
                <p className="border-t pt-3 text-xs text-muted-foreground">{mail.footer}</p>
              </div>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}

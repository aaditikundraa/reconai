import * as React from "react";
import { toast } from "sonner";
import { ArrowRight, Download, Lock, Search, ScrollText } from "lucide-react";
import type { AuditEntry } from "@/lib/types";
import { ROLE_LABEL, USERS, userName } from "@/lib/constants";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { toCsv } from "@/lib/closePack";
import { downloadText } from "@/lib/utils";
import { useApp } from "@/store/useApp";
import { Avatar, EmptyState, PageHeader, Pager, usePagination } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, NativeSelect } from "@/components/ui/input";

const TYPES: AuditEntry["entityType"][] = ["exception", "match", "proposal", "rule", "assignment", "file", "run", "system"];

export default function Audit() {
  const { audit, openException, openMatch, matches, exceptions } = useApp();
  const [q, setQ] = React.useState("");
  const [actor, setActor] = React.useState("");
  const [type, setType] = React.useState("");

  const rows = React.useMemo(() => {
    const ql = q.trim().toLowerCase();
    return [...audit]
      .sort((a, b) => b.seq - a.seq)
      .filter((e) => (!actor || e.actor === actor) && (!type || e.entityType === type) && (!ql || [e.id, e.action, e.entityId, e.before, e.after, e.reason, userName(e.actor)].join(" ").toLowerCase().includes(ql)));
  }, [audit, q, actor, type]);
  const pg = usePagination(rows, 50);
  const groups = React.useMemo(() => {
    const m = new Map<string, AuditEntry[]>();
    for (const e of pg.slice) {
      const d = fmtDate(e.at);
      m.set(d, [...(m.get(d) ?? []), e]);
    }
    return [...m.entries()];
  }, [pg.slice]);

  const exportCsv = () => {
    const data: unknown[][] = [["Seq", "ID", "Timestamp (IST)", "Actor", "Role", "Action", "Entity type", "Entity", "Before", "After", "Reason"]];
    for (const e of rows) data.push([e.seq, e.id, fmtDateTime(e.at), userName(e.actor), ROLE_LABEL[e.role] ?? e.role, e.action, e.entityType, e.entityId, e.before, e.after, e.reason]);
    downloadText("ReconAI_audit_trail.csv", toCsv(data));
    toast.success(`${rows.length} audit entries exported.`);
  };

  const openEntity = (e: AuditEntry) => {
    if (e.entityType === "exception" && exceptions.some((x) => x.id === e.entityId)) openException(e.entityId);
    else if (e.entityType === "match" && matches.some((x) => x.id === e.entityId)) openMatch(e.entityId);
    else if (e.entityType === "assignment" && exceptions.some((x) => x.id === e.entityId)) openException(e.entityId);
  };
  const clickable = (e: AuditEntry) =>
    ((e.entityType === "exception" || e.entityType === "assignment") && exceptions.some((x) => x.id === e.entityId)) || (e.entityType === "match" && matches.some((x) => x.id === e.entityId));

  return (
    <div>
      <PageHeader
        title="Audit trail"
        description={
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" /> Append-only. Every action records who, when, before → after, and why. Entries can't be edited or deleted, even by admins.
          </span>
        }
        why={"Pabitra: “When the auditors ask who approved a write-off, I'm digging through emails for a day.”"}
      >
        <Button variant="outline" onClick={exportCsv} data-tour="audit-export">
          <Download /> Export CSV
        </Button>
      </PageHeader>

      <div className="mb-6 flex flex-wrap items-center gap-2" data-tour="audit-filters">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search action, ID, reason…" aria-label="Search the audit trail" className="pl-8" />
        </div>
        <NativeSelect value={actor} onChange={(e) => setActor(e.target.value)} className="w-44" aria-label="Filter by person">
          <option value="">Everyone</option>
          <option value="system">System</option>
          {USERS.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect value={type} onChange={(e) => setType(e.target.value)} className="w-40" aria-label="Filter by record type">
          <option value="">All record types</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {t[0].toUpperCase() + t.slice(1)}
            </option>
          ))}
        </NativeSelect>
        <span className="ml-auto text-caption text-muted-foreground num">{rows.length} entries</span>
      </div>

      {rows.length ? (
        <div className="space-y-8">
          {groups.map(([day, items]) => (
            <section key={day} aria-label={day}>
              <h2 className="sticky top-14 z-[1] mb-3 flex items-center gap-3 bg-background/90 py-1 text-caption font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur">
                {day}
                <span className="h-px flex-1 bg-border" />
                <span className="font-normal normal-case tracking-normal num">{items.length} {items.length === 1 ? "entry" : "entries"}</span>
              </h2>
              <ol className="relative ml-4 border-l pl-0">
                {items.map((e) => (
                  <li key={e.id} className="relative pb-3 pl-8 last:pb-0">
                    <span className="absolute -left-[13px] top-3 rounded-full bg-background p-0.5">
                      <Avatar userId={e.actor === "system" ? undefined : e.actor} size={22} />
                    </span>
                    <div className="rounded-xl border bg-card px-4 py-3 transition-colors hover:border-border-strong">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-table font-medium">{userName(e.actor)}</span>
                        <span className="text-caption text-subtle">{ROLE_LABEL[e.role] ?? e.role}</span>
                        <span className="text-table text-muted-foreground">·</span>
                        <span className="text-table font-medium">{e.action}</span>
                        <Badge variant="secondary" className="capitalize">{e.entityType}</Badge>
                        {clickable(e) ? (
                          <button className="id-chip text-primary hover:underline" onClick={() => openEntity(e)}>
                            {e.entityId}
                          </button>
                        ) : (
                          <span className="id-chip">{e.entityId}</span>
                        )}
                        <span className="ml-auto flex items-center gap-2 text-caption text-muted-foreground num">
                          {fmtDateTime(e.at).split(" ").slice(-1)[0]}
                          <span className="font-mono text-micro text-subtle">#{e.seq}</span>
                        </span>
                      </div>
                      {e.before || e.after ? (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-caption">
                          {e.before ? <span className="rounded-md bg-danger/[0.07] px-1.5 py-0.5 text-muted-foreground line-through decoration-danger/50">{e.before}</span> : null}
                          {e.before && e.after ? <ArrowRight className="h-3 w-3 text-subtle" aria-label="changed to" /> : null}
                          {e.after ? <span className="rounded-md bg-success/[0.08] px-1.5 py-0.5 text-foreground">{e.after}</span> : null}
                        </div>
                      ) : null}
                      {e.reason ? <p className="mt-2 border-l-2 border-border-strong pl-2.5 text-table text-muted-foreground">“{e.reason}”</p> : null}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ))}
          <Pager {...pg} />
        </div>
      ) : (
        <EmptyState icon={ScrollText} title="No matching entries">Try clearing the filters.</EmptyState>
      )}
    </div>
  );
}

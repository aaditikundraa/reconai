import * as React from "react";
import { toast } from "sonner";
import { Download, Lock, Search, ScrollText } from "lucide-react";
import type { AuditEntry } from "@/lib/types";
import { ROLE_LABEL, USERS, userName } from "@/lib/constants";
import { fmtDateTime } from "@/lib/format";
import { toCsv } from "@/lib/closePack";
import { downloadText } from "@/lib/utils";
import { useApp } from "@/store/useApp";
import { Avatar, EmptyState, PageHeader, Pager, usePagination } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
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

      <Card className="mb-3 flex flex-wrap items-center gap-2 p-3" data-tour="audit-filters">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search action, ID, reason…" className="pl-8" />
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
        <span className="ml-auto text-xs text-muted-foreground">{rows.length} entries</span>
      </Card>

      {rows.length ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>When</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th>Record</th>
                  <th>Before → After</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {pg.slice.map((e) => (
                  <tr key={e.id} className="border-t align-top">
                    <td className="font-mono text-xs text-muted-foreground">{e.seq}</td>
                    <td className="whitespace-nowrap text-xs">{fmtDateTime(e.at)}</td>
                    <td>
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        <Avatar userId={e.actor === "system" ? undefined : e.actor} size={20} />
                        <span className="text-xs">
                          {userName(e.actor)}
                          <span className="block text-[10px] text-muted-foreground">{ROLE_LABEL[e.role] ?? e.role}</span>
                        </span>
                      </span>
                    </td>
                    <td className="text-xs font-medium">{e.action}</td>
                    <td>
                      <Badge variant="secondary" className="mr-1 capitalize">{e.entityType}</Badge>
                      {clickable(e) ? (
                        <button className="font-mono text-xs text-primary hover:underline" onClick={() => openEntity(e)}>
                          {e.entityId}
                        </button>
                      ) : (
                        <span className="font-mono text-xs">{e.entityId}</span>
                      )}
                    </td>
                    <td className="max-w-[260px] text-xs text-muted-foreground">
                      {e.before ? <span className="line-through opacity-70">{e.before}</span> : null}
                      {e.before && e.after ? " → " : ""}
                      {e.after ? <span className="text-foreground">{e.after}</span> : null}
                    </td>
                    <td className="max-w-[280px] text-xs">{e.reason ? `“${e.reason}”` : <span className="text-muted-foreground">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-3"><Pager {...pg} /></div>
        </Card>
      ) : (
        <EmptyState icon={ScrollText} title="No matching entries">Try clearing the filters.</EmptyState>
      )}
    </div>
  );
}

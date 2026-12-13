import * as React from "react";
import { useSearchParams } from "react-router-dom";
import Papa from "papaparse";
import { toast } from "sonner";
import { ArrowDownUp, Download, Search, ShieldAlert, UserRoundCog } from "lucide-react";
import type { BreakType, ExceptionStatus, ProcessCode, ReconException } from "@/lib/types";
import { ANALYSTS, BREAK_INFO, BREAK_TYPES, PROCESSES, PROCESS_MAP, RECON_LABEL, userName } from "@/lib/constants";
import { AGE_BUCKETS, ageBucket, slaOf } from "@/lib/classifier";
import { inr } from "@/lib/format";
import { describeEscalation } from "@/lib/escalation";
import { downloadText } from "@/lib/utils";
import { useApp } from "@/store/useApp";
import { useMe, useTxnMap } from "@/store/hooks";
import { Avatar, BreakBadge, Confidence, EmptyState, LevelChip, PageHeader, Pager, ReasonDialog, SlaBadge, usePagination } from "@/components/shared";
import { EXC_STATUS } from "@/components/ExceptionDrawer";
import { QuickStart } from "@/components/QuickStart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { Checkbox, Tip } from "@/components/ui/misc";

type SortKey = "amount" | "age" | "id" | "confidence";

export default function Exceptions() {
  const me = useMe();
  const [params] = useSearchParams();
  const { exceptions, hasRun, openException, reassign, escalation } = useApp();
  const txns = useTxnMap();
  const [q, setQ] = React.useState("");
  const [proc, setProc] = React.useState<ProcessCode | "">((params.get("process") as ProcessCode) ?? "");
  const [bt, setBt] = React.useState<BreakType | "">((params.get("type") as BreakType) ?? "");
  const [age, setAge] = React.useState("");
  const [amt, setAmt] = React.useState("");
  const [assignee, setAssignee] = React.useState(params.get("assignee") === "me" ? me?.id ?? "" : params.get("assignee") ?? "");
  const [status, setStatus] = React.useState<ExceptionStatus | "active" | "">("active");
  const [gl, setGl] = React.useState(params.get("gl") ?? "");
  const [esc, setEsc] = React.useState(params.get("level") ?? "");
  const escOf = React.useMemo(() => Object.fromEntries(exceptions.map((e) => [e.id, describeEscalation(e, escalation)])), [exceptions, escalation]);
  const [sort, setSort] = React.useState<{ key: SortKey; dir: 1 | -1 }>({ key: "amount", dir: -1 });
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [bulkTo, setBulkTo] = React.useState<string>();

  const rows = React.useMemo(() => {
    const ql = q.trim().toLowerCase();
    const [lo, hi] = amt ? amt.split("-").map(Number) : [0, Infinity];
    const out = exceptions.filter((e) => {
      if (status === "active" ? e.status === "resolved" || e.status === "written_off" : status && e.status !== status) return false;
      if (proc && e.process !== proc) return false;
      if (bt && e.rootCause.type !== bt) return false;
      if (age && ageBucket(e.ageDays) !== age) return false;
      if (amt && (e.amount < lo || e.amount >= (hi || Infinity))) return false;
      if (assignee === "none" ? !!e.assignee : assignee && e.assignee !== assignee) return false;
      if (gl && e.glAccount !== gl) return false;
      if (esc === "mine" ? escOf[e.id].owner !== me?.id : esc && String(escOf[e.id].level) !== esc) return false;
      if (ql) {
        const t = txns[e.txnId];
        if (!(e.id.toLowerCase().includes(ql) || e.txnId.toLowerCase().includes(ql) || t?.text.toLowerCase().includes(ql) || t?.ref.toLowerCase().includes(ql) || String(e.amount).includes(ql))) return false;
      }
      return true;
    });
    const val = (e: ReconException) => (sort.key === "amount" ? e.amount : sort.key === "age" ? e.ageDays : sort.key === "confidence" ? e.rootCause.confidence : Number(e.id.slice(4)));
    return out.sort((a, b) => (val(a) - val(b)) * sort.dir);
  }, [exceptions, q, proc, bt, age, amt, assignee, status, gl, sort, txns, esc, escOf, me]);
  const pg = usePagination(rows, 25);
  const openParam = params.get("open");
  const openedFor = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (openParam && openedFor.current !== openParam && exceptions.some((e) => e.id === openParam)) {
      openedFor.current = openParam;
      openException(openParam);
    }
  }, [openParam, exceptions, openException]);

  if (!hasRun) return <QuickStart title="Exceptions" />;

  const total = rows.reduce((a, e) => a + e.amount, 0);
  const allSel = pg.slice.length > 0 && pg.slice.every((e) => sel.has(e.id));
  const SortH = ({ k, children, right }: { k: SortKey; children: React.ReactNode; right?: boolean }) => (
    <th className={`px-3 py-2.5 font-medium ${right ? "text-right" : ""}`}>
      <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => setSort({ key: k, dir: sort.key === k ? (-sort.dir as 1 | -1) : -1 })}>
        {children} <ArrowDownUp className={`h-3 w-3 ${sort.key === k ? "text-primary" : "opacity-40"}`} />
      </button>
    </th>
  );
  const exportCsv = () => {
    const data = rows.map((e) => ({
      id: e.id, reconciliation: RECON_LABEL[e.reconId], record: e.txnId, narration: txns[e.txnId]?.text, process: PROCESS_MAP[e.process].name, gl_account: e.glAccount, amount: e.amount.toFixed(2),
      root_cause: BREAK_INFO[e.rootCause.type].label, confidence: e.rootCause.confidence, reason: e.rootCause.reason, suggested_fix: e.suggestedFix, age_days: e.ageDays, sla: slaOf(e.ageDays), escalation_level: escOf[e.id].label, assignee: userName(e.assignee), status: e.status,
    }));
    downloadText(`reconai_exceptions_${new Date().toISOString().slice(0, 10)}.csv`, Papa.unparse(data));
    toast.success(`Exported ${data.length} exceptions`);
  };
  const clear = () => {
    setQ(""); setProc(""); setBt(""); setAge(""); setAmt(""); setAssignee(""); setStatus("active"); setGl(""); setEsc("");
  };

  return (
    <div>
      <PageHeader title="Exceptions" description={`${rows.length} items · ${inr(total, { decimals: false })} · every one with an AI root-cause hint and a suggested fix`} why={"Robin: “60% of my day goes on investigating unmatched transactions.”"}>
        <Button variant="outline" onClick={exportCsv}>
          <Download /> Export CSV
        </Button>
      </PageHeader>

      <Card className="mb-4 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search id, ref, narration, amount" className="pl-8" aria-label="Search exceptions" />
          </div>
          <Filter label="Process">
            <NativeSelect value={proc} onChange={(e) => setProc(e.target.value as ProcessCode)}>
              <option value="">All</option>
              {PROCESSES.map((p) => (
                <option key={p.code} value={p.code}>{p.name}</option>
              ))}
            </NativeSelect>
          </Filter>
          <Filter label="Break type">
            <NativeSelect value={bt} onChange={(e) => setBt(e.target.value as BreakType)}>
              <option value="">All</option>
              {BREAK_TYPES.map((b) => (
                <option key={b} value={b}>{BREAK_INFO[b].label}</option>
              ))}
            </NativeSelect>
          </Filter>
          <Filter label="Age">
            <NativeSelect value={age} onChange={(e) => setAge(e.target.value)}>
              <option value="">Any</option>
              {AGE_BUCKETS.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </NativeSelect>
          </Filter>
          <Filter label="Amount">
            <NativeSelect value={amt} onChange={(e) => setAmt(e.target.value)}>
              <option value="">Any</option>
              <option value="0-10000">Under ₹10 K</option>
              <option value="10000-100000">₹10 K – ₹1 L</option>
              <option value="100000-1000000">₹1 L – ₹10 L</option>
              <option value="1000000-0">Above ₹10 L</option>
            </NativeSelect>
          </Filter>
          <Filter label="Assignee">
            <NativeSelect value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">Anyone</option>
              <option value="none">Unassigned</option>
              {ANALYSTS.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </NativeSelect>
          </Filter>
          <Filter label="Escalation level">
            <NativeSelect value={esc} onChange={(e) => setEsc(e.target.value)} data-tour="esc-filter">
              <option value="">Any</option>
              <option value="0">Not escalated</option>
              <option value="1">L1</option>
              <option value="2">L2</option>
              <option value="3">L3</option>
              <option value="mine">Escalated to me</option>
            </NativeSelect>
          </Filter>
          <Filter label="Status">
            <NativeSelect value={status} onChange={(e) => setStatus(e.target.value as ExceptionStatus)}>
              <option value="active">Active</option>
              <option value="">All</option>
              {(Object.keys(EXC_STATUS) as ExceptionStatus[]).map((s) => (
                <option key={s} value={s}>{EXC_STATUS[s].label}</option>
              ))}
            </NativeSelect>
          </Filter>
          {gl ? <Badge variant="default" className="h-9 px-3">GL {gl} <button onClick={() => setGl("")} aria-label="Clear GL filter">×</button></Badge> : null}
          <Button variant="ghost" size="sm" onClick={clear}>Clear</Button>
        </div>
      </Card>

      {sel.size > 0 ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-accent/60 px-3 py-2 text-sm">
          <span className="font-medium">{sel.size} selected</span>
          {me?.role === "manager" ? (
            <>
              <span className="text-muted-foreground">Reassign to</span>
              {ANALYSTS.map((a) => (
                <Tip key={a.id} content={a.name}>
                  <button onClick={() => setBulkTo(a.id)} aria-label={`Assign to ${a.name}`}>
                    <Avatar userId={a.id} size={26} />
                  </button>
                </Tip>
              ))}
            </>
          ) : me?.role === "analyst" ? (
            <Button size="xs" variant="outline" onClick={() => setBulkTo(me.id)}>
              <UserRoundCog /> Take ownership
            </Button>
          ) : null}
          <button className="ml-auto text-xs text-muted-foreground hover:underline" onClick={() => setSel(new Set())}>Clear selection</button>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState icon={ShieldAlert} title="No exceptions match these filters" action={<Button variant="outline" onClick={clear}>Clear filters</Button>}>
          Try widening the filters — or celebrate.
        </EmptyState>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-secondary/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="w-10 px-3 py-2.5">
                    <Checkbox aria-label="Select page" checked={allSel} onCheckedChange={(v) => { const n = new Set(sel); pg.slice.forEach((e) => (v ? n.add(e.id) : n.delete(e.id))); setSel(n); }} />
                  </th>
                  <SortH k="id">Exception</SortH>
                  <th className="px-3 py-2.5 font-medium">Record</th>
                  <SortH k="amount" right>Amount</SortH>
                  <SortH k="confidence">AI root cause</SortH>
                  <SortH k="age">Age · escalation</SortH>
                  <th className="px-3 py-2.5 font-medium">Assignee</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {pg.slice.map((e) => {
                  const t = txns[e.txnId];
                  return (
                    <tr key={e.id} className="cursor-pointer border-t transition hover:bg-secondary/40" onClick={() => openException(e.id)} data-tour={e.amount === 300000 ? "exc-300k" : undefined}>
                      <td className="px-3 py-2.5" onClick={(ev) => ev.stopPropagation()}>
                        <Checkbox aria-label={`Select ${e.id}`} checked={sel.has(e.id)} onCheckedChange={(v) => { const n = new Set(sel); if (v) n.add(e.id); else n.delete(e.id); setSel(n); }} />
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="font-mono text-xs font-medium text-primary">{e.id}</span>
                        <p className="text-[11px] text-muted-foreground">{PROCESS_MAP[e.process].short} · GL {e.glAccount}</p>
                      </td>
                      <td className="max-w-[280px] px-3 py-2.5">
                        <p className="truncate text-xs">{t?.text}</p>
                        <p className="text-[11px] text-muted-foreground">{e.txnId} · {RECON_LABEL[e.reconId]}</p>
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium num">{inr(e.amount)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <BreakBadge type={e.rootCause.type} />
                          <Confidence value={e.rootCause.confidence} />
                        </div>
                        <Tip content={e.rootCause.reason}>
                          <p className="mt-1 max-w-[260px] truncate text-[11px] text-muted-foreground">{e.rootCause.reason}</p>
                        </Tip>
                      </td>
                      <td className="px-3 py-2.5" data-tour={e.amount === 300000 ? "exc-300k-escalation" : undefined}>
                        <SlaBadge sla={slaOf(e.ageDays)} age={e.ageDays} />
                        <Tip content={`${escOf[e.id].why}${escOf[e.id].next ? ` · ${escOf[e.id].next}` : ""}`}>
                          <span className="mt-1 flex items-center gap-1 whitespace-nowrap text-[11px] text-muted-foreground">
                            <LevelChip level={escOf[e.id].level} />
                            {escOf[e.id].owner ? userName(escOf[e.id].owner).split(" ")[0] : "not escalated"}
                            {escOf[e.id].next && e.status !== "resolved" && e.status !== "written_off" ? <span>· {escOf[e.id].next!.replace(/^escalates to (\w+) \(L\d\) in /, "→ $1 in ")}</span> : null}
                          </span>
                        </Tip>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="flex items-center gap-1.5 text-xs">
                          <Avatar userId={e.assignee} size={22} /> {e.assignee ? userName(e.assignee).split(" ")[0] : <span className="text-muted-foreground">Unassigned</span>}
                        </span>
                      </td>
                      <td className="px-3 py-2.5"><Badge variant={EXC_STATUS[e.status].v}>{EXC_STATUS[e.status].label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t px-3"><Pager {...pg} /></div>
        </Card>
      )}

      <ReasonDialog
        open={!!bulkTo}
        onOpenChange={(o) => !o && setBulkTo(undefined)}
        title={`Assign ${sel.size} exception${sel.size > 1 ? "s" : ""} to ${userName(bulkTo)}`}
        confirmLabel="Assign"
        presets={["Balancing team workload.", "Specialist for this process.", "Taking ownership to clear before cut-off."]}
        onConfirm={(r) => {
          const res = reassign([...sel], bulkTo!, r);
          (res.ok ? toast.success : toast.error)(res.message);
          setSel(new Set());
          setBulkTo(undefined);
        }}
      />
    </div>
  );
}

function Filter({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <Label className="text-[11px] text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

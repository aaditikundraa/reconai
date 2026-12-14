import * as React from "react";
import { useSearchParams } from "react-router-dom";
import Papa from "papaparse";
import { toast } from "sonner";
import { Download, Search, ShieldAlert, UserRoundCog } from "lucide-react";
import type { BreakType, ExceptionStatus, ProcessCode, ReconException } from "@/lib/types";
import { ANALYSTS, BREAK_INFO, BREAK_TYPES, PROCESSES, PROCESS_MAP, RECON_LABEL, userName } from "@/lib/constants";
import { AGE_BUCKETS, ageBucket, slaOf } from "@/lib/classifier";
import { inr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { describeEscalation } from "@/lib/escalation";
import { downloadText } from "@/lib/utils";
import { useApp } from "@/store/useApp";
import { useMe, useTxnMap } from "@/store/hooks";
import { AgeBar, Amount, Avatar, BreakBadge, ConfidencePill, DataTable, EmptyState, IdChip, LevelChip, PageHeader, Pager, ReasonDialog, SlaBadge, SortHeader, ViewTabs, usePagination } from "@/components/shared";
import { EXC_STATUS } from "@/components/ExceptionDrawer";
import { QuickStart } from "@/components/QuickStart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Checkbox, Tip } from "@/components/ui/misc";

type View = "all" | "mine" | "sla" | "high";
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
  const [view, setView] = React.useState<View>("all");
  const inView = React.useCallback(
    (e: ReconException, v: View) => (v === "mine" ? e.assignee === me?.id : v === "sla" ? slaOf(e.ageDays) === "red" : v === "high" ? e.amount >= 100000 : true),
    [me],
  );

  const rows = React.useMemo(() => {
    const ql = q.trim().toLowerCase();
    const [lo, hi] = amt ? amt.split("-").map(Number) : [0, Infinity];
    const out = exceptions.filter((e) => {
      if (!inView(e, view)) return false;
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
  }, [exceptions, q, proc, bt, age, amt, assignee, status, gl, sort, txns, esc, escOf, me, view, inView]);
  const active = React.useMemo(() => exceptions.filter((e) => e.status !== "resolved" && e.status !== "written_off"), [exceptions]);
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
  const sortState = { key: sort.key, dir: sort.dir === 1 ? ("asc" as const) : ("desc" as const) };
  const onSort = (k: SortKey) => setSort({ key: k, dir: sort.key === k ? (-sort.dir as 1 | -1) : -1 });
  const exportCsv = () => {
    const data = rows.map((e) => ({
      id: e.id, reconciliation: RECON_LABEL[e.reconId], record: e.txnId, narration: txns[e.txnId]?.text, process: PROCESS_MAP[e.process].name, gl_account: e.glAccount, amount: e.amount.toFixed(2),
      root_cause: BREAK_INFO[e.rootCause.type].label, confidence: e.rootCause.confidence, reason: e.rootCause.reason, suggested_fix: e.suggestedFix, age_days: e.ageDays, sla: slaOf(e.ageDays), escalation_level: escOf[e.id].label, assignee: userName(e.assignee), status: e.status,
    }));
    downloadText(`reconai_exceptions_${new Date().toISOString().slice(0, 10)}.csv`, Papa.unparse(data));
    toast.success(`Exported ${data.length} exceptions`);
  };
  const clear = () => {
    setQ(""); setProc(""); setBt(""); setAge(""); setAmt(""); setAssignee(""); setStatus("active"); setGl(""); setEsc(""); setView("all");
  };

  return (
    <div>
      <PageHeader title="Exceptions" description={`${rows.length} items · ${inr(total, { decimals: false })} · every one with an AI root-cause hint and a suggested fix`} why={"Robin: “60% of my day goes on investigating unmatched transactions.”"}>
        <Button variant="outline" onClick={exportCsv}>
          <Download /> Export CSV
        </Button>
      </PageHeader>

      <ViewTabs
        value={view}
        onChange={setView}
        views={[
          { key: "all", label: "All", count: active.length },
          { key: "mine", label: "Mine", count: active.filter((e) => inView(e, "mine")).length },
          { key: "sla", label: "Breaching SLA", count: active.filter((e) => inView(e, "sla")).length },
          { key: "high", label: "High value", count: active.filter((e) => inView(e, "high")).length },
        ]}
      />
      <div className="mb-4 mt-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-[280px]">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search id, ref, narration, amount" className="h-8 rounded-full pl-8 text-table" aria-label="Search exceptions" />
        </div>
        <Filter label="Process" value={proc} onChange={(v) => setProc(v as ProcessCode)}>
          <option value="">All processes</option>
          {PROCESSES.map((p) => (
            <option key={p.code} value={p.code}>{p.name}</option>
          ))}
        </Filter>
        <Filter label="Break type" value={bt} onChange={(v) => setBt(v as BreakType)}>
          <option value="">All break types</option>
          {BREAK_TYPES.map((b) => (
            <option key={b} value={b}>{BREAK_INFO[b].label}</option>
          ))}
        </Filter>
        <Filter label="Age" value={age} onChange={setAge}>
          <option value="">Any age</option>
          {AGE_BUCKETS.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </Filter>
        <Filter label="Amount" value={amt} onChange={setAmt}>
          <option value="">Any amount</option>
          <option value="0-10000">Under ₹10 K</option>
          <option value="10000-100000">₹10 K – ₹1 L</option>
          <option value="100000-1000000">₹1 L – ₹10 L</option>
          <option value="1000000-0">Above ₹10 L</option>
        </Filter>
        <Filter label="Assignee" value={assignee} onChange={setAssignee}>
          <option value="">Any assignee</option>
          <option value="none">Unassigned</option>
          {ANALYSTS.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </Filter>
        <Filter label="Escalation level" value={esc} onChange={setEsc} tour="esc-filter">
          <option value="">Any escalation</option>
          <option value="0">Not escalated</option>
          <option value="1">L1</option>
          <option value="2">L2</option>
          <option value="3">L3</option>
          <option value="mine">Escalated to me</option>
        </Filter>
        <Filter label="Status" value={status} onChange={(v) => setStatus(v as ExceptionStatus | "active" | "")} isSet={status !== "active"}>
          <option value="active">Active</option>
          <option value="">All statuses</option>
          {(Object.keys(EXC_STATUS) as ExceptionStatus[]).map((s) => (
            <option key={s} value={s}>{EXC_STATUS[s].label}</option>
          ))}
        </Filter>
        {gl ? (
          <Badge variant="default" className="h-8 px-3 text-caption">
            GL {gl}
            <button onClick={() => setGl("")} aria-label="Clear GL filter" className="ml-1">×</button>
          </Badge>
        ) : null}
        <Button variant="ghost" size="sm" onClick={clear} className="h-8">Clear</Button>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={ShieldAlert} title="No exceptions match these filters" action={<Button variant="outline" onClick={clear}>Clear filters</Button>}>
          Try widening the filters — or celebrate.
        </EmptyState>
      ) : (
        <DataTable
          className="mb-2"
          title={`${rows.length} exception${rows.length === 1 ? "" : "s"}`}
          description={<span className="num">{inr(total, { decimals: false })} open value in this view</span>}
          stickyFirst
          selection={{
            count: sel.size,
            onClear: () => setSel(new Set()),
            actions:
              me?.role === "manager" ? (
                <>
                  <span className="text-caption text-muted-foreground">Reassign to</span>
                  {ANALYSTS.map((a) => (
                    <Tip key={a.id} content={a.name}>
                      <button onClick={() => setBulkTo(a.id)} aria-label={`Assign to ${a.name}`} className="rounded-full">
                        <Avatar userId={a.id} size={24} />
                      </button>
                    </Tip>
                  ))}
                </>
              ) : me?.role === "analyst" ? (
                <Button size="xs" variant="outline" onClick={() => setBulkTo(me.id)}>
                  <UserRoundCog /> Take ownership
                </Button>
              ) : null,
          }}
          footer={<Pager {...pg} />}
        >
            <table className="data-table">
              <thead>
                <tr>
                  <th className="w-10">
                    <Checkbox aria-label="Select page" checked={allSel} onCheckedChange={(v) => { const n = new Set(sel); pg.slice.forEach((e) => (v ? n.add(e.id) : n.delete(e.id))); setSel(n); }} />
                  </th>
                  <SortHeader label="Exception" k="id" sort={sortState} onSort={onSort} />
                  <th>Record</th>
                  <SortHeader label="Amount" k="amount" sort={sortState} onSort={onSort} align="right" />
                  <SortHeader label="AI root cause" k="confidence" sort={sortState} onSort={onSort} />
                  <SortHeader label="Ageing · SLA" k="age" sort={sortState} onSort={onSort} />
                  <th>Escalation</th>
                  <th>Assignee</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {pg.slice.map((e) => {
                  const t = txns[e.txnId];
                  const ev = escOf[e.id];
                  return (
                    <tr key={e.id} data-selected={sel.has(e.id)} className="cursor-pointer" onClick={() => openException(e.id)} data-tour={e.amount === 300000 ? "exc-300k" : undefined}>
                      <td onClick={(ev2) => ev2.stopPropagation()}>
                        <Checkbox aria-label={`Select ${e.id}`} checked={sel.has(e.id)} onCheckedChange={(v) => { const n = new Set(sel); if (v) n.add(e.id); else n.delete(e.id); setSel(n); }} />
                      </td>
                      <td className="whitespace-nowrap">
                        <button type="button" className="rounded focus-visible:ring-2" onClick={(ev2) => { ev2.stopPropagation(); openException(e.id); }} aria-label={`Open ${e.id}`}>
                          <IdChip className="text-primary">{e.id}</IdChip>
                        </button>
                        <p className="mt-1 text-caption text-muted-foreground">{PROCESS_MAP[e.process].short} · GL {e.glAccount}</p>
                      </td>
                      <td className="max-w-[220px]">
                        <p className="truncate">{t?.text}</p>
                        <p className="mt-0.5 truncate text-caption text-muted-foreground">{e.txnId} · {RECON_LABEL[e.reconId]}</p>
                      </td>
                      <td className="text-right font-medium"><Amount value={e.amount} decimals /></td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          <BreakBadge type={e.rootCause.type} ai />
                          <ConfidencePill value={e.rootCause.confidence} />
                        </div>
                        <Tip content={e.rootCause.reason}>
                          <p className="mt-1 max-w-[220px] truncate text-caption text-muted-foreground">{e.rootCause.reason}</p>
                        </Tip>
                      </td>
                      <td className="whitespace-nowrap">
                        <AgeBar days={e.ageDays} />
                        <div className="mt-1"><SlaBadge sla={slaOf(e.ageDays)} age={e.ageDays} showAge={false} /></div>
                      </td>
                      <td data-tour={e.amount === 300000 ? "exc-300k-escalation" : undefined}>
                        <Tip content={`${ev.why}${ev.next ? ` · ${ev.next}` : ""}`}>
                          <span className="flex items-center gap-1.5 whitespace-nowrap text-caption text-muted-foreground">
                            <LevelChip level={ev.level} />
                            {ev.owner ? <span className="text-foreground">{userName(ev.owner).split(" ")[0]}</span> : "—"}
                          </span>
                        </Tip>
                        {ev.next && e.status !== "resolved" && e.status !== "written_off" ? (
                          <p className="mt-1 whitespace-nowrap text-micro text-subtle">{ev.next.replace(/^escalates to (\w+) \(L\d\) in /, "→ $1 in ")}</p>
                        ) : null}
                      </td>
                      <td>
                        <span className="flex items-center gap-1.5 whitespace-nowrap">
                          <Avatar userId={e.assignee} size={22} className="ring-0" /> {e.assignee ? userName(e.assignee).split(" ")[0] : <span className="text-muted-foreground">Unassigned</span>}
                        </span>
                      </td>
                      <td><Badge variant={EXC_STATUS[e.status].v}>{EXC_STATUS[e.status].label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
        </DataTable>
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

/** A filter chip: a compact select that turns accent when set. */
function Filter({ label, value, onChange, children, tour, isSet }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode; tour?: string; isSet?: boolean }) {
  return (
    <NativeSelect
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      data-tour={tour}
      className={cn("h-8 rounded-full pl-3 text-caption font-medium", (isSet ?? !!value) ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground")}
    >
      {children}
    </NativeSelect>
  );
}

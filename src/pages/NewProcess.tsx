import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, FlaskConical, Loader2, Save } from "lucide-react";
import type { ProcessCode, SourceKind, Txn } from "@/lib/types";
import { PROCESSES, USERS } from "@/lib/constants";
import { SOURCE_NAME, TEMPLATES, testProcess, validateProcess, type ProcessDef, type ProcessKeys, type ProcessTest, type ProcessType } from "@/lib/processes";
import { pct } from "@/lib/format";
import { mapFile, recordsFromFile } from "@/lib/recon";
import { SAMPLE_FILES } from "@/lib/seed/generator";
import { useApp } from "@/store/useApp";
import { fetchSample, useMe } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { PageHeader, ReasonDialog } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { Progress } from "@/components/ui/misc";

const STEPS = ["Name & type", "Sources & templates", "Keys & tolerances", "SLA, cut-off & owner", "Test with sample files"];
const SOURCES: SourceKind[] = ["bank", "switch", "gl", "card"];

type Draft = Omit<ProcessDef, "id" | "status" | "createdBy" | "createdAt" | "proposalId">;

/** The bundled sample files, parsed in memory (nothing is ingested). */
async function sampleTxns(): Promise<Txn[]> {
  const out: Txn[] = [];
  for (const f of SAMPLE_FILES) {
    const parsed = await fetchSample(f.file);
    out.push(...recordsFromFile(parsed, mapFile(parsed)).txns);
  }
  return out;
}

export default function NewProcess() {
  const me = useMe();
  const nav = useNavigate();
  const { processes, submitProcess, txns } = useApp();
  const [step, setStep] = React.useState(0);
  const [d, setD] = React.useState<Draft>({
    name: "",
    type: "two_way",
    rails: ["NEFT_IN"],
    sources: [{ source: "bank", template: TEMPLATES.bank[0] }, { source: "gl", template: TEMPLATES.gl[0] }],
    keys: { amountTol: 0, dateTol: 1, refMode: "exact" },
    slaDays: 1,
    cutoff: "15:00",
    owner: "keshav",
  });
  const [busy, setBusy] = React.useState(false);
  const [save, setSave] = React.useState(false);
  const set = (patch: Partial<Draft>) => setD({ ...d, ...patch, test: undefined });
  const setKeys = (k: Partial<ProcessKeys>) => set({ keys: { ...d.keys, ...k } });
  const problems = validateProcess(d, processes);
  const stepProblems = [
    problems.filter((p) => /name/i.test(p)),
    problems.filter((p) => /source|rail/i.test(p)),
    problems.filter((p) => /toleran/i.test(p)),
    problems.filter((p) => /SLA|cut-off|owner/i.test(p)),
    d.test ? [] : ["Run the test first."],
  ];

  const setType = (type: ProcessType) => {
    const sources: Draft["sources"] = type === "three_way"
      ? [{ source: "switch", template: TEMPLATES.switch[0] }, { source: "bank", template: TEMPLATES.bank[0] }, { source: "gl", template: TEMPLATES.gl[0] }]
      : d.sources.slice(0, 2);
    set({ type, sources, rails: type === "three_way" ? d.rails.filter((r) => /^(UPI|IMPS)_/.test(r)).concat(d.rails.some((r) => /^(UPI|IMPS)_/.test(r)) ? [] : ["UPI_OUT"]) : d.rails });
  };

  const runTest = async () => {
    setBusy(true);
    try {
      const data = txns.length ? txns : await sampleTxns();
      const test: ProcessTest = testProcess(d, data);
      setD({ ...d, test });
    } catch (e) {
      toast.error(`Could not load the sample files: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  if (!me || me.role === "controller")
    return (
      <div>
        <PageHeader title="New process" description="Processes are configured by analysts and managers; the Finance Controller approves them." />
        <Link to="/processes" className="text-primary underline">Back to processes</Link>
      </div>
    );

  return (
    <div className="max-w-4xl">
      <Link to="/processes" className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Processes
      </Link>
      <PageHeader title="New process" description="Set it up in four steps, test it on the bundled sample files, then send it for approval." />

      <div className="mb-6">
        <div className="mb-3 flex items-center justify-between text-caption text-muted-foreground">
          <span>Step <span className="font-medium text-foreground num">{step + 1}</span> of {STEPS.length}</span>
          <span className="num">{Math.round((step / (STEPS.length - 1)) * 100)}% complete</span>
        </div>
        <div className="mb-4 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full bg-primary transition-all duration-200" style={{ width: `${(step / (STEPS.length - 1)) * 100}%` }} />
        </div>
        <ol className="grid grid-cols-5 gap-2" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => i <= step && setStep(i)}
                disabled={i > step}
                className={cn("flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-caption font-medium transition-colors disabled:cursor-default", i === step ? "text-foreground" : i < step ? "text-foreground hover:text-primary" : "text-subtle")}
                aria-current={i === step ? "step" : undefined}
              >
                <span className={cn("inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-micro font-semibold ring-1 ring-inset", i < step ? "bg-primary text-primary-foreground ring-primary" : i === step ? "bg-primary/10 text-primary ring-primary" : "bg-card text-subtle ring-border-strong")}>
                  {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className="truncate">{s}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <Card>
        <CardContent className="space-y-5 p-6">
          {step === 0 ? (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="pname">Process name</Label>
                <Input id="pname" value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. NEFT Inward — corporate collections" data-tour="process-name" />
              </div>
              <div className="grid gap-2">
                <Label>Type</Label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(["two_way", "three_way"] as ProcessType[]).map((t) => (
                    <button key={t} onClick={() => setType(t)} className={cn("rounded-lg border p-3 text-left text-sm transition", d.type === t ? "border-primary ring-1 ring-primary/40" : "hover:border-primary/40")}>
                      <p className="font-semibold">{t === "two_way" ? "Two-way" : "Three-way"}</p>
                      <p className="text-xs text-muted-foreground">{t === "two_way" ? "Two sources, e.g. bank statement ↔ general ledger." : "Switch ↔ bank ↔ GL — for UPI and IMPS where the switch is the third witness."}</p>
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : null}

          {step === 1 ? (
            <>
              <div className="grid gap-2">
                <Label>Sources and field-mapping templates</Label>
                {d.sources.map((s, i) => (
                  <div key={i} className="grid gap-2 sm:grid-cols-[180px_1fr]">
                    <NativeSelect
                      value={s.source}
                      onChange={(e) => {
                        const src = e.target.value as SourceKind;
                        set({ sources: d.sources.map((x, j) => (j === i ? { source: src, template: TEMPLATES[src][0] } : x)) });
                      }}
                      aria-label={`Source ${i + 1}`}
                      disabled={d.type === "three_way"}
                    >
                      {SOURCES.map((k) => <option key={k} value={k}>{SOURCE_NAME[k]}</option>)}
                    </NativeSelect>
                    <NativeSelect value={s.template} onChange={(e) => set({ sources: d.sources.map((x, j) => (j === i ? { ...x, template: e.target.value } : x)) })} aria-label={`Template for source ${i + 1}`}>
                      {TEMPLATES[s.source].map((t) => <option key={t}>{t}</option>)}
                    </NativeSelect>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">Templates are the column mappings saved from the Workbench; a changed file layout is still auto-mapped.</p>
              </div>
              <div className="grid gap-2">
                <Label>Payment rails in scope</Label>
                <div className="flex flex-wrap gap-1.5">
                  {PROCESSES.filter((p) => d.type === "two_way" || /^(UPI|IMPS)_/.test(p.code)).map((p) => {
                    const on = d.rails.includes(p.code);
                    return (
                      <button
                        key={p.code}
                        onClick={() => set({ rails: on ? d.rails.filter((r) => r !== p.code) : [...d.rails, p.code as ProcessCode] })}
                        className={cn("rounded-full border px-2.5 py-1 text-xs transition", on ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-secondary")}
                        aria-pressed={on}
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : null}

          {step === 2 ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label htmlFor="amt">Amount tolerance (± ₹)</Label>
                <Input id="amt" type="number" min={0} value={d.keys.amountTol} onChange={(e) => setKeys({ amountTol: Math.max(0, Number(e.target.value)) })} />
                <p className="text-xs text-muted-foreground">0 = exact. Card settlements need room for MDR + GST.</p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="dt">Date tolerance (± days)</Label>
                <Input id="dt" type="number" min={0} max={7} value={d.keys.dateTol} onChange={(e) => setKeys({ dateTol: Math.max(0, Math.round(Number(e.target.value))) })} />
                <p className="text-xs text-muted-foreground">1 covers T+1 postings.</p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ref">Reference match</Label>
                <NativeSelect id="ref" value={d.keys.refMode} onChange={(e) => setKeys({ refMode: e.target.value as ProcessKeys["refMode"] })}>
                  <option value="exact">Exact — same RRN / UTR</option>
                  <option value="contains">Contains — ref appears in the other's narration</option>
                </NativeSelect>
                <p className="text-xs text-muted-foreground">Keys are applied in order: reference, then amount + date.</p>
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label htmlFor="sla">SLA (days to clear a break)</Label>
                <Input id="sla" type="number" min={1} value={d.slaDays} onChange={(e) => set({ slaDays: Math.max(1, Math.round(Number(e.target.value))) })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="cut">Daily cut-off (IST)</Label>
                <Input id="cut" type="time" value={d.cutoff} onChange={(e) => set({ cutoff: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="own">Owner</Label>
                <NativeSelect id="own" value={d.owner} onChange={(e) => set({ owner: e.target.value })}>
                  {USERS.filter((u) => u.role !== "controller").map((u) => <option key={u.id} value={u.id}>{u.name} — {u.title}</option>)}
                </NativeSelect>
              </div>
            </div>
          ) : null}

          {step === 4 ? (
            <div className="space-y-4">
              <div className="rounded-lg border bg-secondary/40 p-4 text-sm">
                <p className="font-semibold">{d.name || "Unnamed process"}</p>
                <p className="text-muted-foreground">
                  {d.type === "three_way" ? "Three-way" : "Two-way"}: {d.sources.map((s) => SOURCE_NAME[s.source]).join(" ↔ ")} · {d.rails.length} rail{d.rails.length === 1 ? "" : "s"} · ±₹{d.keys.amountTol} · ±{d.keys.dateTol} d · ref {d.keys.refMode} · SLA {d.slaDays} d · cut-off {d.cutoff}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="outline" onClick={runTest} disabled={busy || problems.length > 0} data-tour="test-process">
                  {busy ? <Loader2 className="animate-spin" /> : <FlaskConical />} Test with sample files
                </Button>
                <span className="text-xs text-muted-foreground">{txns.length ? "Uses the files loaded today." : "Uses the bundled sample files (nothing is saved)."}</span>
              </div>
              {d.test ? (
                <div className="rounded-lg border p-4" data-tour="test-result">
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Match rate on sample files</p>
                      <p className={cn("text-3xl font-semibold num", d.test.matchRate >= 90 ? "text-success" : d.test.matchRate >= 70 ? "text-warning" : "text-danger")}>{pct(d.test.matchRate)}</p>
                    </div>
                    <p className="text-right text-xs text-muted-foreground">
                      {d.test.matched.toLocaleString("en-IN")} of {d.test.total.toLocaleString("en-IN")} records matched
                      <br />
                      {d.test.byRef} by reference · {d.test.byAmountDate} by amount + date · {d.test.unmatched} left for exceptions
                    </p>
                  </div>
                  <Progress value={d.test.matchRate} className="mt-3" barClass={d.test.matchRate >= 90 ? "bg-success" : d.test.matchRate >= 70 ? "bg-warning" : "bg-danger"} />
                  {d.test.total === 0 ? <p className="mt-2 text-xs text-danger">No records in scope — check the sources and rails.</p> : null}
                </div>
              ) : null}
              {problems.length ? <p className="text-sm text-danger">{problems.join(" ")}</p> : null}
            </div>
          ) : null}
        </CardContent>
        <div className="flex items-center justify-between border-t px-6 py-3">
          <Button variant="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>
            <ArrowLeft /> Back
          </Button>
          {step < 4 ? (
            <Button onClick={() => setStep(step + 1)} disabled={stepProblems[step].length > 0} title={stepProblems[step][0]}>
              Next <ArrowRight />
            </Button>
          ) : (
            <Button onClick={() => setSave(true)} disabled={!d.test || problems.length > 0} data-tour="save-process">
              <Save /> Save draft & send for approval
            </Button>
          )}
        </div>
        {stepProblems[step].length && step < 4 ? <p className="px-6 pb-3 text-xs text-muted-foreground">{stepProblems[step][0]}</p> : null}
      </Card>

      <ReasonDialog
        open={save}
        onOpenChange={setSave}
        title={`Send “${d.name}” for approval`}
        description="It is saved as a draft. A manager or the Finance Controller (not you) must approve it before it goes live in the Operations grid."
        confirmLabel="Save & send"
        presets={["New corporate collections product goes live next week.", "Splitting NEFT inward so corporate items get their own SLA."]}
        onConfirm={(reason) => {
          const r = submitProcess(d, reason);
          (r.ok ? toast.success : toast.error)(r.message);
          if (r.ok) nav("/processes");
        }}
      />
    </div>
  );
}

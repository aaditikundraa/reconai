import { TodaysFiles } from "@/components/TodaysFiles";
import * as React from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  ArrowRight, CheckCircle2, CircleDashed, Database, FileUp, Files, GitCompareArrows, Landmark, Loader2, Play, Repeat2, Sparkles, Upload, Wand2, AlertTriangle, CreditCard,
} from "lucide-react";
import type { MappingResult, RunSummary, SourceKind } from "@/lib/types";
import { SOURCE_LABEL, RECON_LABEL } from "@/lib/constants";
import { fmtDateTime, inrShort, pct } from "@/lib/format";
import { mappingSummary } from "@/lib/fieldMapper";
import { mapFile, type ParsedFile } from "@/lib/recon";
import { uniqueOpen } from "@/lib/metrics";
import { useApp } from "@/store/useApp";
import { commitFile, fetchSample, loadSampleFiles, readUpload, useMe } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { BreakBadge, ConfirmDialog, PageHeader, SlaBadge } from "@/components/shared";
import { MappingDialog } from "@/components/MappingDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/misc";
import { slaOf } from "@/lib/classifier";

const SOURCE_ICON: Record<SourceKind, React.ElementType> = { bank: Landmark, switch: Repeat2, gl: Database, card: CreditCard };
const STEPS = ["Ingest", "Normalise", "Match", "Classify exceptions", "Done"];

function RunDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const run = useApp((s) => s.runReconciliation);
  const txns = useApp((s) => s.txns);
  const [step, setStep] = React.useState(0);
  const [summary, setSummary] = React.useState<RunSummary>();
  React.useEffect(() => {
    if (!open) return;
    setStep(0);
    setSummary(undefined);
    const timers: number[] = [];
    timers.push(window.setTimeout(() => setStep(1), 450));
    timers.push(window.setTimeout(() => setStep(2), 900));
    timers.push(
      window.setTimeout(() => {
        const s = run();
        setSummary(s);
        setStep(3);
      }, 1500),
    );
    timers.push(window.setTimeout(() => setStep(4), 2150));
    return () => timers.forEach(clearTimeout);
  }, [open, run]);
  const done = step >= 4 && summary;
  const detail = [
    `${txns.length.toLocaleString("en-IN")} records from 4 files`,
    "Dates → ISO, amounts → ₹, RRN/UTR extracted from narrations; failed switch txns excluded",
    "Exact → fuzzy reference → amount + date → live rules → one-to-many → reversal",
    summary ? `${summary.exceptions} exceptions classified by root cause (8 break types + missing files)` : "Root-cause classifier on every unmatched record",
    summary ? `Finished in ${(summary.durationMs / 1000).toFixed(2)}s of compute` : "",
  ];
  return (
    <Dialog open={open} onOpenChange={(o) => (done || !o ? onOpenChange(o) : null)}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" /> Running reconciliation
          </DialogTitle>
          <DialogDescription>Bank ↔ GL · Switch ↔ Bank · Bank ↔ Card settlement</DialogDescription>
        </DialogHeader>
        <ol className="space-y-3">
          {STEPS.map((s, i) => {
            const state = i < step || (i === 4 && done) ? "done" : i === step ? "active" : "todo";
            return (
              <motion.li key={s} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} className="flex items-start gap-3">
                <span className="mt-0.5">
                  {state === "done" ? <CheckCircle2 className="h-5 w-5 text-success" /> : state === "active" ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : <CircleDashed className="h-5 w-5 text-muted-foreground/50" />}
                </span>
                <div>
                  <p className={cn("font-medium", state === "todo" && "text-muted-foreground")}>{s}</p>
                  <p className="text-xs text-muted-foreground">{detail[i]}</p>
                </div>
              </motion.li>
            );
          })}
        </ol>
        <Progress value={done ? 100 : (step / 4) * 100} />
        {done && summary ? (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                ["Match rate", pct(summary.matchRate)],
                ["Auto-matched", summary.autoMatched],
                ["AI suggestions", summary.suggested],
                ["Exceptions", summary.exceptions],
              ].map(([l, v]) => (
                <div key={l} className="rounded-lg border bg-secondary/40 p-2">
                  <p className="text-lg font-semibold num">{v}</p>
                  <p className="text-[11px] text-muted-foreground">{l}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" asChild onClick={() => onOpenChange(false)}>
                <Link to="/exceptions">Open exceptions</Link>
              </Button>
              <Button asChild onClick={() => onOpenChange(false)} data-tour="review-suggestions">
                <Link to="/matches">
                  Review {summary.suggested} suggestions <ArrowRight />
                </Link>
              </Button>
            </div>
          </motion.div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export default function Workbench() {
  const me = useMe();
  const { files, hasRun, summary, exceptions, saveTemplate } = useApp();
  const [queue, setQueue] = React.useState<{ file: ParsedFile; mapping: MappingResult }[]>([]);
  const [viewing, setViewing] = React.useState<SourceKind>();
  const [loading, setLoading] = React.useState(false);
  const [runOpen, setRunOpen] = React.useState(false);
  const [confirmRerun, setConfirmRerun] = React.useState(false);
  const [drag, setDrag] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const templates = useApp((s) => s.templates);
  const loadedCount = (Object.keys(SOURCE_LABEL) as SourceKind[]).filter((k) => files[k]).length;

  const handleFiles = async (list: FileList | File[]) => {
    const arr = Array.from(list).filter((f) => /\.(csv|xlsx?|txt)$/i.test(f.name));
    if (!arr.length) return toast.error("Please drop CSV or XLSX files");
    try {
      const parsed = await Promise.all(arr.map(readUpload));
      setQueue((q) => [...q, ...parsed.filter((p) => p.rows.length).map((p) => ({ file: p, mapping: mapFile(p, templates) }))]);
    } catch (e) {
      toast.error("Could not read file", { description: String(e) });
    }
  };

  const loadSamples = async () => {
    setLoading(true);
    try {
      const res = await loadSampleFiles();
      toast.success("4 sample files loaded and auto-mapped", { description: res.map((r) => `${r.mapping.label}: ${r.records} records (${r.mapping.sourceConfidence}%)`).join(" · ") });
    } catch (e) {
      toast.error("Could not load the sample files", { description: String(e) });
    } finally {
      setLoading(false);
    }
  };

  const tryV2 = async () => {
    try {
      const p = await fetchSample("switch_file_v2_changed_format.csv");
      setQueue((q) => [...q, { file: p, mapping: mapFile(p, templates) }]);
    } catch (e) {
      toast.error(String(e));
    }
  };

  const current = queue[0];
  const myOpen = uniqueOpen(exceptions)
    .filter((e) => e.assignee === me?.id)
    .sort((a, b) => b.ageDays - a.ageDays || b.amount - a.amount);

  return (
    <div>
      <PageHeader
        title={`Good morning, ${me?.name.split(" ")[0] ?? "there"}`}
        description="Load today's files, let ReconAI map and match them, then work the exceptions."
        why={"Robin: “If the format changes, the macro breaks and I have to ask IT.”"}
      >
        <Button variant="outline" onClick={loadSamples} disabled={loading} data-tour="load-samples">
          {loading ? <Loader2 className="animate-spin" /> : <Files />} Load sample files
        </Button>
        <Button
          data-tour="run-recon"
          onClick={() => {
            if (!files.bank || !files.gl) return toast.error("Load at least the bank statement and the general ledger first");
            if (hasRun) setConfirmRerun(true);
            else setRunOpen(true);
          }}
          disabled={loadedCount < 2}
          className={cn(loadedCount === 4 && !hasRun && "animate-pulse-ring")}
        >
          <Play /> {hasRun ? "Re-run reconciliation" : "Run reconciliation"}
        </Button>
      </PageHeader>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Load files</CardTitle>
            <CardDescription>Drag & drop CSV or XLSX. Any column layout — the AI mapper works out which file it is.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                handleFiles(e.dataTransfer.files);
              }}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
              role="button"
              tabIndex={0}
              className={cn("flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition", drag ? "border-primary bg-primary/5" : "hover:border-primary/50 hover:bg-secondary/40")}
            >
              <Upload className="h-7 w-7 text-primary" />
              <p className="font-medium">Drop bank, switch, GL or card files here</p>
              <p className="text-xs text-muted-foreground">or click to browse · .csv, .xlsx</p>
              <input ref={inputRef} type="file" accept=".csv,.xlsx,.xls,.txt" multiple className="hidden" onChange={(e) => e.target.files && handleFiles(e.target.files)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(Object.keys(SOURCE_LABEL) as SourceKind[]).map((k) => {
                const f = files[k];
                const Icon = SOURCE_ICON[k];
                const avg = f ? Math.round(f.mapping.filter((m) => m.field !== "ignore").reduce((a, m) => a + m.confidence, 0) / Math.max(1, f.mapping.filter((m) => m.field !== "ignore").length)) : 0;
                return (
                  <div key={k} className={cn("rounded-lg border p-3 transition", f ? "bg-card" : "bg-secondary/30")}>
                    <div className="flex items-center gap-2">
                      <div className={cn("rounded-md p-1.5", f ? "bg-success/12 text-success" : "bg-secondary text-muted-foreground")}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <p className="flex-1 font-medium">{SOURCE_LABEL[k]}</p>
                      {f ? <CheckCircle2 className="h-4 w-4 text-success" /> : <span className="text-xs text-muted-foreground">waiting</span>}
                    </div>
                    {f ? (
                      <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                        <p className="truncate">
                          {f.name} · <span className="num">{f.rows}</span> rows
                        </p>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={f.renamedColumns.length ? "warning" : "success"}>{f.renamedColumns.length ? `${f.renamedColumns.length} columns remapped` : `Auto-mapped ${avg}%`}</Badge>
                          <button className="text-primary hover:underline" onClick={() => setViewing(k)}>
                            View mapping
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-muted-foreground">Not loaded yet</p>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-accent/60 px-3 py-2.5 text-sm">
              <span className="flex items-center gap-2 text-accent-foreground">
                <Wand2 className="h-4 w-4" /> Switch vendor changed their file layout? Try it.
              </span>
              <Button size="sm" variant="outline" onClick={tryV2} data-tour="try-v2">
                <FileUp /> Load switch_file_v2_changed_format.csv
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Last run</CardTitle>
              <CardDescription>{summary ? `${fmtDateTime(summary.ranAt)} · ${summary.totalRecords.toLocaleString("en-IN")} records in scope` : "Run reconciliation to see results"}</CardDescription>
            </CardHeader>
            <CardContent>
              {summary ? (
                <div className="space-y-3">
                  <div className="flex items-end gap-3">
                    <p className="text-4xl font-semibold tracking-tight num">{pct(summary.matchRate)}</p>
                    <p className="pb-1 text-sm text-muted-foreground">match rate</p>
                  </div>
                  {(Object.keys(summary.byRecon) as (keyof typeof summary.byRecon)[]).map((r) => {
                    const v = summary.byRecon[r];
                    return (
                      <div key={r}>
                        <div className="mb-1 flex justify-between text-xs">
                          <span>{RECON_LABEL[r]}</span>
                          <span className="num text-muted-foreground">
                            {v.matched}/{v.total}
                          </span>
                        </div>
                        <Progress value={(v.matched / Math.max(1, v.total)) * 100} />
                      </div>
                    );
                  })}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button variant="outline" size="sm" asChild>
                      <Link to="/matches">
                        <GitCompareArrows /> {summary.suggested} suggestions
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link to="/exceptions">
                        <AlertTriangle /> {uniqueOpen(exceptions).length} exceptions
                      </Link>
                    </Button>
                  </div>
                </div>
              ) : (
                <ol className="space-y-2 text-sm text-muted-foreground">
                  <li className={cn(loadedCount === 4 && "text-success")}>1. Load the four files ({loadedCount}/4)</li>
                  <li>2. Run reconciliation (under 3 seconds)</li>
                  <li>3. Review suggestions & exceptions</li>
                </ol>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>My queue</CardTitle>
              <CardDescription>{myOpen.length ? `${myOpen.length} open items assigned to you, oldest first` : "Exceptions assigned to you will appear here"}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {myOpen.slice(0, 6).map((e) => (
                <button key={e.id} onClick={() => useApp.getState().openException(e.id)} className="flex w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left text-sm hover:bg-secondary">
                  <span className="font-mono text-xs text-muted-foreground">{e.id}</span>
                  <BreakBadge type={e.rootCause.type} />
                  <span className="flex-1 text-right font-medium num">{inrShort(e.amount)}</span>
                  <SlaBadge sla={slaOf(e.ageDays)} age={e.ageDays} />
                </button>
              ))}
              {myOpen.length > 6 ? (
                <Button variant="link" size="sm" asChild className="px-0">
                  <Link to="/exceptions?assignee=me">View all {myOpen.length}</Link>
                </Button>
              ) : null}
              {!myOpen.length && hasRun ? <p className="text-sm text-muted-foreground">Nothing assigned to you — nice.</p> : null}
            </CardContent>
          </Card>
        </div>
      </div>

      <TodaysFiles className="mt-5" />

      {summary ? (
        <Card className="mt-5">
          <CardHeader>
            <CardTitle>How today's records were matched</CardTitle>
            <CardDescription>Passes run in order; each record is used at most once per reconciliation.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ["exact", "Exact (amount + ref)"],
              ["fuzzy_ref", "Fuzzy reference"],
              ["amount_date", "Amount + date window"],
              ["custom_rule", "Live custom rules"],
              ["one_to_many", "One-to-many"],
              ["reversal", "Reversal pairing"],
            ].map(([k, l]) => (
              <div key={k} className="rounded-lg border p-3">
                <p className="text-2xl font-semibold num">{summary.byPass[k] ?? 0}</p>
                <p className="text-xs text-muted-foreground">{l}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {current ? (
        <MappingDialog
          open
          file={current.file}
          initial={current.mapping}
          onOpenChange={(o) => !o && setQueue((q) => q.slice(1))}
          onConfirm={(m, save) => {
            const r = commitFile(current.file, m);
            if (save) saveTemplate(m.source, Object.fromEntries(m.mappings.filter((x) => x.field !== "ignore").map((x) => [x.column, x.field])));
            toast.success(mappingSummary(m), { description: `${r.records} records loaded${r.excluded ? ` · ${r.excluded} failed/declined switch txns excluded` : ""}${save ? " · template saved" : ""}` });
            setQueue((q) => q.slice(1));
          }}
        />
      ) : null}
      {viewing && files[viewing] ? (
        <MappingDialog
          open
          readOnly
          initial={{
            source: viewing,
            label: SOURCE_LABEL[viewing],
            mappings: files[viewing]!.mapping,
            renamedColumns: files[viewing]!.renamedColumns,
            reordered: files[viewing]!.reordered,
            sourceConfidence: Math.round(files[viewing]!.mapping.filter((m) => m.field !== "ignore").reduce((a, m) => a + m.confidence, 0) / 6),
            usedTemplate: false,
          }}
          file={{ name: files[viewing]!.name, headers: [], rows: Array(files[viewing]!.rows).fill({}) }}
          onOpenChange={() => setViewing(undefined)}
        />
      ) : null}
      <RunDialog open={runOpen} onOpenChange={setRunOpen} />
      <ConfirmDialog
        open={confirmRerun}
        onOpenChange={setConfirmRerun}
        title="Re-run reconciliation?"
        description="Re-running rebuilds today's matches and exceptions from the loaded files and live rules. Decisions made since the last run (accepted suggestions, proposals) are reset; the audit trail is kept."
        confirmLabel="Re-run"
        onConfirm={() => setRunOpen(true)}
      />
    </div>
  );
}

import { isFileException } from "@/lib/expectedFiles";
import * as React from "react";
import { toast } from "sonner";
import { Brain, FileText, GitMerge, History as HistoryIcon, Info, Lightbulb, MessageSquare, Paperclip, Send, Trash2, UserRoundCog, Wand2 } from "lucide-react";
import { buildIndex, topSimilar } from "@/lib/similarity";
import { PAST_CASES, type PastCase } from "@/lib/seed/pastCases";
import type { ReconException } from "@/lib/types";
import { ANALYSTS, BREAK_INFO, GL_ACCOUNTS, PROCESS_MAP, RECON_LABEL, userName, FINANCE_WRITE_OFF_LIMIT } from "@/lib/constants";
import { bestCandidates, buildContext, slaOf } from "@/lib/classifier";
import { fmtDateTime, inr } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { useMe, useTxnMap } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { Avatar, BreakBadge, Confidence, LevelChip, ReasonDialog, SlaBadge } from "./shared";
import { describeEscalation } from "@/lib/escalation";
import { RecordCard, RESULT_STYLE } from "./RecordView";
import { AuditList } from "./AuditList";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Dialog, SheetContent } from "./ui/dialog";
import { NativeSelect, Textarea, Label } from "./ui/input";
import { Tip } from "./ui/misc";

export const EXC_STATUS: Record<ReconException["status"], { label: string; v: "default" | "warning" | "success" | "secondary" | "danger" }> = {
  open: { label: "Open", v: "secondary" },
  investigating: { label: "Investigating", v: "default" },
  proposed: { label: "Fix proposed", v: "warning" },
  resolved: { label: "Resolved", v: "success" },
  written_off: { label: "Written off", v: "danger" },
};

const PAST_INDEX = buildIndex(PAST_CASES);

export function ExceptionDrawer() {
  const drawer = useApp((s) => s.drawer);
  const close = useApp((s) => s.closeDrawer);
  const exceptions = useApp((s) => s.exceptions);
  const e = drawer?.type === "exception" ? exceptions.find((x) => x.id === drawer.id) : undefined;
  return (
    <Dialog open={!!e} onOpenChange={(o) => !o && close()}>
      {e ? <ExceptionPanel e={e} /> : null}
    </Dialog>
  );
}

function ExceptionPanel({ e }: { e: ReconException }) {
  const me = useMe();
  const { txns, matches, audit, proposals, proposeManualMatch, proposeWriteOff, reassign, addNote, addAttachment, escalation } = useApp();
  const esc = describeEscalation(e, escalation);
  const tmap = useTxnMap();
  const t = tmap[e.txnId];
  const [dlg, setDlg] = React.useState<"match" | "writeoff" | "reassign" | null>(null);
  const [cand, setCand] = React.useState<string>();
  const [assignee, setAssignee] = React.useState(e.assignee ?? ANALYSTS[0].id);
  const [note, setNote] = React.useState("");
  const [prefill, setPrefill] = React.useState("");
  const fileRef = React.useRef<HTMLInputElement>(null);
  const candidates = React.useMemo(() => (t && !isFileException(t.id) ? bestCandidates(t, e.reconId, buildContext(txns, matches), 3) : []), [t, e.reconId, txns, matches]);
  const related = proposals.filter((p) => p.exceptionIds.includes(e.id));
  const history = audit.filter((a) => a.entityId === e.id || related.some((p) => p.id === a.entityId));
  const actionable = e.status === "open" || e.status === "investigating";
  const isManager = me?.role === "manager";
  const canPropose = me && me.role !== "controller" && actionable;
  const result = (r: { ok: boolean; message: string }) => {
    (r.ok ? toast.success : toast.error)(r.message);
    if (r.ok) {
      setDlg(null);
      setPrefill("");
    }
  };
  const similar = React.useMemo(() => (t ? topSimilar({ narration: t.text, breakType: e.rootCause.type, amount: e.amount, process: e.process }, PAST_INDEX, 3) : []), [t, e.rootCause.type, e.amount, e.process]);
  const applyFix = (c: PastCase) => {
    setPrefill(`Same fix as ${c.id} (${c.resolution.toLowerCase()}): ${c.note}`);
    if (c.action === "match") {
      setCand(candidates[0]?.txn.id);
      setDlg("match");
    } else setDlg("writeoff");
  };
  if (!t) return null;
  const info = BREAK_INFO[e.rootCause.type];

  return (
    <SheetContent
      title={
        <span className="flex flex-wrap items-center gap-2">
          {e.id} · <span className="num">{inr(e.amount)}</span> <BreakBadge type={e.rootCause.type} /> <SlaBadge sla={slaOf(e.ageDays)} age={e.ageDays} />
        </span>
      }
      description={
        <span className="flex flex-wrap items-center gap-2">
          {RECON_LABEL[e.reconId]} · {PROCESS_MAP[e.process].name} · GL {e.glAccount} {GL_ACCOUNTS[e.glAccount]} <Badge variant={EXC_STATUS[e.status].v}>{EXC_STATUS[e.status].label}</Badge>
        </span>
      }
    >
      <div className="grid gap-6 p-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="space-y-6">
          <div className="rounded-lg border border-primary/25 bg-primary/5 p-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
                <Brain className="h-3.5 w-3.5" /> AI root-cause hint
              </p>
              <Confidence value={e.rootCause.confidence} />
            </div>
            <p className="font-semibold" style={{ color: info.color }}>
              {info.label}
            </p>
            <p className="mt-1 text-sm">{e.rootCause.reason}</p>
            <div className="mt-3 flex gap-2 rounded-md bg-card p-2.5 text-sm">
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <span>
                <b>Suggested fix:</b> {e.suggestedFix}
              </span>
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">Unmatched record</p>
            <RecordCard t={t} />
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">Candidate matches</p>
            {candidates.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No plausible counterpart on the other side — consistent with “{info.short}”.</p>
            ) : (
              <div className="space-y-2">
                {candidates.map(({ txn, score }) => (
                  <div key={txn.id} className={cn("rounded-lg border p-3", cand === txn.id && "border-primary ring-1 ring-primary/40")}>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs">{txn.id}</span>
                      <span className="flex-1 truncate text-xs text-muted-foreground">{txn.text}</span>
                      <span className="text-sm font-medium num">{inr(txn.amount)}</span>
                      <Confidence value={score.confidence} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {score.breakdown.map((f) => (
                        <Tip key={f.field} content={f.note}>
                          <span className={cn("rounded-full border px-2 py-0.5 text-[11px]", RESULT_STYLE[f.result])}>{f.field}</span>
                        </Tip>
                      ))}
                      {canPropose ? (
                        <Button
                          size="xs"
                          variant="outline"
                          className="ml-auto"
                          onClick={() => {
                            setCand(txn.id);
                            setDlg("match");
                          }}
                        >
                          <GitMerge /> Propose match
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div data-tour="similar-cases">
            <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <HistoryIcon className="h-4 w-4 text-primary" /> AI suggestion based on past resolutions
              <Tip content="ReconAI compares this exception with 40 resolved cases using TF-IDF cosine similarity over the narration words (reference numbers removed), the break type (weighted 3×), the amount band (under ₹10 K / ₹10 K–₹1 L / ₹1 L–₹10 L / above ₹10 L, weighted 2×) and the process. Rare words count more than common ones. “Apply same fix” only pre-fills a proposal — a checker still approves it.">
                <Info className="h-3.5 w-3.5 cursor-help text-muted-foreground" aria-label="How similarity is calculated" />
              </Tip>
            </p>
            <div className="space-y-2">
              {similar.map(({ item: c, score, shared }) => {
                const disabled = !canPropose || (c.action === "match" && !candidates.length);
                const firstEnabled = similar.find((x) => canPropose && !(x.item.action === "match" && !candidates.length))?.item.id === c.id;
                return (
                  <div key={c.id} className="rounded-lg border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary num">{Math.round(score * 100)}% similar</span>
                      <span className="font-mono text-xs text-muted-foreground">{c.id}</span>
                      <BreakBadge type={c.breakType} />
                      <span className="ml-auto text-sm font-medium num">{inr(c.amount, { decimals: false })}</span>
                    </div>
                    <p className="mt-1.5 truncate font-mono text-[12px] text-muted-foreground">{c.narration}</p>
                    <p className="mt-1.5 text-sm">
                      <b>{c.resolution}.</b> {c.note}
                    </p>
                    <div className="mt-2 flex flex-wrap items-end gap-2 text-[11px] text-muted-foreground">
                      <span className="min-w-0 flex-1">
                        Resolved by {userName(c.resolvedBy)} · approved by {userName(c.approvedBy)} · {c.resolvedOn}
                        <span className="block">Shared: {shared.join(" · ")}</span>
                      </span>
                      <Tip content={!canPropose ? "Only makers can propose fixes for open exceptions" : disabled ? "No candidate counterpart today, so a match can't be proposed" : `Pre-fills a ${c.action === "match" ? "match" : "write-off"} proposal with this resolution — a checker still approves it`}>
                        <span className="ml-auto">
                          <Button size="xs" variant="outline" disabled={disabled} onClick={() => applyFix(c)} data-tour={firstEnabled ? "apply-fix" : undefined}>
                            <Wand2 /> Apply same fix
                          </Button>
                        </span>
                      </Tip>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">History</p>
            <AuditList entries={history} empty="Created by the reconciliation run. No manual actions yet." />
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-lg border bg-card p-4">
            <p className="mb-3 text-sm font-semibold">Actions</p>
            <div className="grid gap-2">
              <Tip content={!canPropose ? (me?.role === "controller" ? "Finance approves; analysts and managers propose." : "This exception already has a pending or final decision.") : "Pick a candidate on the left, or choose here"}>
                <span>
                  <Button className="w-full justify-start" variant="outline" disabled={!canPropose || !candidates.length} onClick={() => { setCand(candidates[0]?.txn.id); setDlg("match"); }}>
                    <GitMerge /> Propose match
                  </Button>
                </span>
              </Tip>
              <Tip content={!canPropose ? "Not available for this exception / role" : e.amount > FINANCE_WRITE_OFF_LIMIT ? "Above ₹1 L: needs checker and Finance Controller approval" : "Needs checker approval"}>
                <span>
                  <Button className="w-full justify-start" variant="outline" disabled={!canPropose} onClick={() => setDlg("writeoff")} data-tour="propose-writeoff">
                    <Trash2 /> Propose write-off
                  </Button>
                </span>
              </Tip>
              <Tip content={isManager ? "" : "Only the Recon Manager reassigns work"}>
                <span>
                  <Button className="w-full justify-start" variant="outline" disabled={!isManager || !actionable} onClick={() => setDlg("reassign")}>
                    <UserRoundCog /> Reassign
                  </Button>
                </span>
              </Tip>
            </div>
            <div className="mt-4 flex items-center gap-2 border-t pt-3 text-sm">
              <Avatar userId={e.assignee} size={26} />
              <div className="leading-tight">
                <p className="font-medium">{userName(e.assignee)}</p>
                <p className="text-xs text-muted-foreground">Assignee · complexity {"●".repeat(e.complexity)}{"○".repeat(3 - e.complexity)}</p>
              </div>
            </div>
            <div className="mt-3 flex items-start gap-2 border-t pt-3 text-sm" data-tour="exc-escalation">
              <LevelChip level={esc.level} />
              <div className="leading-tight">
                <p className="font-medium">{esc.level ? `Escalated to ${userName(esc.owner)}` : "Not escalated yet"}</p>
                <p className="text-xs text-muted-foreground">
                  {esc.level ? esc.why : "Below every trigger"}
                  {esc.next && actionable ? ` · ${esc.next}` : ""}
                </p>
              </div>
            </div>
            {related.length ? (
              <div className="mt-3 space-y-1 border-t pt-3 text-xs">
                {related.map((p) => (
                  <p key={p.id}>
                    <span className="font-mono">{p.id}</span> · {p.type === "write_off" ? "write-off" : "match"} ·{" "}
                    <Badge variant={p.status === "approved" ? "success" : p.status === "rejected" ? "danger" : "warning"}>{p.status.replace("_", " ")}</Badge>
                  </p>
                ))}
              </div>
            ) : null}
          </div>

          <div className="rounded-lg border bg-card p-4">
            <p className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
              <MessageSquare className="h-4 w-4" /> Notes ({e.notes.length})
            </p>
            <div className="max-h-72 space-y-3 overflow-y-auto scroll-thin">
              {e.notes.map((n) => (
                <div key={n.id} className="flex gap-2">
                  <Avatar userId={n.author} size={24} />
                  <div className="flex-1 rounded-lg bg-secondary/70 px-3 py-2 text-sm">
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{userName(n.author)}</span> · {fmtDateTime(n.at)}
                    </p>
                    <p className="mt-0.5">{n.text}</p>
                  </div>
                </div>
              ))}
              {!e.notes.length ? <p className="text-sm text-muted-foreground">No notes yet. Record what you checked so the next person doesn't repeat it.</p> : null}
            </div>
            <div className="mt-3 flex gap-2">
              <Textarea value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="Add a note…" className="min-h-[38px]" />
              <Button
                size="icon"
                aria-label="Add note"
                disabled={!note.trim()}
                onClick={() => {
                  const r = addNote(e.id, note);
                  if (r.ok) {
                    setNote("");
                    toast.success("Note added");
                  }
                }}
              >
                <Send />
              </Button>
            </div>
          </div>

          <div className="rounded-lg border bg-card p-4">
            <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <Paperclip className="h-4 w-4" /> Attachments ({e.attachments.length})
            </p>
            {e.attachments.map((a) => (
              <p key={a} className="flex items-center gap-1.5 text-sm">
                <FileText className="h-3.5 w-3.5 text-muted-foreground" /> {a}
              </p>
            ))}
            <Button size="sm" variant="outline" className="mt-2" onClick={() => fileRef.current?.click()}>
              <Paperclip /> Attach evidence
            </Button>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              onChange={(ev) => {
                const f = ev.target.files?.[0];
                if (f) toast.success(addAttachment(e.id, f.name).message, { description: "Demo: only the file name is recorded (no server)." });
                ev.target.value = "";
              }}
            />
            <p className="mt-2 text-xs text-muted-foreground">Placeholder — in production, files go to the document store; here only the name is logged.</p>
          </div>
        </div>
      </div>

      <ReasonDialog
        open={dlg === "match"}
        onOpenChange={(o) => { if (!o) { setDlg(null); setPrefill(""); } }}
        initialReason={prefill}
        title={`Propose match for ${e.id}`}
        description={cand ? `Match ${t.id} with ${cand}. A checker must approve it.` : "Choose a candidate."}
        confirmLabel="Send for approval"
        presets={["Same customer and amount; reference format differs.", "Confirmed with switch MIS report."]}
        onConfirm={(r) => cand && result(proposeManualMatch(e.id, cand, r))}
      >
        <NativeSelect value={cand} onChange={(ev) => setCand(ev.target.value)} aria-label="Counterpart">
          {candidates.map((c) => (
            <option key={c.txn.id} value={c.txn.id}>
              {c.txn.id} · {inr(c.txn.amount)} · score {c.score.confidence}%
            </option>
          ))}
        </NativeSelect>
      </ReasonDialog>
      <ReasonDialog
        open={dlg === "writeoff"}
        onOpenChange={(o) => { if (!o) { setDlg(null); setPrefill(""); } }}
        initialReason={prefill}
        title={`Propose write-off of ${inr(e.amount)}`}
        destructive
        description={
          <span>
            {e.id} · {t.text}. Write-offs are always high-risk. {e.amount > FINANCE_WRITE_OFF_LIMIT ? <b>Above ₹1 L: the Recon Manager approves first, then the Finance Controller.</b> : "The Recon Manager must approve."}
          </span>
        }
        confirmLabel="Propose write-off"
        presets={["Remitter untraceable after 3 follow-ups with sending bank; unclaimed beyond policy window.", "Immaterial difference; cost of investigation exceeds amount."]}
        onConfirm={(r) => result(proposeWriteOff(e.id, r))}
      />
      <ReasonDialog
        open={dlg === "reassign"}
        onOpenChange={(o) => !o && setDlg(null)}
        title={`Reassign ${e.id}`}
        confirmLabel="Reassign"
        presets={["Needs a specialist on this process.", "Balancing team workload."]}
        onConfirm={(r) => result(reassign([e.id], assignee, r))}
      >
        <div className="grid gap-1.5">
          <Label>Assign to</Label>
          <NativeSelect value={assignee} onChange={(ev) => setAssignee(ev.target.value)}>
            {ANALYSTS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} — {Math.round((a.skills?.[e.process] ?? 0) * 100)}% {PROCESS_MAP[e.process].short} skill
              </option>
            ))}
          </NativeSelect>
        </div>
      </ReasonDialog>
    </SheetContent>
  );
}

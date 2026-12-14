import { fileChecklist } from "@/lib/expectedFiles";
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUp, Bot, Cpu, RotateCcw, Sparkles } from "lucide-react";
import { SUGGESTED_QUESTIONS, answerRuleBased, answerWithClaude, type AssistantInput } from "@/lib/assistant";
import { useApp } from "@/store/useApp";
import { useMe, useTxnMap } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { Dialog, SheetContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "./shared";

interface Msg {
  role: "user" | "assistant";
  content: string;
  via?: "rules" | "claude" | "fallback";
}

/** Renders the assistant's lightweight markdown: lines, "- " bullets, **bold**, record ids and {{page:/x|Label}} links. */
function Rich({ text, onRef, onPage }: { text: string; onRef: (id: string) => void; onPage: (to: string) => void }) {
  const inline = (s: string, key: string) => {
    const parts = s.split(/(\*\*[^*]+\*\*|\{\{page:[^}|]+\|[^}]+\}\}|\bEXC-\d{4}\b|\bM-[A-Z]{2}-\d{4}\b|\bAPR-\d{4}\b|\bRUN-\d{4}\b|₹[\d,]+(?:\.\d+)?(?: ?(?:L|Cr)\b)?)/g);
    return parts.map((p, i) => {
      const k = `${key}-${i}`;
      if (!p) return null;
      if (p.startsWith("**") && p.endsWith("**")) return <strong key={k} className="font-semibold">{inline(p.slice(2, -2), k)}</strong>;
      if (p.startsWith("₹")) return <span key={k} className="whitespace-nowrap font-medium num">{p}</span>;
      if (/^RUN-\d{4}$/.test(p)) return <button key={k} onClick={() => onPage("/runs")} className="id-chip text-primary hover:bg-primary/10">{p}</button>;
      const page = p.match(/^\{\{page:([^}|]+)\|([^}]+)\}\}$/);
      if (page)
        return (
          <button key={k} onClick={() => onPage(page[1])} className="font-medium text-primary underline-offset-2 hover:underline">
            {page[2]} →
          </button>
        );
      if (/^(EXC-\d{4}|M-[A-Z]{2}-\d{4}|APR-\d{4})$/.test(p))
        return (
          <button key={k} onClick={() => onRef(p)} className="id-chip text-primary hover:bg-primary/10" aria-label={`Open ${p}`}>
            {p}
          </button>
        );
      return <React.Fragment key={k}>{p}</React.Fragment>;
    });
  };
  const lines = text.split("\n");
  const out: React.ReactNode[] = [];
  let bullets: React.ReactNode[] = [];
  const flush = () => {
    if (bullets.length) out.push(<ul key={`ul-${out.length}`} className="my-1 list-disc space-y-1 pl-4">{bullets}</ul>);
    bullets = [];
  };
  lines.forEach((l, i) => {
    if (/^\s*-\s+/.test(l)) bullets.push(<li key={i}>{inline(l.replace(/^\s*-\s+/, ""), `l${i}`)}</li>);
    else {
      flush();
      if (l.trim()) out.push(<p key={i} className="my-1">{inline(l, `l${i}`)}</p>);
    }
  });
  flush();
  return <div className="text-body">{out}</div>;
}

let pendingQuestion: string | null = null;
/** Lets the command palette hand a question to the assistant before it opens. */
export function queueAssistantQuestion(q: string) {
  pendingQuestion = q;
}

export function AssistantPanel() {
  const open = useApp((s) => s.assistantOpen);
  const setOpen = useApp((s) => s.setAssistant);
  const { exceptions, matches, proposals, hasRun, apiKey, useClaude, openException, openMatch } = useApp();
  const txns = useTxnMap();
  const me = useMe();
  const nav = useNavigate();
  const [msgs, setMsgs] = React.useState<Msg[]>([]);
  const [q, setQ] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const endRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, busy]);

  const escalation = useApp((st) => st.escalation);
  const runs = useApp((st) => st.runs);
  const files = useApp((st) => st.files);
  const input: AssistantInput = { txns, exceptions, matches, proposals, user: me, hasRun, escalation, runs, files: fileChecklist(files) };

  const ask = async (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    setQ("");
    const history = msgs.map(({ role, content }) => ({ role, content }));
    setMsgs((m) => [...m, { role: "user", content: text }]);
    setBusy(true);
    let reply: Msg;
    if (useClaude && apiKey) {
      try {
        const a = await answerWithClaude(text, input, apiKey, history);
        reply = { role: "assistant", content: a || answerRuleBased(text, input), via: "claude" };
      } catch {
        reply = { role: "assistant", content: answerRuleBased(text, input), via: "fallback" };
      }
    } else {
      await new Promise((r) => setTimeout(r, 450));
      reply = { role: "assistant", content: answerRuleBased(text, input), via: "rules" };
    }
    setMsgs((m) => [...m, reply]);
    setBusy(false);
  };

  React.useEffect(() => {
    if (open && pendingQuestion) {
      const pq = pendingQuestion;
      pendingQuestion = null;
      void ask(pq);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const onRef = (id: string) => {
    setOpen(false);
    if (id.startsWith("EXC-")) openException(id);
    else if (id.startsWith("M-")) openMatch(id);
    else nav("/approvals");
  };
  const onPage = (to: string) => {
    setOpen(false);
    nav(to);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <SheetContent
        className="max-w-[460px]"
        bodyClassName="flex min-h-0 flex-col overflow-hidden"
        title={
          <span className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="h-4 w-4" />
            </span>
            Ask ReconAI
            <Badge variant={useClaude && apiKey ? "info" : "secondary"} className="ml-1" title={useClaude && apiKey ? "Answers come from Claude, grounded in today's data" : "Deterministic answers from built-in rules — no API key needed"}>
              {useClaude && apiKey ? <><Cpu className="h-3 w-3" /> Claude</> : "Rule-based"}
            </Badge>
          </span>
        }
        description="Answers come from today's live reconciliation data. Click any ID to open it."
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 scroll-thin" data-tour="assistant-messages">
            {msgs.length === 0 ? (
              <div className="rounded-xl border bg-muted/40 p-4">
                <p className="text-section">What do you want to know?</p>
                <p className="mt-0.5 text-caption text-muted-foreground">Pick a question or type your own.</p>
                <div className="mt-3 flex flex-wrap gap-2" data-tour="assistant-chips">
                  {SUGGESTED_QUESTIONS.map((s, i) => (
                    <button
                      key={s}
                      data-tour={i === 0 ? "assistant-chip-0" : undefined}
                      onClick={() => ask(s)}
                      className="rounded-full border border-border-strong bg-card px-3 py-1.5 text-left text-caption font-medium transition-colors hover:border-primary/50 hover:bg-primary/[0.05] hover:text-primary"
                    >
                      {s}
                    </button>
                  ))}
                </div>
                {!hasRun ? <p className="mt-3 text-caption text-warning">Tip: run a reconciliation first so there's data to talk about.</p> : null}
              </div>
            ) : null}
            {msgs.map((m, i) => (
              <div key={i} className={cn("flex gap-2.5", m.role === "user" && "flex-row-reverse")}>
                {m.role === "user" ? (
                  <Avatar userId={me?.id} size={26} />
                ) : (
                  <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Bot className="h-4 w-4" />
                  </span>
                )}
                <div className={cn("max-w-[88%] rounded-xl px-4 py-2.5", m.role === "user" ? "rounded-tr-sm bg-primary text-primary-foreground" : "rounded-tl-sm border bg-card")}>
                  {m.role === "user" ? <p className="text-body">{m.content}</p> : <Rich text={m.content} onRef={onRef} onPage={onPage} />}
                  {m.role === "assistant" ? (
                    <p className="mt-2 flex items-center gap-1 border-t pt-1.5 text-micro text-subtle">
                      {m.via === "claude" ? <><Cpu className="h-3 w-3" /> Claude · from live data</> : <><Sparkles className="h-3 w-3" /> Rule-based · from live data</>}
                    </p>
                  ) : null}
                  {m.via === "fallback" ? <p className="mt-1 text-micro text-warning">Claude was unreachable, so this answer is rule-based.</p> : null}
                </div>
              </div>
            ))}
            {busy ? (
              <div className="flex items-center gap-2.5">
                <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Bot className="h-4 w-4" />
                </span>
                <span className="flex gap-1 rounded-2xl border bg-card px-3 py-3">
                  {[0, 1, 2].map((d) => (
                    <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground" style={{ animationDelay: `${d * 120}ms` }} />
                  ))}
                </span>
              </div>
            ) : null}
            <div ref={endRef} />
          </div>
          {msgs.length ? (
            <div className="flex gap-1.5 overflow-x-auto border-t px-5 py-2 scroll-thin">
              {SUGGESTED_QUESTIONS.map((s) => (
                <button key={s} onClick={() => ask(s)} disabled={busy} className="shrink-0 rounded-full border px-2.5 py-1 text-caption text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary">
                  {s}
                </button>
              ))}
            </div>
          ) : null}
          <form
            className="flex items-end gap-2 border-t p-4"
            onSubmit={(e) => {
              e.preventDefault();
              ask(q);
            }}
          >
            {msgs.length ? (
              <Button type="button" variant="ghost" size="icon" aria-label="Clear conversation" onClick={() => setMsgs([])}>
                <RotateCcw />
              </Button>
            ) : null}
            <textarea
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  ask(q);
                }
              }}
              rows={1}
              placeholder="Ask about breaks, SLA, workload, suspense…"
              aria-label="Ask a question"
              className="max-h-32 min-h-[40px] flex-1 resize-none rounded-md border border-input bg-background px-3 py-2.5 text-body outline-none transition-shadow placeholder:text-subtle focus-visible:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring/30"
            />
            <Button type="submit" size="icon" disabled={!q.trim() || busy} aria-label="Send">
              <ArrowUp />
            </Button>
          </form>
        </div>
      </SheetContent>
    </Dialog>
  );
}

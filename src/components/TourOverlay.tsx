import * as React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronUp, MessageSquareQuote, Wand2, X } from "lucide-react";
import { USER_MAP } from "@/lib/constants";
import { PAST_CASES } from "@/lib/seed/pastCases";
import { useApp, type AppState } from "@/store/useApp";
import { Avatar } from "./shared";
import { Button } from "./ui/button";

type Persona = "robin" | "keshav" | "pabitra" | null;

interface Step {
  title: string;
  body: string;
  why?: { who: string; quote: string };
  /** Who should be signed in for this step. undefined = leave as is. */
  persona?: Persona;
  route?: string;
  /** data-tour targets in priority order; the first one on screen is highlighted. */
  targets?: (s: AppState) => string[];
  doIt?: (ctx: Ctx) => void | Promise<void>;
  doLabel?: string;
  done?: (s: AppState) => boolean;
  keepAssistant?: boolean;
}

interface Ctx {
  nav: (to: string) => void;
  s: () => AppState;
  click: (target: string) => boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const findEl = (t: string) => document.querySelector<HTMLElement>(`[data-tour="${t}"]`);
const writeOff300 = (s: AppState) => s.proposals.find((p) => p.type === "write_off" && p.amount === 300000);
const rollback = (s: AppState) => [...s.proposals].reverse().find((p) => p.type === "run_rollback" && p.status !== "rejected");
const exc300 = (s: AppState) => s.exceptions.find((e) => e.amount === 300000 && e.glAccount === "2190");

const STEPS: Step[] = [
  {
    title: "Welcome to ReconAI",
    body: "This tour walks through one morning at Northwind Bank as three people: an analyst, an ops manager and a finance controller. Every step has a “Do it for me” button if you'd rather watch. Start by picking Robin, the analyst.",
    persona: undefined,
    route: "/",
    targets: () => ["role-robin"],
    doIt: ({ s, nav }) => {
      s().setUser("robin");
      nav("/workbench");
    },
    doLabel: "Sign in as Robin",
    done: (s) => s.currentUser === "robin",
  },
  {
    title: "Robin loads today's files",
    body: "Four sources: bank statement, UPI/IMPS switch, general ledger and card settlement. ReconAI recognises each file and maps its columns, showing its confidence. No macros to fix when a format changes.",
    why: { who: "Robin", quote: "If the format changes, the macro breaks and I have to ask IT." },
    persona: "robin",
    route: "/workbench",
    targets: () => ["load-samples"],
    doIt: ({ click }) => {
      click("load-samples");
    },
    doLabel: "Load the sample files",
    done: (s) => (["bank", "switch", "gl", "card"] as const).every((k) => s.files[k]),
  },
  {
    title: "Run the matching engine",
    body: "Five passes: exact, fuzzy reference, amount + date, one-to-many and reversal. Most records match in under 3 seconds. Everything else becomes an exception with an AI root cause.",
    why: { who: "Robin", quote: "60% of my day goes on investigating unmatched transactions." },
    persona: "robin",
    route: "/workbench",
    targets: () => ["review-suggestions", "run-recon"],
    doIt: async ({ s, click }) => {
      if (s().hasRun) return;
      click("run-recon");
    },
    doLabel: "Run reconciliation",
    done: (s) => s.hasRun,
  },
  {
    title: "Open an explainable match",
    body: "Anything under 95% confidence waits for a person. Open one: each field is green, amber or red, with a plain-English explanation and a chart of what drove the score.",
    why: { who: "Robin", quote: "Not blindly. I'd want to see which fields matched and why." },
    persona: "robin",
    route: "/matches",
    targets: () => ["match-explanation", "first-match-row"],
    doIt: ({ s }) => {
      const m = s().matches.find((x) => x.status === "suggested" && x.confidence >= 80) ?? s().matches.find((x) => x.status === "suggested");
      if (m) s().openMatch(m.id);
    },
    doLabel: "Open a match",
    done: (s) => s.drawer?.type === "match",
  },
  {
    title: "Three-way: switch ↔ bank ↔ GL",
    body: "Two-way recon can't tell you the switch said money should be there. The three-way view checks every UPI/IMPS item against all three sources: ✓/✗ per source, a status, and the ₹ value at stake. Open a break to see all three records side by side.",
    why: { who: "Keshav", quote: "Two-way tells me bank and GL agree — not whether the switch said the money should be there at all." },
    persona: "robin",
    route: "/three-way",
    targets: (s) => (s.drawer?.type === "threeway" ? [] : ["threeway-row", "threeway-strip"]),
    doIt: ({ click }) => {
      click("threeway-row");
    },
    doLabel: "Open a three-way break",
    done: (s) => s.drawer?.type === "threeway",
  },
  {
    title: "AI suggests a fix from past cases",
    body: "Open the ₹3,00,000 NEFT credit that has sat in suspense for 6 days. Under “AI suggestion based on past resolutions”, ReconAI shows the 3 most similar resolved cases, each with a similarity score and what the team did last time.",
    why: { who: "Robin", quote: "Half the time someone already solved the same break last quarter — but it's in their head or an old email." },
    persona: "robin",
    route: "/exceptions",
    targets: (s) => (s.drawer?.type === "exception" ? ["similar-cases"] : ["exc-300k"]),
    doIt: ({ s }) => {
      const e = exc300(s());
      if (e) s().openException(e.id);
    },
    doLabel: "Open the ₹3 L item",
    done: (s) => s.drawer?.type === "exception" && s.drawer.id === exc300(s)?.id,
  },
  {
    title: "Apply the same fix: propose the write-off",
    body: "Click “Apply same fix” on the closest past case. It pre-fills a write-off with last time's reasoning, which you can edit. It is still only a proposal: because it's over ₹1 L it needs both the Ops Manager and Finance.",
    why: { who: "Pabitra", quote: "I find out about a ₹3 lakh suspense item on day 6 of close. I need to see it on day 1." },
    persona: "robin",
    route: "/exceptions",
    targets: () => ["reason-input", "apply-fix", "propose-writeoff", "exc-300k"],
    doIt: ({ s }) => {
      const e = exc300(s());
      if (!e) return;
      if (!writeOff300(s())) {
        const c = PAST_CASES.find((x) => x.id === "HX-003");
        const r = s().proposeWriteOff(e.id, c ? `Same fix as ${c.id} (${c.resolution.toLowerCase()}): remitter details unavailable after 6 days; sponsor bank confirms no claim.` : "Remitter details unavailable after 6 days; sponsor bank confirms no claim. Propose write-off per suspense policy.");
        (r.ok ? toast.success : toast.error)(r.message);
      }
      s().openException(e.id);
    },
    doLabel: "Propose the write-off",
    done: (s) => !!writeOff300(s),
  },
  {
    title: "Switch to Keshav, the Ops Manager",
    body: "Use the avatar menu at the top right to change role. In a real bank this would be a separate login. The menu is there on every page.",
    why: { who: "Keshav", quote: "I walk around and ask… there's no single dashboard." },
    targets: () => ["switch-keshav", "role-switcher"],
    doIt: ({ s, nav }) => {
      s().setUser("keshav");
      nav("/operations");
    },
    doLabel: "Switch to Keshav",
    done: (s) => s.currentUser === "keshav",
  },
  {
    title: "The dashboard is red on SLA",
    body: "Red tiles hold breaks older than the 3-day SLA. Each tile shows the projected finish against the process cut-off. Below: ageing by value, and a workload chart showing Robin is overloaded, with Auto-assign to fix it.",
    why: { who: "Keshav", quote: "I walk around and ask… there's no single dashboard." },
    persona: "keshav",
    route: "/operations",
    targets: () => ["process-grid"],
  },
  {
    title: "An escalation lands in Keshav's bell",
    body: "The escalation matrix routes ageing and high-value breaks automatically: L1 Robin, L2 Keshav (3 days or ₹1 L), L3 Pabitra (7 days or ₹10 L). Open the bell: alongside approvals and late files, the highlighted escalation links straight to the exception, so nobody has to chase anyone.",
    why: { who: "Keshav", quote: "I hear about a stuck ₹5 lakh item when Finance calls me, not when it gets stuck." },
    persona: "keshav",
    route: "/operations",
    targets: () => ["bell-escalation", "bell-panel", "bell"],
    doIt: () => {
      const el = findEl("bell");
      el?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }));
    },
    doLabel: "Open the bell",
    done: () => !!findEl("bell-panel"),
  },
  {
    title: "…and as an email in the outbox",
    body: "Every notification also produces the email the bank would send: recipient, subject, a summary table and a “View exception” link. This is simulated: no emails leave the demo.",
    why: { who: "Keshav", quote: "I live in Outlook. If it isn't in my inbox, it didn't happen." },
    persona: "keshav",
    route: "/outbox",
    targets: () => ["outbox-email", "outbox-banner"],
  },
  {
    title: "Bulk approve is blocked for high-risk items",
    body: "Select everything and try to bulk approve. Items over ₹1 L, under 80% confidence, or write-offs can't be rubber-stamped. ReconAI blocks the bulk action and says why.",
    why: { who: "Keshav", quote: "1–2 hours a day approving, sometimes in bulk due to pressure." },
    persona: "keshav",
    route: "/approvals",
    targets: () => ["bulk-blocked", "bulk-approve"],
    doIt: () => {
      window.dispatchEvent(new Event("reconai:select-all-approvals"));
    },
    doLabel: "Select all & try",
    done: () => !!findEl("bulk-blocked"),
  },
  {
    title: "Approve the write-off individually",
    body: "Keshav can approve Robin's proposal because a different person made it (maker-checker). He'd be blocked on his own. Because the write-off is over ₹1 L, his approval sends it on to the Finance Controller.",
    why: { who: "Keshav", quote: "1–2 hours a day approving, sometimes in bulk due to pressure." },
    persona: "keshav",
    route: "/approvals",
    targets: () => ["reason-submit", "approve-300k", "approval-300k"],
    doIt: ({ s }) => {
      const p = writeOff300(s());
      if (p?.status === "pending") {
        const r = s().approve(p.id, "Checked evidence: remitter untraceable after 6 days. Approved at checker stage.");
        (r.ok ? toast.success : toast.error)(r.message);
      }
    },
    doLabel: "Approve it",
    done: (s) => {
      const p = writeOff300(s);
      return !!p && p.status !== "pending";
    },
  },
  {
    title: "Backtest a matching rule",
    body: "R-103 widens the IMPS amount band to ±₹50. Before it can go live, replay it on the last 30 days: extra matches, false matches and the before/after match rate. This one looks risky.",
    why: { who: "Keshav", quote: "Changing a rule today means an IT ticket and three weeks. And we can't see what it would have done." },
    persona: "keshav",
    route: "/rules?rule=R-103",
    targets: (s) => (s.rules.find((r) => r.id === "R-103")?.versions.find((v) => v.version === s.rules.find((r) => r.id === "R-103")?.currentVersion)?.backtest ? ["backtest-result"] : ["run-backtest"]),
    doIt: ({ s }) => {
      const r = s().backtestRule("R-103");
      if (r) toast.success(`Backtest done: +${r.extraMatches} matches, ${r.falseMatches} false matches.`);
    },
    doLabel: "Run the backtest",
    done: (s) => {
      const r = s.rules.find((x) => x.id === "R-103");
      return !!r?.versions.find((v) => v.version === r.currentVersion)?.backtest;
    },
  },
  {
    title: "Switch to Pabitra, the Finance Controller",
    body: "Pabitra owns the month-end close. Her dashboard shows unreconciled balances by GL, the suspense trend and how ready the close is.",
    why: { who: "Pabitra", quote: "I find out about a ₹3 lakh suspense item on day 6 of close. I need to see it on day 1." },
    targets: () => ["switch-pabitra", "role-switcher"],
    doIt: ({ s, nav }) => {
      s().setUser("pabitra");
      nav("/finance");
    },
    doLabel: "Switch to Pabitra",
    done: (s) => s.currentUser === "pabitra",
  },
  {
    title: "Finance signs off the write-off",
    body: "Write-offs above ₹1 L need the Finance Controller as the final approver. Open the ₹3 L item and approve it.",
    why: { who: "Pabitra", quote: "When the auditors ask who approved a write-off, I'm digging through emails for a day." },
    persona: "pabitra",
    route: "/approvals",
    targets: () => ["reason-submit", "approve-300k", "approval-300k"],
    doIt: ({ s }) => {
      const p = writeOff300(s());
      if (p?.status === "pending_finance") {
        const r = s().approve(p.id, "Finance sign-off: untraceable NEFT credit, write-off within policy limits.");
        (r.ok ? toast.success : toast.error)(r.message);
      }
    },
    doLabel: "Approve as Finance",
    done: (s) => writeOff300(s)?.status === "approved",
  },
  {
    title: "Suspense drops, the close moves forward",
    body: "Today's point on the NEFT suspense (2190) trend has fallen by ₹3 L, and the close-readiness meter has moved. The close pack (PDF or CSV) is one click away.",
    why: { who: "Pabitra", quote: "I find out about a ₹3 lakh suspense item on day 6 of close. I need to see it on day 1." },
    persona: "pabitra",
    route: "/finance",
    targets: () => ["suspense-trend"],
  },
  {
    title: "Ask the assistant",
    body: "Ask a question in plain English, for example “Why is the NEFT suspense account off?”. Answers come from the live data, with clickable record IDs. It works without an API key; add one in Settings to use Claude.",
    why: { who: "Pabitra", quote: "I just want to ask why the account is off, without raising a ticket and waiting." },
    persona: "pabitra",
    keepAssistant: true,
    targets: (s) => (s.assistantOpen ? ["assistant-messages"] : ["assistant-button"]),
    doIt: async ({ s, click }) => {
      s().setAssistant(true);
      await sleep(450);
      click("assistant-chip-0");
    },
    doLabel: "Ask a question",
    done: (s) => s.assistantOpen,
  },
  {
    title: "Robin proposes rolling back a run",
    body: "Suppose a mis-configured rule went live before today's run. Rather than unpicking hundreds of matches by hand, Robin proposes rolling back the whole run, with a mandatory reason. Nothing changes until a checker approves.",
    why: { who: "Keshav", quote: "When a bad rule slips in, we spend two days unmatching by hand and still miss some." },
    persona: "robin",
    route: "/runs",
    targets: () => ["reason-input", "propose-rollback"],
    doIt: ({ s }) => {
      if (rollback(s())) return;
      const run = s().runs.find((r) => r.status === "active");
      if (!run) return;
      const r = s().proposeRunRollback(run.id, "Experimental IMPS amount-band rule was live during this run; roll back and re-run once it is switched off.");
      (r.ok ? toast.success : toast.error)(r.message);
    },
    doLabel: "Propose the rollback",
    done: (s) => !!rollback(s),
  },
  {
    title: "Keshav approves the rollback",
    body: "As checker, Keshav approves. Every match from that run returns to unmatched, dashboards recalculate, and an audit entry records who, when and why. The run stays in Run history with a “Rolled back” badge and can be re-run.",
    why: { who: "Keshav", quote: "When a bad rule slips in, we spend two days unmatching by hand and still miss some." },
    persona: "keshav",
    route: "/approvals",
    targets: () => ["reason-submit", "approve-rollback"],
    doIt: ({ s }) => {
      const p = rollback(s());
      if (p && p.status === "pending") {
        const r = s().approve(p.id, "Confirmed the rule was live by mistake; rollback approved. Re-run after R-103 is disabled.");
        (r.ok ? toast.success : toast.error)(r.message);
      }
    },
    doLabel: "Approve the rollback",
    done: (s) => rollback(s)?.status === "approved",
  },
  {
    title: "Robin re-runs the reconciliation",
    body: "With the bad rule switched off, Robin re-runs from Run history. The new run is linked to the rolled-back one, so the history shows exactly what happened and in what order.",
    why: { who: "Keshav", quote: "When a bad rule slips in, we spend two days unmatching by hand and still miss some." },
    persona: "robin",
    route: "/runs",
    targets: () => ["active-run", "rerun"],
    doIt: ({ s }) => {
      const runId = rollback(s())?.runId;
      if (!runId || s().runs.some((r) => r.rerunOf === runId)) return;
      const sum = s().runReconciliation({ rerunOf: runId });
      toast.success(`Re-run complete: ${sum.matchRate.toFixed(1)}% match rate.`);
    },
    doLabel: "Re-run",
    done: (s) => {
      const runId = rollback(s)?.runId;
      return !!runId && s.runs.some((r) => r.rerunOf === runId);
    },
  },
  {
    title: "Everything is in the audit trail",
    body: "Each step you just took (upload, run, proposal, both approvals, the backtest, the run rollback) is recorded: who, when, before → after, and why. Filter it, open any record, or export it for the auditors. That's the tour!",
    why: { who: "Pabitra", quote: "When the auditors ask who approved a write-off, I'm digging through emails for a day." },
    persona: "pabitra",
    route: "/audit",
    targets: () => ["audit-filters"],
  },
];

export function TourOverlay() {
  const tour = useApp((s) => s.tour);
  const setTour = useApp((s) => s.setTour);
  const state = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const [min, setMin] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const step = STEPS[Math.min(tour.step, STEPS.length - 1)];
  const hlRef = React.useRef<HTMLElement | null>(null);

  // Enter a step: sign in as the right persona, close stray panels, go to the right page.
  React.useEffect(() => {
    if (!tour.active) return;
    const s = useApp.getState();
    if (step.persona && s.currentUser !== step.persona) s.setUser(step.persona);
    if (s.drawer) s.closeDrawer();
    if (!step.keepAssistant && s.assistantOpen) s.setAssistant(false);
    if (step.route) {
      const [path, search = ""] = step.route.split("?");
      if (loc.pathname !== path || (search && !loc.search.includes(search))) nav(step.route);
    }
    setMin(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour.active, tour.step]);

  // Highlight the first visible target.
  React.useEffect(() => {
    if (!tour.active || min) return;
    const tick = () => {
      const st = useApp.getState();
      const list = step.targets?.(st) ?? [];
      let el: HTMLElement | null = null;
      for (const t of list) {
        const c = findEl(t);
        if (c && c.offsetParent !== null) {
          el = c;
          break;
        }
      }
      if (el !== hlRef.current) {
        hlRef.current?.classList.remove("tour-highlight");
        hlRef.current = el;
        if (el) {
          el.classList.add("tour-highlight");
          el.scrollIntoView({ block: "center", behavior: "smooth" });
        }
      }
    };
    tick();
    const id = window.setInterval(tick, 350);
    return () => {
      window.clearInterval(id);
      hlRef.current?.classList.remove("tour-highlight");
      hlRef.current = null;
    };
  }, [tour.active, tour.step, min, step]);

  if (!tour.active) return null;

  const idx = Math.min(tour.step, STEPS.length - 1);
  const done = step.done ? step.done(state) : true;
  const last = idx === STEPS.length - 1;
  const persona = step.persona ?? (state.currentUser as Persona);

  const ctx: Ctx = {
    nav,
    s: () => useApp.getState(),
    click: (t) => {
      const el = findEl(t);
      if (!el) return false;
      const btn = el.matches("button, a") ? el : el.querySelector<HTMLElement>("button, a") ?? el;
      btn.click();
      return true;
    },
  };

  const go = (n: number) => setTour({ step: Math.max(0, Math.min(STEPS.length - 1, n)) });
  const exit = () => setTour({ active: false, step: 0 });
  const finish = () => {
    exit();
    toast.success("Tour complete", { description: "Explore freely, or use Reset demo data in the footer to start again." });
  };

  return (
    <AnimatePresence>
      <motion.div
        key="tour-card"
        data-tour-card
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        style={{ pointerEvents: "auto" }}
        className="no-print fixed bottom-4 left-4 z-[60] w-[min(400px,calc(100vw-2rem))] overflow-hidden rounded-xl border bg-card shadow-2xl ring-1 ring-primary/20"
        role="dialog"
        aria-label="Guided demo"
      >
        <div className="h-1 bg-secondary">
          <div className="h-full bg-primary transition-all duration-500" style={{ width: `${((idx + 1) / STEPS.length) * 100}%` }} />
        </div>
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            {persona ? <Avatar userId={persona} size={20} /> : null}
            Guided demo · Step {idx + 1} of {STEPS.length}
            {persona ? ` · ${USER_MAP[persona].name.split(" ")[0]}` : ""}
          </span>
          <span className="flex items-center gap-0.5">
            <button className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground" onClick={() => setMin(!min)} aria-label={min ? "Expand tour" : "Minimise tour"}>
              {min ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            <button className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground" onClick={exit} aria-label="Exit tour">
              <X className="h-4 w-4" />
            </button>
          </span>
        </div>
        <div className="px-4 pb-4">
          <h3 className="mt-1.5 flex items-center gap-2 text-[15px] font-semibold">
            {done && step.doIt ? <Check className="h-4 w-4 text-success" /> : null}
            {step.title}
          </h3>
          {!min ? (
            <>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
              {step.why ? (
                <div className="mt-3 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
                    <MessageSquareQuote className="h-3.5 w-3.5" /> Why this exists
                  </p>
                  <p className="mt-1 text-sm italic">“{step.why.quote}”</p>
                  <p className="text-xs text-muted-foreground">— {step.why.who}, user interview</p>
                </div>
              ) : null}
              <div className="mt-4 flex items-center gap-2">
                <Button variant="ghost" size="sm" disabled={idx === 0} onClick={() => go(idx - 1)}>
                  <ArrowLeft /> Back
                </Button>
                <div className="ml-auto flex items-center gap-2">
                  {step.doIt && !done ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await step.doIt!(ctx);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <Wand2 /> {step.doLabel ?? "Do it for me"}
                    </Button>
                  ) : null}
                  <Button size="sm" variant={done ? "default" : "secondary"} onClick={() => (last ? finish() : go(idx + 1))}>
                    {last ? "Finish" : "Next"} {last ? <Check /> : <ArrowRight />}
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

export const TOUR_LENGTH = STEPS.length;

/** Small helper for components that want to show the tour is running. */
export function useTourActive() {
  return useApp((s) => s.tour.active);
}


import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, GraduationCap, Quote, Target, Users2 } from "lucide-react";
import { USER_MAP } from "@/lib/constants";
import { useApp } from "@/store/useApp";
import { Avatar } from "@/components/shared";
import { Logo } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const PERSONAS = [
  {
    id: "robin",
    goal: "Clear today's breaks before cut-off without missing a wrong match.",
    pains: ["60% of the day goes on investigating unmatched items", "Excel macros break when a file format changes", "Doesn't trust a black-box match"],
  },
  {
    id: "keshav",
    goal: "Hit every cut-off and keep the team's work balanced and controlled.",
    pains: ["No single view of 15 processes, so he walks around and asks", "Spends 1–2 hours a day approving, sometimes in bulk under pressure", "Rule changes take an IT ticket and three weeks"],
  },
  {
    id: "pabitra",
    goal: "Close the month in 5 days with a clean suspense account and an audit trail.",
    pains: ["Large suspense items surface on day 6 of close", "Proving who approved a write-off means digging through email", "Can't quantify the cost of manual reconciliation"],
  },
];

const FINDINGS = [
  { n: "F1", text: "Analysts spend most of their time investigating breaks, not matching. Clean items are already easy.", who: "Robin" },
  { n: "F2", text: "Source file formats change without warning, and the Excel macros that map them break.", who: "Robin" },
  { n: "F3", text: "Users will only accept AI matches they can see the reasons for, field by field.", who: "Robin" },
  { n: "F4", text: "Managers have no real-time view of progress, SLA or cut-off risk across processes.", who: "Keshav" },
  { n: "F5", text: "Approval volume pushes managers into rubber-stamping, which defeats maker-checker.", who: "Keshav" },
  { n: "F6", text: "Work is assigned by habit, so the strongest analyst is overloaded.", who: "Keshav" },
  { n: "F7", text: "Matching-rule changes are slow and risky because nobody can test them on history.", who: "Keshav" },
  { n: "F8", text: "Finance discovers large suspense balances too late in the close.", who: "Pabitra" },
  { n: "F9", text: "Audit evidence for write-offs and overrides is scattered and slow to produce.", who: "Pabitra" },
];

const MAPPING: { feature: string; link: string; findings: string; need: string; how: string; phase2?: boolean }[] = [
  { feature: "A · AI field mapping", link: "/workbench", findings: "F2", need: "Robin: stop fixing macros when a file layout changes", how: "Recognises a changed switch file and maps renamed columns with confidence; templates for next time." },
  { feature: "B · Multi-pass matching engine", link: "/workbench", findings: "F1", need: "Robin: spend the day on breaks, not on clean items", how: "Exact → fuzzy → amount+date → one-to-many → reversal clears clean volume in seconds." },
  { feature: "C · Explainable matches", link: "/matches", findings: "F3", need: "Robin: see which fields matched and why", how: "Green/amber/red field breakdown, plain-English reason, nothing under 95% auto-accepted." },
  { feature: "D · Exception workbench", link: "/exceptions", findings: "F1, F9", need: "Robin: know the likely cause and fix of each break", how: "AI root cause + suggested fix, ageing, SLA, mandatory reasons and per-record history." },
  { feature: "E · Risk-based approvals", link: "/approvals", findings: "F5, F9", need: "Keshav: approve quickly without rubber-stamping", how: "Risk flags, bulk approve blocked for high-risk items, maker-checker enforced and explained." },
  { feature: "F · Operations dashboard", link: "/operations", findings: "F4, F6", need: "Keshav: one view of all 15 processes and the team", how: "15-process grid with ETA to cut-off, ageing, workload imbalance and smart auto-assign." },
  { feature: "G · Rule sandbox", link: "/rules", findings: "F7", need: "Keshav: change a rule safely without an IT ticket", how: "30-day backtest, Draft → Pending → Live with approval, version history, one-click rollback." },
  { feature: "H · Finance dashboard", link: "/finance", findings: "F8", need: "Pabitra: see suspense on day 1 of close, not day 6", how: "Balances by GL with drill-down, suspense trend, close-readiness meter, ROI, close pack export." },
  { feature: "I · NL assistant", link: "", findings: "F4, F8", need: "Pabitra: ask why an account is off without a ticket", how: "Ask “why is suspense off?” in plain English; answers come from live data with links." },
  { feature: "J · Immutable audit log", link: "/audit", findings: "F9", need: "Pabitra: prove who approved what, in minutes", how: "Every action: who, when, before → after, why. Filterable, CSV export." },
  { feature: "K · Three-way reconciliation", link: "/three-way", findings: "F1, F8", need: "Keshav: know the switch, bank and GL all agree, not just two of them", how: "Switch ↔ bank ↔ GL keyed on RRN/UTR then amount + date; ✓/✗ per source, status counts and ₹ at stake, side-by-side records.", phase2: true },
  { feature: "L · Run history & rollback", link: "/runs", findings: "F5, F7, F9", need: "Keshav: undo a bad run in one step, under control", how: "Every run has an ID, owner and stats; a maker proposes a whole-run rollback, a checker approves, and it is fully audited and re-runnable.", phase2: true },
  { feature: "M · Escalation matrix", link: "/settings/escalation", findings: "F4, F8", need: "Keshav and Pabitra: hear about stuck or large items before it's too late", how: "Editable L1/L2/L3 rules by age and amount per process; every exception shows its level and when it escalates next. Changes need approval.", phase2: true },
  { feature: "N · Notifications & email outbox", link: "/outbox", findings: "F4, F8", need: "Everyone: be told, instead of having to ask around", how: "Bell with unread count per persona for escalations, suspense ≥ ₹1 L, approvals, decisions and late files, plus the simulated emails.", phase2: true },
  { feature: "O · Similar past cases", link: "/exceptions", findings: "F1", need: "Robin: reuse how the team solved the same break before", how: "TF-IDF similarity over narration, break type and amount band; top 3 resolved cases with % and note; “Apply same fix” still goes through maker-checker.", phase2: true },
  { feature: "P · Process builder", link: "/processes", findings: "F2, F7", need: "Keshav: set up a new reconciliation without an IT project", how: "4-step wizard (sources, keys, tolerances, SLA), tested on sample files before saving; goes live only after checker approval.", phase2: true },
  { feature: "Q · Expected-files checklist", link: "/workbench", findings: "F2, F4", need: "Robin and Keshav: spot a late or missing file before it breaks the day", how: "Today's files with expected vs arrival time and row counts; late or missing files raise an exception and a notification.", phase2: true },
];

const MEMBERS = ["Aditi Kundra", "Aashna Jajodia", "Teejisha Mittal"];

export default function About() {
  const user = useApp((s) => s.currentUser);
  const setAssistant = useApp((s) => s.setAssistant);
  return (
    <div className={user ? "" : "min-h-screen bg-background"}>
      {!user ? (
        <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-background/80 px-6 py-3 backdrop-blur">
          <Logo />
          <Button variant="ghost" size="sm" asChild>
            <Link to="/">
              <ArrowLeft /> Back to start
            </Link>
          </Button>
        </header>
      ) : null}
      <div className={user ? "max-w-5xl" : "mx-auto max-w-5xl px-6 py-10"}>
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">About this project</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">ReconAI: reconciliation that explains itself</h1>
        <p className="mt-3 max-w-3xl text-muted-foreground">
          A product concept for the <span className="font-medium text-foreground">Managing Digital Products</span> course. ReconAI helps banks and fintechs match millions of UPI, IMPS, NEFT and card transactions every day, and gives analysts, managers and finance controllers the controls and explanations they need to trust the AI.
        </p>

        <Card className="mt-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Target className="h-4 w-4 text-primary" /> The problem
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm leading-relaxed">
            <p>
              Indian banks reconcile 4+ sources every day: bank statements, the payment switch, the general ledger and card-network settlements. Most of the volume matches cleanly, but the remaining 10–20% (reference mismatches, timing gaps, duplicates, reversals and unidentified credits) is worked by hand in Excel, under same-day cut-offs and RBI audit scrutiny.
            </p>
            <p>
              The result: analysts spend most of the day investigating, managers approve under time pressure, and finance learns about large suspense balances late in the month-end close. Rule-based tools break when file formats change, and black-box AI isn't trusted by the people who have to sign off.
            </p>
          </CardContent>
        </Card>

        <h2 className="mt-10 flex items-center gap-2 text-lg font-semibold">
          <Users2 className="h-5 w-5 text-primary" /> Personas
        </h2>
        <div className="mt-3 grid gap-4 md:grid-cols-3">
          {PERSONAS.map((p) => {
            const u = USER_MAP[p.id];
            return (
              <Card key={p.id} className="p-4">
                <div className="flex items-center gap-3">
                  <Avatar userId={p.id} size={40} />
                  <div>
                    <p className="font-semibold">{u.name}</p>
                    <p className="text-xs text-muted-foreground">{u.title}</p>
                  </div>
                </div>
                <p className="mt-3 text-sm">
                  <span className="font-medium">Goal:</span> {p.goal}
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-muted-foreground">
                  {p.pains.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>

        <h2 className="mt-10 flex items-center gap-2 text-lg font-semibold">
          <Quote className="h-5 w-5 text-primary" /> Interview findings
        </h2>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          {FINDINGS.map((f) => (
            <div key={f.n} className="rounded-lg border bg-card p-3 text-sm">
              <span className="mr-1.5 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-xs font-semibold text-primary">{f.n}</span>
              {f.text} <span className="text-xs text-muted-foreground">({f.who})</span>
            </div>
          ))}
        </div>

        <h2 className="mt-10 text-lg font-semibold">Feature → finding mapping</h2>
        <Card className="mt-3 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-secondary/60 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Feature</th>
                  <th className="px-4 py-2 font-medium">Findings</th>
                  <th className="px-4 py-2 font-medium">Persona need</th>
                  <th className="px-4 py-2 font-medium">How it addresses them</th>
                </tr>
              </thead>
              <tbody>
                {MAPPING.map((m) => (
                  <tr key={m.feature} className="border-t align-top">
                    <td className="whitespace-nowrap px-4 py-2.5 font-medium">
                      {user && m.link ? (
                        <Link to={m.link} className="inline-flex items-center gap-1 text-primary hover:underline">
                          {m.feature} <ArrowRight className="h-3 w-3" />
                        </Link>
                      ) : user && !m.link ? (
                        <button className="inline-flex items-center gap-1 text-primary hover:underline" onClick={() => setAssistant(true)}>
                          {m.feature} <ArrowRight className="h-3 w-3" />
                        </button>
                      ) : (
                        m.feature
                      )}
                      {m.phase2 ? <span className="ml-1.5 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">Phase 2</span> : null}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs">{m.findings}</td>
                    <td className="min-w-[180px] px-4 py-2.5">{m.need}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{m.how}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="mt-10">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-primary" /> Group members
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            {MEMBERS.map((m) => (
              <div key={m} className="flex items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-4 text-sm font-medium">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-[11px] font-semibold text-white">
                  {m
                    .split(" ")
                    .map((x) => x[0])
                    .join("")}
                </span>
                {m}
              </div>
            ))}
          </CardContent>
        </Card>

        <p className="mt-8 text-xs text-muted-foreground">
          Northwind Bank and all transaction data are fictional and generated in the browser. No data leaves your machine unless you add an Anthropic API key for the assistant.
        </p>
      </div>
    </div>
  );
}

import { useNavigate, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, BookOpen, PlayCircle, ShieldCheck, Sparkles } from "lucide-react";
import { useApp } from "@/store/useApp";
import { BANK_NAME, USERS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Avatar, PERSONA_TONE } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Logo, ThemeToggle, ResetDemoButton } from "@/components/layout/AppShell";
import { HOME_FOR_ROLE } from "@/components/layout/nav";

const BLURB: Record<string, { does: string; lands: string; quote: string }> = {
  robin: { does: "Upload files, run matching, investigate exceptions, propose matches & write-offs.", lands: "Workbench", quote: "“60% of my day goes on investigating unmatched transactions.”" },
  keshav: { does: "Approve or reject proposals, reassign work, create & backtest matching rules.", lands: "Operations dashboard", quote: "“I walk around and ask… there's no single dashboard.”" },
  pabitra: { does: "Watch unreconciled GL balances, approve write-offs above ₹1 L, export the close pack.", lands: "Finance dashboard", quote: "“Large unexplained balances surface on day 3 of the close.”" },
};

export default function Landing() {
  const setUser = useApp((s) => s.setUser);
  const setTour = useApp((s) => s.setTour);
  const nav = useNavigate();
  const choose = (id: string) => {
    setUser(id);
    const u = USERS.find((x) => x.id === id)!;
    nav(HOME_FOR_ROLE[u.role]);
  };
  return (
    <div className="relative flex min-h-screen flex-col">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[linear-gradient(to_bottom,hsl(var(--accent)/0.7),transparent)]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[linear-gradient(hsl(var(--border)/0.6)_1px,transparent_1px),linear-gradient(90deg,hsl(var(--border)/0.6)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/about">
              <BookOpen /> About this project
            </Link>
          </Button>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 pb-16 pt-10">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-caption text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" /> AI-powered reconciliation for UPI, IMPS, NEFT and cards
          </span>
          <h1 className="mt-6 text-balance text-[44px] font-semibold leading-[52px] tracking-[-0.03em] sm:text-[52px] sm:leading-[60px]">Reconciliation your auditors can trust</h1>
          <p className="mx-auto mt-5 max-w-2xl text-[16px] leading-7 text-muted-foreground">
            ReconAI matches bank, switch, ledger and card files, explains every match in plain English, finds the root cause of every break, and keeps a maker-checker audit trail.
          </p>
          <div className="mt-8 flex flex-col items-center gap-3">
            <Button
              size="lg"
              data-tour="start-tour"
              onClick={() => {
                setTour({ active: true, step: 0 });
              }}
              className="h-12 px-6 text-[15px]"
            >
              <PlayCircle /> Start guided demo
            </Button>
            <span className="text-table text-subtle">22 steps · about 6 minutes · or choose a role below and explore freely</span>
          </div>
        </motion.div>

        <div className="mt-16 flex items-center gap-4">
          <span className="h-px flex-1 bg-border" />
          <h2 className="text-caption font-medium text-subtle">Choose your role</h2>
          <span className="h-px flex-1 bg-border" />
        </div>
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {USERS.filter((u) => u.canLogin).map((u, i) => (
            <motion.div
              key={u.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.06 * i, duration: 0.2 }}
              className="group relative flex flex-col overflow-hidden rounded-xl border bg-card p-6 transition-colors hover:border-border-strong"
            >
              <span className={cn("absolute inset-x-0 top-0 h-[3px]", PERSONA_TONE[u.id]?.bg)} aria-hidden />
              <div className="flex items-center gap-3">
                <Avatar userId={u.id} size={48} className="ring-0" />
                <div>
                  <p className="text-section">{u.name}</p>
                  <p className={cn("text-table font-medium", PERSONA_TONE[u.id]?.text)}>{u.title}</p>
                </div>
              </div>
              <p className="mt-5 text-caption font-medium text-subtle">What you'll do</p>
              <p className="mt-1 text-body">{BLURB[u.id].does}</p>
              <p className="mt-4 border-l-2 pl-3 text-table italic text-muted-foreground">{BLURB[u.id].quote}</p>
              <div className="mt-auto pt-6">
                <Button data-tour={`role-${u.id}`} onClick={() => choose(u.id)} variant={i === 0 ? "default" : "outline"} className="w-full justify-between">
                  Enter as {u.name.split(" ")[0]}
                  <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
                </Button>
                <p className="mt-2 text-center text-caption text-subtle">Lands on {BLURB[u.id].lands}</p>
              </div>
            </motion.div>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-caption text-subtle">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" /> No login, no backend — everything runs in your browser
          </span>
          <span>Works without an API key</span>
          <ResetDemoButton />
        </div>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-5 text-caption text-subtle">
          <span>Managing Digital Products · group project by Aditi Kundra, Aashna Jajodia and Teejisha Mittal</span>
          <span>{BANK_NAME} and all data are fictional</span>
        </div>
      </footer>
    </div>
  );
}

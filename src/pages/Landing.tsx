import { useNavigate, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, BookOpen, PlayCircle, ShieldCheck, Sparkles } from "lucide-react";
import { useApp } from "@/store/useApp";
import { USERS } from "@/lib/constants";
import { Avatar } from "@/components/shared";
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
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60rem_30rem_at_20%_-10%,hsl(var(--primary)/0.14),transparent),radial-gradient(40rem_24rem_at_100%_10%,hsl(170_70%_45%/0.10),transparent)]" />
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/about">
              <BookOpen /> About this project
            </Link>
          </Button>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-16 pt-6">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground shadow-sm">
            <Sparkles className="h-3.5 w-3.5 text-primary" /> AI-powered transaction reconciliation for banks & fintechs
          </span>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight sm:text-5xl">
            Reconcile UPI, IMPS, NEFT & cards <span className="bg-gradient-to-r from-indigo-500 to-teal-500 bg-clip-text text-transparent">in minutes, not days</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-[15px] text-muted-foreground">
            ReconAI matches bank, switch, ledger and card-settlement files, explains every match, finds the root cause of every break, and keeps a maker-checker audit trail. Built from interviews with an analyst, an ops manager and a finance controller.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Button
              size="lg"
              data-tour="start-tour"
              onClick={() => {
                setTour({ active: true, step: 0 });
              }}
              className="shadow-lg shadow-primary/25"
            >
              <PlayCircle /> Start the guided demo
            </Button>
            <span className="text-sm text-muted-foreground">or pick a role below and explore freely</span>
          </div>
        </motion.div>

        <h2 className="mb-4 mt-14 text-center text-sm font-semibold uppercase tracking-wider text-muted-foreground">Choose your role</h2>
        <div className="grid gap-5 md:grid-cols-3">
          {USERS.filter((u) => u.canLogin).map((u, i) => (
            <motion.button
              key={u.id}
              data-tour={`role-${u.id}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 * i }}
              onClick={() => choose(u.id)}
              className="group flex flex-col rounded-2xl border bg-card p-6 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-center gap-3">
                <Avatar userId={u.id} size={52} />
                <div>
                  <p className="text-lg font-semibold">{u.name}</p>
                  <p className="text-sm text-muted-foreground">{u.title}</p>
                </div>
              </div>
              <p className="mt-4 text-sm">{BLURB[u.id].does}</p>
              <p className="mt-3 text-xs italic text-muted-foreground">{BLURB[u.id].quote}</p>
              <div className="mt-5 flex items-center justify-between border-t pt-4 text-sm">
                <span className="text-muted-foreground">
                  Lands on <span className="font-medium text-foreground">{BLURB[u.id].lands}</span>
                </span>
                <ArrowRight className="h-4 w-4 text-primary transition group-hover:translate-x-1" />
              </div>
            </motion.button>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" /> No login, no backend — everything runs in your browser
          </span>
          <span>Works without an API key</span>
          <ResetDemoButton />
        </div>
      </main>
    </div>
  );
}

import * as React from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity, AlertTriangle, Boxes, History, CalendarDays, FlaskConical, GitCompareArrows, Info, Landmark, LayoutDashboard, LogOut, Mail, Moon, RotateCcw, ScrollText, Settings, ShieldCheck, Sparkles, Sun, Triangle, UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/store/useApp";
import { useMe } from "@/store/hooks";
import { USERS, BANK_NAME, BUSINESS_DATE } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { canApprove } from "@/lib/approvals";
import { uniqueOpen } from "@/lib/metrics";
import { cn } from "@/lib/utils";
import { Avatar, ConfirmDialog } from "../shared";
import { Button } from "../ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, Skeleton, Tip } from "../ui/misc";
import { HOME_FOR_ROLE } from "./nav";
import { NotificationBell } from "../NotificationBell";

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 shadow-md shadow-indigo-500/30">
        <GitCompareArrows className="h-4 w-4 text-white" />
      </div>
      <div className="leading-tight">
        <p className="text-[15px] font-semibold tracking-tight">ReconAI</p>
        <p className="text-[11px] text-muted-foreground">{BANK_NAME}</p>
      </div>
    </div>
  );
}

export function ThemeToggle() {
  const theme = useApp((s) => s.theme);
  const setTheme = useApp((s) => s.setTheme);
  return (
    <Tip content={theme === "dark" ? "Light mode" : "Dark mode"}>
      <Button variant="ghost" size="icon" aria-label="Toggle dark mode" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
        {theme === "dark" ? <Sun /> : <Moon />}
      </Button>
    </Tip>
  );
}

export function ResetDemoButton({ variant = "ghost", size = "xs", label = "Reset demo data" }: { variant?: "ghost" | "outline" | "destructive"; size?: "xs" | "sm" | "default"; label?: string }) {
  const [open, setOpen] = React.useState(false);
  const reset = useApp((s) => s.resetDemo);
  const nav = useNavigate();
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        <RotateCcw /> {label}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        destructive
        title="Reset the demo?"
        description="This clears uploaded files, matches, decisions, proposals and the audit trail, and restores the original seed state. Useful before handing the app to someone else."
        confirmLabel="Reset everything"
        onConfirm={() => {
          reset();
          nav("/");
          toast.success("Demo data reset to the seed state");
        }}
      />
    </>
  );
}

function RoleSwitcher() {
  const me = useMe();
  const setUser = useApp((s) => s.setUser);
  const nav = useNavigate();
  if (!me) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button data-tour="role-switcher" className="flex items-center gap-2.5 rounded-lg border bg-card py-1 pl-1 pr-3 text-left shadow-sm transition hover:bg-secondary">
          <Avatar userId={me.id} size={30} />
          <div className="hidden leading-tight sm:block">
            <p className="text-[13px] font-medium">{me.name}</p>
            <p className="text-[11px] text-muted-foreground">{me.title}</p>
          </div>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Switch role (no password — demo)</DropdownMenuLabel>
        {USERS.filter((u) => u.canLogin).map((u) => (
          <DropdownMenuItem
            key={u.id}
            data-tour={`switch-${u.id}`}
            onSelect={() => {
              setUser(u.id);
              nav(HOME_FOR_ROLE[u.role]);
              toast(`Now acting as ${u.name}`, { description: u.title });
            }}
            className={cn(u.id === me.id && "bg-secondary")}
          >
            <Avatar userId={u.id} size={28} />
            <div className="leading-tight">
              <p className="font-medium">{u.name}</p>
              <p className="text-xs text-muted-foreground">{u.title}</p>
            </div>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            setUser(null);
            nav("/");
          }}
        >
          <LogOut className="h-4 w-4" /> Back to role selection
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SideLink({ to, icon: Icon, label, badge, tone, tour }: { to: string; icon: React.ElementType; label: string; badge?: number; tone?: "danger" | "primary"; tour?: string }) {
  return (
    <NavLink
      to={to}
      data-tour={tour}
      className={({ isActive }) =>
        cn(
          "group flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
          isActive && "bg-card text-foreground shadow-sm ring-1 ring-border",
        )
      }
    >
      <Icon className="h-4 w-4" />
      <span className="flex-1 truncate">{label}</span>
      {badge ? (
        <span className={cn("rounded-full px-1.5 text-[11px] font-semibold num", tone === "danger" ? "bg-danger/15 text-danger" : "bg-primary/12 text-primary")}>{badge}</span>
      ) : null}
    </NavLink>
  );
}

function Sidebar() {
  const me = useMe();
  const { matches, exceptions, proposals } = useApp();
  const suggestions = matches.filter((m) => m.status === "suggested").length;
  const open = uniqueOpen(exceptions).length;
  const forMe = proposals.filter((p) => canApprove(p, me).ok).length;
  return (
    <aside className="no-print sticky top-0 hidden h-screen w-[232px] shrink-0 flex-col border-r bg-background/60 px-3 py-4 lg:flex">
      <Logo className="mb-6 px-1.5" />
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto scroll-thin">
        <p className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">Work</p>
        <SideLink to="/workbench" icon={UploadCloud} label="Workbench" tour="nav-workbench" />
        <SideLink to="/three-way" icon={Triangle} label="Three-way recon" tour="nav-threeway" />
        <SideLink to="/matches" icon={GitCompareArrows} label="Suggested matches" badge={suggestions} tour="nav-matches" />
        <SideLink to="/exceptions" icon={AlertTriangle} label="Exceptions" badge={open} tone="danger" tour="nav-exceptions" />
        <SideLink to="/approvals" icon={ShieldCheck} label="Approvals" badge={forMe} tour="nav-approvals" />
        <p className="px-2.5 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">Oversight</p>
        <SideLink to="/operations" icon={Activity} label="Operations" tour="nav-operations" />
        <SideLink to="/runs" icon={History} label="Run history" tour="nav-runs" />
        <SideLink to="/processes" icon={Boxes} label="Processes" tour="nav-processes" />
        <SideLink to="/rules" icon={FlaskConical} label="Rule sandbox" tour="nav-rules" />
        <SideLink to="/finance" icon={Landmark} label="Finance" tour="nav-finance" />
        <SideLink to="/audit" icon={ScrollText} label="Audit trail" tour="nav-audit" />
        <SideLink to="/outbox" icon={Mail} label="Email outbox" tour="nav-outbox" />
        <p className="px-2.5 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">Project</p>
        <SideLink to="/about" icon={Info} label="About this project" />
        <SideLink to="/settings" icon={Settings} label="Settings" />
      </nav>
      <div className="mt-4 rounded-lg border bg-card p-3 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">Signed in as {me?.name.split(" ")[0]}</p>
        <p className="mt-0.5">{me?.role === "analyst" ? "Maker — proposes matches & write-offs" : me?.role === "manager" ? "Checker — approves, assigns, owns rules" : "Approves write-offs > ₹1 L, owns the close"}</p>
      </div>
    </aside>
  );
}

function MobileNav() {
  const items: [string, React.ElementType, string][] = [
    ["/workbench", UploadCloud, "Workbench"], ["/three-way", Triangle, "Three-way"], ["/matches", GitCompareArrows, "Matches"], ["/exceptions", AlertTriangle, "Exceptions"], ["/approvals", ShieldCheck, "Approvals"],
    ["/operations", Activity, "Operations"], ["/runs", History, "Runs"], ["/processes", Boxes, "Processes"], ["/rules", FlaskConical, "Rules"], ["/finance", Landmark, "Finance"], ["/audit", ScrollText, "Audit"], ["/outbox", Mail, "Outbox"], ["/about", Info, "About"], ["/settings", Settings, "Settings"],
  ];
  return (
    <nav className="no-print flex gap-1 overflow-x-auto border-b bg-card px-3 py-2 scroll-thin lg:hidden">
      {items.map(([to, Icon, label]) => (
        <NavLink key={to} to={to} className={({ isActive }) => cn("flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary", isActive && "bg-secondary text-foreground")}>
          <Icon className="h-4 w-4" />
          <span className="hidden sm:inline">{label}</span>
          <span className="sr-only sm:hidden">{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function AppShell() {
  const setAssistant = useApp((s) => s.setAssistant);
  const loc = useLocation();
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur md:px-6">
          <div className="lg:hidden">
            <Logo />
          </div>
          <div className="hidden items-center gap-2 rounded-md border bg-card px-2.5 py-1 text-xs text-muted-foreground lg:flex">
            <CalendarDays className="h-3.5 w-3.5" />
            Business date <span className="font-medium text-foreground">{fmtDate(BUSINESS_DATE)}</span>
            <span className="text-muted-foreground/60">·</span> T+1 run on {fmtDate("2026-12-11")}
          </div>
          <div className="flex-1" />
          <Button variant="outline" size="sm" onClick={() => setAssistant(true)} data-tour="assistant-button" className="gap-1.5">
            <Sparkles className="text-primary" /> Ask ReconAI
          </Button>
          <NotificationBell />
          <ThemeToggle />
          <RoleSwitcher />
        </header>
        <MobileNav />
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 md:px-8">
          <AnimatePresence mode="wait">
            <motion.div key={loc.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
              <React.Suspense
                fallback={
                  <div className="space-y-4">
                    <Skeleton className="h-8 w-64" />
                    <Skeleton className="h-72" />
                  </div>
                }
              >
                <Outlet />
              </React.Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
        <footer className="no-print flex flex-wrap items-center justify-between gap-2 border-t px-6 py-3 text-xs text-muted-foreground">
          <span>
            <LayoutDashboard className="mr-1 inline h-3.5 w-3.5" />
            ReconAI demo · {BANK_NAME} is fictional · all data is synthetic and stays in your browser
          </span>
          <ResetDemoButton />
        </footer>
      </div>
    </div>
  );
}

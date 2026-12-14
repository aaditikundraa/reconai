import * as React from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Check, ChevronDown, ChevronRight, LogOut, Moon, PanelLeftClose, PanelLeftOpen, RotateCcw, Search, Sparkles, Sun } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/store/useApp";
import { useMe } from "@/store/hooks";
import { USERS, BANK_NAME, BUSINESS_DATE } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { canApprove } from "@/lib/approvals";
import { uniqueOpen } from "@/lib/metrics";
import { cn } from "@/lib/utils";
import { Avatar, ConfirmDialog, PERSONA_TONE } from "../shared";
import { Button } from "../ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, Skeleton, Tip } from "../ui/misc";
import { HOME_FOR_ROLE, NAV, NAV_ITEMS, crumbsFor, type NavItem, type NavKey } from "./nav";
import { CommandPalette } from "../CommandPalette";
import { NotificationBell } from "../NotificationBell";

/** Original mark: two overlapping rounded records that resolve into one — reconciliation. */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <rect x="7" y="8" width="11" height="16" rx="3" fill="none" stroke="white" strokeOpacity="0.55" strokeWidth="2" />
      <rect x="14" y="8" width="11" height="16" rx="3" fill="none" stroke="white" strokeWidth="2" />
      <path d="M14 13.5 h4 M14 18.5 h4" stroke="white" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className, collapsed, sub = true }: { className?: string; collapsed?: boolean; sub?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark className="shrink-0 [&_rect:first-child]:fill-primary dark:[&_path]:stroke-slate-950 dark:[&_rect:not(:first-child)]:stroke-slate-950" />
      {collapsed ? null : (
        <div className="min-w-0 leading-tight">
          <p className="text-[15px] font-semibold tracking-tight">
            Recon<span className="text-primary">AI</span>
          </p>
          {sub ? <p className="truncate text-micro text-subtle">{BANK_NAME}</p> : null}
        </div>
      )}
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
        <button
          data-tour="role-switcher"
          aria-label={`Acting as ${me.name}. Switch role`}
          className={cn("flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-left ring-1 ring-inset transition-colors hover:bg-secondary", PERSONA_TONE[me.id]?.soft, PERSONA_TONE[me.id]?.ring ?? "ring-border")}
        >
          <Avatar userId={me.id} size={26} className="ring-0" />
          <div className="hidden whitespace-nowrap leading-tight xl:block">
            <p className="text-table font-medium">{me.name.split(" ")[0]}</p>
            <p className={cn("text-micro font-medium", PERSONA_TONE[me.id]?.text ?? "text-muted-foreground")}>{ROLE_SHORT[me.role]}</p>
          </div>
          <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground xl:block" />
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
            <Avatar userId={u.id} size={28} className="ring-0" />
            <div className="leading-tight">
              <p className="font-medium">{u.name}</p>
              <p className={cn("text-caption", PERSONA_TONE[u.id]?.text ?? "text-muted-foreground")}>{u.title}</p>
            </div>
            {u.id === me.id ? <Check className="ml-auto h-4 w-4 text-muted-foreground" /> : null}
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

const ROLE_SHORT: Record<string, string> = { analyst: "Analyst", manager: "Ops manager", controller: "Finance" };
const SIDEBAR_KEY = "reconai-sidebar";

function useNavCounts(): Record<NavKey, { n: number; tone: "danger" | "primary" }> {
  const me = useMe();
  const { matches, exceptions, proposals } = useApp();
  return {
    suggestions: { n: matches.filter((m) => m.status === "suggested").length, tone: "primary" },
    exceptions: { n: uniqueOpen(exceptions).length, tone: "danger" },
    approvals: { n: proposals.filter((p) => canApprove(p, me).ok).length, tone: "primary" },
  };
}

function useCollapsed() {
  const read = () => {
    const v = localStorage.getItem(SIDEBAR_KEY);
    if (v === "collapsed") return true;
    if (v === "expanded") return false;
    return window.innerWidth < 1280; // tablets start as an icon rail
  };
  const [c, setC] = React.useState(read);
  React.useEffect(() => {
    const onResize = () => {
      if (!localStorage.getItem(SIDEBAR_KEY)) setC(window.innerWidth < 1280);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const toggle = () => {
    localStorage.setItem(SIDEBAR_KEY, c ? "expanded" : "collapsed");
    setC(!c);
  };
  return [c, toggle] as const;
}

function SideLink({ item, collapsed, count }: { item: NavItem; collapsed: boolean; count?: { n: number; tone: "danger" | "primary" } }) {
  const Icon = item.icon;
  const link = (
    <NavLink
      to={item.to}
      end={item.to === "/settings"}
      data-tour={item.tour}
      aria-label={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          "group relative flex h-8 items-center gap-2.5 rounded-md text-table font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
          collapsed ? "w-10 justify-center" : "px-2.5",
          isActive && "bg-accent text-foreground hover:bg-accent dark:bg-secondary",
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive ? <span className="absolute -left-3 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-primary" aria-hidden /> : null}
          <Icon className={cn("h-4 w-4 shrink-0", isActive && "text-primary")} />
          {collapsed ? null : <span className="flex-1 truncate">{item.label}</span>}
          {count && count.n ? (
            collapsed ? (
              <span className={cn("absolute right-0.5 top-0.5 h-2 w-2 rounded-full ring-2 ring-sidebar", count.tone === "danger" ? "bg-danger" : "bg-primary")} aria-label={`${count.n} pending`} />
            ) : (
              <span className={cn("rounded-full px-1.5 text-micro font-semibold num", count.tone === "danger" ? "bg-danger/10 text-danger" : "bg-primary/10 text-primary")}>{count.n}</span>
            )
          ) : null}
        </>
      )}
    </NavLink>
  );
  return collapsed ? (
    <Tip content={count?.n ? `${item.label} · ${count.n}` : item.label} side="right">
      {link}
    </Tip>
  ) : (
    link
  );
}

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const me = useMe();
  const counts = useNavCounts();
  return (
    <aside
      className={cn("no-print sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-sidebar py-4 transition-[width] duration-200 md:flex", collapsed ? "w-16 items-center px-3" : "w-60 px-3")}
      aria-label="Main navigation"
    >
      <Link to={me ? HOME_FOR_ROLE[me.role] : "/"} className={cn("mb-6 flex h-9 items-center rounded-md", collapsed ? "justify-center" : "px-1.5")} aria-label="ReconAI home">
        <Logo collapsed={collapsed} />
      </Link>
      <nav className={cn("flex flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden scroll-thin", collapsed && "items-center")}>
        {NAV.map((g, gi) => (
          <React.Fragment key={g.label}>
            {collapsed ? (
              gi ? <span className="my-3 h-px w-6 bg-border" aria-hidden /> : null
            ) : (
              <p className={cn("px-2.5 pb-1.5 text-micro font-medium text-subtle", gi ? "pt-5" : "pt-0")}>{g.label}</p>
            )}
            {g.items.map((it) => (
              <SideLink key={it.to} item={it} collapsed={collapsed} count={it.badge ? counts[it.badge] : undefined} />
            ))}
          </React.Fragment>
        ))}
      </nav>
      {me && !collapsed ? (
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border bg-card p-3">
          <Avatar userId={me.id} size={28} className="ring-0" />
          <div className="min-w-0 text-caption">
            <p className="font-medium text-foreground">{me.name}</p>
            <p className="mt-0.5 text-muted-foreground">{me.role === "analyst" ? "Maker — proposes matches & write-offs" : me.role === "manager" ? "Checker — approves, assigns, owns rules" : "Approves write-offs > ₹1 L, owns the close"}</p>
          </div>
        </div>
      ) : null}
      <button
        type="button"
        onClick={onToggle}
        className={cn("mt-3 flex h-8 items-center gap-2 rounded-md text-caption text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground", collapsed ? "w-10 justify-center" : "px-2.5")}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
      >
        {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        {collapsed ? null : "Collapse"}
      </button>
    </aside>
  );
}

function MobileNav() {
  return (
    <nav className="no-print flex gap-1 overflow-x-auto border-b bg-card px-3 py-2 scroll-thin md:hidden" aria-label="Main navigation">
      {NAV_ITEMS.map(({ to, icon: Icon, short }) => (
        <NavLink key={to} to={to} className={({ isActive }) => cn("flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-caption font-medium text-muted-foreground hover:bg-secondary", isActive && "bg-accent text-foreground")}>
          <Icon className="h-4 w-4" />
          {short}
        </NavLink>
      ))}
    </nav>
  );
}

function Breadcrumb() {
  const loc = useLocation();
  const c = crumbsFor(loc.pathname);
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-table sm:flex">
      {c.group ? <span className="text-subtle">{c.group}</span> : null}
      {c.group ? <ChevronRight className="h-3.5 w-3.5 text-subtle" aria-hidden /> : null}
      {c.sub ? (
        <>
          <Link to={c.to!} className="text-muted-foreground hover:text-foreground">
            {c.page}
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-subtle" aria-hidden />
          <span className="truncate font-medium text-foreground">{c.sub}</span>
        </>
      ) : (
        <span className="truncate font-medium text-foreground">{c.page}</span>
      )}
    </nav>
  );
}

function SearchButton({ onOpen }: { onOpen: () => void }) {
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex h-8 w-full max-w-[380px] items-center gap-2 rounded-md border border-border-strong bg-card px-2.5 text-table text-subtle transition-colors hover:border-border-strong hover:text-muted-foreground"
      aria-label="Search (Command K)"
    >
      <Search className="h-3.5 w-3.5" />
      <span className="flex-1 truncate text-left">Search or jump to…</span>
      <kbd className="hidden rounded border bg-secondary px-1.5 font-sans text-micro text-muted-foreground sm:inline">{mac ? "⌘" : "Ctrl"} K</kbd>
    </button>
  );
}

/** Simulated business clock — the whole demo is set at 11:30 IST on the T+1 run. */
function Clock() {
  return (
    <Tip content={`Business date ${fmtDate(BUSINESS_DATE)} · T+1 run on ${fmtDate("2026-12-11")} · simulated clock`}>
      <div className="hidden h-8 items-center gap-2 whitespace-nowrap rounded-md px-2 text-caption text-muted-foreground xl:flex">
        <span className="relative flex h-2 w-2" aria-hidden>
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-40 motion-reduce:hidden" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
        </span>
        <span className="num font-medium text-foreground">{fmtDate(BUSINESS_DATE)}</span>
        <span className="text-subtle">·</span>
        <span className="num">11:30 IST</span>
      </div>
    </Tip>
  );
}

export function AppShell() {
  const setAssistant = useApp((s) => s.setAssistant);
  const loc = useLocation();
  const [collapsed, toggle] = useCollapsed();
  const [cmd, setCmd] = React.useState(false);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmd((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="flex min-h-screen">
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 border-b bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
          <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center gap-3 px-4 md:px-8">
            <div className="md:hidden">
              <Logo sub={false} />
            </div>
            <div className="flex min-w-0 flex-1 items-center">
              <Breadcrumb />
            </div>
            <div className="hidden min-w-0 max-w-[340px] flex-1 justify-center md:flex">
              <SearchButton onOpen={() => setCmd(true)} />
            </div>
            <div className="flex shrink-0 items-center justify-end gap-1.5 whitespace-nowrap">
              <Clock />
              <NotificationBell />
              <Button variant="outline" size="sm" onClick={() => setAssistant(true)} data-tour="assistant-button" className="gap-1.5">
                <Sparkles className="text-primary" /> <span className="hidden sm:inline">Ask ReconAI</span>
              </Button>
              <ThemeToggle />
              <RoleSwitcher />
            </div>
          </div>
        </header>
        <MobileNav />
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 md:px-8">
          <AnimatePresence mode="wait">
            <motion.div key={loc.pathname} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16, ease: "easeOut" }}>
              <React.Suspense
                fallback={
                  <div className="space-y-6" aria-busy>
                    <Skeleton className="h-8 w-64" />
                    <div className="grid gap-4 md:grid-cols-4">
                      {[0, 1, 2, 3].map((i) => (
                        <Skeleton key={i} className="h-28 rounded-xl" />
                      ))}
                    </div>
                    <Skeleton className="h-72 rounded-xl" />
                  </div>
                }
              >
                <Outlet />
              </React.Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
        <footer className="no-print border-t">
          <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-3 text-caption text-subtle md:px-8">
            <span>ReconAI demo · {BANK_NAME} is fictional · all data is synthetic and stays in your browser</span>
            <ResetDemoButton />
          </div>
        </footer>
      </div>
      <CommandPalette open={cmd} onOpenChange={setCmd} />
    </div>
  );
}

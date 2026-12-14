import type { Role } from "@/lib/types";
import { Activity, AlertTriangle, Boxes, FlaskConical, GitCompareArrows, History, Info, Landmark, Mail, ScrollText, Settings, ShieldCheck, Triangle, UploadCloud, type LucideIcon } from "lucide-react";

export const HOME_FOR_ROLE: Record<Role, string> = { analyst: "/workbench", manager: "/operations", controller: "/finance" };

export type NavKey = "suggestions" | "exceptions" | "approvals";
export interface NavItem {
  to: string;
  label: string;
  short: string;
  icon: LucideIcon;
  tour?: string;
  badge?: NavKey;
  keywords?: string;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** Single source for the sidebar, the tablet/phone nav, breadcrumbs and the command palette. */
export const NAV: NavGroup[] = [
  {
    label: "Work",
    items: [
      { to: "/workbench", label: "Workbench", short: "Workbench", icon: UploadCloud, tour: "nav-workbench", keywords: "upload files run reconciliation" },
      { to: "/three-way", label: "Three-way recon", short: "Three-way", icon: Triangle, tour: "nav-threeway", keywords: "bank switch gl" },
      { to: "/matches", label: "Suggested matches", short: "Matches", icon: GitCompareArrows, tour: "nav-matches", badge: "suggestions", keywords: "ai suggestions review" },
      { to: "/exceptions", label: "Exceptions", short: "Exceptions", icon: AlertTriangle, tour: "nav-exceptions", badge: "exceptions", keywords: "breaks root cause sla" },
      { to: "/approvals", label: "Approvals", short: "Approvals", icon: ShieldCheck, tour: "nav-approvals", badge: "approvals", keywords: "maker checker inbox" },
    ],
  },
  {
    label: "Oversight",
    items: [
      { to: "/operations", label: "Operations", short: "Operations", icon: Activity, tour: "nav-operations", keywords: "dashboard sla processes workload" },
      { to: "/runs", label: "Run history", short: "Runs", icon: History, tour: "nav-runs", keywords: "rollback runs" },
      { to: "/processes", label: "Processes", short: "Processes", icon: Boxes, tour: "nav-processes", keywords: "process builder new" },
      { to: "/rules", label: "Rule sandbox", short: "Rules", icon: FlaskConical, tour: "nav-rules", keywords: "backtest matching rules" },
      { to: "/finance", label: "Finance", short: "Finance", icon: Landmark, tour: "nav-finance", keywords: "close suspense gl balances" },
      { to: "/audit", label: "Audit trail", short: "Audit", icon: ScrollText, tour: "nav-audit", keywords: "log history" },
      { to: "/outbox", label: "Email outbox", short: "Outbox", icon: Mail, tour: "nav-outbox", keywords: "emails notifications" },
    ],
  },
  {
    label: "Project",
    items: [
      { to: "/about", label: "About this project", short: "About", icon: Info, keywords: "course team personas" },
      { to: "/settings", label: "Settings", short: "Settings", icon: Settings, keywords: "api key escalation matrix" },
    ],
  },
];

export const NAV_ITEMS = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })));

/** Breadcrumb for a path: [group, page]. */
export function crumbsFor(pathname: string): { group?: string; page: string; to?: string; sub?: string } {
  if (pathname.startsWith("/settings/escalation")) return { group: "Project", page: "Settings", to: "/settings", sub: "Escalation matrix" };
  if (pathname.startsWith("/processes/new")) return { group: "Oversight", page: "Processes", to: "/processes", sub: "New process" };
  const hit = NAV_ITEMS.find((i) => pathname === i.to || pathname.startsWith(i.to + "/"));
  return hit ? { group: hit.group, page: hit.label } : { page: "ReconAI" };
}

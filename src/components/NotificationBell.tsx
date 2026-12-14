import { useNavigate } from "react-router-dom";
import { AlertTriangle, Bell, CheckCheck, FileWarning, Inbox, Landmark, Mail, ShieldCheck, Siren } from "lucide-react";
import type { NotificationKind } from "@/lib/notify";
import { fmtDateTime } from "@/lib/format";
import { useApp } from "@/store/useApp";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/misc";

export const KIND_ICON: Record<NotificationKind, React.ElementType> = {
  escalation: Siren,
  suspense: Landmark,
  approval: ShieldCheck,
  decision: CheckCheck,
  file: FileWarning,
};
export const KIND_TONE: Record<NotificationKind, string> = {
  escalation: "text-danger bg-danger/10",
  suspense: "text-warning bg-warning/12",
  approval: "text-primary bg-primary/10",
  decision: "text-success bg-success/10",
  file: "text-warning bg-warning/12",
};

export function NotificationBell() {
  const me = useApp((s) => s.currentUser);
  const all = useApp((s) => s.notifications);
  const { markRead, openException } = useApp();
  const nav = useNavigate();
  const mine = all.filter((n) => n.to === me).slice().reverse();
  const unread = mine.filter((n) => !n.read).length;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications (${unread} unread)`} data-tour="bell">
          <Bell />
          {unread ? (
            <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white ring-2 ring-background num dark:text-slate-950">{unread > 99 ? "99+" : unread}</span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[400px] p-0" data-tour="bell-panel">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-section">Notifications</p>
          <div className="flex items-center gap-1">
            <Button size="xs" variant="ghost" disabled={!unread} onClick={() => markRead("all")}>
              <CheckCheck /> Mark all read
            </Button>
          </div>
        </div>
        <div className="max-h-[420px] overflow-y-auto scroll-thin p-1">
          {mine.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
              <Inbox className="h-6 w-6" />
              Nothing yet. Escalations, approvals waiting for you, decisions on your proposals, large suspense items and late files show up here.
            </div>
          ) : (
            mine.slice(0, 40).map((n, i, list) => {
              const Icon = KIND_ICON[n.kind];
              const firstEscalation = n.kind === "escalation" && list.findIndex((x) => x.kind === "escalation") === i;
              return (
                <DropdownMenuItem
                  key={n.id}
                  data-tour={firstEscalation ? "bell-escalation" : undefined}
                  className={cn("items-start gap-2.5 px-2.5 py-2", !n.read && "bg-primary/[0.04]")}
                  onSelect={() => {
                    markRead([n.id]);
                    if (n.excId && n.link?.startsWith("/exceptions?open=")) openException(n.excId);
                    else if (n.link) nav(n.link);
                  }}
                >
                  <span className={cn("mt-0.5 rounded-md p-1.5", KIND_TONE[n.kind])}>
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-table", !n.read && "font-semibold")}>{n.title}</span>
                    <span className="mt-0.5 line-clamp-2 text-caption text-muted-foreground">{n.body}</span>
                    <span className="mt-1 block text-micro text-subtle num">{fmtDateTime(n.at)}</span>
                  </span>
                  {!n.read ? <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="unread" /> : null}
                </DropdownMenuItem>
              );
            })
          )}
        </div>
        <div className="flex items-center justify-between border-t px-4 py-2 text-caption">
          <span className="flex items-center gap-1 text-muted-foreground">
            <AlertTriangle className="h-3 w-3" /> Also sent by e-mail (simulated)
          </span>
          <DropdownMenuItem className="w-auto px-2 py-1 text-xs text-primary" onSelect={() => nav("/outbox")}>
            <Mail className="h-3.5 w-3.5" /> Email outbox
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

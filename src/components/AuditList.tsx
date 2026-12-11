import type { AuditEntry } from "@/lib/types";
import { userName, ROLE_LABEL } from "@/lib/constants";
import { fmtDateTime } from "@/lib/format";
import { Avatar } from "./shared";

export function AuditList({ entries, empty = "No actions yet." }: { entries: AuditEntry[]; empty?: string }) {
  if (!entries.length) return <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{empty}</p>;
  return (
    <ol className="relative space-y-3 border-l pl-5">
      {[...entries]
        .sort((a, b) => b.seq - a.seq)
        .map((e) => (
          <li key={e.id} className="relative">
            <span className="absolute -left-[31px] top-0">
              <Avatar userId={e.actor === "system" ? undefined : e.actor} size={20} />
            </span>
            <p className="text-sm">
              <span className="font-medium">{userName(e.actor)}</span> <span className="text-muted-foreground">({ROLE_LABEL[e.role] ?? e.role})</span> · {e.action}
            </p>
            <p className="text-xs text-muted-foreground">
              {fmtDateTime(e.at)} · <span className="font-mono">{e.id}</span>
              {e.before || e.after ? (
                <>
                  {" "}
                  · {e.before ? <span className="line-through opacity-70">{e.before}</span> : null}
                  {e.before && e.after ? " → " : ""}
                  {e.after}
                </>
              ) : null}
            </p>
            {e.reason ? <p className="mt-0.5 rounded bg-secondary/70 px-2 py-1 text-xs">“{e.reason}”</p> : null}
          </li>
        ))}
    </ol>
  );
}

import * as React from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Loader2, Rocket } from "lucide-react";
import { quickStart } from "@/store/hooks";
import { pct } from "@/lib/format";
import { Button } from "./ui/button";
import { EmptyState, PageHeader } from "./shared";
import { Skeleton } from "./ui/misc";

/** Shown on any page that needs a reconciliation run — never a dead end. */
export function QuickStart({ title }: { title: string }) {
  const [busy, setBusy] = React.useState(false);
  return (
    <div>
      <PageHeader title={title} />
      {busy ? (
        <div className="grid gap-4 md:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Rocket}
          title="No reconciliation has run yet today"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                onClick={async () => {
                  setBusy(true);
                  try {
                    const s = await quickStart();
                    toast.success(`Reconciliation complete — ${pct(s.matchRate)} matched`, { description: `${s.autoMatched} auto-matched · ${s.suggested} suggestions · ${s.exceptions} exceptions` });
                  } catch (e) {
                    toast.error("Could not load sample data", { description: String(e) });
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Rocket /> Load sample data & run reconciliation
              </Button>
              <Button variant="outline" asChild>
                <Link to="/workbench">Do it step by step in the Workbench</Link>
              </Button>
            </div>
          }
        >
          Normally the analyst (Robin) loads today's files and runs matching each morning. One click does both with the Northwind Bank sample files.
        </EmptyState>
      )}
      {busy ? (
        <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading 4 files, mapping columns and matching…
        </p>
      ) : null}
    </div>
  );
}

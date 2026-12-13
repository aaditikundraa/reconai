import { Link } from "react-router-dom";
import { FileCheck2 } from "lucide-react";
import { fileChecklist, hm, type FileStatus } from "@/lib/expectedFiles";
import { SIM_NOW_MINUTES } from "@/lib/constants";
import { useApp } from "@/store/useApp";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const TONE: Record<FileStatus, "success" | "warning" | "danger" | "default"> = {
  Received: "success",
  Late: "warning",
  Missing: "danger",
  "Format changed": "default",
};

/** Today's expected source files per process: expected vs arrival time, rows and status. */
export function TodaysFiles({ className }: { className?: string }) {
  const files = useApp((s) => s.files);
  const exceptions = useApp((s) => s.exceptions);
  const rows = fileChecklist(files);
  const issues = rows.filter((r) => r.status === "Late" || r.status === "Missing").length;
  return (
    <Card className={className} data-tour="todays-files">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-primary" /> Today's files
          </CardTitle>
          <CardDescription>
            Expected T+1 files for 10-Dec-2026, as of {hm(SIM_NOW_MINUTES)} IST. Late after 15 min; missing after 60 min.
          </CardDescription>
        </div>
        <Badge variant={issues ? "danger" : "success"} className="shrink-0">
          {issues ? `${issues} late or missing` : "All received"}
        </Badge>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0 pb-2">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">File</th>
              <th className="px-3 py-2 font-medium">Process</th>
              <th className="px-3 py-2 text-right font-medium">Expected</th>
              <th className="px-3 py-2 text-right font-medium">Arrived</th>
              <th className="px-3 py-2 text-right font-medium">Rows</th>
              <th className="px-4 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const exc = exceptions.find((e) => e.txnId === r.id && e.status !== "resolved" && e.status !== "written_off");
              return (
                <tr key={r.id} className={cn("border-t", r.status === "Missing" && "bg-danger/[0.04]")} data-tour={r.status === "Format changed" ? "file-format-changed" : undefined}>
                  <td className="px-4 py-2">
                    <p className="font-medium">{r.name}</p>
                    <p className="text-[11px] text-muted-foreground">{r.loaded?.name ?? r.note}</p>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{r.processLabel}</td>
                  <td className="px-3 py-2 text-right num">{hm(r.expected)}</td>
                  <td className={cn("px-3 py-2 text-right num", r.arrival === null && "text-muted-foreground")}>{r.arrival === null ? "—" : hm(r.arrival)}</td>
                  <td className="px-3 py-2 text-right num">{r.rows ?? "—"}</td>
                  <td className="px-4 py-2">
                    <Badge variant={TONE[r.status]}>{r.status === "Format changed" ? "Format changed — auto-mapped" : r.status}</Badge>
                    {exc ? (
                      <Link to={`/exceptions?open=${exc.id}`} className="ml-2 text-xs text-primary hover:underline">
                        {exc.id}
                      </Link>
                    ) : r.status !== "Received" && r.status !== "Format changed" ? (
                      <span className="ml-2 text-[11px] text-muted-foreground">{r.note}</span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

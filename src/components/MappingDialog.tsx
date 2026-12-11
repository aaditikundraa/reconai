import * as React from "react";
import { CheckCircle2, FileSpreadsheet, Info, Sparkles, Wand2 } from "lucide-react";
import type { ColumnMapping, MappingResult, SourceKind } from "@/lib/types";
import { fieldOptions, mappingSummary, missingRequired } from "@/lib/fieldMapper";
import { SOURCE_LABEL } from "@/lib/constants";
import type { ParsedFile } from "@/lib/recon";
import { mapFile } from "@/lib/recon";
import { useApp } from "@/store/useApp";
import { cn } from "@/lib/utils";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { NativeSelect } from "./ui/input";
import { Checkbox, Progress } from "./ui/misc";

export function MappingDialog({
  file, initial, open, onOpenChange, onConfirm, readOnly,
}: {
  file?: ParsedFile;
  initial?: MappingResult;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onConfirm?: (mapping: MappingResult, saveTemplate: boolean) => void;
  readOnly?: boolean;
}) {
  const templates = useApp((s) => s.templates);
  const [result, setResult] = React.useState<MappingResult | undefined>(initial);
  const [save, setSave] = React.useState(false);
  React.useEffect(() => {
    if (open) {
      setResult(initial);
      setSave(!!initial?.renamedColumns.length);
    }
  }, [open, initial]);
  if (!result) return null;
  const options = fieldOptions(result.source);
  const missing = missingRequired(result.source, result.mappings);
  const changeField = (col: string, field: string) => {
    setResult({
      ...result,
      mappings: result.mappings.map((m): ColumnMapping => {
        if (m.column === col) return { ...m, field, confidence: field === "ignore" ? 0 : 100, reason: field === "ignore" ? "Ignored by user" : "Set manually by user" };
        if (field !== "ignore" && m.field === field) return { ...m, field: "ignore", confidence: 0, reason: "Unmapped (field reassigned)" };
        return m;
      }),
    });
  };
  const changeSource = (source: SourceKind) => {
    if (!file) return;
    setResult(mapFile(file, templates, source));
  };
  const sample = (col: string) =>
    (file?.rows ?? [])
      .slice(0, 3)
      .map((r) => r[col])
      .filter(Boolean);
  const changed = result.renamedColumns.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wand2 className="h-5 w-5 text-primary" /> AI field mapping
          </DialogTitle>
          <DialogDescription>
            {file?.name ?? "File"} · {file?.rows.length ?? "—"} rows. Columns are matched to standard fields by header similarity and value patterns (dates, 12-digit RRNs, amounts, DR/CR).
          </DialogDescription>
        </DialogHeader>

        <div className={cn("flex flex-wrap items-center gap-3 rounded-lg border p-3", changed ? "border-warning/40 bg-warning/10" : "border-success/30 bg-success/10")} data-tour="mapping-banner">
          {changed ? <Sparkles className="h-5 w-5 text-warning" /> : <CheckCircle2 className="h-5 w-5 text-success" />}
          <div className="flex-1">
            <p className="font-medium">{mappingSummary(result)}</p>
            <p className="text-xs text-muted-foreground">
              {changed
                ? `Renamed: ${result.renamedColumns.map((c) => `“${c}”`).join(", ")}${result.reordered ? " · column order changed" : ""}. No macro to fix, no IT ticket.`
                : `All columns recognised${result.usedTemplate ? " using your saved template" : ""}.`}
            </p>
          </div>
          <Badge variant={result.sourceConfidence >= 90 ? "success" : "warning"}>{result.sourceConfidence}% confidence</Badge>
          {!readOnly && file ? (
            <NativeSelect value={result.source} onChange={(e) => changeSource(e.target.value as SourceKind)} aria-label="File type" className="h-8 text-xs">
              {(Object.keys(SOURCE_LABEL) as SourceKind[]).map((s) => (
                <option key={s} value={s}>
                  {SOURCE_LABEL[s]}
                </option>
              ))}
            </NativeSelect>
          ) : null}
        </div>

        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Source column</th>
                <th className="px-3 py-2 font-medium">Sample values</th>
                <th className="px-3 py-2 font-medium">Standard field</th>
                <th className="w-48 px-3 py-2 font-medium">Confidence</th>
              </tr>
            </thead>
            <tbody>
              {result.mappings.map((m) => {
                const renamed = result.renamedColumns.includes(m.column);
                return (
                  <tr key={m.column} className="border-t align-top">
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5 font-medium">
                        <FileSpreadsheet className="h-3.5 w-3.5 text-muted-foreground" />
                        {m.column}
                      </div>
                      {renamed ? <Badge variant="warning" className="mt-1">renamed</Badge> : null}
                    </td>
                    <td className="max-w-[220px] px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                      {sample(m.column).map((v, i) => (
                        <div key={i} className="truncate">
                          {v}
                        </div>
                      ))}
                    </td>
                    <td className="px-3 py-2.5">
                      {readOnly ? (
                        <span className="font-medium">{options.find((o) => o.key === m.field)?.label ?? "Ignored"}</span>
                      ) : (
                        <NativeSelect value={m.field} onChange={(e) => changeField(m.column, e.target.value)} className="h-8 w-48 text-xs" aria-label={`Mapping for ${m.column}`}>
                          {options.map((o) => (
                            <option key={o.key} value={o.key}>
                              {o.label}
                            </option>
                          ))}
                          <option value="ignore">— Ignore column —</option>
                        </NativeSelect>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <Progress value={m.confidence} className="h-1.5" barClass={m.confidence >= 90 ? "bg-success" : m.confidence >= 70 ? "bg-primary" : "bg-warning"} />
                        <span className="w-9 text-right text-xs font-semibold num">{m.confidence}%</span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{m.reason}</p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {missing.length ? (
          <p className="flex items-center gap-2 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">
            <Info className="h-4 w-4" /> Required field{missing.length > 1 ? "s" : ""} not mapped: {missing.join(", ")}
          </p>
        ) : null}

        <DialogFooter className="items-center sm:justify-between">
          {!readOnly ? (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={save} onCheckedChange={(v) => setSave(!!v)} /> Save as mapping template for {SOURCE_LABEL[result.source]}
            </label>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {readOnly ? "Close" : "Cancel"}
            </Button>
            {!readOnly ? (
              <Button data-tour="mapping-confirm" disabled={missing.length > 0} onClick={() => onConfirm?.(result, save)}>
                Confirm & load {file?.rows.length} rows
              </Button>
            ) : null}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
